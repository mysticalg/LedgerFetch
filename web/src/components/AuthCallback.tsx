import { useEffect } from "react";

import { useMutation } from "@tanstack/react-query";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";

import { exchangeMagicLink, saveSession, type SessionState } from "../lib/api";
import { setDocumentMeta } from "../lib/seo";

export const AuthCallback = ({
  onAuthenticated,
}: {
  onAuthenticated: (session: SessionState) => void;
}) => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token");

  useEffect(() => {
    setDocumentMeta(
      "Finishing sign-in | LedgerFetch",
      "Completing your secure LedgerFetch session and opening the workspace queue.",
    );
  }, []);

  const exchange = useMutation({
    mutationFn: exchangeMagicLink,
    onSuccess: (session) => {
      saveSession(session);
      onAuthenticated(session);
      navigate("/", { replace: true });
    },
  });

  if (!token) {
    return <Navigate to="/" replace />;
  }

  if (!exchange.isSuccess && !exchange.isPending && !exchange.error) {
    exchange.mutate(token);
  }

  return (
    <main className="callback-shell">
      <p className="eyebrow">LedgerFetch</p>
      <h1>Finishing sign-in</h1>
      <p className="lede">
        {exchange.error instanceof Error
          ? exchange.error.message
          : "Completing your workspace session and loading the queue."}
      </p>
    </main>
  );
};
