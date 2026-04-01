import {
  startTransition,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";

import { defaultConnectors } from "@ledgerfetch/shared";

import {
  backgroundRequest,
  productLinks,
  type ConnectorSetting,
  type QueueDocument,
  type QueueDocumentDetail,
  type QueueFocus,
  type QueueGrouping,
  type SessionState,
  type SurfaceView,
  type UserPreferences,
  type WorkspaceBootstrap,
} from "../lib/runtime";
import {
  preferenceSummary,
  queueFocusOptions,
  surfaceViewOptions,
} from "./shared-config";

const supportedPortals = defaultConnectors.map((connector) => connector.name).join(", ");

const countLabels: Record<string, string> = {
  archived: "Archived",
  captured: "Captured",
  failed: "Failed",
  needsReview: "Needs review",
  processing: "Processing",
  readyToSync: "Ready to sync",
  synced: "Synced",
};

const focusStatusMap: Record<Exclude<QueueFocus, "all">, string[]> = {
  attention: ["CAPTURED", "PROCESSING", "NEEDS_REVIEW"],
  failed: ["FAILED"],
  ready: ["READY_TO_SYNC", "SYNCED"],
};

const statusTone = (status: string) => status.toLowerCase().replaceAll("_", "-");

const humanize = (value: string) =>
  value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const formatCountLabel = (key: string) => countLabels[key] ?? humanize(key);
const formatStatusLabel = (status: string) => humanize(status);

const formatAmount = (
  value: string | null,
  currency: string | null,
  showAmounts: boolean,
) => {
  if (!showAmounts) {
    return "Amounts hidden";
  }

  if (!value) {
    return "Pending extraction";
  }

  return `${currency ?? ""} ${value}`.trim();
};

const formatDateTime = (value: string | null) => {
  if (!value) {
    return "Not available";
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
};

const matchesFocus = (document: QueueDocument, focus: QueueFocus) => {
  if (focus === "all") {
    return true;
  }

  return focusStatusMap[focus].includes(document.status);
};

const matchesSearch = (document: QueueDocument, search: string) => {
  if (!search) {
    return true;
  }

  const haystack = [
    document.vendorName,
    document.invoiceNumber,
    document.connectorCode,
    document.status,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return haystack.includes(search.toLowerCase());
};

const groupDocuments = (
  documents: QueueDocument[],
  grouping: QueueGrouping,
  connectorNameByCode: Map<string, string>,
) => {
  if (grouping === "none") {
    return [{ key: "all", label: "Current queue", documents }];
  }

  const groups = new Map<string, QueueDocument[]>();

  for (const document of documents) {
    const key =
      grouping === "status"
        ? document.status
        : document.connectorCode
          ? connectorNameByCode.get(document.connectorCode) ?? document.connectorCode
          : "Manual upload";
    const existing = groups.get(key) ?? [];
    existing.push(document);
    groups.set(key, existing);
  }

  return [...groups.entries()].map(([key, groupedDocuments]) => ({
    key,
    label: grouping === "status" ? formatStatusLabel(key) : key,
    documents: groupedDocuments,
  }));
};

export const ExternalLinkRow = ({
  links,
}: {
  links: Array<{ href: string; label: string }>;
}) => (
  <div className="link-row">
    {links.map((link) => (
      <a
        className="pill-link"
        href={link.href}
        key={link.href}
        rel="noreferrer"
        target="_blank"
      >
        {link.label}
      </a>
    ))}
  </div>
);

export const ExtensionDisclosure = ({
  compact = false,
}: {
  compact?: boolean;
}) => (
  <section className="panel stack disclosure-card">
    <p className="eyebrow">Permissions and data use</p>
    <p className="muted">
      LedgerFetch only runs on enabled billing portals and only uploads invoice content
      after you click <strong>Save invoice to LedgerFetch</strong>.
    </p>
    {compact ? null : (
      <ul>
        <li>Supported site access is limited to: {supportedPortals}.</li>
        <li>
          Captured files, source URLs, and page metadata are sent to your LedgerFetch
          workspace so teams can review and sync them.
        </li>
        <li>Supplier portal passwords are not stored in the extension.</li>
      </ul>
    )}
    <ExternalLinkRow
      links={[
        { href: productLinks.home, label: "Dashboard" },
        { href: productLinks.demoPortal, label: "Demo portal" },
        { href: productLinks.support, label: "Support" },
        { href: productLinks.privacy, label: "Privacy" },
      ]}
    />
  </section>
);

const SurfaceNav = ({
  value,
  onChange,
}: {
  value: SurfaceView;
  onChange: (nextView: SurfaceView) => void;
}) => (
  <div className="segment-control" role="tablist" aria-label="Extension sections">
    {surfaceViewOptions.map((option) => (
      <button
        aria-selected={value === option.value}
        className={value === option.value ? "segment-button active" : "segment-button"}
        key={option.value}
        onClick={() => onChange(option.value)}
        role="tab"
        type="button"
      >
        {option.label}
      </button>
    ))}
  </div>
);

const QueueFocusBar = ({
  value,
  onChange,
}: {
  value: QueueFocus;
  onChange: (nextFocus: QueueFocus) => void;
}) => (
  <div className="chip-row">
    {queueFocusOptions.map((option) => (
      <button
        className={value === option.value ? "filter-chip active" : "filter-chip"}
        key={option.value}
        onClick={() => onChange(option.value)}
        type="button"
      >
        {option.label}
      </button>
    ))}
  </div>
);

const StatusBadge = ({ status }: { status: string }) => (
  <span className={`status ${statusTone(status)}`}>{formatStatusLabel(status)}</span>
);

const StatSummaryGrid = ({
  counts,
}: {
  counts: Record<string, number>;
}) => (
  <div className="metric-grid stats-grid">
    {Object.entries(counts).map(([key, value]) => (
      <div className="metric" key={key}>
        <span className="meta">{formatCountLabel(key)}</span>
        <strong>{value}</strong>
      </div>
    ))}
  </div>
);

const QueueList = ({
  groupedDocuments,
  preferences,
  selectedDocumentId,
  onSelectDocument,
}: {
  groupedDocuments: Array<{ key: string; label: string; documents: QueueDocument[] }>;
  preferences: UserPreferences;
  selectedDocumentId: string | null;
  onSelectDocument: (documentId: string) => void;
}) => (
  <div className="queue-groups">
    {groupedDocuments.map((group) => (
      <section className="queue-group" key={group.key}>
        <div className="queue-group-header">
          <strong>{group.label}</strong>
          <span className="meta">{group.documents.length}</span>
        </div>
        <div className="document-list">
          {group.documents.map((document) => (
            <button
              className={
                selectedDocumentId === document.id
                  ? "document-row selectable active"
                  : "document-row selectable"
              }
              key={document.id}
              onClick={() => onSelectDocument(document.id)}
              type="button"
            >
              <div className="document-row-top">
                <strong>{document.vendorName ?? "Unclassified vendor"}</strong>
                <StatusBadge status={document.status} />
              </div>
              <div className="document-row-bottom">
                <span className="meta document-detail-line">
                  {document.invoiceNumber ?? document.id}
                </span>
                <span className="meta document-detail-line">
                  {formatAmount(document.total, document.currency, preferences.showAmounts)}
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>
    ))}
  </div>
);

const DocumentInspector = ({
  detail,
  fallbackDocument,
  isLoading,
  error,
  preferences,
  onOpenOptions,
}: {
  detail: QueueDocumentDetail | null;
  fallbackDocument: QueueDocument | null;
  isLoading: boolean;
  error: string | null;
  preferences: UserPreferences;
  onOpenOptions: () => void;
}) => {
  if (!fallbackDocument) {
    return (
      <section className="panel stack detail-panel">
        <p className="eyebrow">Inspector</p>
        <h2>Select a document</h2>
        <p className="muted">
          Pick a queue item to see its review status, extraction notes, and sync path.
        </p>
      </section>
    );
  }

  const latestSync = detail?.syncJobs[0] ?? null;
  const reviewIssues = detail?.extractedData?.reviewIssues ?? [];

  return (
    <section className="panel stack detail-panel">
      <div className="detail-heading">
        <div className="stack tight">
          <p className="eyebrow">Inspector</p>
          <h2>{detail?.vendorName ?? fallbackDocument.vendorName ?? "Unclassified vendor"}</h2>
          <p className="muted">
            {detail?.sourcePageTitle ?? fallbackDocument.invoiceNumber ?? fallbackDocument.id}
          </p>
        </div>
        <StatusBadge status={detail?.status ?? fallbackDocument.status} />
      </div>

      {isLoading ? <p className="muted">Loading document detail...</p> : null}
      {error ? <p className="muted">{error}</p> : null}

      <div className="detail-grid">
        <div className="detail-stat">
          <span className="meta">Amount</span>
          <strong>
            {formatAmount(
              detail?.total ?? fallbackDocument.total,
              detail?.currency ?? fallbackDocument.currency,
              preferences.showAmounts,
            )}
          </strong>
        </div>
        <div className="detail-stat">
          <span className="meta">Updated</span>
          <strong>{formatDateTime(detail?.updatedAt ?? fallbackDocument.updatedAt)}</strong>
        </div>
        <div className="detail-stat">
          <span className="meta">Connector</span>
          <strong>
            {detail?.connectorCode ?? fallbackDocument.connectorCode ?? "Manual upload"}
          </strong>
        </div>
        <div className="detail-stat">
          <span className="meta">Sync target</span>
          <strong>{detail?.syncDestination ?? "Pending review"}</strong>
        </div>
      </div>

      {detail?.needsReviewReason ? (
        <div className="info-block">
          <span className="meta">Review note</span>
          <p className="muted">{detail.needsReviewReason}</p>
        </div>
      ) : null}

      {reviewIssues.length > 0 ? (
        <div className="info-block">
          <span className="meta">Extraction flags</span>
          <ul className="detail-list">
            {reviewIssues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {detail?.files.length ? (
        <div className="info-block">
          <span className="meta">Files</span>
          <div className="stack tight">
            {detail.files.map((file) => (
              <div className="info-row" key={file.id}>
                <span>{file.fileName}</span>
                {file.url ? (
                  <a href={file.url} rel="noreferrer" target="_blank">
                    Open
                  </a>
                ) : (
                  <span className="meta">{file.mimeType}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {latestSync ? (
        <div className="info-block">
          <span className="meta">Latest sync</span>
          <div className="info-row">
            <span>{latestSync.target}</span>
            <span className="meta">
              {formatStatusLabel(latestSync.state)} | {formatDateTime(latestSync.updatedAt)}
            </span>
          </div>
        </div>
      ) : null}

      <div className="action-grid">
        <a className="action-link" href={productLinks.home} rel="noreferrer" target="_blank">
          Open app
        </a>
        <button className="secondary-button" onClick={onOpenOptions} type="button">
          Options
        </button>
      </div>
    </section>
  );
};

const OverviewPanels = ({
  bootstrap,
  connectors,
  preferences,
  onOpenOptions,
  onLogout,
}: {
  bootstrap: WorkspaceBootstrap | null;
  connectors: ConnectorSetting[];
  preferences: UserPreferences;
  onOpenOptions: () => void;
  onLogout: () => void;
}) => {
  const enabledConnectors = connectors.filter((connector) => connector.enabled);
  const recentDocuments = bootstrap?.recentDocuments.slice(0, 3) ?? [];

  return (
    <div className="view-grid">
      <section className="panel stack">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Queue snapshot</p>
            <h2>Review flow at a glance</h2>
          </div>
          <p className="muted">
            Keep the important states visible without cramming the whole queue into one
            surface.
          </p>
        </div>
        <StatSummaryGrid counts={bootstrap?.counts ?? {}} />
      </section>

      <section className="panel stack">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Recent captures</p>
            <h2>Latest activity</h2>
          </div>
          <p className="muted">
            Recent uploads stay visible here while the queue view handles the drill-down.
          </p>
        </div>
        {recentDocuments.length > 0 ? (
          <div className="document-list">
            {recentDocuments.map((document) => (
              <div className="document-row" key={document.id}>
                <div className="document-row-top">
                  <strong>{document.vendorName ?? "Unclassified vendor"}</strong>
                  <StatusBadge status={document.status} />
                </div>
                <div className="document-row-bottom">
                  <span className="meta document-detail-line">
                    {document.invoiceNumber ?? document.id}
                  </span>
                  <span className="meta document-detail-line">
                    {formatAmount(document.total, document.currency, preferences.showAmounts)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">No captures have been saved in this workspace yet.</p>
        )}
      </section>

      <section className="panel stack">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Workspace</p>
            <h2>Quick actions</h2>
          </div>
          <p className="muted">
            Jump to the full app, open settings, or sign out without leaving the extension.
          </p>
        </div>
        <div className="action-grid">
          <a className="action-link" href={productLinks.home} rel="noreferrer" target="_blank">
            Open app
          </a>
          <button className="secondary-button" onClick={onOpenOptions} type="button">
            Open options
          </button>
          <a
            className="action-link subtle"
            href={productLinks.demoPortal}
            rel="noreferrer"
            target="_blank"
          >
            Demo portal
          </a>
          <button className="secondary-button" onClick={onLogout} type="button">
            Sign out
          </button>
        </div>
        <div className="connector-overview">
          <span className="meta">Active coverage</span>
          <strong>
            {enabledConnectors.length} of {connectors.length}
          </strong>
          <p className="muted">
            {enabledConnectors.length > 0
              ? enabledConnectors
                  .slice(0, 3)
                  .map((connector) => connector.name)
                  .join(", ")
              : "No portals enabled"}
          </p>
        </div>
      </section>
    </div>
  );
};

const ControlsPanels = ({
  connectors,
  preferences,
  onOpenOptions,
  onLogout,
}: {
  connectors: ConnectorSetting[];
  preferences: UserPreferences;
  onOpenOptions: () => void;
  onLogout: () => void;
}) => {
  const enabledConnectors = connectors.filter((connector) => connector.enabled);
  const disabledConnectors = connectors.filter((connector) => !connector.enabled);

  return (
    <div className="view-grid">
      <section className="panel stack">
        <div className="section-heading">
          <div>
            <p className="eyebrow">User preferences</p>
            <h2>Current setup</h2>
          </div>
          <p className="muted">
            The options page controls the default section, queue grouping, and density.
          </p>
        </div>
        <div className="summary-grid">
          {preferenceSummary(preferences).map((item) => (
            <div className="summary-card" key={item.label}>
              <span className="meta">{item.label}</span>
              <strong>{item.value}</strong>
            </div>
          ))}
        </div>
        <button className="secondary-button" onClick={onOpenOptions} type="button">
          Edit preferences
        </button>
      </section>

      <section className="panel stack">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Portal coverage</p>
            <h2>Connector scope</h2>
          </div>
          <p className="muted">
            Check active coverage at a glance, then manage it from options.
          </p>
        </div>
        <div className="stack tight">
          <div className="info-row">
            <span>Enabled</span>
            <span className="meta">{enabledConnectors.length}</span>
          </div>
          <div className="info-row">
            <span>Disabled</span>
            <span className="meta">{disabledConnectors.length}</span>
          </div>
        </div>
        <div className="stack tight">
          {connectors.slice(0, 4).map((connector) => (
            <div className="info-row" key={connector.code}>
              <span>{connector.name}</span>
              <span className="meta">{connector.enabled ? "Enabled" : "Disabled"}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel stack">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Actions</p>
            <h2>Open the right surface</h2>
          </div>
          <p className="muted">
            Start here for quick routing, then move into the full app only when needed.
          </p>
        </div>
        <ExternalLinkRow
          links={[
            { href: productLinks.home, label: "Dashboard" },
            { href: productLinks.support, label: "Support" },
            { href: productLinks.demoPortal, label: "Demo portal" },
          ]}
        />
        <button className="secondary-button" onClick={onLogout} type="button">
          Sign out
        </button>
      </section>
    </div>
  );
};

export const WorkspaceHome = ({
  variant,
  session,
  bootstrap,
  connectors,
  documents,
  preferences,
  onOpenOptions,
  onLogout,
}: {
  variant: "popup" | "sidepanel";
  session: SessionState;
  bootstrap: WorkspaceBootstrap | null;
  connectors: ConnectorSetting[];
  documents: QueueDocument[];
  preferences: UserPreferences;
  onOpenOptions: () => void;
  onLogout: () => void;
}) => {
  const defaultView =
    variant === "popup"
      ? preferences.popupDefaultView
      : preferences.sidepanelDefaultView;
  const [viewOverride, setViewOverride] = useState<SurfaceView | null>(null);
  const view = viewOverride ?? defaultView;
  const [focusOverride, setFocusOverride] = useState<QueueFocus | null>(null);
  const focus = focusOverride ?? preferences.defaultQueueFocus;
  const [search, setSearch] = useState("");
  const [requestedDocumentId, setRequestedDocumentId] = useState<string | null>(null);
  const [detailState, setDetailState] = useState<{
    documentId: string;
    detail: QueueDocumentDetail | null;
    error: string | null;
  } | null>(null);
  const deferredSearch = useDeferredValue(search);

  const connectorNameByCode = useMemo(
    () => new Map(connectors.map((connector) => [connector.code, connector.name])),
    [connectors],
  );

  const filteredDocuments = useMemo(
    () =>
      documents.filter(
        (document) =>
          matchesFocus(document, focus) && matchesSearch(document, deferredSearch),
      ),
    [deferredSearch, documents, focus],
  );

  const groupedDocuments = useMemo(
    () =>
      groupDocuments(filteredDocuments, preferences.queueGrouping, connectorNameByCode),
    [connectorNameByCode, filteredDocuments, preferences.queueGrouping],
  );

  const selectedDocumentId = useMemo(
    () =>
      filteredDocuments.some((document) => document.id === requestedDocumentId)
        ? requestedDocumentId
        : filteredDocuments[0]?.id ?? null,
    [filteredDocuments, requestedDocumentId],
  );

  const selectedDocument = useMemo(
    () => documents.find((document) => document.id === selectedDocumentId) ?? null,
    [documents, selectedDocumentId],
  );

  useEffect(() => {
    if (!selectedDocumentId) {
      return;
    }

    let cancelled = false;

    void backgroundRequest<QueueDocumentDetail>({
      type: "documents/detail",
      payload: { id: selectedDocumentId },
    })
      .then((detail) => {
        if (cancelled) {
          return;
        }

        setDetailState({
          documentId: selectedDocumentId,
          detail,
          error: null,
        });
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }

        setDetailState({
          documentId: selectedDocumentId,
          detail: null,
          error:
            error instanceof Error ? error.message : "Unable to load document detail.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [selectedDocumentId]);

  const enabledConnectors = connectors.filter((connector) => connector.enabled);
  const selectedDetail =
    detailState?.documentId === selectedDocumentId ? detailState.detail : null;
  const detailError =
    detailState?.documentId === selectedDocumentId ? detailState.error : null;
  const detailLoading = Boolean(
    selectedDocumentId && detailState?.documentId !== selectedDocumentId,
  );

  return (
    <>
      <section className="panel hero-panel stack">
        <div className="hero-header">
          <div className="stack tight">
            <p className="eyebrow">LedgerFetch</p>
            <h1>{session.activeWorkspace.name}</h1>
            <p className="lede">{session.user.email}</p>
          </div>
          <button className="secondary-button" onClick={onOpenOptions} type="button">
            Options
          </button>
        </div>
        <div className="meta-row">
          <span className="meta-pill">{session.activeWorkspace.billingPlan} plan</span>
          <span className="meta-pill">{enabledConnectors.length} active portals</span>
          <span className="meta-pill">{bootstrap?.integrations.length ?? 0} live targets</span>
        </div>
        <SurfaceNav
          onChange={(nextView) => {
            startTransition(() => {
              setViewOverride(nextView);
            });
          }}
          value={view}
        />
      </section>

      {view === "overview" ? (
        <OverviewPanels
          bootstrap={bootstrap}
          connectors={connectors}
          onLogout={onLogout}
          onOpenOptions={onOpenOptions}
          preferences={preferences}
        />
      ) : null}

      {view === "queue" ? (
        <section className="panel stack">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Review queue</p>
              <h2>Filter, group, and inspect documents in one place</h2>
            </div>
            <p className="muted">
              Group by{" "}
              {preferences.queueGrouping === "connector"
                ? "portal"
                : preferences.queueGrouping === "status"
                  ? "status"
                  : "list"}
              , then inspect one document without leaving the extension.
            </p>
          </div>
          <div className="queue-toolbar">
            <input
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search vendor, invoice, or connector"
              value={search}
            />
            <QueueFocusBar
              onChange={(nextFocus) => {
                startTransition(() => {
                  setFocusOverride(nextFocus);
                });
              }}
              value={focus}
            />
          </div>
          {filteredDocuments.length > 0 ? (
            <div className="queue-layout">
              <QueueList
                groupedDocuments={groupedDocuments}
                onSelectDocument={(documentId) => {
                  startTransition(() => {
                    setRequestedDocumentId(documentId);
                  });
                }}
                preferences={preferences}
                selectedDocumentId={selectedDocumentId}
              />
              <DocumentInspector
                detail={selectedDetail}
                error={detailError}
                fallbackDocument={selectedDocument}
                isLoading={detailLoading}
                onOpenOptions={onOpenOptions}
                preferences={preferences}
              />
            </div>
          ) : (
            <div className="empty-state">
              <strong>No documents match these filters.</strong>
              <p className="muted">
                Adjust the focus chips or search terms to broaden the queue.
              </p>
            </div>
          )}
        </section>
      ) : null}

      {view === "controls" ? (
        <ControlsPanels
          connectors={connectors}
          onLogout={onLogout}
          onOpenOptions={onOpenOptions}
          preferences={preferences}
        />
      ) : null}

      {preferences.showDisclosure ? <ExtensionDisclosure compact={view !== "controls"} /> : null}
    </>
  );
};
