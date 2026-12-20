<?php
declare(strict_types=1);

/**
 * GET /api/export/wallet_summary.php?project_id=<PROJECT_ID>
 * Mengembalikan ringkasan dompet terpisah (Operasional & Upah Tukang)
 * tanpa double-counting dan terikat ketat pada akun yang sedang login.
 */

require_once __DIR__ . '/auth_guard.php';
export_apply_cors(true);

if (strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET')) !== 'GET') {
    export_json_error(405, 'Metode tidak diizinkan. Gunakan GET.', 'METHOD_NOT_ALLOWED');
}

try {
    $pdo = export_get_pdo();
    $user = export_require_user($pdo, true);
    $uid = (string)$user['id'];
    $rawPid = trim((string)($_GET['project_id'] ?? ''));
    $project = export_assert_project_owner($pdo, $rawPid, $uid, true);
    $pid = (string)$project['id'];

    $summary = export_compute_wallet_summary($pdo, $uid, $pid, true);

    echo json_encode(
        array_merge(['ok' => true], $summary, ['summary' => $summary]),
        JSON_UNESCAPED_UNICODE
    );
} catch (Throwable $e) {
    error_log('uwang wallet_summary error: ' . $e->getMessage());
    export_json_error(500, 'Gagal memuat ringkasan saldo proyek.', 'SERVER_ERROR');
}
