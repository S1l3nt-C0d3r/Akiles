# Akiles Athlete — Production Foundation

This package contains the Akiles Athlete frontend and API, prepared for a persistent single-instance Render backend and a Vercel-hosted frontend.

## Project layout

- `backend/` — Express + TypeScript API, SQLite persistence, JWT auth, Kyron integration client.
- `frontend/` — React + Vite athlete application.
- `render.yaml` — Render backend service and persistent disk blueprint.
- `.github/workflows/ci.yml` — backend compile/API smoke checks and frontend production build.
- `.github/workflows/deploy.yml` — manual, CI-gated deployment via Render/Vercel deploy hooks.

## Local development

1. Install backend dependencies: `cd backend && npm ci`.
2. Copy `.env.example` to `.env`, set a local-only `JWT_SECRET`, and use `DATA_DIR=./data`.
3. Start API: `npm run dev` (port 4100 by default).
4. In another terminal: `cd frontend && npm ci`.
5. Copy `frontend/.env.example` to `frontend/.env.local`; set `VITE_API_URL=http://localhost:4100/api`.
6. Start frontend: `npm run dev` (Vite default port 5173).

## Production deployment

See `PRODUCTION-OPERATIONS.md` and `RENDER-DEPLOYMENT.md`. The production backend requires a paid Render web service with a persistent disk. The Vercel frontend can remain on its free static hosting tier.

## Important data handling

The source archive contained a local SQLite database and a `.env` file. Neither is included in this release. This is intentional: databases and credentials must never be committed or packaged with application source. If the original `.env` contained credentials that were ever used outside local development, rotate those values.

Before moving any existing Akiles account data, back up the original database from the machine where it currently lives. Use `cd backend && npm run backup -- ../backups/akiles-pre-migration.sqlite`. Do not overwrite or delete the original database until the restored production copy has been checked.

## Integration contract

Kyron remains the source of truth for coach profiles, invitations, relationships, assigned workouts and coach notes. Akiles calls Kyron through the existing `/api/integrations/*` API using:

- `KYRON_API_URL`: Kyron API origin only, without `/api`.
- `AKILES_INTEGRATION_KEY`: exact shared secret configured on both backends.

Do not use `localhost` for `KYRON_API_URL` on Render. It must be the public deployed Kyron API origin. Existing route paths and response semantics are retained.

## Validation

Run `npm ci && npm run build` in both `backend/` and `frontend/`. The API smoke suite is run from the repository root with `node --test tests/backend-smoke.mjs` after the backend build. GitHub Actions is configured but has not been executed from this workspace; a green run is required before production deployment.

## Career Passport (Phase 1)

Athletes can open **Career Passport** in the sidebar to manage their professional identity, career goal, pathway interests, qualifications, competitions, achievements, experience and milestones. New records are `self_reported`. Sharing is private by default and requires a named recipient, selected scopes, a 1–90 day expiry and a revocable one-time bearer token. Medical/injury details are deliberately excluded. See the ecosystem release's `PHASE1-CAREER-PASSPORT.md` for the API contract and Areté integration plan.
