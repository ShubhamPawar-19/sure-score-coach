# Sure Score Coach — Deployment Guide (Supabase + Google Cloud Run)

Sure Score Coach is a full-stack TypeScript application running **Express** (`dist-server/server.mjs`, compiled from `server.ts`) and serving the built **React + Vite** SPA (`dist/`), backed by **Supabase PostgreSQL** (via Drizzle ORM + `node-postgres` over the **Session Pooler**), **Firebase Authentication** (Google Sign-In), **private Supabase Storage**, and optional **server-side Gemini explanations**.

> **Release scope:** For the initial controlled public demo on Cloud Run, keep `DEMO_ONLY_MODE=true` so visitors can explore the fictional **Rahul Sharma** workspace while real credit-report uploads, manual real-data entries, and dispute attachments are blocked server-side with HTTP `403`.
>
> **Cloud SQL safeguard:** The existing Cloud SQL database is **not** modified or deleted by this migration. Deployments targeting Supabase must point `DATABASE_URL` at your **separate, newly created Supabase project**.

---

## 1. Required Environment Variables

Configure non-secret settings as environment variables and secrets via **Google Cloud Secret Manager**.

| Variable | Required | Value / Notes |
| --- | --- | --- |
| `NODE_ENV` | **Yes** | `production` (also set during build in `Dockerfile`) |
| `PORT` | Auto | Injected by Cloud Run (`8080`); server binds to `0.0.0.0:${PORT}` |
| `APP_URL` | **Yes** | Canonical public HTTPS Cloud Run URL (or custom domain) |
| `DEMO_ONLY_MODE` | **Yes (demo)** | `true` — blocks `POST /api/reports/upload`, `POST /api/reports/manual`, and `POST /api/disputes/:id/documents` with HTTP `403` |
| `DATABASE_URL` | **Yes (Secret)** | Supabase **Session Pooler** URI (`postgresql://postgres.<REF>:<URL_ENCODED_PW>@aws-0-<REGION>.pooler.supabase.com:5432/postgres`). **Use port `5432`, not Transaction Pooler port `6543`.** |
| `DATABASE_SSL` | Optional | Defaults to `true` for Supabase and remote hosts |
| `DATABASE_CA_CERT` | Optional | Optional PEM root CA certificate (supports `\n` escapes) for certificate pinning |
| `DATABASE_SSL_REJECT_UNAUTHORIZED` | Optional | Defaults to `true` (keep enabled in production) |
| `DATABASE_POOL_MAX` | Optional | Default `10` (clamped `1..25`); size to stay well below Supabase Session Pooler client limits across Cloud Run `max-instances` |
| `STORAGE_PROVIDER` | **Yes** | `supabase` (in `NODE_ENV=production`, missing credentials or non-HTTPS URLs **fail closed** at startup with no local fallback) |
| `SUPABASE_URL` | **Yes** | `https://<PROJECT_REF>.supabase.co` (server-side only, HTTPS required in production) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes (Secret)** | Supabase `service_role` key stored in Secret Manager (never expose to browser or prefix with `VITE_`) |
| `SUPABASE_STORAGE_BUCKET` | **Yes** | Private bucket name: `sure-score-private` (**Public bucket = OFF**) |
| `GEMINI_API_KEY` | Optional (Secret) | Strictly server-side. Falls back to deterministic plain-language explanations when omitted |
| `GEMINI_MODEL` | Optional | Model identifier only (default: `gemini-helium`) |
| `MAX_UPLOAD_BYTES` | Optional | Default `10485760` (10 MB) |
| `EMAIL_PROVIDER_API_KEY` | Optional (Secret) | Leave unset to disable email delivery gracefully |
| `EMAIL_PROVIDER_API_URL` | Optional | Endpoint URL when email delivery is enabled |
| `EMAIL_FROM_ADDRESS` | Optional | Default: `reminders@surescorecoach.in` |
| `WHATSAPP_PROVIDER_API_KEY` | Optional (Secret) | Leave unset to disable WhatsApp delivery gracefully |
| `WHATSAPP_PROVIDER_API_URL` | Optional | Endpoint URL when WhatsApp delivery is enabled |

**Backward compatibility:** Discrete `SQL_HOST`, `SQL_PORT`, `SQL_SSL`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME` remain supported only when `DATABASE_URL` is unset (e.g., local PostgreSQL or legacy Cloud SQL environments).

**Never set in production:** `E2E_TEST_AUTH_SECRET`, `USE_PGLITE`, `PGLITE_DATA_DIR`, or `LOCAL_STORAGE_DIR`.

---

## 2. Supabase Project & Schema Migration Setup

1. Create a new Supabase project in a region near your users (e.g., Mumbai `ap-south-1`).
2. Under **Storage**, create a private bucket named **`sure-score-private`** with **Public bucket = OFF** and no anonymous/public read policies.
3. Under **Connect → Session pooler**, copy the PostgreSQL URI on **port `5432`**. URL-encode special characters in your DB password.
4. Review and apply the checked-in Drizzle SQL migrations against the **new empty Supabase database** (**never** run against Cloud SQL):
   - `drizzle/0000_initial_schema.sql` — 15 tables, foreign keys, and 16 indexes.
   - `drizzle/0001_supabase_rls_lockdown.sql` — enables RLS on all 15 `public` tables with zero client-facing policies (blocks exposure via Supabase's auto-generated Data API while Express + Drizzle runs server-side).
   ```bash
   # From a trusted admin machine with DATABASE_URL set to the NEW Supabase Session Pooler URI:
   npm run db:check
   npm run db:migrate
   ```
   *(Alternatively, review and run both SQL files manually in Supabase Dashboard → SQL Editor.)*

---

## 3. Secret Manager Configuration (Cloud Run)

Create secrets in Google Cloud Secret Manager and grant the Cloud Run runtime service account `roles/secretmanager.secretAccessor`:

```bash
export PROJECT_ID="<your-gcp-project-id>"
export REGION="asia-southeast1"
export RUN_SA="<cloud-run-service-account-email>"

