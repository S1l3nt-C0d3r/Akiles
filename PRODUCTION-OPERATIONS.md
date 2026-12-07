# Akiles production operations

## Production environment variables (Render backend)

| Variable | Required | Value |
|---|---:|---|
| `NODE_ENV` | Yes | `production` |
| `DATA_DIR` | Yes | `/var/data` (persistent disk mount) |
| `JWT_SECRET` | Yes | Unique random secret, minimum 32 characters; do not reuse Kyron's JWT secret |
| `CORS_ORIGIN` | Yes | Exact frontend origin(s), comma-separated; no wildcard |
| `KYRON_API_URL` | Yes for coach sync | Public Kyron API origin only, e.g. `https://<kyron-service>.onrender.com` |
| `AKILES_INTEGRATION_KEY` | Yes for coach sync | Same high-entropy shared integration key configured on Kyron |
| `PORT` | No | Supplied by Render; local default is 4100 |

The application now refuses to start in production if the JWT secret, persistent data directory, or CORS allowlist is missing. It does not use a known fallback JWT secret.

## Data migration checklist

1. Stop writes to the existing Akiles instance during the final copy window.
2. On the machine that currently owns the authoritative SQLite database, run `cd backend && npm run backup -- ../backups/akiles-before-render.sqlite`.
3. Keep the original database and backup in a secure location. Do not send the database through chat or commit it to Git.
4. Create the Render service and attach its persistent disk at `/var/data`.
5. Restore the backed-up SQLite database to `/var/data/akiles.sqlite` using the Render service's authorized shell/file transfer workflow. Preserve the database file; do not create a new empty database over it.
6. Start the service and verify `/api/health`, login with an existing account, profile data, workout history and coach integration.
7. Only after verification, resume writes and retain the pre-migration backup until a later backup cycle succeeds.

If the old free Render instance has already restarted or redeployed, its ephemeral database may already have been lost. Check for a valid local/exported copy before treating the Render filesystem as recoverable.

## Deployment sequence

1. Deploy the Kyron production backend first and confirm its persistent disk and health endpoint.
2. Deploy Akiles backend with `KYRON_API_URL` set to that public Kyron URL and the matching `AKILES_INTEGRATION_KEY`.
3. Deploy Akiles frontend to Vercel with `VITE_API_URL=https://<akiles-service>.onrender.com/api`.
4. Set `CORS_ORIGIN` to the exact Vercel production domain (add the preview domain only if deliberately required).
5. Sign in and validate profile, manual workout logging, coach discovery, invitations, relationship, assigned sessions, coach notes and workout completion sync.

## GitHub Actions

Add repository secrets:

- `AKILES_RENDER_DEPLOY_HOOK`
- `AKILES_VERCEL_DEPLOY_HOOK`

Create a GitHub environment named `production` and enable required reviewers if desired. CI runs on pushes/PRs. Deployment is manual (`Actions → Deploy Akiles`) and gated by the latest successful CI run on the selected branch. Configure Vercel's project root directory as `frontend/` and its build command as `npm run build`.

## Security and scaling notes

- CORS is allowlist-based; do not set `*` in production.
- Authentication endpoints and write endpoints have basic per-process rate limits. They are suitable for the current single-instance service; use a shared rate-limit store before horizontal scaling.
- JWTs remain 14 days to preserve current client behavior. Changing token lifetime requires a coordinated product decision.
- SQLite is intentionally single-instance. Do not add multiple API instances against one SQLite disk. Render disk-backed services trade zero-downtime deploys for durable local storage.
- The API sets security headers, bounds JSON request size, validates production secrets and closes/checkpoints SQLite on graceful shutdown.
- No external paid email, video storage, analytics or error-monitoring service is introduced in this phase.
