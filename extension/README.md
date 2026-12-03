# LedgerFetch Chrome Extension

Manifest V3 extension for capturing invoice files from supported billing portals and
routing them into LedgerFetch review workflows.

## Migration Status

The LedgerFetch extension companion services now run on Hetzner through the migrated LedgerFetch stack.

- Public API/web origin: `https://ledgerfetch.promptshieldapp.co.uk`
- API health check: `https://ledgerfetch.promptshieldapp.co.uk/api/ready`
- Compose project on Hetzner: `ledgerfetch`
- Runtime dependencies: local Postgres, Redis, and MinIO volumes on Hetzner
- AWS status: the old EC2 instance was imaged and terminated; the old S3 bucket was moved to MinIO and deleted

Extension builds should target the Hetzner URL above for production.

## Local development

```bash
npm run dev --workspace extension
```

Build the production extension:

```bash
npm run build --workspace extension
```

## Chrome Web Store preparation

Build the extension ZIP and generate store assets:

```bash
npm run store:extension:prepare
```

Outputs:

- `output/chrome-web-store/ledgerfetch-extension-v0.1.1.zip`
- `output/chrome-web-store/small-promo-440x280.png`
- `output/chrome-web-store/marquee-1400x560.png`
- `output/chrome-web-store/screenshot-*.png`

## Supported portals

- LedgerFetch Demo Portal
- OpenAI Billing
- Stripe Billing
- AWS Billing
- Google Ads
- Adobe

The extension stores only its local LedgerFetch session and connector preferences in
`chrome.storage.local`. It does not store supplier portal passwords.

[Buy me a coffee](https://buymeacoffee.com/dhooksterm)

Donate with crypto — Solana (SOL): `G7UcLGoFL8fMuJk1D2eHBCtX8sLYedLZygg4kmK9Kwuw`
