<?php
declare(strict_types=1);

/**
 * POST /api/export/session.php
 * Menukar Authorization: Bearer <TOKEN> aktif menjadi cookie session PHP
 * agar navigasi penuh ke index-export.php terikat aman ke akun yang sedang login.
 */

require_once __DIR__ . '/auth_guard.php';
export_apply_cors(true);
export_verify_mutation_origin();

if (strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET')) !== 'POST') {
    export_json_error(405, 'Gunakan metode POST.', 'METHOD_NOT_ALLOWED');
}

try {
    $pdo = export_get_pdo();
    $bearer = export_extract_bearer_token();
    if ($bearer === '') {
        export_json_error(401, 'Header Authorization: Bearer <TOKEN> wajib dikirim.', 'MISSING_TOKEN');
    }

    $user = export_lookup_user_by_token($pdo, $bearer);
    if (!$user || empty($user['id'])) {
        export_json_error(401, 'Token tidak valid atau sudah kedaluwarsa.', 'INVALID_TOKEN');
    }

    export_start_session();
    session_regenerate_id(true);
    $_SESSION['uwang_export_user_id'] = (string)$user['id'];
    $_SESSION['uwang_export_bound_at'] = time();

    echo json_encode([
        'ok' => true,
        'message' => 'Sesi export berhasil diikat ke akun aktif.',
        'user' => [
            'id' => (string)$user['id'],
            'display_name' => (string)($user['display_name'] ?? $user['username'] ?? ''),
            'email' => (string)($user['email'] ?? ''),
            'role_title' => (string)($user['role_title'] ?? 'Pengawas lapangan'),
        ],
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    error_log('[uwang-export/session] ' . $e->getMessage());
    export_json_error(500, 'Gagal mengikat sesi export.', 'SERVER_ERROR');
}
