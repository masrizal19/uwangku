-- Migrasi tabel alokasi Dana Masuk -> Pos Operasional / Upah Tukang
-- Aman dijalankan berulang kali (idempotent) pada MySQL/MariaDB mkversem_uwangku-admin

CREATE TABLE IF NOT EXISTS `uwang_wallet_allocations` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `project_id` CHAR(36) NOT NULL,
  `target_bucket` ENUM('operational', 'wage') NOT NULL,
  `amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `date` DATE NOT NULL,
  `note` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_wallet_alloc_proj` (`project_id`, `user_id`, `date`),
  KEY `idx_wallet_alloc_bucket` (`project_id`, `target_bucket`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
