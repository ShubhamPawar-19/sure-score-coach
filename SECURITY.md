# Security & Privacy Overview

- **Authentication:** Every private API route verifies Firebase ID tokens server-side via `firebase-admin` (`src/middleware/auth.ts`).
- **Authorization:** Every database read/update/delete scopes queries explicitly to the authenticated user's internal `userId`.
- **Parameterized Queries:** All PostgreSQL operations use Drizzle ORM parameterized builders with sanitized error responses.
- **Private File Storage:** Uploaded credit report PDFs and dispute proof attachments are validated by MIME type, size limit, and `%PDF-` magic bytes, then saved inside `.private_uploads/` with `path.resolve` + trailing `path.sep` confinement and `0o600` file permissions. Never served through public URLs.
- **Secrets Isolation:** `GEMINI_API_KEY` and `SQL_*` credentials remain strictly server-side in `process.env`.
- **Prompt Injection Defense:** Extracted document strings and user questions are control-character stripped and passed inside strict JSON context envelopes; AI output is validated with Zod before saving or displaying.
- **DPDP-Aware Controls:** No PAN, Aadhaar, OTPs, or bank passwords are collected. Users can view/grant/withdraw processing and AI explanation consents and permanently delete all stored records and uploaded files in Settings.
- **Limitations:** Formal legal/regulatory compliance review and external KMS encryption at rest are recommended prior to commercial launch.
