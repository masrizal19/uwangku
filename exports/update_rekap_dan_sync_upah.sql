-- =============================================================================
-- UWANG (Database: mkversem_uwangku-admin)
-- Skrip SQL Idempoten & Aman (TIDAK menghapus data yang sudah ada)
-- Kompatibel dengan skema uwang_projects (TANPA kolom owner_name)
-- dan skema uwang_workers:
--   id, project_id, user_id, name, role, phone, wage, is_active, created_at, updated_at
-- =============================================================================

-- 1. Pastikan proyek PEMBANGUNAN RUMAH JLN HOKY terdaftar (idempoten)
--    Ganti @target_user_id dengan user_id pemilik akun jika berbeda.
SET @target_user_id := '6740cab8-144d-4efe-a283-e61f8be7bf87';
SET @proj_hoky_jln  := '11111111-4444-4444-8888-000000000003';

INSERT IGNORE INTO `uwang_projects` (
  `id`,
  `user_id`,
  `name`,
  `budget_amount`,
  `wallet_id`,
  `start_date`,
  `end_date`,
  `status`,
  `description`
) VALUES (
  @proj_hoky_jln,
  @target_user_id,
  'PEMBANGUNAN RUMAH JLN HOKY',
  500000000.00,
  CONCAT('w_', @proj_hoky_jln),
  '2026-07-20',
  NULL,
  'active',
  'Proyek pembangunan rumah Jln Hoky'
);

-- 2. Audit 5 Kartu Ringkasan (ANTI-DOUBLE COUNTING: murni dari uwang_transactions)
--    Jangan menjumlahkan uwang_worker_pays ke Pengeluaran / Sisa Kas!
SELECT
  t.project_id,
  p.name AS project_name,
  SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END) AS dana_masuk,
  SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END) AS pengeluaran,
  SUM(
    CASE
      WHEN t.type = 'expense'
        AND LOWER(TRIM(t.category)) IN ('upah tukang', 'upah_tukang', 'pembayaran upah', 'upah', 'gaji tukang')
      THEN t.amount ELSE 0
    END
  ) AS upah_tukang,
  SUM(
    CASE
      WHEN t.type = 'expense'
        AND LOWER(TRIM(t.category)) IN ('material', 'pembelian material', 'bahan/material', 'bahan / material', 'bahan bangunan')
      THEN t.amount ELSE 0
    END
  ) AS bahan_material,
  SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END)
    - SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END) AS sisa_kas
FROM `uwang_transactions` t
LEFT JOIN `uwang_projects` p ON p.id = t.project_id
WHERE t.project_id IN (
  '11111111-4444-4444-8888-000000000001',
  @proj_hoky_jln
)
GROUP BY t.project_id, p.name;

-- 3. Query Tab Keuangan -> "Upah Tukang" (case-insensitive + trim, lintas tanggal saat "Semua")
--    Untuk filter periode: tambahkan `AND t.date BETWEEN :start_date AND :end_date` HANYA jika periode != 'all'
SELECT
  t.*
FROM `uwang_transactions` t
WHERE t.project_id = @proj_hoky_jln
  AND t.type = 'expense'
  AND LOWER(TRIM(t.category)) IN ('upah tukang', 'upah_tukang', 'pembayaran upah', 'upah', 'gaji tukang')
ORDER BY t.display_order DESC, t.date DESC, t.time DESC;

-- 4. Query Riwayat Pembayaran Upah dengan LEFT JOIN uwang_workers
--    Menjamin baris migrasi tetap tampil walau worker_id masih placeholder/kosong.
SELECT
  wp.*,
  COALESCE(NULLIF(TRIM(w.name), ''), NULLIF(TRIM(wp.note), ''), 'Tukang / Pekerja') AS worker_name,
  COALESCE(NULLIF(TRIM(w.role), ''), 'Tukang') AS worker_role
FROM `uwang_worker_pays` wp
LEFT JOIN `uwang_workers` w ON w.id = wp.worker_id
WHERE wp.project_id = @proj_hoky_jln
ORDER BY wp.date DESC, wp.time DESC;

-- 5. Ekstraksi otomatis pekerja dari pola "Pembayaran Upah untuk <Nama> (<Jabatan>)"
--    ke tabel uwang_workers (idempoten, mengikuti kolom nyata uwang_workers).
INSERT INTO `uwang_workers` (
  `id`,
  `project_id`,
  `user_id`,
  `name`,
  `role`,
  `phone`,
  `wage`,
  `is_active`
)
SELECT
  CONCAT(
    SUBSTRING(MD5(CONCAT(t.project_id, '|', LOWER(TRIM(src.parsed_name)))), 1, 8), '-',
    SUBSTRING(MD5(CONCAT(t.project_id, '|', LOWER(TRIM(src.parsed_name)))), 9, 4), '-',
    SUBSTRING(MD5(CONCAT(t.project_id, '|', LOWER(TRIM(src.parsed_name)))), 13, 4), '-',
    SUBSTRING(MD5(CONCAT(t.project_id, '|', LOWER(TRIM(src.parsed_name)))), 17, 4), '-',
    SUBSTRING(MD5(CONCAT(t.project_id, '|', LOWER(TRIM(src.parsed_name)))), 21, 12)
  ) AS id,
  t.project_id,
  t.user_id,
  LEFT(TRIM(src.parsed_name), 120) AS name,
  LEFT(COALESCE(NULLIF(TRIM(src.parsed_role), ''), 'Tukang'), 80) AS role,
  NULL AS phone,
  0.00 AS wage,
  1 AS is_active
