# LedgerFetch Architecture

LedgerFetch ships as a single repository with four runtime surfaces:

- `extension/`: Manifest V3 Chrome extension with popup, side panel, options page, background worker, and supported-portal content capture.
- `web/`: SaaS dashboard for magic-link auth, review queue, vault search, export triggers, connector controls, and workspace administration.
- `api/`: Fastify service for tenancy, auth, uploads, connector management, document metadata, export job creation, and accounting OAuth.
- `workers/`: BullMQ consumers for extraction, duplicate detection, export packaging, and accounting sync execution.

## Core flow

1. A user signs in with a magic link from the web app or extension popup.
2. The extension captures a vendor PDF or HTML fallback and uploads the source document to the API.
3. The API stores the binary in S3-compatible storage, creates the `document` and `document_file` records, and enqueues processing.
4. Workers extract metadata, score confidence, detect duplicates, and move the document to `NEEDS_REVIEW` or `READY_TO_SYNC`.
5. The dashboard or extension side panel surfaces the queue for human review.
6. Export jobs package CSV plus source files into a ZIP.
7. Sync jobs create accounting-side bills in QuickBooks or Xero when connections are configured.

## Storage and queues

- PostgreSQL is the source of truth for tenants, memberships, documents, sync jobs, export jobs, and audit events.
- Redis backs the three queues: document processing, export packaging, and accounting sync.
- S3 or MinIO stores source files and generated export ZIP archives.

## Security posture

- Portal credentials are not stored.
- Magic links are single-use and time-bounded.
- Accounting access and refresh tokens are encrypted at rest with AES-GCM before being written to the database.
- Every destructive or operationally significant action is intended to emit an audit event into `audit_event`.

