import { Link } from "react-router-dom";

import { FooterAdSense } from "./FooterAdSense";

export const PublicFooter = () => {
  return (
    <footer className="public-footer">
      <div>
        <p className="eyebrow">LedgerFetch</p>
        <strong>Source-backed invoice capture for real operators.</strong>
      </div>
      <div className="footer-links">
        <Link to="/support">Support</Link>
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms</Link>
        <Link to="/">Request access</Link>
      </div>
      <FooterAdSense />
    </footer>
  );
};
