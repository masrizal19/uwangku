<?php
declare(strict_types=1);

/**
 * POST /api/export/save.php
 * Menyimpan pengaturan cetak export milik akun & proyek yang terverifikasi.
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
    $paper = in_array((string)($body['paper'] ?? 'A4'), ['A4', 'F4', 'Letter'], true)
        ? (string)$body['paper']
        : 'A4';
    $orientation = ((string)($body['orientation'] ?? 'portrait')) === 'landscape'
        ? 'landscape'
        : 'portrait';
    $showLogo = array_key_exists('show_logo', $body) ? ($body['show_logo'] ? 1 : 0) : 1;
    $showSig = array_key_exists('show_signature', $body) ? ($body['show_signature'] ? 1 : 0) : 1;
    $title = mb_substr(trim((string)($body['title'] ?? '')), 0, 160);

    export_ensure_settings_table($pdo);

    $stmt = $pdo->prepare(
        'INSERT INTO uwang_export_settings
            (user_id, project_id, scale, paper, orientation, show_logo, show_signature, title)
         VALUES
            (:uid, :pid, :scale, :paper, :orientation, :show_logo, :show_sig, :title)
         ON DUPLICATE KEY UPDATE
            scale = VALUES(scale),
            paper = VALUES(paper),
            orientation = VALUES(orientation),
            show_logo = VALUES(show_logo),
            show_signature = VALUES(show_signature),
            title = VALUES(title)'
    );
    $stmt->execute([
        ':uid' => (string)$user['id'],
        ':pid' => (string)$project['id'],
        ':scale' => $scale,
        ':paper' => $paper,
        ':orientation' => $orientation,
        ':show_logo' => $showLogo,
        ':show_sig' => $showSig,
        ':title' => $title !== '' ? $title : null,
    ]);

    echo json_encode([
        'ok' => true,
        'message' => 'Pengaturan cetak berhasil disimpan.',
        'setting' => [
            'scale' => $scale,
            'paper' => $paper,
            'orientation' => $orientation,
            'show_logo' => (bool)$showLogo,
            'show_signature' => (bool)$showSig,
            'title' => $title,
        ],
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    export_json_error(500, 'Gagal menyimpan pengaturan export.', 'SERVER_ERROR');
}
