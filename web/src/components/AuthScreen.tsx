import { useEffect, useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import {
  exchangeMagicLink,
  requestMagicLink,
  saveSession,
  type SessionState,
} from "../lib/api";
import { setDocumentMeta } from "../lib/seo";

const launchStats = [
  {
    label: "Proof attached",
    value: "Source file retained",
    detail: "Every reviewed record keeps the original invoice close by.",
  },
  {
    label: "Accounting handoff",
    value: "QuickBooks and Xero ready",
    detail: "Approved documents can be routed into live accounting targets.",
  },
  {
    label: "Fallback covered",
    value: "OCR, uploads, and exports",
    detail: "Unsupported portals still enter the same reviewable workflow.",
  },
];

const workflowSteps = [
  {
    heading: "Capture from portals or uploads",
    copy: "Browser capture, direct PDF download, or manual upload all land in the same workspace with source proof intact.",
  },
  {
    heading: "Review with confidence and memory",
    copy: "Operators see highlighted evidence, learned vendor defaults, duplicate warnings, and a full timeline before approval.",
  },
  {
    heading: "Ship client-ready packs or sync",
    copy: "Approved documents export as branded close packs and normalized CSV, or post into connected accounting systems.",
  },
];

const launchLanes = [
  "Bookkeepers and finance operators cleaning up portal sprawl",
  "Agencies handling invoices across multiple clients and vendors",
  "Ecommerce and ops teams that need proof-backed handoff into books",
];

const faqs = [
  {
    question: "What happens to the original invoice?",
    answer:
      "LedgerFetch keeps the source file attached to the document record so review, exports, and audit trails can always point back to the original evidence.",
  },
  {
    question: "Does this replace the accounting review step?",
    answer:
      "No. The product accelerates capture, OCR, duplicate detection, and handoff. Teams still control approval before posting to accounting systems.",
  },
  {
    question: "Can teams start before every portal is supported?",
    answer:
      "Yes. Manual upload and OCR fallback run through the same queue, review workspace, timeline, and export path as connector-driven captures.",
  },
  {
    question: "What do clients see in an export?",
    answer:
      "Each export includes the original files, a normalized CSV, and a branded HTML summary with filters, totals, routing mix, and top vendors.",
  },
];

export const AuthScreen = ({
  onAuthenticated,
}: {
  onAuthenticated: (session: SessionState) => void;
}) => {
  const [email, setEmail] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [debugToken, setDebugToken] = useState<string | null>(null);

  useEffect(() => {
    setDocumentMeta(
      "LedgerFetch | Capture invoices without losing source proof",
      "LedgerFetch captures invoices from portals and uploads, keeps the source proof attached, and moves approved records into export packs or connected accounting systems.",
    );
  }, []);

  const requestLink = useMutation({
    mutationFn: requestMagicLink,
    onSuccess: (result) => {
      setFeedback(`Link sent to ${result.linkSentTo}. Check your inbox for the sign-in email.`);
      setDebugToken(result.debugToken);
    },
    onError: (error) => {
      setFeedback(error instanceof Error ? error.message : "Unable to send magic link.");
    },
  });

  const exchange = useMutation({
    mutationFn: exchangeMagicLink,
    onSuccess: (session) => {
      saveSession(session);
      onAuthenticated(session);
    },
    onError: (error) => {
      setFeedback(error instanceof Error ? error.message : "Unable to complete sign-in.");
    },
  });

  return (
    <main className="auth-shell">
      <header className="public-header">
        <Link className="brand-lockup" to="/">
          <span className="brand-mark">LF</span>
          <span>LedgerFetch</span>
        </Link>
        <nav className="public-nav">
          <a href="#workflow">Workflow</a>
          <a href="#integrations">Integrations</a>
          <a href="#faq">FAQ</a>
          <Link to="/support">Support</Link>
          <a className="public-nav-cta" href="#request-access">
            Request access
          </a>
        </nav>
      </header>

      <section className="hero-grid">
        <div className="hero-copy">
          <p className="eyebrow">Invoice operations, not another upload form</p>
          <h1>Capture the invoice. Keep the proof. Hand off cleaner books.</h1>
          <p className="lede hero-lede">
            LedgerFetch is the workflow between messy billing portals and clean accounting
            handoff. Source files stay attached, review stays explainable, and export
            packs arrive ready for clients.
          </p>
          <div className="hero-actions">
            <a href="#request-access">Request access</a>
            <a className="secondary-button" href="#workflow">
              See the workflow
            </a>
          </div>
          <div className="proof-strip">
            {launchStats.map((item) => (
              <div key={item.label} className="proof-item">
                <span>{item.label}</span>
                <strong>{item.value}</strong>
                <p>{item.detail}</p>
              </div>
            ))}
          </div>
        </div>

        <section className="access-card" id="request-access">
          <div className="access-card-header">
            <p className="eyebrow">Request access</p>
            <h2>Start with a secure magic link.</h2>
            <p className="feedback">
              No password setup. The link opens your workspace or provisions a new one.
            </p>
          </div>

          <form
            className="auth-form"
            onSubmit={(event) => {
              event.preventDefault();
              requestLink.mutate({ email, workspaceName: workspaceName || undefined });
            }}
          >
            <label>
              Work email
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@company.com"
                required
              />
            </label>
            <label>
              Workspace name
              <input
                value={workspaceName}
                onChange={(event) => setWorkspaceName(event.target.value)}
                placeholder="Northside Studio"
              />
            </label>
            <button type="submit" disabled={requestLink.isPending}>
              {requestLink.isPending ? "Sending link..." : "Send magic link"}
            </button>
          </form>

          {feedback ? <p className="feedback access-feedback">{feedback}</p> : null}
          {debugToken ? (
            <button
              className="secondary-button"
              onClick={() => {
                exchange.mutate(debugToken);
              }}
              type="button"
            >
              Complete sign-in with local debug token
            </button>
          ) : null}

          <div className="access-card-footnote">
            <span>Public-ready flow</span>
            <strong>Transactional sign-in email, audit trail, and source-backed review.</strong>
          </div>
        </section>
      </section>

      <section className="launch-band" id="workflow">
        <div className="section-heading">
          <p className="eyebrow">Workflow</p>
          <h2>Three stages from billing portal to finished handoff.</h2>
        </div>
        <div className="workflow-grid">
          {workflowSteps.map((step, index) => (
            <article key={step.heading} className="workflow-step">
              <span>0{index + 1}</span>
              <h3>{step.heading}</h3>
              <p>{step.copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="launch-band launch-band-split" id="integrations">
        <div className="section-heading">
          <p className="eyebrow">Who it is for</p>
          <h2>Built for teams that need speed without dropping auditability.</h2>
          <div className="lane-list">
            {launchLanes.map((lane) => (
              <p key={lane}>{lane}</p>
            ))}
          </div>
        </div>

        <div className="trust-panel">
          <p className="eyebrow">Launch posture</p>
          <div className="trust-points">
            <div>
              <strong>Connected accounting targets</strong>
              <p>QuickBooks and Xero are already wired into the production stack.</p>
            </div>
            <div>
              <strong>Review and evidence workspace</strong>
              <p>Field highlights, vendor memory, duplicate flags, and timeline audit are live.</p>
            </div>
            <div>
              <strong>Client-ready close packs</strong>
              <p>Exports now carry a branded HTML summary alongside the CSV and source files.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="launch-band" id="faq">
        <div className="section-heading">
          <p className="eyebrow">FAQ</p>
          <h2>The questions public buyers ask before they trust the workflow.</h2>
        </div>
        <div className="faq-list">
          {faqs.map((faq) => (
            <article key={faq.question} className="faq-item">
              <h3>{faq.question}</h3>
              <p>{faq.answer}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="public-footer">
        <div>
          <p className="eyebrow">LedgerFetch</p>
          <strong>Source-backed invoice capture for real operators.</strong>
        </div>
        <div className="footer-links">
          <Link to="/support">Support</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <a href="#request-access">Request access</a>
        </div>
      </footer>
    </main>
  );
};
