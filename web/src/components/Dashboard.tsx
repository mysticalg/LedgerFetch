import {
  startTransition,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";

import type { ReviewDocumentInput, SearchDocumentsInput } from "@ledgerfetch/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  clearSession,
  createExport,
  fetchBootstrap,
  fetchConnectors,
  fetchDocument,
  fetchDocuments,
  fetchExports,
  inviteMember,
  logout,
  reviewDocument,
  saveSession,
  setConnectorEnabled,
  startIntegration,
  switchWorkspace,
  type SessionState,
  uploadDocument,
} from "../lib/api";
import {
  buildOperationsHeadline,
  buildOperationsNarrative,
  formatCurrencyTotals,
} from "../lib/operations-summary";
import { setDocumentMeta } from "../lib/seo";
import { ReviewForm } from "./ReviewForm";

type TabKey = "queue" | "vault" | "workspace";

const statusTone = (status: string) => status.toLowerCase().replaceAll("_", "-");
const statusLabels: Record<string, string> = {
  NEEDS_REVIEW: "Needs review",
  READY_TO_SYNC: "Ready",
  PROCESSING: "Processing",
  SYNCED: "Synced",
  FAILED: "Failed",
};
const statusLabel = (status: string) => statusLabels[status] ?? status;
const countLabels: Record<string, string> = {
  captured: "Captured",
  processing: "Processing",
  needsReview: "Needs review",
  readyToSync: "Ready",
  synced: "Synced",
  failed: "Failed",
};

