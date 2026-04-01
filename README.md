# LedgerFetch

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
