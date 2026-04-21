import { useEffect } from "react";

import { Link } from "react-router-dom";

import { setDocumentMeta } from "../lib/seo";
import { PublicFooter } from "./PublicFooter";

export const NotFoundPage = () => {
  useEffect(() => {
    setDocumentMeta(
      "Page not found | LedgerFetch",
      "The page you requested was not found. Return to the LedgerFetch home page.",
    );
  }, []);

  return (
    <main className="not-found-shell">
      <section className="not-found-card">
        <p className="eyebrow">LedgerFetch</p>
        <h1>That page is not here.</h1>
        <p className="lede">
          Return to the launch surface to request access, review the workflow, or open
          your workspace.
        </p>
        <div className="hero-actions">
          <Link to="/">Go home</Link>
          <Link className="secondary-button" to="/support">
            Open support
          </Link>
        </div>
      </section>
      <PublicFooter />
    </main>
  );
};
