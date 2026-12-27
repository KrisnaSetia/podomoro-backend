# PurnaKas Backend (`podomoro-be`)

REST API backend for **PurnaKas**, a multi-tenant, ACID-compliant, serverless-ready ERP & POS platform built with Node.js, TypeScript, Express 5, and Drizzle ORM.

---

## Project Overview

`podomoro-be` powers core business operations across multiple stores and branches with strict tenant isolation, role-based access control (`owner`, `admin`, `kasir`), device binding, and atomic database transactions for all stock and sales mutations.

### Core Modules

- **Auth & Devices** (`auth`, `devices`) — Supabase Auth for owner onboarding, PIN-based account login, device binding (`owner_personal` & `branch_pos`), and device revocation.
- **Store & Access Management** (`stores`, `users`, `settings`) — Multi-branch store configuration, staff management, and store settings.
- **Catalog & Partners** (`catalog`, `partners`) — Categories, products with multi-unit conversions, customers, suppliers, and supplier companies.
- **Inventory** (`inventory`) — Branch-level stocks, stock movements, and inter-branch stock transfers.
- **Point of Sale & Analytics** (`pos`, `analytics`) — Branch POS locks, checkout transactions, and business analytics.
- **Media Uploads** (`uploads`) — File upload handling via `multer` and Supabase Storage.

---

## Tech Stack

| Category | Technology / Library |
| :--- | :--- |
| Runtime & Language | Node.js 22.x, TypeScript (`strict`) |
| Web Framework | Express 5 (`express`) |
| ORM & Database | Drizzle ORM (`drizzle-orm`, `drizzle-kit`), `postgres` driver, PostgreSQL 16 / Supabase Postgres |
| Auth & Security | `@supabase/supabase-js`, `jsonwebtoken`, `bcryptjs`, `helmet`, `cors`, `express-rate-limit` |
| Validation & Uploads | `zod`, `dotenv`, `multer` |
| Dev & Testing | `tsx`, `vitest`, `supertest` |
| Deployment | Vercel Express (`src/app.ts` + `vercel.json`) |

---

## Prerequisites

Before running the project locally, make sure you have:

1. **Node.js 22.x** and **npm**.
2. **PostgreSQL Database**:
   - **Local Development**: PostgreSQL 16 running locally (default port `5432`). Both `DATABASE_URL` and `DIRECT_DATABASE_URL` can point to the same local database.
   - **Production / Supabase PostgreSQL**:
     - `DATABASE_URL` — Supavisor Transaction Pooler connection (port `6543`) for serverless API runtime.
     - `DIRECT_DATABASE_URL` — Direct connection or IPv4 session pooler on port `5432` for running Drizzle migrations.
