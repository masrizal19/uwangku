<?php
declare(strict_types=1);

/**
 * POST /api/export/allocate.php
 * Mengalokasikan Dana Masuk ke pos Operasional atau Upah Tukang.
 * Payload JSON: { project_id, target_bucket: 'operational'|'wage', amount, date, note }
 */

require_once __DIR__ . '/auth_guard.php';
export_apply_cors(true);
export_verify_mutation_origin();

if (strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET')) !== 'POST') {
    export_json_error(405, 'Metode tidak diizinkan. Gunakan POST.', 'METHOD_NOT_ALLOWED');
}

$rawBody = file_get_contents('php://input');
$body = json_decode($rawBody ?: '{}', true);
if (!is_array($body)) {
    export_json_error(400, 'Format body JSON tidak valid.', 'INVALID_JSON');
}

$projectId = trim((string)($body['project_id'] ?? ''));
$targetBucket = strtolower(trim((string)($body['target_bucket'] ?? '')));
$amount = (float)($body['amount'] ?? 0);
$date = trim((string)($body['date'] ?? date('Y-m-d')));
$note = trim((string)($body['note'] ?? ''));

if ($projectId === '') {
    export_json_error(400, 'project_id wajib diisi.', 'MISSING_PROJECT_ID');
}
if (!in_array($targetBucket, ['operational', 'wage'], true)) {
    export_json_error(400, 'target_bucket harus operational atau wage.', 'INVALID_BUCKET');
}
if (!is_finite($amount) || $amount <= 0) {
    export_json_error(400, 'Nominal alokasi harus lebih dari 0.', 'INVALID_AMOUNT');
}
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
    $date = date('Y-m-d');
}
if (mb_strlen($note) > 1000) {
    $note = mb_substr($note, 0, 1000);
}

try {
    $pdo = export_get_pdo();
    $user = export_require_user($pdo, true);
    $uid = (string)$user['id'];
    $project = export_assert_project_owner($pdo, $projectId, $uid, true);
    $pid = (string)$project['id'];

    export_ensure_allocations_table($pdo);

    $pdo->beginTransaction();
    try {
        // Kunci baris proyek untuk mencegah race condition alokasi ganda bersamaan
        $lockStmt = $pdo->prepare('SELECT id FROM uwang_projects WHERE id = :pid AND user_id = :uid FOR UPDATE');
        $lockStmt->execute([':pid' => $pid, ':uid' => $uid]);

        $before = export_compute_wallet_summary($pdo, $uid, $pid, false, false);
        if ($before['unallocated_income'] + 0.01 < $amount) {
            $pdo->rollBack();
            export_json_error(
                400,
                'Dana masuk belum dialokasikan tidak mencukupi (tersisa ' . export_rp(max(0, $before['unallocated_income'])) . ').',
                'INSUFFICIENT_UNALLOCATED_INCOME'
            );
        }

        $allocId = export_uuid_v4();
        $ins = $pdo->prepare(
            'INSERT INTO uwang_wallet_allocations (id, user_id, project_id, target_bucket, amount, `date`, note)
             VALUES (:id, :uid, :pid, :bucket, :amount, :date, :note)'
        );
        $ins->execute([
            ':id' => $allocId,
            ':uid' => $uid,
            ':pid' => $pid,
            ':bucket' => $targetBucket,
            ':amount' => round($amount, 2),
            ':date' => $date,
            ':note' => $note !== '' ? $note : null,
        ]);

        $pdo->commit();
    } catch (Throwable $txErr) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $txErr;
    }

    $after = export_compute_wallet_summary($pdo, $uid, $pid, true);
    $bucketLabel = $targetBucket === 'wage' ? 'Upah Tukang' : 'Operasional';

    echo json_encode(
        array_merge(
            [
                'ok' => true,
                'id' => $allocId,
                'message' => 'Alokasi ' . export_rp($amount) . ' ke pos ' . $bucketLabel . ' berhasil disimpan.',
            ],
            $after,
            ['summary' => $after]
        ),
        JSON_UNESCAPED_UNICODE
    );
} catch (Throwable $e) {
    error_log('uwang allocate error: ' . $e->getMessage());
    export_json_error(500, 'Gagal menyimpan alokasi dana proyek.', 'SERVER_ERROR');
}
