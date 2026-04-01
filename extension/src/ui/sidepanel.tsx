import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import {
  backgroundRequest,
  type ConnectorSetting,
  type QueueDocument,
  type SessionState,
  type UserPreferences,
  type WorkspaceBootstrap,
} from "../lib/runtime";
import { ExtensionDisclosure, WorkspaceHome } from "./shared";
import { loadInitialPreferences } from "./shared-config";
import "./styles.css";

export const SidePanel = () => {
  const [session, setSession] = useState<SessionState | null>(null);
  const [bootstrap, setBootstrap] = useState<WorkspaceBootstrap | null>(null);
  const [documents, setDocuments] = useState<QueueDocument[]>([]);
  const [connectors, setConnectors] = useState<ConnectorSetting[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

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

        const [nextBootstrap, nextDocuments, nextConnectors] = await Promise.all([
          backgroundRequest<WorkspaceBootstrap>({ type: "workspace/bootstrap" }),
          backgroundRequest<QueueDocument[]>({ type: "documents/list" }),
          backgroundRequest<ConnectorSetting[]>({ type: "connectors/list" }),
        ]);

        if (cancelled) {
          return;
        }

        setSession(storedSession);
        setBootstrap(nextBootstrap);
        setDocuments(nextDocuments);
        setConnectors(nextConnectors);
      } catch (error) {
        if (!cancelled) {
          setMessage(error instanceof Error ? error.message : "Unable to load the side panel.");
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
      <main className="surface sidepanel-surface">
        <section className="panel stack">
          <p className="eyebrow">LedgerFetch</p>
          <h1>Loading queue workspace…</h1>
          <p className="lede">Preparing the queue explorer, controls menu, and document inspector.</p>
        </section>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="surface sidepanel-surface" data-density={preferences.density}>
        <section className="panel hero-panel stack">
          <p className="eyebrow">Queue</p>
          <h1>Sign in from the popup first.</h1>
          <p className="lede">
            The side panel now supports a queue explorer and detail inspector, but it still
            uses the shared extension session from the popup.
          </p>
          {message ? <p className="muted">{message}</p> : null}
        </section>
        {preferences.showDisclosure ? <ExtensionDisclosure compact /> : null}
      </main>
    );
  }

  return (
    <main className="surface sidepanel-surface" data-density={preferences.density}>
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
        variant="sidepanel"
      />
    </main>
  );
};

createRoot(document.getElementById("root")!).render(<SidePanel />);
