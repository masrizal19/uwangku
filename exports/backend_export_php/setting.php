<?php
declare(strict_types=1);

/**
 * GET /api/export/setting.php?project_id=<ID>
 * Mengambil pengaturan cetak export milik akun & proyek yang terverifikasi.
 */

require_once __DIR__ . '/auth_guard.php';
export_apply_cors(true);

try {
    $pdo = export_get_pdo();
    $user = export_require_user($pdo, true);
    $projectId = trim((string)($_GET['project_id'] ?? ''));
    $project = export_assert_project_owner($pdo, $projectId, (string)$user['id'], true);

    export_ensure_settings_table($pdo);

    $stmt = $pdo->prepare(
        'SELECT scale, paper, orientation, show_logo, show_signature, title, updated_at
         FROM uwang_export_settings
         WHERE user_id = :uid AND project_id = :pid
         LIMIT 1'
    );
    $stmt->execute([
        ':uid' => (string)$user['id'],
        ':pid' => (string)$project['id'],
    ]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);

    echo json_encode([
        'ok' => true,
        'project_id' => (string)$project['id'],
        'setting' => [
            'scale' => $row ? max(60, min(130, (int)$row['scale'])) : 100,
            'paper' => $row && in_array($row['paper'], ['A4', 'F4', 'Letter'], true) ? $row['paper'] : 'A4',
            'orientation' => $row && $row['orientation'] === 'landscape' ? 'landscape' : 'portrait',
            'show_logo' => $row ? (bool)$row['show_logo'] : true,
            'show_signature' => $row ? (bool)$row['show_signature'] : true,
            'title' => $row ? (string)($row['title'] ?? '') : '',
        ],
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    export_json_error(500, 'Gagal memuat pengaturan export.', 'SERVER_ERROR');
}
