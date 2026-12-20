# Sure Score Coach — Local Windows Development Setup Guide (Supabase)

Sure Score Coach runs locally on **Windows 10/11** using **Node.js 22**, **Firebase Authentication** (Google Sign-In), **Supabase PostgreSQL** (via Drizzle ORM + `pg` over the Session Pooler), and **private Supabase Storage** (or local `.private_uploads` for offline testing). No Docker or Google Cloud Run is required for local development.

> **Important:** Do **not** modify, overwrite, or run migrations against the existing Cloud SQL database. Point your local `.env` at your **new, separate Supabase project**.

---

## 1. Prerequisites

- **Node.js 22 LTS** (matches the production `Dockerfile`)
- **Bun 1.4+** *(recommended)* — repository commits **`bun.lock`** for exact lockfile fidelity (`npm install` also works)
- **Git for Windows**
- A newly created **Supabase project** (PostgreSQL 15/16/17)

---

## 2. Extract / Clone & Install Dependencies (PowerShell)

Exclude `.env`, `.private_uploads/`, `node_modules/`, `dist/`, `dist-server/`, and `test-results/` when transferring the project.

```powershell
cd C:\path\to\sure-score-coach

# Recommended (exact bun.lock versions):
bun install --frozen-lockfile

# Alternative (generates a local package-lock.json):
npm install
```

---

## 3. Supabase Project Setup (Manual Dashboard Steps)

1. **Create a new Supabase project** in the Supabase Dashboard (choose a region close to India, e.g., Mumbai `ap-south-1`, and set a strong database password stored in your password manager).
2. **Copy the Session Pooler connection string** (**important: port `5432`, NOT Transaction Pooler port `6543`**):
   - Dashboard → **Connect** → **Session pooler**
   - Format:
     ```text
     postgresql://postgres.<PROJECT_REF>:<URL_ENCODED_PASSWORD>@aws-0-<REGION>.pooler.supabase.com:5432/postgres
     ```
   - URL-encode special characters in the password (e.g., `@` → `%40`, `#` → `%23`, `/` → `%2F`, `?` → `%3F`).
3. **Create the private storage bucket**:
   - Dashboard → **Storage** → **New bucket**
   - Name: **`sure-score-private`**
   - **Public bucket:** **OFF** (`public = false`)
   - Do **not** add any anonymous or public `SELECT` policies.
4. **Copy server-side API credentials** (Dashboard → **Project Settings** → **API**):
   - **Project URL** → `SUPABASE_URL` (must start with `https://`)
   - **`service_role` secret key** → `SUPABASE_SERVICE_ROLE_KEY` (**strictly server-side** — never prefix with `VITE_` and never paste into frontend code)
5. *(Recommended extra safeguard)* Download Supabase's root CA certificate if you want explicit CA pinning via `DATABASE_CA_CERT` (Dashboard → **Project Settings** → **Database** → **SSL Configuration**). TLS verification (`rejectUnauthorized: true`) is enabled automatically for Supabase hosts.
6. Confirm **`localhost`** is listed under **Firebase Console** → Project `climbing-moment-tf6jr` → **Authentication** → **Settings** → **Authorized domains** so Google Sign-In works at `http://localhost:3000`.

---

## 4. Configure Local Environment Variables

Create `.env` from `.env.example` (**never commit `.env`**):

```powershell
Copy-Item .env.example .env
```

Fill in the server-side values in `.env`:

