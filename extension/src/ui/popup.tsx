import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import {
  backgroundRequest,
  productLinks,
  type ConnectorSetting,
  type QueueDocument,
  type SessionState,
  type UserPreferences,
  type WorkspaceBootstrap,
} from "../lib/runtime";
import {
  ExtensionDisclosure,
  ExternalLinkRow,
  WorkspaceHome,
} from "./shared";
import { loadInitialPreferences } from "./shared-config";
import "./styles.css";

export const Popup = () => {
  const [session, setSession] = useState<SessionState | null>(null);
  const [bootstrap, setBootstrap] = useState<WorkspaceBootstrap | null>(null);
  const [documents, setDocuments] = useState<QueueDocument[]>([]);
  const [connectors, setConnectors] = useState<ConnectorSetting[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [email, setEmail] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [token, setToken] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [debugToken, setDebugToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadSignedInData = async (storedSession: SessionState) => {
    const [nextBootstrap, nextDocuments, nextConnectors] = await Promise.all([
      backgroundRequest<WorkspaceBootstrap>({ type: "workspace/bootstrap" }),
      backgroundRequest<QueueDocument[]>({ type: "documents/list" }),
      backgroundRequest<ConnectorSetting[]>({ type: "connectors/list" }),
    ]);

    setSession(storedSession);
    setBootstrap(nextBootstrap);
    setDocuments(nextDocuments);
    setConnectors(nextConnectors);
  };

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const nextPreferences = await loadInitialPreferences();
        if (cancelled) {
          return;
        }

        setPreferences(nextPreferences);

        const storedSession = await backgroundRequest<SessionState | null>({
          type: "auth/get-session",
        });
        if (cancelled) {
          return;
        }

        if (!storedSession) {
          setSession(null);
          setIsLoading(false);
          return;
        }

        await loadSignedInData(storedSession);
      } catch (error) {
        if (!cancelled) {
          setMessage(error instanceof Error ? error.message : "Unable to load extension state.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  if (isLoading || !preferences) {
    return (
      <main className="surface popup-surface">
        <section className="panel stack">
          <p className="eyebrow">LedgerFetch</p>
          <h1>Loading extension workspace…</h1>
          <p className="lede">Restoring queue state, user preferences, and connector coverage.</p>
        </section>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="surface popup-surface" data-density={preferences.density}>
        <section className="panel hero-panel stack">
          <p className="eyebrow">LedgerFetch</p>
          <h1>Browser capture</h1>
          <p className="lede">
            Request a magic link, exchange the token here, then use the new queue menu to
            review captures without leaving the portal.
          </p>
          <div className="stack">
            <input
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@company.com"
              type="email"
              value={email}
            />
            <input
              onChange={(event) => setWorkspaceName(event.target.value)}
              placeholder="Workspace name"
              value={workspaceName}
            />
            <button
              onClick={() => {
                setMessage(null);
                void backgroundRequest<{ debugToken: string | null }>({
                  type: "auth/request-magic-link",
                  payload: {
                    email,
                    workspaceName: workspaceName || undefined,
                  },
                })
                  .then((result) => {
                    setDebugToken(result.debugToken);
                    setMessage("Magic link requested. Check your inbox or Mailpit.");
                  })
                  .catch((error) => {
                    setMessage(
                      error instanceof Error ? error.message : "Unable to request a magic link.",
                    );
                  });
              }}
              type="button"
            >
              Request link
            </button>
          </div>
          <ExternalLinkRow
            links={[
              { href: productLinks.demoPortal, label: "Open demo portal" },
              { href: productLinks.support, label: "Support" },
              { href: productLinks.privacy, label: "Privacy" },
            ]}
          />
        </section>

        <section className="panel stack">
          <p className="eyebrow">Complete sign-in</p>
          <div className="token-row">
            <input
              onChange={(event) => setToken(event.target.value)}
              placeholder="Paste token from auth callback URL"
              value={token}
            />
            <button
              onClick={() => {
                const finalToken = token || debugToken;
                if (!finalToken) {
                  setMessage("Paste a token or request a local debug token first.");
                  return;
                }

                setMessage(null);
                void backgroundRequest<SessionState>({
                  type: "auth/exchange",
                  payload: { token: finalToken },
                })
                  .then(async (nextSession) => {
                    await loadSignedInData(nextSession);
                  })
                  .catch((error) => {
                    setMessage(
                      error instanceof Error ? error.message : "Unable to complete sign-in.",
                    );
                  });
              }}
              type="button"
            >
              Complete sign-in
            </button>
          </div>
          {message ? <p className="muted">{message}</p> : null}
        </section>

        {preferences.showDisclosure ? <ExtensionDisclosure compact /> : null}
      </main>
    );
  }

  return (
    <main className="surface popup-surface" data-density={preferences.density}>
      <WorkspaceHome
        bootstrap={bootstrap}
        connectors={connectors}
        documents={documents}
        onLogout={() => {
          void backgroundRequest({ type: "auth/logout" }).then(() => {
            setSession(null);
            setBootstrap(null);
            setDocuments([]);
            setConnectors([]);
          });
        }}
        onOpenOptions={() => {
          void chrome.runtime.openOptionsPage();
        }}
        preferences={preferences}
        session={session}
        variant="popup"
      />
    </main>
  );
};

createRoot(document.getElementById("root")!).render(<Popup />);
