<?php
declare(strict_types=1);

/**
 * GET /api/export/download.php?project_id=<ID>&kind=<mutasi|upah|barang>&period=<all|month|range>&from=<Y-m-d>&to=<Y-m-d>&wk=<id|all>&format=<csv|json>
 * Unduh data rekap milik akun aktif secara terisolasi (tanpa HTTP 500 saat periode kosong).
 */

require_once __DIR__ . '/auth_guard.php';
export_apply_cors(false);

function export_csv_safe(mixed $val): string
{
    $s = (string)($val ?? '');
    // Cegah injeksi formula spreadsheet untuk nilai teks non-numerik
    if ($s !== '' && preg_match('/^[=+@\t\r]/', $s)) {
        return "'" . $s;
    }
    if (preg_match('/^-[^0-9]/', $s)) {
        return "'" . $s;
    }
    return $s;
}

try {
    $pdo = export_get_pdo();
    $user = export_require_user($pdo, true);
    $params = export_normalize_params();
    $project = export_assert_project_owner($pdo, $params['project_id'], (string)$user['id'], true);
    $format = strtolower(trim((string)($_GET['format'] ?? 'csv'))) === 'json' ? 'json' : 'csv';

    [$start, $end] = export_resolve_date_bounds($params['period'], $params['from'], $params['to']);
    $uid = (string)$user['id'];
    $pid = (string)$project['id'];

    $headers = [];
    $rows = [];

    if ($params['kind'] === 'mutasi') {
        $sql = 'SELECT `date`, `time`, `type`, `category`, `note`, `party`, `method`, `amount`, `status`
                FROM uwang_transactions
                WHERE project_id = :pid AND user_id = :uid';
        $bind = [':pid' => $pid, ':uid' => $uid];
        if ($start !== null) {
            $sql .= ' AND `date` >= :start';
            $bind[':start'] = $start;
        }
        if ($end !== null) {
            $sql .= ' AND `date` <= :end';
            $bind[':end'] = $end;
        }
        $sql .= ' ORDER BY `display_order` DESC, `date` DESC, `time` DESC';
        $stmt = $pdo->prepare($sql);
        $stmt->execute($bind);
        $data = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $headers = ['Tanggal', 'Jam', 'Jenis', 'Kategori', 'Keterangan', 'Sumber/Penerima', 'Metode', 'Nominal', 'Status'];
        foreach ($data as $r) {
            $amt = (float)$r['amount'];
            $isInc = strtolower((string)$r['type']) === 'income';
            $rows[] = [
                (string)($r['date'] ?? ''),
                (string)($r['time'] ?? ''),
                $isInc ? 'DANA_MASUK' : 'PENGELUARAN',
                (string)($r['category'] ?? ''),
                (string)($r['note'] ?? '-'),
                (string)($r['party'] ?? '-'),
                (string)($r['method'] ?? 'Tunai'),
                $isInc ? $amt : -$amt,
                (string)($r['status'] ?? 'Berhasil'),
            ];
        }
    } elseif ($params['kind'] === 'upah') {
        $sql = 'SELECT p.`date`, p.`time`, p.amount, p.method, p.note,
                       COALESCE(w.name, p.note, "Tukang / Pekerja") AS worker_name,
                       COALESCE(w.role, "Tukang") AS worker_role
                FROM uwang_worker_pays p
                LEFT JOIN uwang_workers w ON w.id = p.worker_id AND w.project_id = p.project_id
                WHERE p.project_id = :pid AND p.user_id = :uid';
        $bind = [':pid' => $pid, ':uid' => $uid];
        if ($start !== null) {
            $sql .= ' AND p.`date` >= :start';
            $bind[':start'] = $start;
        }
        if ($end !== null) {
            $sql .= ' AND p.`date` <= :end';
            $bind[':end'] = $end;
        }
        if ($params['wk'] !== 'all') {
            $sql .= ' AND p.worker_id = :wk';
            $bind[':wk'] = $params['wk'];
        }
        $sql .= ' ORDER BY p.`date` DESC, p.`time` DESC';
        $stmt = $pdo->prepare($sql);
        $stmt->execute($bind);
        $data = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $headers = ['Tanggal', 'Jam', 'Nama Pekerja', 'Jabatan', 'Metode', 'Nominal', 'Catatan'];
        foreach ($data as $r) {
            $rows[] = [
                (string)($r['date'] ?? ''),
                (string)($r['time'] ?? ''),
                (string)($r['worker_name'] ?? 'Tukang / Pekerja'),
                (string)($r['worker_role'] ?? 'Tukang'),
                (string)($r['method'] ?? 'Tunai'),
                (float)$r['amount'],
                (string)($r['note'] ?? '-'),
            ];
        }
    } else {
        $sql = 'SELECT `date`, `type`, `name`, `qty`, `unit`, `price`, `party`, `note`
                FROM uwang_material_logs
                WHERE project_id = :pid AND user_id = :uid';
        $bind = [':pid' => $pid, ':uid' => $uid];
        if ($start !== null) {
            $sql .= ' AND `date` >= :start';
            $bind[':start'] = $start;
        }
        if ($end !== null) {
            $sql .= ' AND `date` <= :end';
            $bind[':end'] = $end;
        }
        $sql .= ' ORDER BY `date` DESC';
        $stmt = $pdo->prepare($sql);
        $stmt->execute($bind);
        $data = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $headers = ['Tanggal', 'Jenis', 'Material', 'Jumlah', 'Satuan', 'Harga', 'Pihak', 'Catatan'];
        foreach ($data as $r) {
            $rows[] = [
                (string)($r['date'] ?? ''),
                (string)($r['type'] ?? ''),
                (string)($r['name'] ?? ''),
                (float)($r['qty'] ?? 0),
                (string)($r['unit'] ?? ''),
                (float)($r['price'] ?? 0),
                (string)($r['party'] ?? '-'),
                (string)($r['note'] ?? '-'),
            ];
        }
    }

    if ($format === 'json') {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode([
            'ok' => true,
            'project' => $project['name'],
            'kind' => $params['kind'],
            'headers' => $headers,
            'rows' => $rows,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $slug = preg_replace('/[^a-z0-9]+/i', '-', strtolower((string)$project['name'])) ?: 'proyek';
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="uwang-' . $params['kind'] . '-' . $slug . '.csv"');
    $out = fopen('php://output', 'w');
    if ($out === false) {
        export_json_error(500, 'Gagal menyiapkan stream CSV.', 'SERVER_ERROR');
    }
    fwrite($out, "\xEF\xBB\xBF");
    fputcsv($out, $headers);
    foreach ($rows as $row) {
        fputcsv($out, array_map('export_csv_safe', $row));
    }
    fclose($out);
} catch (Throwable $e) {
    header('Content-Type: application/json; charset=utf-8');
    export_json_error(500, 'Gagal mengunduh data export.', 'SERVER_ERROR');
}