FROM `uwang_transactions` t
JOIN (
  SELECT
    id,
    CASE
      WHEN note REGEXP 'Pembayaran[[:space:]]+Upah[[:space:]]+untuk[[:space:]]+' THEN
        TRIM(SUBSTRING_INDEX(SUBSTRING_INDEX(note, '(', 1), 'untuk ', -1))
      WHEN NULLIF(TRIM(party), '') IS NOT NULL AND TRIM(party) <> '-' THEN
        TRIM(party)
      ELSE
        LEFT(COALESCE(NULLIF(TRIM(note), ''), 'Pekerja Umum'), 120)
    END AS parsed_name,
    CASE
      WHEN note LIKE '%(%' AND note LIKE '%)%' THEN
        TRIM(SUBSTRING_INDEX(SUBSTRING_INDEX(note, '(', -1), ')', 1))
      ELSE 'Tukang'
    END AS parsed_role
  FROM `uwang_transactions`
  WHERE type = 'expense'
    AND LOWER(TRIM(category)) IN ('upah tukang', 'upah_tukang', 'pembayaran upah', 'upah', 'gaji tukang')
) src ON src.id = t.id
WHERE t.project_id IN (
  '11111111-4444-4444-8888-000000000001',
  @proj_hoky_jln
)
AND NOT EXISTS (
  SELECT 1
  FROM `uwang_workers` ew
  WHERE ew.project_id = t.project_id
    AND LOWER(TRIM(ew.name)) = LOWER(TRIM(src.parsed_name))
)
GROUP BY t.project_id, t.user_id, LOWER(TRIM(src.parsed_name)), src.parsed_name, src.parsed_role;

-- 6. Sinkronisasi riwayat upah ke uwang_worker_pays (anti-duplikat berdasarkan id deterministik)
--    Sesuaikan daftar kolom jika uwang_worker_pays memiliki kolom tambahan (mis. import_hash / note).
INSERT IGNORE INTO `uwang_worker_pays` (
  `id`,
  `project_id`,
  `worker_id`,
  `amount`,
  `method`,
  `date`,
  `time`,
  `week`
)
SELECT
  t.id AS id,
  t.project_id,
  (
    SELECT w.id
    FROM `uwang_workers` w
    WHERE w.project_id = t.project_id
      AND LOWER(TRIM(w.name)) = LOWER(TRIM(
        CASE
          WHEN t.note REGEXP 'Pembayaran[[:space:]]+Upah[[:space:]]+untuk[[:space:]]+' THEN
            TRIM(SUBSTRING_INDEX(SUBSTRING_INDEX(t.note, '(', 1), 'untuk ', -1))
          WHEN NULLIF(TRIM(t.party), '') IS NOT NULL AND TRIM(t.party) <> '-' THEN
            TRIM(t.party)
          ELSE
            LEFT(COALESCE(NULLIF(TRIM(t.note), ''), 'Pekerja Umum'), 120)
        END
      ))
    LIMIT 1
  ) AS worker_id,
  t.amount,
  COALESCE(NULLIF(TRIM(t.method), ''), 'Tunai') AS method,
  t.date,
  COALESCE(NULLIF(TRIM(t.time), ''), '00:00') AS time,
  DATE_SUB(t.date, INTERVAL WEEKDAY(t.date) DAY) AS week
FROM `uwang_transactions` t
WHERE t.project_id IN (
  '11111111-4444-4444-8888-000000000001',
  @proj_hoky_jln
)
AND t.type = 'expense'
AND LOWER(TRIM(t.category)) IN ('upah tukang', 'upah_tukang', 'pembayaran upah', 'upah', 'gaji tukang');

-- 7. Cek hasil akhir per proyek (jumlah baris vs total nominal upah)
SELECT
  p.id,
  p.name,
  (SELECT COUNT(*) FROM `uwang_workers` w WHERE w.project_id = p.id) AS total_pekerja,
  (SELECT COUNT(*) FROM `uwang_worker_pays` wp WHERE wp.project_id = p.id) AS total_riwayat_upah,
  (SELECT COALESCE(SUM(wp.amount), 0) FROM `uwang_worker_pays` wp WHERE wp.project_id = p.id) AS sum_worker_pays,
  (SELECT COALESCE(SUM(t.amount), 0) FROM `uwang_transactions` t
    WHERE t.project_id = p.id AND t.type = 'expense'
      AND LOWER(TRIM(t.category)) IN ('upah tukang', 'upah_tukang', 'pembayaran upah', 'upah', 'gaji tukang')
  ) AS sum_tx_upah
FROM `uwang_projects` p
WHERE p.id IN (
  '11111111-4444-4444-8888-000000000001',
  @proj_hoky_jln
);
