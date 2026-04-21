import { useEffect } from "react";

import { Link } from "react-router-dom";

import { setDocumentMeta } from "../lib/seo";
import { PublicFooter } from "./PublicFooter";

const supportSections = [
  {
    heading: "Getting started",
    body: "Use the request-access flow on the home page to open an existing workspace or provision a new one. Once inside, the review queue, manual upload fallback, exports, and accounting connections are all available from the same workspace surface.",
  },
  {
    heading: "Document review questions",
    body: "If an invoice needs attention, review the highlighted evidence, vendor memory, extraction flags, duplicate warnings, and the timeline before marking it ready. Clean records can be exported or synced after approval.",
  },
  {
    heading: "Exports and handoff",
    body: "Every export pack includes the original source files, a normalized CSV, and a branded HTML summary. That summary is meant to be shared directly with clients or downstream finance operators.",
  },
  {
    heading: "Accounting connections",
    body: "QuickBooks and Xero connections are workspace-scoped. If a target needs to be reconnected, use the Workspace tab and reconnect it there before retrying sync jobs.",
  },
  {
    heading: "Extension permissions and site access",
    body: "The Chrome extension only runs on LedgerFetch's demo page and the supported billing portals shown in its options page. It uploads invoice files or page HTML only after a user clicks the capture button; it does not store supplier portal passwords.",
  },
  {
    heading: "Store review and demo path",
    body: "Chrome Web Store reviewers can test the full capture flow without third-party credentials at /demo/portal. That public page exists specifically to validate the extension's invoice capture path against a known-good sample invoice.",
  },
];

export const SupportPage = () => {
  useEffect(() => {
    setDocumentMeta(
      "Support | LedgerFetch",
      "How to onboard, review documents, export close packs, and manage accounting connections in LedgerFetch.",
    );
  }, []);

  return (
    <main className="legal-shell">
      <header className="legal-header">
        <div>
          <p className="eyebrow">LedgerFetch</p>
          <h1>Support</h1>
          <p className="lede">
            Operational guidance for onboarding, review, exports, and accounting
            handoff.
          </p>
        </div>
        <Link className="secondary-button legal-back" to="/">
          Back to site
        </Link>
      </header>

      <section className="legal-body">
        {supportSections.map((section) => (
          <article key={section.heading} className="legal-section">
            <h2>{section.heading}</h2>
            <p>{section.body}</p>
          </article>
        ))}
        <article className="legal-section">
          <h2>Need access?</h2>
          <p>
            Use the request-access form on the home page. LedgerFetch sign-in is handled
            by secure magic links rather than password resets.
          </p>
        </article>
        <article className="legal-section">
          <h2>Need a safe fallback?</h2>
          <p>
            Unsupported portals can still be handled through manual upload and the same
            source-backed review flow. You do not need to wait for every connector before
            using the product.
          </p>
        </article>
        <article className="legal-section">
          <h2>Need the extension demo?</h2>
          <p>
            Use <Link to="/demo/portal">the public demo portal</Link> to test capture
            without logging into a third-party billing system.
          </p>
        </article>
      </section>
      <PublicFooter />
    </main>
  );
};
