# Operations Runbook

## Local environment

1. Copy `.env.example` to `.env`.
2. Start infrastructure with `npm run dev:infra`.
3. Generate the Prisma client with `npm run db:generate`.
4. Apply the initial schema with `DATABASE_URL=... npm run prisma:migrate --workspace @ledgerfetch/database -- --name init`.
5. Run the API, worker, web app, and extension in separate terminals.

## Production deployment

1. Copy `.env.production.example` to `.env.production`.
2. Build images with `npm run docker:prod:build`.
3. Apply migrations with `npm run docker:prod:migrate`.
4. Start services with `npm run docker:prod:up`.
4. Confirm readiness:
   - API: `GET /ready`
   - Worker: `GET /health` on `WORKER_HEALTH_PORT`
   - Web: `GET /health`
5. Tail logs with `npm run docker:prod:logs`.

## Connector breakage

- Disable the affected connector in the workspace or globally by updating the connector catalog.
- Confirm the broken DOM pattern with a fixture before changing selectors.
- Redeploy the extension after selector fixes because connector logic is bundled locally to remain MV3-compliant.

## Accounting sync failures

- Inspect the `sync_job` row and worker logs for `SYNC_FAILED`, `NO_CONNECTION`, or upstream OAuth errors.
- Refresh or reconnect the affected provider if the stored token has expired or been revoked.
- Requeue only after the document fields and provider connection are both valid.

## Data deletion

- Delete the document rows and associated `document_file` storage keys.
- Purge export ZIP archives derived from the same workspace if the request scope requires them.
- Record completion in `audit_event`.

## Backups

- Back up PostgreSQL before applying schema changes.
- Version and replicate the S3 or MinIO bucket because source documents and export ZIPs are user-facing records.
- Snapshot Redis only for queue durability, not as the system of record.
