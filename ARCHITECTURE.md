# Architecture & API Overview

## High-Level Architecture

- **Client SPA (`src/`):** React 19 + TypeScript + Tailwind CSS v4 with clean History API routing across public (`/`, `/credit-health-check`, `/about`, `/privacy`, `/terms`) and authenticated (`/dashboard`, `/credit-health`, `/reports`, `/action-plan`, `/disputes`, `/progress`, `/reminders`, `/settings`) views.
- **Server (`server.ts`):** Express server running on port 3000 with Vite middlewares in development and static `dist/` serving in production.
- **Data Layer (`src/db/`):** Cloud SQL PostgreSQL via `pg.Pool` (object config using discrete `SQL_*` env vars) and 15 normalized Drizzle ORM tables.
- **Domain Engine (`src/lib/credit/`):** Pure TypeScript deterministic analysis, normalization, comparison, demo data, and PDF parsing adapters.
- **AI Layer (`src/lib/ai/explain.ts`):** Server-side Gemini Interactions API (`gemini-helium`) producing Zod-validated JSON explanations with deterministic fallback.

## Key API Routes

- `POST /api/credit-health-check` — Public preliminary assessment (unauthenticated, rate-limited).
- `POST /api/events` — Minimal anonymous funnel milestone tracking.
- `GET /api/me`, `POST /api/onboarding`, `PATCH /api/profile`, `POST /api/consents`, `POST /api/account/delete`
- `POST /api/demo/activate`, `POST /api/demo/clear`
- `GET /api/dashboard`
- `GET /api/reports`, `GET /api/reports/:id`, `POST /api/reports/upload`, `POST /api/reports/manual`, `POST /api/reports/:id/confirm`, `POST /api/reports/:id/analyze`, `DELETE /api/reports/:id`, `GET /api/reports/compare`
- `GET /api/findings`, `POST /api/ai/explain/:findingId`, `POST /api/ai/ask`
- `GET /api/recommendations`, `PATCH /api/recommendations/:id`
- `GET /api/disputes`, `POST /api/disputes`, `PATCH /api/disputes/:id`, `POST /api/disputes/:id/documents`
- `GET /api/progress`
- `GET /api/reminders`, `POST /api/reminders`, `PATCH /api/reminders/:id`, `DELETE /api/reminders/:id`
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `POST /api/notifications/read-all`
