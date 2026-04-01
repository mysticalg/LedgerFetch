# Chrome Web Store Test Instructions

## Goal

Validate that the LedgerFetch extension can sign in, show supported connector settings,
display the side panel queue, and capture a sample invoice without using third-party
billing credentials.

## Reviewer flow

1. Load the packaged extension ZIP or the unpacked `extension/dist` build.
2. Open the extension popup.
3. Request a magic link using a reachable email address and complete sign-in.
4. Open `https://ledgerfetch.promptshieldapp.co.uk/demo/portal` in Chrome.
5. Confirm the floating action button `Save invoice to LedgerFetch` appears on the page.
6. Click the button once.
7. Open the extension side panel and confirm the demo invoice appears in the queue.
8. Open the main LedgerFetch site, sign in with the same email, and confirm the captured
   document is visible in the review queue.

## What this verifies

- the extension popup can complete a real sign-in flow
- connector/site access is scoped to the demo page and supported billing portals
- the content script captures the invoice PDF or page HTML only after a user click
- the side panel and dashboard both reflect the same captured record

## No extra credentials required

The reviewer demo path is public and does not require OpenAI, Stripe, AWS, Google Ads,
or Adobe billing credentials.
