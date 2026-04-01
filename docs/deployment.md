# Production Deployment

LedgerFetch now ships with a containerized production stack:

- `api`: Fastify API on port `4000`
- `workers`: BullMQ worker runtime with liveness endpoint on port `4100`
- `web`: static dashboard served by nginx on port `8080`
- `edge`: optional Caddy TLS terminator for public `80/443`
- `postgres`, `redis`, `minio`: optional self-hosted backing services

## Prerequisites

1. Copy [`.env.production.example`](/C:/Users/drhoo/OneDrive/Documents/GitHub/LedgerFetch/.env.production.example) to `.env.production`.
2. Replace all placeholder secrets.
3. Set `WEB_ORIGIN` and `API_ORIGIN` to the same public production URL when you want one same-origin deployment behind the edge proxy.
4. If the Chrome extension talks directly to the API, build it with the same `API_ORIGIN` or `VITE_API_ORIGIN` so the packaged manifest includes the backend host permission.
5. If you use managed PostgreSQL, Redis, or S3, set `DATABASE_URL`, `REDIS_URL`, or `S3_ENDPOINT` in `.env.production`.
6. Configure real SMTP credentials. `mailpit` is for local development only.
7. If you want automatic HTTPS, set `PUBLIC_HOSTNAME` to a DNS name that resolves to the server and start the optional edge overlay.

If your SMTP provider requires authentication, set `SMTP_USER`, `SMTP_PASS`, and `SMTP_SECURE` in addition to `SMTP_HOST`, `SMTP_PORT`, and `SMTP_FROM`.

If you want provider failover, add `SMTP_FALLBACK_1_*`, `SMTP_FALLBACK_2_*`, and `SMTP_FALLBACK_3_*` entries. LedgerFetch will try the primary SMTP provider first, then each fallback in order if verify or send fails.

## Deploy

1. Build the production images:
   `npm run docker:prod:build`
2. Apply database migrations:
   `npm run docker:prod:migrate`
3. Start the stack:
   `npm run docker:prod:up`
4. Tail logs during first boot:
   `npm run docker:prod:logs`

Use the `npm run docker:prod:*` scripts for operational restarts as well. They always pass `--env-file .env.production`, which avoids Compose falling back to development defaults for critical values such as `DATABASE_URL` or `S3_ENDPOINT`.

The production compose file lives at [docker-compose.prod.yml](/C:/Users/drhoo/OneDrive/Documents/GitHub/LedgerFetch/infra/docker-compose.prod.yml).
The optional HTTPS overlay lives at [docker-compose.edge.yml](/C:/Users/drhoo/OneDrive/Documents/GitHub/LedgerFetch/infra/docker-compose.edge.yml) and uses [Caddyfile](/C:/Users/drhoo/OneDrive/Documents/GitHub/LedgerFetch/infra/caddy/Caddyfile).
The nginx web service now serves `robots.txt` and `sitemap.xml` dynamically from the incoming host, so custom-domain cutovers do not require a rebuild just to fix SEO metadata.

To run the public HTTPS edge:

1. Point `PUBLIC_HOSTNAME` at the server.
2. Keep `WEB_BIND_ADDRESS=127.0.0.1` so only the edge service is public.
3. Start the overlay:
   `npm run docker:prod:public:up`

For quick AWS bring-up without Route 53, `sslip.io` is acceptable:

- Example public host: `ledgerfetch.203.0.113.10.sslip.io`
- `WEB_ORIGIN=https://ledgerfetch.203.0.113.10.sslip.io`
- `API_ORIGIN=https://ledgerfetch.203.0.113.10.sslip.io`
- `PUBLIC_HOSTNAME=ledgerfetch.203.0.113.10.sslip.io`

For local verification, the example file uses alternate published ports so the production stack can run beside the development stack:

- API: `14000`
- Web: `18080`
- PostgreSQL: `15432`
- Redis: `16379`
- MinIO: `19000` / `19001`

The example bind addresses keep internal services on loopback by default:

- API: `127.0.0.1`
- PostgreSQL: `127.0.0.1`
- Redis: `127.0.0.1`
- MinIO: `127.0.0.1`
- Web: `127.0.0.1`

## Health Endpoints

- API liveness: `GET /health`
- API readiness: `GET /ready`
- Worker liveness: `GET /health` on `WORKER_HEALTH_PORT`
- Web liveness: `GET /health`
- Public same-origin readiness: `GET /ready` on `WEB_ORIGIN`

## Notes

- Run database changes with `prisma migrate deploy`, not `prisma migrate dev`.
- The `migrate` service is a one-shot operational task that runs under `docker compose up --exit-code-from migrate`.
- The production services also read [`.env.production`](/C:/Users/drhoo/OneDrive/Documents/GitHub/LedgerFetch/.env.production) via service-level `env_file`, so ad hoc `docker compose` restarts keep the same runtime secrets even if the caller forgets to pass extra environment flags.
- If you use managed PostgreSQL, Redis, or S3, remove or disable the corresponding self-hosted services from the compose file.
- Public production startups now reject obvious placeholder secrets such as `replace-*` JWT or encryption keys and `smtp.example.com`.
