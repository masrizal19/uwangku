<?php
declare(strict_types=1);

/**
 * UWANG Export Auth Guard & Shared Helpers (PHP 8+ PDO)
 * Letakkan di: /api/export/auth_guard.php
 *
 * Fitur keamanan:
 * - CORS allowlist ketat (tanpa wildcard '*' untuk endpoint terautentikasi)
 * - Validasi Bearer Token terlebih dahulu, fallback session PHP terikat akun
 * - Verifikasi kepemilikan proyek (uwang_projects.user_id = :auth_user_id) -> 403 Forbidden
 * - Semua query memakai PDO Prepared Statements
 * - Tidak pernah mengasumsikan kolom owner_name di uwang_projects
 */

const EXPORT_ALLOWED_ORIGINS = [
    'https://uwang.mkverse.my.id',
    'https://api-uwangku.mkverse.my.id',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
];

function export_apply_cors(bool $isJson = true): void
{
    $origin = trim((string)($_SERVER['HTTP_ORIGIN'] ?? ''));
    if ($origin !== '' && in_array($origin, EXPORT_ALLOWED_ORIGINS, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Credentials: true');
    }

    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Authorization, Content-Type, X-Requested-With, Accept');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: same-origin');

    if ($isJson) {
        header('Content-Type: application/json; charset=utf-8');
    }

    if (strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET')) === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function export_json_error(int $status, string $message, string $code = 'ERROR'): never
{
    http_response_code($status);
    echo json_encode([
        'ok' => false,
        'code' => $code,
        'message' => $message,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

function export_verify_mutation_origin(): void
{
    $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    if (!in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
        return;
    }
    $origin = trim((string)($_SERVER['HTTP_ORIGIN'] ?? ''));
    $xrw = trim((string)($_SERVER['HTTP_X_REQUESTED_WITH'] ?? ''));
    $hasBearer = export_extract_bearer_token() !== '';

    if ($hasBearer) {
        return;
    }
    if ($origin !== '' && in_array($origin, EXPORT_ALLOWED_ORIGINS, true)) {
        return;
    }
    if ($xrw !== '') {
        return;
    }
    export_json_error(403, 'Origin permintaan tidak diizinkan.', 'CSRF_ORIGIN_DENIED');
}

function export_get_pdo(): PDO
{
    // Gunakan bootstrap database eksisting milik api-uwangku.mkverse.my.id
    $parentDir = dirname(__DIR__);
    foreach (['config.php', 'db.php', 'bootstrap.php', 'connection.php'] as $candidate) {
        $path = $parentDir . '/' . $candidate;
        if (is_file($path)) {
            require_once $path;
        }
    }

    if (isset($GLOBALS['pdo']) && $GLOBALS['pdo'] instanceof PDO) {
        return $GLOBALS['pdo'];
    }
    if (function_exists('get_pdo')) {
        $p = get_pdo();
        if ($p instanceof PDO) {
            return $p;
        }
    }
    if (function_exists('db')) {
        $p = db();
        if ($p instanceof PDO) {
            return $p;
        }
    }

    // Fallback berbasis environment variable (tanpa kredensial hardcoded)
    $host = (string)(getenv('DB_HOST') ?: 'localhost');
    $name = (string)(getenv('DB_NAME') ?: '');
    $user = (string)(getenv('DB_USER') ?: '');
    $pass = (string)(getenv('DB_PASS') ?: '');
    if ($name === '' || $user === '') {
        throw new RuntimeException('Koneksi PDO database belum dikonfigurasi pada server.');
    }

    $dsn = sprintf('mysql:host=%s;dbname=%s;charset=utf8mb4', $host, $name);
    return new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
}

function export_start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $sid = session_name('UWANG_EXPORT_SESS');
    session_set_cookie_params([
        'lifetime' => 3600,
        'path' => '/',
        'secure' => true,
        'httponly' => true,
        'samesite' => 'None',
    ]);
    session_start();
    // Ganti header Set-Cookie bawaan dengan versi eksplisit berflag Partitioned
    $id = session_id();
    if ($id !== '' && !headers_sent()) {
        header_remove('Set-Cookie');
        header(
            sprintf(
                'Set-Cookie: %s=%s; Path=/; Max-Age=3600; HttpOnly; Secure; SameSite=None; Partitioned',
                rawurlencode($sid ?: 'UWANG_EXPORT_SESS'),
                rawurlencode($id)
            ),
            true
        );
    }
}

function export_extract_bearer_token(): string
{
    $header = '';
    if (!empty($_SERVER['HTTP_AUTHORIZATION'])) {
        $header = (string)$_SERVER['HTTP_AUTHORIZATION'];
    } elseif (!empty($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
        $header = (string)$_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
    } elseif (function_exists('getallheaders')) {
        foreach (getallheaders() as $k => $v) {
            if (strtolower((string)$k) === 'authorization') {
                $header = (string)$v;
                break;
            }
        }
    }

    if (preg_match('/^\s*Bearer\s+(\S+)\s*$/i', $header, $m)) {
        return trim($m[1]);
    }
    return '';
}

function export_lookup_user_by_token(PDO $pdo, string $token): ?array
{
    if ($token === '') {
        return null;
    }

    // 1. Jika backend eksisting sudah memiliki helper verifikasi token
    if (function_exists('uwang_auth_from_token')) {
        $u = uwang_auth_from_token($pdo, $token);
        if (is_array($u) && !empty($u['id'])) {
            return $u;
        }
    }

    $tokenHash = hash('sha256', $token);

    // 2. Cek tabel sesi umum (uwang_sessions) dengan token hash atau plain token
    $sessionQueries = [
        'SELECT u.id, u.username, u.email, u.display_name, u.role_title
         FROM uwang_sessions s
         INNER JOIN uwang_users u ON u.id = s.user_id
         WHERE (s.token_hash = :hash OR s.token = :raw)
           AND (s.expires_at IS NULL OR s.expires_at > NOW())
         LIMIT 1',
        'SELECT u.id, u.username, u.email, u.display_name, u.role_title
         FROM uwang_sessions s
         INNER JOIN uwang_users u ON u.id = s.user_id
         WHERE s.token_hash = :hash
           AND (s.expires_at IS NULL OR s.expires_at > NOW())
         LIMIT 1',
        'SELECT u.id, u.username, u.email, u.display_name, u.role_title
         FROM uwang_api_tokens t
         INNER JOIN uwang_users u ON u.id = t.user_id
         WHERE (t.token_hash = :hash OR t.token = :raw)
           AND (t.expires_at IS NULL OR t.expires_at > NOW())
         LIMIT 1',
    ];

    foreach ($sessionQueries as $sql) {
        try {
            $stmt = $pdo->prepare($sql);
            $params = str_contains($sql, ':raw')
                ? [':hash' => $tokenHash, ':raw' => $token]
                : [':hash' => $tokenHash];
            $stmt->execute($params);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            if ($row && !empty($row['id'])) {
                return $row;
            }
        } catch (Throwable) {
            // Lanjutkan ke skema alternatif bila nama tabel/kolom berbeda
        }
    }

    return null;
}

function export_require_user(PDO $pdo, bool $jsonError = true): array
{
    $bearer = export_extract_bearer_token();
    if ($bearer !== '') {
        $user = export_lookup_user_by_token($pdo, $bearer);
        if (!$user) {
            if ($jsonError) {
                export_json_error(401, 'Bearer token tidak valid atau sudah kedaluwarsa.', 'UNAUTHORIZED');
            }
            export_render_html_error(401, 'Sesi Tidak Valid', 'Bearer token tidak valid atau sudah kedaluwarsa. Silakan masuk kembali di aplikasi UWANG.');
        }
        return $user;
    }

    export_start_session();
    $sessionUid = trim((string)($_SESSION['uwang_export_user_id'] ?? ''));
    if ($sessionUid !== '') {
        $stmt = $pdo->prepare(
            'SELECT id, username, email, display_name, role_title
             FROM uwang_users
             WHERE id = :uid
             LIMIT 1'
        );
        $stmt->execute([':uid' => $sessionUid]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($user && !empty($user['id'])) {
            return $user;
        }
    }

    if ($jsonError) {
        export_json_error(401, 'Silakan login terlebih dahulu untuk mengakses export.', 'UNAUTHORIZED');
    }
    export_render_html_error(401, 'Login Diperlukan', 'Sesi export tidak ditemukan. Buka halaman export melalui tombol Export di aplikasi UWANG setelah login.');
}

function export_list_owned_projects(PDO $pdo, string $userId): array
{
    $stmt = $pdo->prepare(
        'SELECT id, user_id, name, budget_amount, wallet_id, start_date, end_date, status, description
         FROM uwang_projects
         WHERE user_id = :uid
         ORDER BY status ASC, name ASC'
    );
    $stmt->execute([':uid' => $userId]);
    return $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
}

function export_assert_project_owner(PDO $pdo, string $projectId, string $userId, bool $jsonError = true): array
{
    $cleanPid = trim($projectId);
    if ($cleanPid === '') {
        $owned = export_list_owned_projects($pdo, $userId);
        if (count($owned) === 0) {
            if ($jsonError) {
                export_json_error(404, 'Belum ada proyek pada akun ini.', 'NO_PROJECTS');
            }
            export_render_html_error(404, 'Belum Ada Proyek', 'Akun Anda belum memiliki proyek untuk diekspor.');
        }
        return $owned[0];
    }

    $stmt = $pdo->prepare(
        'SELECT id, user_id, name, budget_amount, wallet_id, start_date, end_date, status, description
         FROM uwang_projects
         WHERE id = :pid AND user_id = :uid
         LIMIT 1'
    );
    $stmt->execute([':pid' => $cleanPid, ':uid' => $userId]);
    $project = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$project) {
        if ($jsonError) {
            export_json_error(403, 'Akses ditolak: proyek tidak dimiliki oleh akun yang sedang login.', 'FORBIDDEN');
        }
        export_render_html_error(403, '403 · Akses Ditolak', 'Proyek yang diminta tidak dimiliki oleh akun yang sedang login.');
    }

    return $project;
}

function export_ensure_settings_table(PDO $pdo): void
{
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS `uwang_export_settings` (
            `user_id` CHAR(36) NOT NULL,
            `project_id` CHAR(36) NOT NULL,
            `scale` INT NOT NULL DEFAULT 100,
            `paper` VARCHAR(16) NOT NULL DEFAULT "A4",
            `orientation` VARCHAR(16) NOT NULL DEFAULT "portrait",
            `show_logo` TINYINT(1) NOT NULL DEFAULT 1,
            `show_signature` TINYINT(1) NOT NULL DEFAULT 1,
            `title` VARCHAR(160) NULL,
            `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (`user_id`, `project_id`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
}

function export_normalize_params(): array
{
    $projectId = trim((string)($_GET['project_id'] ?? ''));
    $rawKind = strtolower(trim((string)($_GET['kind'] ?? 'mutasi')));
    $kind = in_array($rawKind, ['mutasi', 'upah', 'barang'], true) ? $rawKind : 'mutasi';

    $rawPeriod = strtolower(trim((string)($_GET['period'] ?? 'all')));
    $period = in_array($rawPeriod, ['all', 'month', 'range'], true) ? $rawPeriod : 'all';

    $rawMode = strtolower(trim((string)($_GET['mode'] ?? 'rekap')));
    $mode = $rawMode === 'bukti' ? 'bukti' : 'rekap';

    $from = trim((string)($_GET['from'] ?? ''));
    $to = trim((string)($_GET['to'] ?? ''));
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $from)) {
        $from = '';
    }
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $to)) {
        $to = '';
    }

    $wk = trim((string)($_GET['wk'] ?? 'all'));
    if ($wk === '') {
        $wk = 'all';
    }

    return [
        'project_id' => $projectId,
        'kind' => $kind,
        'period' => $period,
        'from' => $from,
        'to' => $to,
        'mode' => $mode,
        'wk' => $wk,
    ];
}

function export_resolve_date_bounds(string $period, string $from, string $to): array
{
    if ($period === 'month') {
        $start = date('Y-m-01');
        $end = date('Y-m-t');
        return [$start, $end, 'BULAN INI (' . $start . ' s.d. ' . $end . ')'];
    }
    if ($period === 'range' && ($from !== '' || $to !== '')) {
        $low = $from;
        $high = $to;
        if ($low !== '' && $high !== '' && $low > $high) {
            [$low, $high] = [$high, $low];
        }
        $label = trim(($low !== '' ? $low : 'Awal') . ' s.d. ' . ($high !== '' ? $high : 'Sekarang'));
        return [$low !== '' ? $low : null, $high !== '' ? $high : null, strtoupper($label)];
    }
    return [null, null, 'SEMUA PERIODE PROYEK'];
}

function export_canonical_category(string $category, string $type = 'expense'): string
{
    $c = preg_replace('/\s+/', ' ', strtolower(trim($category))) ?? '';
    if (in_array($c, ['pembayaran termin', 'kas operasional', 'dana masuk', 'pemasukan', 'termin', 'income'], true)) {
        return 'income';
    }
    if (in_array($c, ['material', 'pembelian material', 'bahan/material', 'bahan / material', 'bahan bangunan'], true)) {
        return 'material';
    }
    if (in_array($c, ['upah tukang', 'upah_tukang', 'pembayaran upah', 'upah', 'gaji tukang'], true)) {
        return 'wage';
    }
    if (in_array($c, ['operasional', 'operasional lapangan'], true)) {
        return 'operational';
    }
    if (in_array($c, ['transportasi', 'transport'], true)) {
        return 'transport';
    }
    return $type === 'income' ? 'income' : 'other';
}

function export_esc(mixed $value): string
{
    return htmlspecialchars((string)($value ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function export_rp(float|int|string $amount): string
{
    return 'Rp ' . number_format((float)$amount, 0, ',', '.');
}

function export_render_html_error(int $status, string $title, string $message): never
{
    http_response_code($status);
    header('Content-Type: text/html; charset=utf-8');
    $t = export_esc($title);
    $m = export_esc($message);
    echo <<<HTML
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>{$t} · UWANG Export</title>
  <style>
    body { margin:0; font-family:system-ui,-apple-system,sans-serif; background:#f1f5f9; display:grid; place-items:center; min-height:100vh; padding:24px; color:#0f172a; }
    .card { background:#fff; border:2px solid #0f172a; border-radius:16px; padding:28px; max-width:460px; width:100%; box-shadow:4px 4px 0 #0f172a; }
    h1 { margin:0 0 8px; font-size:20px; }
    p { margin:0 0 20px; font-size:14px; color:#475569; line-height:1.5; }
    a { display:inline-block; background:#2563eb; color:#fff; text-decoration:none; font-weight:600; font-size:14px; padding:10px 16px; border-radius:10px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>{$t}</h1>
    <p>{$m}</p>
    <a href="https://uwang.mkverse.my.id/">Kembali ke UWANG</a>
  </div>
</body>
</html>
HTML;
    exit;
}

function export_uuid_v4(): string
{
    $data = random_bytes(16);
    $data[6] = chr((ord($data[6]) & 0x0f) | 0x40);
    $data[8] = chr((ord($data[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
}

function export_ensure_allocations_table(PDO $pdo): void
{
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS `uwang_wallet_allocations` (
            `id` CHAR(36) NOT NULL,
            `user_id` CHAR(36) NOT NULL,
            `project_id` CHAR(36) NOT NULL,
            `target_bucket` ENUM("operational","wage") NOT NULL,
            `amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
            `date` DATE NOT NULL,
            `note` TEXT NULL,
            `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (`id`),
            KEY `idx_wallet_alloc_proj` (`project_id`, `user_id`, `date`),
            KEY `idx_wallet_alloc_bucket` (`project_id`, `target_bucket`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
}

function export_compute_wallet_summary(
    PDO $pdo,
    string $userId,
    string $projectId,
    bool $includeAllocations = true,
    bool $ensureTable = true
): array
{
    $totalIncome = 0.0;
    $operationalExpense = 0.0;
    $wageExpense = 0.0;
    $operationalAllocated = 0.0;
    $wageAllocated = 0.0;
    $operationalBalance = null;
    $wageBalance = null;
    $cashBalance = null;
    $remainingBalance = null;
    $usedView = false;

    // Utamakan view v_uwang_project_summary (selaras dengan uwang_wallet_allocations & idx_tx_proj_type_bucket)
    try {
        $viewStmt = $pdo->prepare(
            'SELECT * FROM v_uwang_project_summary WHERE project_id = :pid LIMIT 1'
        );
        $viewStmt->execute([':pid' => $projectId]);
        $v = $viewStmt->fetch(PDO::FETCH_ASSOC);
        if ($v && (!isset($v['user_id']) || (string)$v['user_id'] === $userId)) {
            $totalIncome = (float)($v['total_income'] ?? 0);
            $operationalExpense = (float)($v['operational_expense'] ?? ($v['ops_expense'] ?? 0));
            $wageExpense = (float)($v['wage_expense'] ?? ($v['labor_expense'] ?? 0));
            $operationalAllocated = (float)($v['operational_allocated'] ?? ($v['ops_allocated'] ?? 0));
            $wageAllocated = (float)($v['wage_allocated'] ?? 0);
            if (isset($v['operational_balance'])) {
                $operationalBalance = (float)$v['operational_balance'];
            }
            if (isset($v['wage_balance'])) {
                $wageBalance = (float)$v['wage_balance'];
            }
            if (isset($v['cash_balance'])) {
                $cashBalance = (float)$v['cash_balance'];
            } elseif (isset($v['unallocated_income'])) {
                $cashBalance = (float)$v['unallocated_income'];
            }
            if (isset($v['remaining_balance'])) {
                $remainingBalance = (float)$v['remaining_balance'];
            }
            $usedView = true;
        }
    } catch (Throwable $e) {
        // Fallback ke query langsung jika view belum ada atau berbeda struktur
        $usedView = false;
    }

    if (!$usedView) {
        $txStmt = $pdo->prepare(
            'SELECT `type`, `category`, `amount`
             FROM uwang_transactions
             WHERE project_id = :pid AND user_id = :uid'
        );
        $txStmt->execute([':pid' => $projectId, ':uid' => $userId]);
        $rows = $txStmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        foreach ($rows as $row) {
            $amt = (float)($row['amount'] ?? 0);
            $type = strtolower(trim((string)($row['type'] ?? 'expense')));
            if ($type === 'income') {
                $totalIncome += $amt;
            } else {
                $canon = export_canonical_category((string)($row['category'] ?? ''), $type);
                if ($canon === 'wage') {
                    $wageExpense += $amt;
                } else {
                    $operationalExpense += $amt;
                }
            }
        }
    }

    $allocations = [];

    try {
        if ($ensureTable) {
            export_ensure_allocations_table($pdo);
        }
        $allocStmt = $pdo->prepare(
            'SELECT id, project_id, target_bucket, amount, `date`, note, created_at
             FROM uwang_wallet_allocations
             WHERE project_id = :pid AND user_id = :uid
             ORDER BY `date` DESC, created_at DESC'
        );
        $allocStmt->execute([':pid' => $projectId, ':uid' => $userId]);
        $allocRows = $allocStmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        if (!$usedView) {
            $operationalAllocated = 0.0;
            $wageAllocated = 0.0;
        }

        foreach ($allocRows as $a) {
            $bucket = strtolower(trim((string)($a['target_bucket'] ?? 'operational'))) === 'wage'
                ? 'wage'
                : 'operational';
            $amt = (float)($a['amount'] ?? 0);
            if (!$usedView) {
                if ($bucket === 'wage') {
                    $wageAllocated += $amt;
                } else {
                    $operationalAllocated += $amt;
                }
            }
            if ($includeAllocations && count($allocations) < 50) {
                $allocations[] = [
                    'id' => (string)$a['id'],
                    'project_id' => (string)$a['project_id'],
                    'target_bucket' => $bucket,
                    'amount' => $amt,
                    'date' => (string)$a['date'],
                    'note' => isset($a['note']) && $a['note'] !== null ? (string)$a['note'] : null,
                    'created_at' => isset($a['created_at']) ? (string)$a['created_at'] : null,
                ];
            }
        }
    } catch (Throwable $e) {
        error_log('uwang wallet allocations read warning: ' . $e->getMessage());
    }

    $totalExpense = $operationalExpense + $wageExpense;
    $remainingBalance = $remainingBalance !== null ? $remainingBalance : ($totalIncome - $totalExpense);
    $unallocatedIncome = $cashBalance !== null ? $cashBalance : ($totalIncome - ($operationalAllocated + $wageAllocated));
    $operationalBalance = $operationalBalance !== null ? $operationalBalance : ($operationalAllocated - $operationalExpense);
    $wageBalance = $wageBalance !== null ? $wageBalance : ($wageAllocated - $wageExpense);

    return [
        'project_id' => $projectId,
        'total_income' => $totalIncome,
        'total_expense' => $totalExpense,
        'operational_expense' => $operationalExpense,
        'wage_expense' => $wageExpense,
        'operational_allocated' => $operationalAllocated,
        'wage_allocated' => $wageAllocated,
        'unallocated_income' => $unallocatedIncome,
        'cash_balance' => $unallocatedIncome,
        'operational_balance' => $operationalBalance,
        'wage_balance' => $wageBalance,
        'remaining_balance' => $remainingBalance,
        'allocations' => $allocations,
    ];
}

