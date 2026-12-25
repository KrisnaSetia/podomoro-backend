# Audit & Fact-Check Log (`podomoro-be`)

Dokumen ini digunakan sebagai log pengecekan fakta (*fact-check*) setiap kali AI atau engineer menyelesaikan satu fase implementasi kode backend. Setiap entri wajib diverifikasi berdasarkan output eksekusi nyata (bukan asumsi).

---

## Checklist Audit Wajib Sebelum Merge / Selesai Fase
1. **Type-Check & Build**: `npm run typecheck` dan `npm run build` lolos 0 error.
2. **Automated Tests**: `npm test` seluruh unit & integration test lolos.
3. **Tenant Isolation Check**: Semua query DB menyertakan filter `store_id`.
4. **HPP Leak Check**: Tidak ada `cost_price`, `base_cost`, atau `internal_unit_cost` yang bocor pada response endpoint untuk role `kasir`.
5. **Auth & Revoke Check**: Endpoint terproteksi menolak token tanpa sesi (`401`), perangkat ter-revoke (`401 DEVICE_REVOKED`), dan role tidak berhak (`403 FORBIDDEN`).
6. **Secret Check**: Tidak ada credential/secret hardcoded di repo (`git grep` / scan `.env`).
7. **ACID & Idempotency Check**: Mutasi stok/transaksi berjalan dalam `db.transaction()` dan `sync-batch` aman jika dipanggil ulang dengan UUID yang sama.

---

## Log Pengecekan Fakta

| Tanggal | Fase / Scope | Klaim Perubahan | Verifikasi Nyata (Command & Hasil) | Temuan / Deviasi | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| *YYYY-MM-DD* | *Contoh: Fase 1 — Schema & Migrasi* | *22 tabel Drizzle dibuat & dimigrasi ke Postgres lokal* | *`npm run db:migrate` (exit 0), `npm run typecheck` (0 error), `GET /api/v1/health` (200)* | *Tidak ada* | `PASS` |
| 2026-12-22 | Fase 1 — Scaffold, Config, Schema & Seed | 22 tabel Drizzle (tanpa `opname`), migrasi SQL, `src/config/*`, `src/utils/*`, `src/middlewares/errorHandler.ts`, `src/app.ts`, `src/index.ts`, `api/index.ts`, dan `src/db/seed.ts` | `npm run typecheck` (exit 0), `npm run build` (exit 0), `Test-Path api/index.ts` (`True`), `Test-Path src/api` (`False`), `migration.sql` (22 `CREATE TABLE`, 0 `opname`) | Sempat ada `src/api/index.ts`, sudah dipindahkan ke root `api/index.ts` | `PASS` |
| 2026-12-23 | Fase 2 — Auth, Device Binding, RBAC, POS Lock, Structured Request Logger & Bruno Docs | 5 middleware auth/RBAC/rateLimit, `requestLogger.ts` (`X-Request-Id`, dev compact / prod JSON, skip di `test`), 4 modul (`stores`, `auth`, `devices`, `pos` locks — 17 endpoint), integration test `tests/auth.test.ts`, dan dokumentasi koleksi Bruno `api-test_purnakas/` (17 `.yml` + env vars) | `tsc --noEmit` (exit 0), `tsc` build (exit 0), `vitest run` oleh user (`tests/auth.test.ts`: 8/8 passed) | Sempat ada duplikat `express.json()` di `src/app.ts` (sudah dibersihkan); `verify-pin`, `logout`, `heartbeat`, `release` belum punya test case terpisah | `PASS` |
| 2026-12-24 | Fase 4 — Pure Domain, POS Checkout ACID, Revisi, Retur/Void, Offline Sync, Settings & Analytics | Port `src/domain/` (`unitConversion.ts`, `inventoryMath.ts`, `pricingGuard.ts`), modul `settings` (`discount-presets`, `max-custom-amount`, `admin/review-flags`), modul `pos` transaksi (`POST /pos/transactions`, `POST /pos/sync-batch`, `GET /transactions`, `POST /transactions/:id/revise`, `POST /transactions/:id/return`), modul `analytics` (`GET /analytics/summary`), unit test `tests/domain.test.ts`, dan integration test `tests/pos.test.ts` | `npm run typecheck` (exit 0), `npm run build` (exit 0), `npm test` (`4/4` test files, `27/27` tests passed: `domain` 10, `mac` 2, `auth` 8, `pos` 7) | Tidak ada | `PASS` |
| *(Tambahkan baris baru setiap selesai fase)* | | | | | |
