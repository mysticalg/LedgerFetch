# Fixtures

LedgerFetch production has been migrated to Hetzner at `https://ledgerfetch.promptshieldapp.co.uk`. These fixtures remain local development/test assets only; production document storage now uses the local MinIO service in the Hetzner `ledgerfetch` compose project.

Use this directory for anonymized supplier HTML, PDFs, and image receipts that reproduce connector or extraction behavior.

Recommended structure:

- `fixtures/html/<connector>/<scenario>.html`
- `fixtures/pdf/<vendor>/<scenario>.pdf`
- `fixtures/images/<vendor>/<scenario>.png`

Keep personally identifiable information and card fragments out of committed fixtures.

[Buy me a coffee](https://buymeacoffee.com/dhooksterm)

Donate with crypto — Solana (SOL): `G7UcLGoFL8fMuJk1D2eHBCtX8sLYedLZygg4kmK9Kwuw`
