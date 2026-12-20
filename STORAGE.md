# Private Storage Configuration

Sure Score Coach abstracts all credit report PDFs and dispute supporting attachments behind `PrivateStorageProvider` (`src/lib/storage/`). **Public URLs are never generated or exposed** for credit reports or dispute evidence.

## Providers

### 1. Local Private Storage (Development Default)
- **Active when:** `STORAGE_PROVIDER=local` (or when Supabase credentials are not configured).
- **Location:** `.private_uploads/` (configurable via `LOCAL_STORAGE_DIR`), strictly outside public web directories and excluded from Git via `.gitignore`.
- **Protections:** UUID filenames, `0o600` file permissions, regex file ID validation, and `path.resolve` + trailing `path.sep` directory confinement.
- **Production Warning:** Do **not** rely on local storage in production deployments. Container filesystems (Cloud Run, Docker, PaaS) are ephemeral—uploaded PDFs and dispute attachments will be lost on restart, scale-down, or redeploy, and are not shared across multiple instances. When `NODE_ENV=production` and local storage is active, the server logs a startup warning and exposes a warning notice in Settings.

### 2. Private Supabase Storage (Optional for Development, Recommended for Production)
- **Active when:** `STORAGE_PROVIDER=supabase` with `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set (or automatically selected when both credentials are present and `STORAGE_PROVIDER` is not forced to `local`). In `NODE_ENV=production`, missing credentials or non-HTTPS `SUPABASE_URL` values **fail closed at startup** (never fall back to local disk).
- **Endpoint pattern:** Always uses authenticated REST endpoints (`/storage/v1/object/<bucket>/<namespace>/<fileId>`) with server-side `service_role` authorization. Never calls `/storage/v1/object/public/...`.
- **Bucket setup requirements:**
  1. Create a Supabase Storage bucket named `sure-score-private` (or your custom `SUPABASE_STORAGE_BUCKET`).
  2. Set the bucket to **Private** (`public = false`). Do **not** attach any anonymous or public read RLS policies.
  3. Set server-side secrets in your hosting environment:
     - `STORAGE_PROVIDER=supabase`
     - `SUPABASE_URL=https://<project-ref>.supabase.co`
     - `SUPABASE_SERVICE_ROLE_KEY=<server-only-service-role-key>`
     - `SUPABASE_STORAGE_BUCKET=sure-score-private`
  4. Never expose `SUPABASE_SERVICE_ROLE_KEY` in client bundles or prefix it with `VITE_`.

## Download & Preview Flow
All file views and downloads stream through authenticated Express endpoints (`GET /api/disputes/:id/documents/:docId`), which verify the signed-in user owns the parent dispute before fetching bytes from the active storage provider and respond with:
- `Cache-Control: private, no-store`
- `X-Content-Type-Options: nosniff`
- `Content-Disposition: inline` (preview modal) or `attachment` (`?download=1`)