export const Dashboard = ({
  session,
  onSessionChange,
}: {
  session: SessionState;
  onSessionChange: (session: SessionState | null) => void;
}) => {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabKey>("queue");
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<SearchDocumentsInput["status"] | "">("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadConnectorCode, setUploadConnectorCode] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const deferredSearch = useDeferredValue(search);

  const filters = useMemo<SearchDocumentsInput>(
    () => ({
      query: deferredSearch || undefined,
      status: status || undefined,
    }),
    [deferredSearch, status],
  );

  const bootstrap = useQuery({
    queryKey: ["bootstrap", session.activeWorkspace.id],
    queryFn: () => fetchBootstrap(session),
  });

  const connectors = useQuery({
    queryKey: ["connectors", session.activeWorkspace.id],
    queryFn: () => fetchConnectors(session),
  });

  const documents = useQuery({
    queryKey: ["documents", session.activeWorkspace.id, filters],
    queryFn: () => fetchDocuments(session, filters),
  });

  const documentDetail = useQuery({
    queryKey: ["document", session.activeWorkspace.id, selectedDocumentId],
    queryFn: () => fetchDocument(session, selectedDocumentId!),
    enabled: Boolean(selectedDocumentId),
  });

  const exportsQuery = useQuery({
    queryKey: ["exports", session.activeWorkspace.id],
    queryFn: () => fetchExports(session),
  });

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["bootstrap", session.activeWorkspace.id] }),
      queryClient.invalidateQueries({ queryKey: ["documents", session.activeWorkspace.id] }),
      queryClient.invalidateQueries({ queryKey: ["document", session.activeWorkspace.id] }),
      queryClient.invalidateQueries({ queryKey: ["connectors", session.activeWorkspace.id] }),
      queryClient.invalidateQueries({ queryKey: ["exports", session.activeWorkspace.id] }),
    ]);
  };

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!uploadFile) {
        throw new Error("Choose a file to upload.");
      }

      return uploadDocument(session, uploadFile, {
        connectorCode: uploadConnectorCode || undefined,
        captureMethod: "MANUAL_UPLOAD",
        captureEvidence: {
          uploadedFrom: "dashboard",
          pageTitle: uploadFile.name,
        },
      });
    },
    onSuccess: async () => {
      setUploadFile(null);
      await refreshAll();
    },
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ReviewDocumentInput }) =>
      reviewDocument(session, id, payload),
    onSuccess: async () => {
      await refreshAll();
    },
  });

  const exportMutation = useMutation({
    mutationFn: () => createExport(session, filters),
    onSuccess: async () => {
      await refreshAll();
    },
  });

  const inviteMutation = useMutation({
    mutationFn: () => inviteMember(session, inviteEmail, "MEMBER"),
    onSuccess: async () => {
      setInviteEmail("");
      await refreshAll();
    },
  });

  const connectorMutation = useMutation({
    mutationFn: ({ code, enabled }: { code: string; enabled: boolean }) =>
      setConnectorEnabled(session, code, enabled),
    onSuccess: async () => {
      await refreshAll();
    },
  });

  const integrationMutation = useMutation({
    mutationFn: (provider: "quickbooks" | "xero") => startIntegration(session, provider),
    onSuccess: (result) => {
      window.open(result.authorizationUrl, "_blank", "noopener,noreferrer");
    },
  });

  const workspaceMutation = useMutation({
    mutationFn: (workspaceId: string) => switchWorkspace(session, workspaceId),
    onSuccess: (result, workspaceId) => {
      const nextSession = {
        ...session,
        activeWorkspace: {
          id: result.workspace.id,
          name: result.workspace.name,
          billingPlan: result.workspace.billingPlan,
        },
        workspaces: session.workspaces.map((workspace) =>
          workspace.id === workspaceId
            ? { ...workspace, name: result.workspace.name, billingPlan: result.workspace.billingPlan }
            : workspace,
        ),
      };
      saveSession(nextSession);
      onSessionChange(nextSession);
    },
  });

  const logoutMutation = useMutation({
    mutationFn: () => logout(session),
    onSettled: () => {
      clearSession();
      onSessionChange(null);
    },
  });

  const detail = documentDetail.data;
  const operationsSummary = bootstrap.data?.operationsSummary;
  const executiveMetrics = useMemo(
    () =>
      operationsSummary
        ? [
            {
              label: "Processed",
              value: String(operationsSummary.processedDocuments),
              detail: formatCurrencyTotals(operationsSummary.processedTotals),
            },
            {
              label: "Auto-ready",
              value:
                operationsSummary.autoReadyRate == null
                  ? "Pending"
                  : `${operationsSummary.autoReadyRate}%`,
              detail: `${operationsSummary.autoReadyCount} cleared without manual edits`,
            },
            {
              label: "Sync success",
              value:
                operationsSummary.syncSuccessRate == null
                  ? "Pending"
                  : `${operationsSummary.syncSuccessRate}%`,
              detail:
                operationsSummary.syncAttemptCount > 0
                  ? `${operationsSummary.syncSuccessCount}/${operationsSummary.syncAttemptCount} completed attempts`
                  : "No completed attempts yet",
            },
            {
              label: "Duplicate catches",
              value: String(operationsSummary.duplicateFlags),
              detail: "Flagged before posting",
            },
            {
              label: "Backlog",
              value: String(
                operationsSummary.needsReviewBacklog + operationsSummary.readyBacklog,
              ),
              detail: `${operationsSummary.needsReviewBacklog} in review, ${operationsSummary.readyBacklog} ready`,
            },
            {
              label: "Export packs",
              value: String(operationsSummary.exportsGenerated),
              detail: `Built in the last ${operationsSummary.windowDays} days`,
            },
          ]
        : [],
    [operationsSummary],
  );

  useEffect(() => {
    reviewMutation.reset();
  }, [reviewMutation, selectedDocumentId]);

  useEffect(() => {
    setDocumentMeta(
      `${session.activeWorkspace.name} | LedgerFetch`,
      "Review source-backed invoice captures, manage exports, and sync approved documents into connected accounting systems.",
    );
  }, [session.activeWorkspace.name]);

  return (
    <div className="app-shell">
      <nav className="rail">
        <div>
          <p className="eyebrow">LedgerFetch</p>
          <h2>{session.activeWorkspace.name}</h2>
          <p className="rail-copy">{session.activeWorkspace.billingPlan} plan</p>
        </div>
        <div className="workspace-switcher">
          {session.workspaces.map((workspace) => (
            <button
              key={workspace.id}
              className={workspace.id === session.activeWorkspace.id ? "workspace-chip active" : "workspace-chip"}
              onClick={() => workspaceMutation.mutate(workspace.id)}
              type="button"
            >
              {workspace.name}
            </button>
          ))}
        </div>
        <div className="tab-list">
          {(["queue", "vault", "workspace"] as TabKey[]).map((key) => (
            <button
              key={key}
              className={tab === key ? "tab-button active" : "tab-button"}
              onClick={() => {
                startTransition(() => {
                  setTab(key);
                });
              }}
              type="button"
            >
              {key === "queue" ? "Queue" : key === "vault" ? "Vault" : "Workspace"}
            </button>
          ))}
        </div>
        <button className="secondary-button" onClick={() => logoutMutation.mutate()} type="button">
          Sign out
        </button>
      </nav>

      <main className="canvas">
        <header className="masthead">
          <div className="masthead-copy">
            <p className="eyebrow">Finance operations</p>
            <h1>Capture, review, and hand off without losing source proof.</h1>
          </div>
          <div className="metrics">
            {Object.entries(bootstrap.data?.counts ?? {}).map(([key, value]) => (
              <div key={key} className="metric">
                <span>{countLabels[key] ?? key}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
        </header>

        <section className="workspace-strip">
          <div>
            <span>Connected accounting targets</span>
            <strong>
              {bootstrap.data?.integrations.length
                ? bootstrap.data.integrations.map((item) => item.provider).join(", ")
                : "None connected yet"}
            </strong>
          </div>
          <div>
            <span>Recent export jobs</span>
            <strong>
              {exportsQuery.data?.length
                ? `${exportsQuery.data.filter((item) => item.status === "SUCCEEDED").length} ready`
                : "No export jobs yet"}
            </strong>
          </div>
          <div>
            <span>Manual upload</span>
            <strong>Fallback path is live</strong>
          </div>
        </section>

        {operationsSummary ? (
          <section className="executive-board">
            <div className="executive-overview">
              <div className="executive-hero">
                <p className="eyebrow">Executive view</p>
                <h2>{buildOperationsHeadline(operationsSummary)}</h2>
                <p className="lede">{buildOperationsNarrative(operationsSummary)}</p>
              </div>
              <div className="executive-kpis">
                {executiveMetrics.map((metric) => (
                  <div key={metric.label} className="executive-kpi">
                    <span>{metric.label}</span>
                    <strong>{metric.value}</strong>
                    <p>{metric.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="executive-side">
              <div className="executive-side-panel">
                <div className="executive-side-header">
                  <p className="eyebrow">Vendor spotlight</p>
                  <strong>Highest-value lanes this month</strong>
                </div>
                <div className="vendor-spotlight-list">
                  {operationsSummary.topVendors.length > 0 ? (
                    operationsSummary.topVendors.map((vendor) => (
                      <div key={vendor.name} className="vendor-spotlight-row">
                        <div>
                          <strong>{vendor.name}</strong>
                          <p>{vendor.documentCount} documents</p>
                        </div>
                        <span>{formatCurrencyTotals(vendor.totals)}</span>
                      </div>
                    ))
                  ) : (
                    <p className="feedback">
                      Vendor spotlights will appear after the first month of activity.
                    </p>
                  )}
                </div>
              </div>

              <div className="executive-side-panel executive-side-note">
                <p className="eyebrow">Client pack</p>
                <strong>Every export now includes a branded HTML briefing.</strong>
                <p className="feedback">
                  Filters, totals, routing mix, and top vendors travel with the CSV and
                  original source files.
                </p>
              </div>
            </div>
          </section>
        ) : null}

        <section className={tab === "queue" ? "workspace-grid queue-wide" : "workspace-grid"}>
          <div className="primary-pane">
            <div className="toolbar">
              <div className="toolbar-search">
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search vendor, invoice number, or page title"
                />
                <select
                  value={status}
                  onChange={(event) =>
                    setStatus(event.target.value as SearchDocumentsInput["status"] | "")
                  }
                >
                  <option value="">All statuses</option>
                  <option value="NEEDS_REVIEW">Needs review</option>
                  <option value="READY_TO_SYNC">Ready to sync</option>
                  <option value="PROCESSING">Processing</option>
                  <option value="FAILED">Failed</option>
                </select>
              </div>
              <div className="toolbar-actions">
                <button type="button" onClick={() => exportMutation.mutate()}>
                  Queue export
                </button>
              </div>
            </div>

            {tab === "queue" ? (
              <section className="data-panel queue-panel">
                <div className="panel-heading">
                  <h3>Recent capture queue</h3>
                  <p>Review confidence, open the source file, and move clean records forward.</p>
                </div>
                <div className="table queue-table">
                  {(documents.data ?? []).map((document) => (
                    <button
                      key={document.id}
                      className={selectedDocumentId === document.id ? "row active" : "row"}
                      onClick={() => setSelectedDocumentId(document.id)}
                      type="button"
                    >
                      <span className="row-main">
                        <strong title={document.vendorName ?? "Unclassified vendor"}>
                          {document.vendorName ?? "Unclassified vendor"}
                        </strong>
                        <span className="row-subline">
                          <small title={document.invoiceNumber ?? document.id}>
                            {document.invoiceNumber ?? document.id}
                          </small>
                          <small>{document.connectorCode ?? "manual"}</small>
                        </span>
                      </span>
                      <span className="row-side">
                        <span className={`status-pill ${statusTone(document.status)}`}>
                          {statusLabel(document.status)}
                        </span>
                        <span className="row-amount">
                          {document.total
                            ? `${document.currency ?? ""} ${document.total}`
                            : "Pending extraction"}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            {tab === "vault" ? (
              <section className="data-panel">
                <div className="panel-heading">
                  <h3>Searchable vault</h3>
                  <p>Documents stay addressable by vendor, date, amount, status, and connector.</p>
                </div>
                <div className="table compact">
                  {(documents.data ?? []).map((document) => (
                    <button
                      key={document.id}
                      className={selectedDocumentId === document.id ? "row active" : "row"}
                      onClick={() => setSelectedDocumentId(document.id)}
                      type="button"
                    >
                      <span className="row-main">
                        <strong>{document.vendorName ?? "Unclassified vendor"}</strong>
                        <small>{document.connectorCode ?? "manual"}</small>
                      </span>
                      <span>{document.issueDate ? new Date(document.issueDate).toLocaleDateString() : "No date"}</span>
                      <span className="row-amount">{document.total ?? "Pending"}</span>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            {tab === "workspace" ? (
              <section className="workspace-columns">
                <div className="data-panel">
                  <div className="panel-heading">
                    <h3>Connector controls</h3>
                    <p>Optional host coverage stays explicit and workspace-scoped.</p>
                  </div>
                  <div className="connector-list">
                    {(connectors.data ?? []).map((connector) => (
                      <label key={connector.code} className="connector-row">
                        <div>
                          <strong>{connector.name}</strong>
                          <p>{connector.description}</p>
                        </div>
                        <input
                          checked={connector.enabled}
                          onChange={(event) =>
                            connectorMutation.mutate({
                              code: connector.code,
                              enabled: event.target.checked,
                            })
                          }
                          type="checkbox"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div className="data-panel">
                  <div className="panel-heading">
                    <h3>Integrations and people</h3>
                    <p>Connect accounting targets, then keep the workspace roster current.</p>
                  </div>
                  <div className="invite-row">
                    <button type="button" onClick={() => integrationMutation.mutate("quickbooks")}>
                      Connect QuickBooks
                    </button>
                    <button className="secondary-button" type="button" onClick={() => integrationMutation.mutate("xero")}>
                      Connect Xero
                    </button>
                  </div>
                  <div className="people-list">
                    {(bootstrap.data?.integrations ?? []).map((integration) => (
                      <div className="person-row" key={integration.id}>
                        <div>
                          <strong>{integration.provider}</strong>
                          <p>{integration.tenantName}</p>
                        </div>
                        <span>{integration.tokenExpiresAt ? "Connected" : "Pending"}</span>
                      </div>
                    ))}
                  </div>
                  <div className="invite-row">
                    <input
                      value={inviteEmail}
                      onChange={(event) => setInviteEmail(event.target.value)}
                      placeholder="new.member@company.com"
                    />
                    <button type="button" onClick={() => inviteMutation.mutate()}>
                      Invite member
                    </button>
                  </div>
                  <div className="people-list">
                    {bootstrap.data?.workspace.members.map((member) => (
                      <div className="person-row" key={member.id}>
                        <div>
                          <strong>{member.user.displayName ?? member.user.email}</strong>
                          <p>{member.user.email}</p>
                        </div>
                        <span>{member.role}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            ) : null}

            {tab !== "workspace" ? (
              <section className="data-panel review-surface">
                <div className="panel-heading">
                  <h3>Document review workspace</h3>
                  <p>
                    Source proof, learned vendor defaults, and a full handoff timeline
                    live together here.
                  </p>
                </div>
                {detail ? (
                  <ReviewForm
                    key={detail.id}
                    detail={detail}
                    errorMessage={
                      reviewMutation.error instanceof Error
                        ? reviewMutation.error.message
                        : null
                    }
                    isSubmitting={reviewMutation.isPending}
                    onSubmit={(payload) =>
                      reviewMutation.mutate({
                        id: detail.id,
                        payload,
                      })
                    }
                  />
                ) : (
                  <p className="empty-copy">
                    Select a document to inspect source proof, extracted values, vendor
                    memory, and sync history.
                  </p>
                )}
              </section>
            ) : null}
          </div>

          <aside className="inspector">
            <section className="inspector-panel">
              <div className="panel-heading">
                <h3>Manual upload</h3>
                <p>Unsupported portals still enter the same processing pipeline.</p>
              </div>
              <select value={uploadConnectorCode} onChange={(event) => setUploadConnectorCode(event.target.value)}>
                <option value="">Manual / unsupported portal</option>
                {(connectors.data ?? []).map((connector) => (
                  <option key={connector.code} value={connector.code}>
                    {connector.name}
                  </option>
                ))}
              </select>
              <input
                onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)}
                type="file"
                accept=".pdf,image/*"
              />
              <button type="button" onClick={() => uploadMutation.mutate()}>
                {uploadMutation.isPending ? "Uploading..." : "Upload document"}
              </button>
            </section>

            <section className="inspector-panel">
              <div className="panel-heading">
                <h3>Export jobs</h3>
                <p>ZIP plus normalized CSV packaging is queued from the same workspace surface.</p>
              </div>
              <div className="export-list">
                {(exportsQuery.data ?? []).map((job) => (
                  <div key={job.id} className="export-row">
                    <div>
                      <strong>{job.status}</strong>
                      <p>{new Date(job.createdAt).toLocaleString()}</p>
                    </div>
                    {job.downloadUrl ? (
                      <a href={job.downloadUrl} rel="noreferrer" target="_blank">
                        Download
                      </a>
                    ) : (
                      <span>Queued</span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </aside>
        </section>
      </main>
    </div>
  );
};
