# Sure Score Coach

**Understand your credit. Take control. Improve with confidence.**

Sure Score Coach is an Indian fintech MVP that helps borrowers understand credit reports, identify issues affecting credit health, follow affordability-first action plans, prepare official disputes, set reminders, and track verified progress over time.

## Technology Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons
- **Backend:** Express (`server.ts`), TypeScript (`tsx`), Zod validation, Multer private uploads
- **Database:** Supabase PostgreSQL (Session Pooler via `DATABASE_URL`) with Drizzle ORM (`src/db/schema.ts`, reviewed migrations in `drizzle/`)
- **Authentication:** Firebase Authentication (Google Sign-In) with server-side `firebase-admin` ID token verification
- **PDF Extraction:** Bureau-aware adapter via `unpdf` with magic-byte validation and scanned/encrypted fallbacks
- **AI Explanations:** Server-side Gemini (`@google/genai`, Interactions API `gemini-helium`) with strict Zod JSON validation and deterministic fallbacks
- **Testing:** Vitest unit test suite for financial calculations and rules

## Quick Start

```bash
npm install
npm test
npm run lint
npm run build
npm run dev
```

The development server runs on `http://0.0.0.0:3000`.

## Environment Configuration

See `.env.example`, `WINDOWS_SETUP.md`, and `DEPLOYMENT.md` for all required and optional variables:

- **Database (Supabase PostgreSQL, preferred):** `DATABASE_URL` (Session Pooler port `5432`), optional `DATABASE_SSL`, `DATABASE_CA_CERT`, `DATABASE_POOL_MAX`. Discrete `SQL_HOST`, `SQL_PORT`, `SQL_SSL`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` remain supported for backward compatibility.
- **Private Storage:** `STORAGE_PROVIDER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET=sure-score-private` (or `local` for offline development).
- **AI Explanations (Optional):** `GEMINI_API_KEY`, `GEMINI_MODEL` (defaults to `gemini-helium`). Falls back cleanly to deterministic educational explanations when unavailable.
- **Upload Limit (Optional):** `MAX_UPLOAD_BYTES` (default `10485760` / 10 MB).
- **External Channels (Optional, not required for MVP):** `EMAIL_PROVIDER_API_KEY`, `WHATSAPP_PROVIDER_API_KEY`.

## Key Modules

- `src/lib/credit/` — Deterministic analysis engine (utilization, payment history, overdue, enquiries, account status, potential errors, data completeness, recommendations, comparison, demo data).
- `src/lib/credit/parsers/extract.ts` — Bureau-aware PDF text extraction adapter (CIBIL, Experian, CRIF, Equifax).
- `src/lib/ai/explain.ts` — Server-side Gemini structured JSON explanation service with prompt-injection defenses and fallback.
- `src/db/` — Drizzle schema (`schema.ts`), connection pool (`index.ts`), and ownership-scoped service layer (`service.ts`).
- `server.ts` — Express API server + Vite dev middleware / production static serving.
- `tests/unit/credit-engine.test.ts` — Independent unit tests for financial math and credit rules.

## Demo Mode

Sign in and choose **Explore a sample demo report** to load the fictional Indian borrower **Rahul Sharma** (`CIBIL 642`, combined revolving limit `₹1,50,000`, revolving balance `₹92,000`, utilization `61.33%`, personal loan excluded, 1 historical late payment with `₹0` active overdue, 3 recent enquiries, and 1 account flagged for closure status verification). All dashboard metrics are calculated dynamically from the persisted database records.