printf '%s' "<supabase-session-pooler-database-url>" | gcloud secrets create sure-score-database-url --data-file=-
printf '%s' "<supabase-service-role-key>" | gcloud secrets create sure-score-supabase-service-role-key --data-file=-
# Optional:
printf '%s' "<gemini-api-key>" | gcloud secrets create sure-score-gemini-api-key --data-file=-

for SECRET in sure-score-database-url sure-score-supabase-service-role-key sure-score-gemini-api-key; do
  gcloud secrets add-iam-policy-binding "$SECRET" \
    --member="serviceAccount:${RUN_SA}" \
    --role="roles/secretmanager.secretAccessor" \
    --project="$PROJECT_ID"
done
```

---

## 4. Firebase Authorized Domains

Client authentication remains **Firebase Google Sign-In** (`authDomain: climbing-moment-tf6jr.firebaseapp.com`).

1. Open **Firebase Console** → Project `climbing-moment-tf6jr` → **Authentication** → **Settings** → **Authorized domains**.
2. Add your Cloud Run hostname (without `https://`) and any custom domain.
3. Keep `localhost` enabled for local Windows development.

---

## 5. Build and Deploy to Google Cloud Run

The multi-stage `Dockerfile` and `.dockerignore`:
- Stage 1 (`oven/bun:1-slim`) installs from `bun.lock` and runs `bun run build:client && bun run build:server`.
- Stage 2 installs production-only dependencies (`bun install --frozen-lockfile --production`).
- Stage 3 (`node:22-slim`) runs `node dist-server/server.mjs` as the non-root `node` user with no `.env`, no `.private_uploads`, and no `tests`.
- Express configures `app.set('trust proxy', 1)` so rate limiting uses the real client IP on Cloud Run.

Note: Set `DATABASE_POOL_MAX` conservatively (e.g., `5`) when `max-instances` is `3` (`3 × 5 = 15` max connections) so you stay safely within your Supabase Session Pooler limit.

```bash
export PROJECT_ID="<your-gcp-project-id>"
export REGION="asia-southeast1"
export SERVICE="sure-score-coach"
export IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/sure-score/${SERVICE}:supabase-v1"

gcloud builds submit --tag "$IMAGE" --project="$PROJECT_ID"

gcloud run deploy "$SERVICE" \
  --image="$IMAGE" \
  --region="$REGION" \
  --project="$PROJECT_ID" \
  --platform=managed \
  --allow-unauthenticated \
  --port=8080 \
  --min-instances=0 \
  --max-instances=3 \
  --set-env-vars="NODE_ENV=production,DEMO_ONLY_MODE=true,DATABASE_SSL=true,DATABASE_SSL_REJECT_UNAUTHORIZED=true,DATABASE_POOL_MAX=5,STORAGE_PROVIDER=supabase,SUPABASE_URL=https://<PROJECT_REF>.supabase.co,SUPABASE_STORAGE_BUCKET=sure-score-private,APP_URL=https://<your-cloud-run-url>" \
  --set-secrets="DATABASE_URL=sure-score-database-url:latest,SUPABASE_SERVICE_ROLE_KEY=sure-score-supabase-service-role-key:latest,GEMINI_API_KEY=sure-score-gemini-api-key:latest"
```

*(Note: `--add-cloudsql-instances` is no longer needed when connecting to Supabase PostgreSQL.)*

---

## 6. Post-Deployment Verification & Health Checks

Replace `<SERVICE_URL>` with your deployed HTTPS URL:

```bash
# 1. Health check (expect HTTP 200 {"ok":true})
curl -i "<SERVICE_URL>/api/health"

# 2. Safe runtime config (expect demoOnlyMode: true, storage.provider: "supabase", zero secret values)
curl -s "<SERVICE_URL>/api/config" | jq

# 3. Protected routes require auth (expect HTTP 401)
curl -i "<SERVICE_URL>/api/dashboard"
curl -i -X POST "<SERVICE_URL>/api/reports/upload"
curl -i -X POST "<SERVICE_URL>/api/reports/manual"
curl -i -X POST "<SERVICE_URL>/api/disputes/1/documents"

# 4. Dotfiles and private paths return 404
curl -i "<SERVICE_URL>/.env"
curl -i "<SERVICE_URL>/.private_uploads/test.pdf"
```

Signed-in checks:
1. Sign in with Google and load the fictional **Rahul Sharma** demo workspace.
2. Verify Credit Health, Action Plan, Progress, Reminders, and Disputes work against Supabase PostgreSQL.
3. With `DEMO_ONLY_MODE=true`, confirm upload/manual/document endpoints return HTTP `403` with `code: "DEMO_ONLY_MODE"`.

---

## 7. Rollback Instructions

Cloud Run retains previous immutable revisions automatically:

```bash
gcloud run revisions list --service="sure-score-coach" --region="asia-southeast1" --project="<your-gcp-project-id>"
gcloud run services update-traffic "sure-score-coach" --to-revisions="<PREVIOUS_REVISION_NAME>=100" --region="asia-southeast1" --project="<your-gcp-project-id>"
```