3. **Supabase Project** — Active project with Auth and Storage enabled to obtain `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.

---

## Environment Variables

Copy `.env.example` to `.env` in the project root and configure the required values:

```bash
cp .env.example .env
```

All environment variables are validated at startup via Zod (`src/config/env.ts`):

| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `NODE_ENV` | No | `development` | Runtime environment (`development`, `test`, `production`) |
| `PORT` | No | `4000` | Local HTTP server port |
| `DATABASE_URL` | Yes | — | PostgreSQL runtime connection string (local `5432` or Supabase pooler `6543`) |
| `DIRECT_DATABASE_URL` | No | Falls back to `DATABASE_URL` | Direct PostgreSQL connection string for `drizzle-kit` migrations (direct or session pooler on `5432`) |
| `SUPABASE_URL` | Yes | — | Supabase project URL |
| `SUPABASE_ANON_KEY` | Yes | — | Supabase public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | — | Supabase service role key (server-side only) |
| `JWT_SECRET` | Yes | — | App JWT signing secret (minimum 32 characters in production, 16 in development) |
| `CORS_ORIGIN` | No | Localhost in development, none in production | Exact frontend origins separated by commas or semicolons |
| `SUPABASE_STORAGE_BUCKET` | No | `purnakas-assets` | Supabase Storage bucket name for uploaded assets |

> **Security note:** Never commit `.env` or hardcode any credentials in the codebase.

---

## Deploy the API on Vercel

1. Import the backend repository at its root. Select **Express** and deploy the `ilung` branch for this release. Verify the commit on the deployment page before promoting a preview or assigning the production domain. Keep project overrides off. [Vercel's Express builder](https://vercel.com/docs/frameworks/backend/express) runs `npm run build` and loads the default export of `dist/src/app.js`. The function runs in Dublin (`dub1`) near the current Supabase project.
2. Configure [Vercel environment variables](https://vercel.com/docs/environment-variables) for the target environment. Use separate secrets and a separate database for untrusted previews. Leave Vercel system variables enabled. The API treats `VERCEL=1` as production. Omit `PORT`, `DIRECT_DATABASE_URL` and local certificate paths.
3. Set `DATABASE_URL` using the [Supabase transaction pooler](https://supabase.com/docs/guides/database/connecting-to-postgres) connection string from **Connect**. Use the pooler username including the project reference, a URL-encoded password, port `6543`, and `?sslmode=verify-full&search_path=purnakas` for the existing private schema. The app verifies TLS using the bundled public Supabase Root 2021 CA and disables prepared statements. For a new database, provision the schema and run migrations separately with the matching search path and an appropriate CA on the migration host. Never seed demo data or run integration tests against a live store.
4. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY` (publishable key), `SUPABASE_SERVICE_ROLE_KEY` (server secret) and `SUPABASE_STORAGE_BUCKET`. Use a random app-specific `JWT_SECRET` of at least 32 characters. [Rotate exposed keys](https://supabase.com/docs/guides/security/rotate-leaked-api-keys) and reset any exposed database password before going live. Keep privileged credentials out of the frontend, Git, and build logs.
5. Set `CORS_ORIGIN` to the exact HTTPS frontend origin, for example `https://pos.example.com`. Add localhost only when needed for a local client. Wildcards and URL paths are rejected. If omitted, cross-origin browser requests with an Origin header receive 403. Configure the frontend's `VITE_API_BASE_URL` with the API origin without `/api/v1`. Redeploy the relevant project after changing variables.
6. Verify `GET /api/v1/health` returns 200 and `data.db` equals `connected`. This checks access to the stores table without reading any rows. Confirm `GET /api/v1/branches` returns 401 without a token, then check login and image upload from the permitted UI. API rate limits apply per function instance. Use a shared rate limiter or platform rules when a global limit is required.

---

## Getting Started

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   Fill in your PostgreSQL connection strings, Supabase credentials, and `JWT_SECRET`.

3. **Run database migrations**
   ```bash
   npm run db:migrate
   ```

4. **(Optional) Seed demo data**
   ```bash
   npm run db:seed
   ```

5. **Start the development server**
   ```bash
   npm run dev
   ```
   The server runs on `http://localhost:4000` by default (watch mode via `tsx`).

6. **Verify the server is healthy**
   ```bash
   curl http://localhost:4000/api/v1/health
   ```
   A healthy response returns `{ "ok": true, "data": { "status": "ok", "db": "connected", ... } }`.

---

## Database Migrations & Seeding

### Migrations

Database schema migrations are managed with `drizzle-kit` using `DIRECT_DATABASE_URL` (falling back to `DATABASE_URL`):

```bash
# Generate new SQL migration files after modifying src/db/schema/*
npm run db:generate

# Apply pending migrations to the database
npm run db:migrate

# (Optional) Open Drizzle Studio to inspect tables
npm run db:studio
```

### Database Seeding (Optional)

You can optionally populate demo data for **`PODOMORO TK`** (3 branches, 5 demo accounts, categories, suppliers, initial products, stocks, and discount presets):

```bash
npm run db:seed
```

> The seeder is **idempotent** — if `PODOMORO TK` already exists in the database, seeding is skipped automatically without duplicating records.

---

## Available Scripts

| Script | Command | Description |
| :--- | :--- | :--- |
| `npm run dev` | `tsx watch src/index.ts` | Start local development server with auto-reload |
| `npm run build` | `tsc` | Compile TypeScript to `dist/` |
| `npm run typecheck` | `tsc --noEmit` | Run static type checking without emitting files |
| `npm run db:generate` | `drizzle-kit generate` | Generate SQL migration files from Drizzle schema |
| `npm run db:migrate` | `drizzle-kit migrate` | Run pending database migrations |
| `npm run db:studio` | `drizzle-kit studio` | Launch Drizzle Studio database browser |
| `npm run db:seed` | `tsx src/db/seed.ts` | (Optional) Seed idempotent demo data (`PODOMORO TK`) |
| `npm test` | `vitest run` | Run unit and integration tests once |
| `npm run test:watch` | `vitest` | Run tests in watch mode |

---

## Project Structure

```text
podomoro-be/
├── docs/
│   └── erd.svg                  # Entity Relationship Diagram
├── src/
│   ├── index.ts                 # Local development entry point (app.listen)
│   ├── app.ts                   # Express factory and default export for Vercel
│   ├── config/
│   │   ├── env.ts               # Zod environment validation
│   │   ├── db.ts                # Drizzle + postgres client initialization
│   │   └── supabase.ts          # Supabase Admin client (Auth & Storage)
│   ├── db/
│   │   ├── schema/              # Drizzle table schemas per domain
│   │   ├── migrations/          # Generated SQL migrations
│   │   └── seed.ts              # Optional idempotent demo seeder
│   ├── domain/                  # Pure business logic (inventoryMath, pricingGuard, unitConversion)
│   ├── middlewares/             # Auth, RBAC, rate limiting, request logging, error handling
│   ├── modules/                 # Feature modules (auth, devices, stores, users, catalog, inventory, pos, partners, settings, analytics, uploads)
│   └── utils/                   # Shared helpers (AppError, response formatters)
├── tests/                       # Unit & integration tests (Vitest + Supertest)
├── drizzle.config.ts
├── tsconfig.json
├── vercel.json
└── package.json
```

---

## Entity Relationship Diagram (ERD)

![ERD PurnaKas Backend](./docs/erd.svg)
