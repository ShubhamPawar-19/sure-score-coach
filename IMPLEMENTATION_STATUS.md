# Implementation Status

## Completed & Verified

- **PostgreSQL Schema (Cloud SQL + Drizzle ORM):** 15 normalized tables applied and verified in Cloud SQL; isolated in-process PostgreSQL (PGlite) schema used for Playwright E2E tests.
- **Authentication:** Google Sign-In via Firebase Auth + server-side `firebase-admin` token verification + onboarding wizard + DPDP-aware consent records (zero dependency on email/WhatsApp provider keys).
- **Deterministic Credit Intelligence Engine:** Utilization, active overdue, historical late payments, 90-day hard enquiries, account status classification, potential reporting anomaly detection, data completeness warnings, recommendation generator, and report comparison.
- **PDF Ingestion & Inline Extraction Review:** Magic-byte validation, SHA-256 duplicate prevention, bureau-aware text parsing (`unpdf`, including optional payment history/missed/DPD lines), scanned/encrypted PDF graceful fallbacks, and an inline `ExtractionReviewPanel` flagging missing and low-confidence fields. Final deterministic analysis runs only after explicit user confirmation (`POST /api/reports/:id/confirm`), preserving user corrections and payment history while never converting unknown values to zero.
- **Dispute Management & Private Attachments:** Dispute draft creation with cross-user `reportId`/`accountId` ownership verification, official CIBIL portal link, and private PDF/PNG/JPEG attachments with authenticated inline preview modal, download (`Content-Disposition: attachment`), and individual deletion (`GET`/`DELETE /api/disputes/:id/documents/:docId`).
- **Private Storage Provider Abstraction:** `PrivateStorageProvider` interface (`src/lib/storage/`) supporting local development storage (`.private_uploads/`, `0o600`, path confinement) and a private Supabase Storage REST adapter (authenticated `/storage/v1/object/` endpoints only — never public URLs). See `STORAGE.md`.
- **AI Explanation Engine:** Server-side Gemini (configurable via `GEMINI_MODEL`, defaulting to `gemini-helium`) structured JSON explanations and report-scoped Q&A with Zod validation, 12-second timeouts, rate limiting, and deterministic fallbacks.
- **Optional Notification Provider Adapters:** Non-blocking Email and WhatsApp adapters (`src/lib/notifications/`) exposed via `GET /api/config`, `GET /api/reminders`, and `POST /api/reminders/:id/send`; gracefully disabled (HTTP `503`) when unconfigured.
- **Unit & E2E Test Suites:** Vitest unit tests (`tests/unit/`, 27 tests) plus Playwright end-to-end suite (`tests/e2e/full-journey.spec.ts`) covering public pages, auth guards, onboarding, demo mode, PDF upload + review + confirmation, analysis, recommendation completion, dispute creation, attachment view/download/delete, unconfigured reminders, cross-user isolation, and account deletion.

## Environment-Dependent / Production Gaps

- **Email / WhatsApp Reminders:** In-app notifications are live. External Email/WhatsApp delivery activates only once `EMAIL_PROVIDER_API_KEY` + `EMAIL_PROVIDER_API_URL` (or `WHATSAPP_PROVIDER_API_KEY` + `WHATSAPP_PROVIDER_API_URL`) are configured.
- **Supabase Storage Activation:** Local private storage is active in development; configure `STORAGE_PROVIDER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and a private bucket (`SUPABASE_STORAGE_BUCKET`) for multi-instance production deployments.
- **OCR for Scanned PDFs:** Scanned image-only PDFs are detected cleanly and routed to the review/manual editor; an OCR provider adapter is needed for automated image text extraction.
- **Authorized Bureau Integrations:** Direct bureau pulls and automated dispute submission require commercial bureau partnerships and are not simulated.
