# LedgerFetch

## Migration Status

LedgerFetch has been migrated from the former AWS EC2 deployment to the Hetzner VPS `id-recordings-prod`.

- Live URL: `https://ledgerfetch.promptshieldapp.co.uk`
- Health check: `https://ledgerfetch.promptshieldapp.co.uk/api/ready`
- Hetzner app root: `/opt/aws-migrated-apps/ledgerfetch`
- Compose project: `ledgerfetch`
- Public proxy: host Nginx on the Hetzner VPS
- Local runtime data: Postgres, Redis, and MinIO Docker volumes on Hetzner
- Old AWS runtime: EC2 instance imaged as `ami-0c54ac49cd9b13828` and terminated
- Old AWS S3 bucket: copied into local MinIO and deleted

The source under this directory is a migration copy used to build the Hetzner images. Production restarts should use the compose file under `/opt/aws-migrated-apps/compose/docker-compose.ledgerfetch.yml` on the VPS unless a rebuild is needed.

LedgerFetch is a SaaS-backed invoice and receipt capture platform with:

- a Manifest V3 Chrome extension for contextual capture
- a web dashboard for review, search, exports, and administration
- a queue-backed API and worker pipeline for extraction, deduplication, and accounting sync

The repository is organized to mirror the supplied product specification:

- `extension/`: Chrome extension UI, service worker, and content scripts
- `web/`: SaaS dashboard
- `api/`: Fastify API, auth, storage, and integration endpoints
- `workers/`: background processing and sync workers
- `packages/`: shared types and Prisma database package
- `infra/`: local development and deployment scaffolding
- `fixtures/`: connector fixtures and anonymized sample documents
- `docs/`: runbooks, release notes, and policy artifacts

## Quick start

1. Copy `.env.example` to `.env`.
2. Run `npm install`.
3. Start infra with `npm run dev:infra`.
4. Generate Prisma client with `npm run db:generate`.
5. Run migrations with `npm run db:migrate`.
6. Start the API, worker, web app, and extension builds in separate terminals.

For QuickBooks, Xero, and connector setup, see `docs/integration-setup.md`.

## Production

The repository now includes a production-oriented container stack:

1. Copy `.env.production.example` to `.env.production`.
2. Build images with `npm run docker:prod:build`.
3. Apply migrations with `npm run docker:prod:migrate`.
4. Start services with `npm run docker:prod:up`.

See `docs/deployment.md` for the full production runbook, required environment variables, and health endpoints.

[Buy me a coffee](https://buymeacoffee.com/dhooksterm)

Donate with crypto — Solana (SOL): `G7UcLGoFL8fMuJk1D2eHBCtX8sLYedLZygg4kmK9Kwuw`
