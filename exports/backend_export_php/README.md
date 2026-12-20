# Upload Backend Export PHP ke cPanel

Unggah seluruh file `.php` di folder ini ke:

```text
api-uwangku.mkverse.my.id/api/export/
```

Daftar file:
1. `auth_guard.php` — validasi CORS allowlist, Bearer Token / session PHP terikat akun, dan verifikasi kepemilikan proyek (`403 Forbidden` bila bukan milik user).
2. `session.php` — endpoint `POST` penukaran Bearer Token menjadi cookie session PHP (`HttpOnly; Secure; SameSite=None; Partitioned`).
3. `setting.php` — `GET` pengaturan cetak milik akun & proyek aktif.
4. `save.php` — `POST` simpan pengaturan cetak.
5. `scale.php` — `POST` simpan skala cetak (%).
6. `download.php` — `GET` unduh CSV/JSON (`mutasi`, `upah`, `barang`) sesuai filter periode & pekerja.
7. `index-export.php` — halaman cetak penuh standalone tanpa `<iframe>`.
8. `wallet_summary.php` — `GET` ringkasan saldo terpisah (`operational` & `wage`) tanpa double-counting.
9. `allocate.php` — `POST` alokasi Dana Masuk ke pos Operasional atau Upah Tukang (dengan validasi sisa dana belum dialokasikan dan row locking).
10. `wallet_allocations_migration.sql` — migrasi SQL idempotent untuk tabel `uwang_wallet_allocations`.

Catatan konfigurasi:
- Jalankan `wallet_allocations_migration.sql` sekali pada database `mkversem_uwangku-admin` (atau biarkan `export_ensure_allocations_table()` membuatnya otomatis saat pertama diakses).
- Pastikan `config.php` / `db.php` di folder induk `/api/` mengekspos `$pdo` (atau helper `get_pdo()` / `db()`).
- Jika tabel sesi Anda menggunakan nama selain `uwang_sessions` / `uwang_api_tokens`, tambahkan fungsi `uwang_auth_from_token(PDO $pdo, string $token): ?array` pada `config.php` atau sesuaikan query di `export_lookup_user_by_token()` pada `auth_guard.php`.
- Semua query menggunakan PDO Prepared Statements, terfilter ketat per `user_id` & `project_id`, dan bebas dari kolom `owner_name`.
