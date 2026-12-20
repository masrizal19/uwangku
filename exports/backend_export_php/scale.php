<?php
declare(strict_types=1);

/**
 * POST /api/export/scale.php
 * Menyimpan skala cetak (%) export milik akun & proyek yang terverifikasi.
 */

require_once __DIR__ . '/auth_guard.php';
export_apply_cors(true);
export_verify_mutation_origin();

if (strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET')) !== 'POST') {
    export_json_error(405, 'Gunakan metode POST.', 'METHOD_NOT_ALLOWED');
}

try {
    $pdo = export_get_pdo();
    $user = export_require_user($pdo, true);

    $raw = file_get_contents('php://input');
    $body = json_decode($raw ?: '{}', true);
    if (!is_array($body)) {
        export_json_error(400, 'Payload JSON tidak valid.', 'BAD_REQUEST');
    }

    $projectId = trim((string)($body['project_id'] ?? ''));
    $project = export_assert_project_owner($pdo, $projectId, (string)$user['id'], true);
    $scale = max(60, min(130, (int)($body['scale'] ?? 100)));

    export_ensure_settings_table($pdo);

    $stmt = $pdo->prepare(
        'INSERT INTO uwang_export_settings (user_id, project_id, scale)
         VALUES (:uid, :pid, :scale)
         ON DUPLICATE KEY UPDATE scale = VALUES(scale)'
    );
    $stmt->execute([
        ':uid' => (string)$user['id'],
        ':pid' => (string)$project['id'],
        ':scale' => $scale,
    ]);

    echo json_encode([
        'ok' => true,
        'scale' => $scale,
        'message' => 'Skala cetak diperbarui.',
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    export_json_error(500, 'Gagal menyimpan skala cetak.', 'SERVER_ERROR');
}
