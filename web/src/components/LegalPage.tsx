import { useEffect } from "react";

import { Link } from "react-router-dom";

import { setDocumentMeta } from "../lib/seo";
import { PublicFooter } from "./PublicFooter";

const legalContent = {
  privacy: {
    title: "Privacy",
    description:
      "LedgerFetch processes invoice documents, extracted accounting metadata, workspace activity, and sync records so teams can review and hand off source-backed bookkeeping work.",
    sections: [
      {
        heading: "What LedgerFetch stores",
        body: "LedgerFetch stores source files, extracted invoice fields, review history, workspace membership, export jobs, and accounting sync records. This data is retained so operators can review decisions, recover original source proof, and answer downstream audit questions.",
      },
      {
        heading: "How the data is used",
        body: "Invoice content is used only to power capture, OCR, duplicate detection, review, export packaging, and sync into connected accounting systems. Workspace activity is used to provide an audit trail and operational reporting.",
      },
      {
        heading: "Storage and processors",
        body: "The product uses object storage for source files, PostgreSQL for workspace and document records, Redis-backed queues for processing, and email infrastructure for transactional sign-in and invite delivery. The Chrome extension stores only its local session and connector preferences in browser storage. Connected accounting providers are only accessed after workspace authorization.",
      },
      {
        heading: "Retention and access",
        body: "Retention is controlled at the workspace level. Operators with workspace access can review the document vault, export packs, sync history, and audit events associated with their workspace.",
      },
      {
        heading: "Browser extension behaviour",
        body: "The extension runs only on LedgerFetch's demo page and the supported billing portals named in the product. It captures invoice files or page HTML only after a user clicks the extension's save button, and it does not store supplier portal passwords.",
      },
      {
        heading: "Security posture",
        body: "LedgerFetch keeps source proof attached to every captured document, signs in with one-time magic links, protects API access with bearer sessions, and records processing and sync activity in the audit trail.",
      },
    ],
  },
  terms: {
    title: "Terms",
    description:
      "LedgerFetch is provided as an operational invoice capture and review service for business users and accounting workflows.",
    sections: [
      {
        heading: "Service scope",
        body: "LedgerFetch is designed to capture invoices, support review, package exports, and post approved records into connected accounting systems. It is an operator-assist product and does not replace accounting judgment, tax advice, or formal bookkeeping review.",
      },
      {
        heading: "Workspace responsibilities",
        body: "Workspace owners are responsible for who they invite, which accounting systems they connect, and what source material they upload. Users must only process documents they are authorized to handle.",
      },
      {
        heading: "Approvals and sync",
        body: "Documents should be reviewed before sync unless the workspace explicitly trusts the automated path. LedgerFetch records the resulting sync attempts and external IDs, but the customer remains responsible for their books and downstream reconciliation.",
      },
      {
        heading: "Availability and changes",
        body: "The product may evolve as connectors, extraction logic, exports, or accounting provider integrations improve. Operational metrics, exports, and automation behaviour may change as the service is refined.",
      },
      {
        heading: "Acceptable use",
        body: "You may not use LedgerFetch to process unlawful material, abuse third-party portals, interfere with other users, or attempt unauthorized access to workspaces, storage, or integrations.",
      },
    ],
  },
} as const;

export const LegalPage = ({
  kind,
}: {
  kind: keyof typeof legalContent;
}) => {
  const content = legalContent[kind];

  useEffect(() => {
    setDocumentMeta(
      `${content.title} | LedgerFetch`,
      content.description,
    );
  }, [content.description, content.title]);

  return (
    <main className="legal-shell">
      <header className="legal-header">
        <div>
          <p className="eyebrow">LedgerFetch</p>
          <h1>{content.title}</h1>
          <p className="lede">{content.description}</p>
        </div>
        <Link className="secondary-button legal-back" to="/">
          Back to site
        </Link>
      </header>

      <section className="legal-body">
        {content.sections.map((section) => (
          <article key={section.heading} className="legal-section">
            <h2>{section.heading}</h2>
            <p>{section.body}</p>
          </article>
        ))}
      </section>
      <PublicFooter />
    </main>
  );
};