| Variable | Local Dev Value | Notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | Default during `npm run dev` |
| `PORT` | `3000` | Server listens on `http://localhost:3000` |
| `APP_URL` | `http://localhost:3000` | Local browser origin |
| `DEMO_ONLY_MODE` | `false` *(or `true`)* | Set `true` to verify HTTP `403` lock on real uploads |
| `DATABASE_URL` | `postgresql://postgres.<REF>:<PW>@aws-0-<REGION>.pooler.supabase.com:5432/postgres` | Supabase **Session Pooler** URI (port `5432`). Never commit or share. |
| `DATABASE_SSL` | *(leave blank or `true`)* | Auto-enabled (`true`) for Supabase and remote hosts; set `false` only for localhost Postgres |
| `DATABASE_CA_CERT` | *(optional)* | Optional PEM root CA certificate (supports `\n` escapes) |
| `DATABASE_SSL_REJECT_UNAUTHORIZED` | `true` | Keep `true` for verified TLS |
| `DATABASE_POOL_MAX` | `10` | Safe pool limit (clamped `1..25`) |
| `STORAGE_PROVIDER` | `supabase` *(or `local`)* | Use `supabase` for Supabase Private Storage; `local` only for offline dev |
| `SUPABASE_URL` | `https://<PROJECT_REF>.supabase.co` | Required when `STORAGE_PROVIDER=supabase` |
| `SUPABASE_SERVICE_ROLE_KEY` | `<your-service-role-key>` | **Server-side secret only** |
| `SUPABASE_STORAGE_BUCKET` | `sure-score-private` | Must remain private (`public = false`) |
| `LOCAL_STORAGE_DIR` | `.private_uploads` | Used only when `STORAGE_PROVIDER=local` |
| `GEMINI_API_KEY` | *(optional)* | Leave blank for deterministic fallback explanations |
| `GEMINI_MODEL` | `gemini-helium` | Model identifier only |
| `MAX_UPLOAD_BYTES` | `10485760` | Optional (default 10 MB) |
| `EMAIL_PROVIDER_API_KEY` | *(leave blank)* | Gracefully disabled |
| `WHATSAPP_PROVIDER_API_KEY` | *(leave blank)* | Gracefully disabled |

> **Backward compatibility:** Discrete `SQL_HOST`, `SQL_PORT`, `SQL_SSL`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME` variables are still supported **only when `DATABASE_URL` is unset** (for local PostgreSQL). Do **not** point them at the existing Cloud SQL database during this migration.

---

## 5. Apply the Reviewed Database Migrations to Your New Empty Supabase Project

This project uses explicit, reviewed Drizzle SQL migrations under `drizzle/` (no blind `drizzle-kit push`):

1. **`drizzle/0000_initial_schema.sql`** — Creates all 15 application tables, foreign keys (`ON DELETE CASCADE` / `SET NULL`), and 16 indexes.
2. **`drizzle/0001_supabase_rls_lockdown.sql`** — Enables Row Level Security on all 15 `public` tables with zero `anon`/`authenticated` policies so Supabase's auto-generated Data API cannot expose server-managed data.

Choose **one** way to apply them to the **new empty Supabase project**:

### Option A — Drizzle CLI (recommended)
With `DATABASE_URL` set in your local `.env`:
```powershell
npm run db:check    # Verify migration journal & snapshot consistency (offline)
npm run db:migrate  # Applies 0000_initial_schema.sql and 0001_supabase_rls_lockdown.sql
```

### Option B — Supabase SQL Editor (manual review & run)
1. Open Supabase Dashboard → **SQL Editor** → **New query**.
2. Paste the contents of `drizzle/0000_initial_schema.sql` (without modifying table/constraint names) and click **Run**.
3. Run a second query with `drizzle/0001_supabase_rls_lockdown.sql` and click **Run**.

*(If using Option B and you later want `drizzle-kit migrate` to know these ran, record them or apply via Option A on a fresh empty project instead.)*

---

## 6. Run the App, Tests & Production Build (PowerShell)

```powershell
# Start local development server (Express API + Vite middleware on http://localhost:3000)
npm run dev

# TypeScript check
npm run lint

# Verify Drizzle migrations offline
npm run db:check

# Production build (client dist/ + compiled server dist-server/server.mjs)
npm run build

# Unit & compiled-server hardening tests (uses isolated in-memory PGlite — never touches Supabase or Cloud SQL)
npm test

# Install Chromium once (first time only), then run E2E tests (isolated PGlite DB + temp storage)
npx playwright install chromium
npm run test:e2e

# Run compiled production bundle locally against Supabase (fails closed if storage/DB config is missing)
$env:NODE_ENV="production"
npm start

# Clean build artifacts
npm run clean
```

> **Note:** `npm test` includes compiled-server integration tests (`dist-server/server.mjs`), so run **`npm run build`** before `npm test` on a fresh checkout.
