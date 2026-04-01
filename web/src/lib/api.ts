import type {
  ConnectorDescriptor,
  ReviewDocumentInput,
  SearchDocumentsInput,
} from "@ledgerfetch/shared";

const API_ORIGIN = import.meta.env.VITE_API_ORIGIN ?? "http://localhost:4000";
const SESSION_KEY = "ledgerfetch.session.v1";

export type DocumentExtractedData = {
  strategy?: string;
  textPreview?: string;
  vendorName?: string | null;
  invoiceNumber?: string | null;
  reviewIssues?: string[];
  autoReadyThreshold?: number;
  duplicate?: {
    id: string;
    vendorName: string | null;
    invoiceNumber: string | null;
  } | null;
} | null;

export type DocumentAuditEvent = {
  id: string;
  action: string;
  objectType: string;
  objectId: string;
  metadata: unknown;
  actor: {
    id: string;
    email: string;
    displayName: string | null;
  } | null;
  createdAt: string;
};

export type DocumentVendorMemory = {
  sampleSize: number;
  lastSeenAt: string;
  preferredSyncDestination: string | null;
  preferredCurrency: string | null;
  preferredClientTag: string | null;
  preferredDueDays: number | null;
  examples: Array<{
    id: string;
    invoiceNumber: string | null;
    issueDate: string | null;
    dueDate: string | null;
    total: string | null;
    currency: string | null;
    clientTag: string | null;
    syncDestination: string | null;
    status: string;
    createdAt: string;
  }>;
} | null;

export type CurrencyTotal = {
  currency: string;
  total: string;
};

export type OperationsSummary = {
  windowDays: number;
  periodStart: string;
  periodEnd: string;
  processedDocuments: number;
  processedTotals: CurrencyTotal[];
  autoReadyCount: number;
  autoReadyRate: number | null;
  reviewRequiredCount: number;
  duplicateFlags: number;
  syncAttemptCount: number;
  syncSuccessCount: number;
  syncSuccessRate: number | null;
  needsReviewBacklog: number;
  readyBacklog: number;
  failedBacklog: number;
  exportsGenerated: number;
  connectedTargets: number;
  topVendors: Array<{
    name: string;
    documentCount: number;
    totals: CurrencyTotal[];
  }>;
};

export type SessionState = {
  token: string;
  user: {
    id: string;
    email: string;
    displayName: string | null;
  };
  activeWorkspace: {
    id: string;
    name: string;
    billingPlan: string;
  };
  workspaces: Array<{
    id: string;
    name: string;
    billingPlan: string;
    role: string;
  }>;
};

export const loadSession = (): SessionState | null => {
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as SessionState;
  } catch {
    localStorage.removeItem(SESSION_KEY);
    return null;
  }
};

export const saveSession = (session: SessionState) => {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
};

export const clearSession = () => {
  localStorage.removeItem(SESSION_KEY);
};

const request = async <T>(
  path: string,
  options: RequestInit = {},
  token?: string,
  workspaceId?: string,
) => {
  const response = await fetch(`${API_ORIGIN}${path}`, {
    ...options,
    headers: {
      ...(options.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(workspaceId ? { "x-workspace-id": workspaceId } : {}),
      ...(options.headers ?? {}),
    },
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    const validationIssues =
      typeof errorBody.error === "object" &&
      errorBody.error !== null &&
      "fieldErrors" in errorBody.error
        ? [
            ...(
              Array.isArray(
                (errorBody.error as { formErrors?: unknown }).formErrors,
              )
                ? (errorBody.error as { formErrors: unknown[] }).formErrors
                : []
            ),
            ...Object.values(
              (errorBody.error as { fieldErrors: Record<string, unknown> }).fieldErrors,
            ).flat(),
          ].filter((value: unknown): value is string => typeof value === "string")
        : [];
    const issues = Array.isArray(errorBody.issues)
      ? errorBody.issues.filter(
          (value: unknown): value is string => typeof value === "string",
        )
      : validationIssues;
    const message =
      typeof errorBody.error === "string"
        ? errorBody.error
        : issues.length > 0
          ? "Request validation failed"
          : `Request failed with ${response.status}`;
    const error = new Error(
      issues.length > 0 ? `${message}: ${issues.join("; ")}` : message,
    ) as Error & { issues?: string[] };
    if (issues.length > 0) {
      error.issues = issues;
    }
    throw error;
  }

  return (await response.json()) as T;
};

export const requestMagicLink = (input: {
  email: string;
  workspaceName?: string;
}) =>
  request<{
    ok: true;
    linkSentTo: string;
    mailPreviewUrl: string | null;
    debugToken: string | null;
  }>("/v1/auth/magic-link", {
    method: "POST",
    body: JSON.stringify(input),
  });

export const exchangeMagicLink = (token: string) =>
  request<SessionState>("/v1/auth/exchange", {
    method: "POST",
    body: JSON.stringify({ token }),
  });

export const fetchBootstrap = (session: SessionState) =>
  request<{
    user: SessionState["user"];
    workspace: {
      id: string;
      name: string;
      billingPlan: string;
      retentionDays: number;
      members: Array<{
        id: string;
        role: string;
        joinedAt: string;
        invitedAt: string | null;
        user: { email: string; displayName: string | null };
      }>;
      invites: Array<{
        id: string;
        email: string;
        role: string;
        createdAt: string;
        expiresAt: string;
        acceptedAt: string | null;
      }>;
    };
    recentDocuments: Array<{
      id: string;
      vendorName: string | null;
      invoiceNumber: string | null;
      issueDate: string | null;
      total: string | null;
      currency: string | null;
      status: string;
      connectorCode: string | null;
      createdAt: string;
    }>;
    counts: Record<string, number>;
    integrations: Array<{
      id: string;
      provider: string;
      tenantId: string;
      tenantName: string;
      tokenExpiresAt: string | null;
      updatedAt: string;
    }>;
    operationsSummary: OperationsSummary;
    activity: Array<{
      id: string;
      action: string;
      objectType: string;
      objectId: string;
      metadata: unknown;
      actor: {
        id: string;
        email: string;
        displayName: string | null;
      } | null;
      createdAt: string;
    }>;
  }>("/v1/bootstrap", {}, session.token, session.activeWorkspace.id);

export const fetchDocuments = (
  session: SessionState,
  filters: SearchDocumentsInput,
) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value != null && value !== "") {
      params.set(key, String(value));
    }
  }

  return request<
    Array<{
      id: string;
      vendorName: string | null;
      invoiceNumber: string | null;
      issueDate: string | null;
      dueDate: string | null;
      total: string | null;
      taxTotal: string | null;
      subtotal: string | null;
      currency: string | null;
      status: string;
      confidence: number | null;
      checksum: string;
      sourceUrl: string | null;
      connectorCode: string | null;
      clientTag: string | null;
      syncDestination: string | null;
      createdAt: string;
      updatedAt: string;
    }>
  >(`/v1/documents?${params.toString()}`, {}, session.token, session.activeWorkspace.id);
};

