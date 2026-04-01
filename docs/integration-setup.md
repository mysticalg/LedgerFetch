# Third-Party Setup

This guide matches the current LedgerFetch codebase as of March 30, 2026.

## 1. Local app URLs

Run the stack with these local origins:

- Web dashboard: `http://localhost:5173`
- API: `http://localhost:4000`
- QuickBooks callback: `http://localhost:4000/v1/integrations/quickbooks/callback`
- Xero callback: `http://localhost:4000/v1/integrations/xero/callback`

These values must match your local `.env`.

## 2. Required environment variables

Populate these values in `.env`:

```env
QUICKBOOKS_CLIENT_ID=
QUICKBOOKS_CLIENT_SECRET=
QUICKBOOKS_REDIRECT_URI=http://localhost:4000/v1/integrations/quickbooks/callback
QUICKBOOKS_API_BASE_URL=https://sandbox-quickbooks.api.intuit.com
XERO_CLIENT_ID=
XERO_CLIENT_SECRET=
XERO_REDIRECT_URI=http://localhost:4000/v1/integrations/xero/callback
XERO_SCOPES=openid profile email offline_access accounting.invoices accounting.contacts accounting.attachments
```

## 3. QuickBooks Online

### What to create

1. Create an Intuit developer account.
2. Create a QuickBooks Online app in the Intuit developer portal.
3. Enable the accounting scope.
4. Copy the Development client ID and client secret for sandbox testing.
5. Register the sandbox redirect URI:
   `http://localhost:4000/v1/integrations/quickbooks/callback`

### Notes that matter for this codebase

- LedgerFetch requests the `com.intuit.quickbooks.accounting` scope.
- The current callback handler expects `realmId` and stores one QuickBooks company per connected tenant.
- Set `QUICKBOOKS_API_BASE_URL=https://sandbox-quickbooks.api.intuit.com` for local sandbox testing with Intuit development keys.
- Use `https://quickbooks.api.intuit.com` only for production QuickBooks companies.
- Local HTTP is appropriate for sandbox development. Production should use HTTPS.

### Test account

- Intuit provides a QuickBooks sandbox company tied to your developer account.
- You can create additional sandbox companies from the Sandboxes area in the developer portal.

## 4. Xero

### What to create

1. Create a Xero developer account and app.
2. Copy the client ID and client secret from the app.
3. Register this redirect URI exactly:
   `http://localhost:4000/v1/integrations/xero/callback`
4. Use a Xero demo company or a real test organisation to authorize the app.

### Notes that matter for this codebase

- LedgerFetch reads Xero scopes from `XERO_SCOPES`.
- For apps created on or after March 2, 2026, Xero now uses granular scopes, so you may need to replace `XERO_SCOPES` with the exact granular scopes shown in your Xero app configuration.
- The callback handler calls `/connections` and stores every tenant returned from the authorization.
- Xero access tokens are short-lived. The worker refreshes tokens automatically and stores the replacement refresh token.

## 5. Start the local stack

From the repo root:

```powershell
npm install
npm run dev:infra
$env:DATABASE_URL='postgresql://ledgerfetch:ledgerfetch@localhost:5432/ledgerfetch'
npm run prisma:migrate --workspace @ledgerfetch/database -- --name init
```

Then run these in separate terminals:

```powershell
npm run dev --workspace api
npm run dev --workspace workers
npm run dev --workspace web
```

For the extension:

```powershell
npm run dev --workspace extension
```

Load the extension from the generated extension dev output in Chrome, or use the production build under `extension/dist`.

## 6. Connect QuickBooks and Xero in the app

1. Open the web app at `http://localhost:5173`.
2. Sign in with a magic link.
3. Go to the `Workspace` tab.
4. Click `Connect QuickBooks` or `Connect Xero`.
5. Complete the provider consent flow.
6. After redirect, confirm the integration appears in the workspace panel.

## 7. Vendor portal connectors

No provider API keys are required for the launch connectors. The extension uses the active browser session.

Current bundled connector targets:

- OpenAI billing
- Stripe billing
- AWS billing
- Google Ads billing
- Adobe billing

To test them:

1. Install the built extension in the same Chrome profile where you are signed into the vendor portal.
2. Open a supported billing or invoice page.
3. Use the in-page `Save invoice to LedgerFetch` action.
4. Confirm the document appears in the queue.

## 8. Recommended test sequence

1. Connect QuickBooks sandbox.
2. Connect Xero demo company.
3. Upload one manual PDF from the dashboard and verify extraction.
4. Capture one document through the extension from a supported portal.
5. Review the document and mark it ready.
6. Run a CSV export.
7. Trigger QuickBooks sync on one document.
8. Trigger Xero sync on one document.

## 9. Common failure points

- Redirect URI mismatch between the provider portal and `.env`
- API not running on `localhost:4000` during the OAuth callback
- Stale or missing `.env` values after copying `.env.example`
- User signs into the web app but not the extension popup
- No accounting connection exists for the target workspace when sync runs
