# PurnaKas Backend (`podomoro-be`)

REST API backend untuk aplikasi ERP & POS **PurnaKas** (multi-tenant, ACID-compliant, serverless-ready).

---

## Tech Stack & Libraries

| Kategori         | Teknologi / Library                                                                                                      |
| :--------------- | :----------------------------------------------------------------------------------------------------------------------- |
| Runtime & Bahasa | Node.js 20+, TypeScript (`strict`)                                                                                       |
| Web Framework    | Express 5 (`express`)                                                                                                    |
| ORM & Database   | Drizzle ORM (`drizzle-orm`, `drizzle-kit`), `postgres` driver, PostgreSQL 16 / Supabase Postgres                         |
| Auth & Security  | `@supabase/supabase-js` (Owner Auth + MFA + Storage), `jsonwebtoken`, `bcryptjs`, `helmet`, `cors`, `express-rate-limit` |
| Validasi & Env   | `zod`, `dotenv`                                                                                                          |
| Dev & Testing    | `tsx`, `vitest`, `supertest`                                                                                             |
| Deployment       | Vercel Serverless (`api/index.ts` + `vercel.json`)                                                                       |

---

## Prasyarat Infrastruktur & Lingkungan Developer

Siapkan hal berikut sebelum menjalankan proyek:

1. **Node.js 20+** dan `npm`.
2. **PostgreSQL 16** lokal (untuk development) atau instance **Supabase PostgreSQL** (production: Supavisor Pooler port `6543` untuk runtime, Direct port `5432` untuk migrasi).
3. **Project Supabase** aktif untuk Auth Owner (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) dan Storage upload gambar.
4. **File `.env`** di root proyek — salin dari `.env.example` lalu isi seluruh nilainya:
   ```bash
   cp .env.example .env
   ```
   Variabel wajib: `DATABASE_URL`, `DIRECT_DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET` (min. 16 karakter), `CORS_ORIGIN`.

---

## Project Structure

```text
podomoro-be/
├── api/
│   └── index.ts                 # Entry point Vercel Serverless
├── docs/
│   └── erd.svg                  # Entity Relationship Diagram (22 tabel)
├── src/
│   ├── index.ts                 # Entry point local dev (app.listen)
│   ├── app.ts                   # Express app factory (helmet, cors, routes, errorHandler)
│   ├── config/
│   │   ├── env.ts               # Validasi environment variables via Zod
│   │   ├── db.ts                # Inisialisasi Drizzle + postgres (prepare: false)
│   │   └── supabase.ts          # Client Supabase Admin (Auth & Storage)
│   ├── db/
│   │   ├── schema/              # 22 tabel Drizzle (auth, partners, catalog, sales, inventory, index)
│   │   ├── migrations/          # Generated SQL migrations oleh drizzle-kit
│   │   └── seed.ts              # Seeder data demo PODOMORO TK (idempotent)
│   ├── middlewares/
│   │   └── errorHandler.ts      # Global error & 404 handler
│   └── utils/
│       ├── appError.ts          # Kelas AppError standar
│       └── response.ts          # Helper sendSuccess / sendError
├── drizzle.config.ts
├── tsconfig.json
├── vercel.json
└── package.json
```

---

## Entity Relationship Diagram (ERD)

![ERD PurnaKas Backend](./docs/erd.svg)

---

## How to Run / Start

1. Install dependensi:
   ```bash
   npm install
   ```
2. Pastikan PostgreSQL menyala dan `.env` sudah diisi.
3. Jalankan server development (watch mode):
   ```bash
   npm run dev
   ```
   Server berjalan di `http://localhost:4000` (default). Cek status dengan `GET /api/v1/health`.

Perintah lain yang sering dipakai:

```bash
npm run typecheck   # Cek tipe TypeScript (tsc --noEmit)
npm run build       # Kompilasi ke dist/
npm test            # Jalankan unit & integration tests (Vitest)
```

---

## How to Migrate

Migrasi dikelola oleh `drizzle-kit` menggunakan `DIRECT_DATABASE_URL` (fallback ke `DATABASE_URL`).

```bash
# Generate file SQL migrasi baru setelah mengubah src/db/schema/*
npm run db:generate

# Terapkan migrasi ke database
npm run db:migrate

# (Opsional) Buka Drizzle Studio untuk inspeksi tabel
npm run db:studio
```

---

## How to Inject Data Seeder (Optional)

Jalankan seeder untuk mengisi data demo toko **`PODOMORO TK`** (3 cabang, 5 akun demo, kategori, supplier, 2 produk awal, stok awal, dan preset diskon):

```bash
npm run db:seed
```

> Seeder bersifat **idempotent**: jika toko `PODOMORO TK` sudah ada di database, proses otomatis dilewati tanpa duplikasi.