export const fetchDocument = (session: SessionState, documentId: string) =>
  request<{
    id: string;
    vendorName: string | null;
    invoiceNumber: string | null;
    issueDate: string | null;
    dueDate: string | null;
    total: string | null;
    taxTotal: string | null;
    subtotal: string | null;
    currency: string | null;
    status: string;
    confidence: number | null;
    checksum: string;
    sourceUrl: string | null;
    connectorCode: string | null;
    clientTag: string | null;
    syncDestination: string | null;
    createdAt: string;
    updatedAt: string;
    sourcePageTitle: string | null;
    needsReviewReason: string | null;
    extractedData: DocumentExtractedData;
    captureMetadata: unknown;
    reviewHistory: unknown;
    auditEvents: DocumentAuditEvent[];
    vendorMemory: DocumentVendorMemory;
    files: Array<{
      id: string;
      kind: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      pageCount: number | null;
      checksum: string;
      url: string | null;
    }>;
    syncJobs: Array<{
      id: string;
      target: string;
      state: string;
      externalId: string | null;
      errorCode: string | null;
      errorMessage: string | null;
      attempts: number;
      lastAttemptAt: string | null;
      createdAt: string;
      updatedAt: string;
    }>;
  }>(`/v1/documents/${documentId}`, {}, session.token, session.activeWorkspace.id);

export const reviewDocument = (
  session: SessionState,
  documentId: string,
  payload: ReviewDocumentInput,
) =>
  request(`/v1/documents/${documentId}/review`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  }, session.token, session.activeWorkspace.id);

export const uploadDocument = (
  session: SessionState,
  file: File,
  metadata: {
    connectorCode?: string;
    sourceUrl?: string;
    captureMethod: string;
    captureEvidence: Record<string, unknown>;
  },
) => {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("metadata", JSON.stringify(metadata));

  return request("/v1/documents/upload", {
    method: "POST",
    body: formData,
  }, session.token, session.activeWorkspace.id);
};

export const fetchConnectors = (session: SessionState) =>
  request<Array<ConnectorDescriptor & { enabled: boolean }>>(
    "/v1/connectors",
    {},
    session.token,
    session.activeWorkspace.id,
  );

export const setConnectorEnabled = (
  session: SessionState,
  code: string,
  enabled: boolean,
) =>
  request(`/v1/connectors/${code}`, {
    method: "PATCH",
    body: JSON.stringify({ enabled }),
  }, session.token, session.activeWorkspace.id);

export const createExport = (
  session: SessionState,
  filters: SearchDocumentsInput,
) =>
  request("/v1/exports", {
    method: "POST",
    body: JSON.stringify(filters),
  }, session.token, session.activeWorkspace.id);

export const fetchExports = (session: SessionState) =>
  request<
    Array<{
      id: string;
      status: string;
      createdAt: string;
      completedAt: string | null;
      downloadUrl: string | null;
    }>
  >("/v1/exports", {}, session.token, session.activeWorkspace.id);

export const inviteMember = (
  session: SessionState,
  email: string,
  role: string,
) =>
  request("/v1/workspaces/invites", {
    method: "POST",
    body: JSON.stringify({ email, role }),
  }, session.token, session.activeWorkspace.id);

export const switchWorkspace = (session: SessionState, workspaceId: string) =>
  request<{
    workspace: {
      id: string;
      name: string;
      billingPlan: string;
      role: string;
    };
  }>("/v1/auth/switch-workspace", {
    method: "POST",
    body: JSON.stringify({ workspaceId }),
  }, session.token, session.activeWorkspace.id);

export const logout = (session: SessionState) =>
  request("/v1/auth/logout", { method: "POST" }, session.token, session.activeWorkspace.id);

export const startIntegration = (
  session: SessionState,
  provider: "quickbooks" | "xero",
) =>
  request<{ authorizationUrl: string }>(
    `/v1/integrations/${provider}/start`,
    {},
    session.token,
    session.activeWorkspace.id,
  );
