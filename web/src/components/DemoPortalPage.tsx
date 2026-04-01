import { useEffect } from "react";

import { Link } from "react-router-dom";

import { setDocumentMeta } from "../lib/seo";

const demoSteps = [
  "Install the LedgerFetch extension and sign in from the popup with a magic link.",
  "Open this demo page in Chrome. The capture button should appear in the lower-right corner.",
  "Click Save invoice to LedgerFetch to upload the sample invoice into your workspace queue.",
  "Open the side panel or dashboard to verify the captured document, evidence, and review flow.",
] as const;

export const DemoPortalPage = () => {
  useEffect(() => {
    setDocumentMeta(
      "Demo Portal | LedgerFetch",
      "Public invoice page for testing LedgerFetch's browser capture flow without third-party billing credentials.",
    );
  }, []);

  return (
    <main className="demo-shell">
      <header className="demo-header">
        <div>
          <p className="eyebrow">LedgerFetch Demo</p>
          <h1>Review-safe invoice capture demo</h1>
          <p className="lede">
            This public page mirrors the extension&apos;s real capture flow so reviewers
            and prospects can test LedgerFetch without accessing a private billing
            portal.
          </p>
        </div>
        <div className="demo-actions">
          <a
            className="secondary-button"
            href="/demo/ledgerfetch-demo-invoice.pdf"
            rel="noreferrer"
            target="_blank"
          >
            Open sample PDF
          </a>
          <Link className="secondary-button" to="/support">
            Support
          </Link>
        </div>
      </header>

      <section className="demo-grid">
        <article className="demo-invoice-card">
          <div className="demo-invoice-header">
            <div>
              <p className="eyebrow">Invoice</p>
              <h2>LF-DEMO-1007</h2>
            </div>
            <span className="demo-status">Ready for capture</span>
          </div>
          <div className="demo-meta-grid">
            <div>
              <span>Vendor</span>
              <strong>LedgerFetch Demo Services Ltd</strong>
            </div>
            <div>
              <span>Issue date</span>
              <strong>31 March 2026</strong>
            </div>
            <div>
              <span>Due date</span>
              <strong>14 April 2026</strong>
            </div>
          </div>
          <div className="demo-line-items">
            <div className="demo-line-item">
              <span>Automated invoice capture workspace trial</span>
              <strong>GBP 480.00</strong>
            </div>
            <div className="demo-line-item">
              <span>Review queue analytics and export summary</span>
              <strong>GBP 120.00</strong>
            </div>
            <div className="demo-line-item demo-total-row">
              <span>Total incl. VAT</span>
              <strong className="demo-total" data-demo="invoice-total">
                GBP 720.00
              </strong>
            </div>
          </div>
          <div className="demo-download-row">
            <a
              className="demo-download-link"
              href="/demo/ledgerfetch-demo-invoice.pdf"
              rel="noreferrer"
              target="_blank"
            >
              Download invoice PDF
            </a>
            <p className="muted">
              The extension will prefer the linked PDF when it is available and fall back
              to the current page HTML if needed.
            </p>
          </div>
        </article>

        <aside className="demo-guide-card">
          <p className="eyebrow">Test flow</p>
          <h2>No third-party billing credentials required</h2>
          <div className="demo-step-list">
            {demoSteps.map((step, index) => (
              <div className="demo-step" key={step}>
                <span>{index + 1}</span>
                <p>{step}</p>
              </div>
            ))}
          </div>
          <div className="demo-links">
            <Link to="/">Open main site</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
          </div>
        </aside>
      </section>
    </main>
  );
};
