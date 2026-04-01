const API_ORIGIN = import.meta.env.VITE_API_ORIGIN ?? "http://localhost:4000";
const APP_ORIGIN = import.meta.env.VITE_APP_ORIGIN ?? API_ORIGIN;
const SESSION_KEY = "ledgerfetch.session.v1";
const PREFERENCES_KEY = "ledgerfetch.preferences.v1";

export type SurfaceView = "overview" | "queue" | "controls";
export type QueueGrouping = "status" | "connector" | "none";
export type QueueFocus = "all" | "attention" | "ready" | "failed";
export type DisplayDensity = "comfortable" | "compact";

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

export type UserPreferences = {
  density: DisplayDensity;
  popupDefaultView: SurfaceView;
  sidepanelDefaultView: SurfaceView;
  queueGrouping: QueueGrouping;
  defaultQueueFocus: QueueFocus;
  showDisclosure: boolean;
  showAmounts: boolean;
};

export type QueueDocument = {
  id: string;
  vendorName: string | null;
  invoiceNumber: string | null;
  total: string | null;
  currency: string | null;
  status: string;
  connectorCode: string | null;
  createdAt: string;
  updatedAt: string;
};

export type QueueDocumentDetail = {
  id: string;
  vendorName: string | null;
  invoiceNumber: string | null;
  issueDate: string | null;
  dueDate: string | null;
  total: string | null;
  currency: string | null;
  status: string;
  confidence: number | null;
  connectorCode: string | null;
  clientTag: string | null;
  syncDestination: string | null;
  sourcePageTitle: string | null;
  needsReviewReason: string | null;
  updatedAt: string;
  extractedData: {
    strategy?: string;
    reviewIssues?: string[];
  } | null;
  files: Array<{
    id: string;
    kind: string;
    fileName: string;
    mimeType: string;
    url: string | null;
  }>;
  syncJobs: Array<{
    id: string;
    target: string;
    state: string;
    updatedAt: string;
  }>;
};

export type ConnectorSetting = {
  code: string;
  name: string;
  description: string;
  enabled: boolean;
};

export type WorkspaceBootstrap = {
  workspace: {
    id: string;
    name: string;
    billingPlan: string;
    retentionDays: number;
  };
  counts: Record<string, number>;
  recentDocuments: QueueDocument[];
  integrations: Array<{
    id: string;
    provider: string;
    tenantName: string;
    tokenExpiresAt: string | null;
  }>;
};

const defaultUserPreferences: UserPreferences = {
  density: "comfortable",
  popupDefaultView: "overview",
  sidepanelDefaultView: "queue",
  queueGrouping: "status",
  defaultQueueFocus: "attention",
  showDisclosure: true,
  showAmounts: true,
};

const mergeUserPreferences = (
  value?: Partial<UserPreferences> | null,
): UserPreferences => ({
  ...defaultUserPreferences,
  ...(value ?? {}),
});

export const getDefaultUserPreferences = (): UserPreferences =>
  mergeUserPreferences();

export type BackgroundMessage =
  | {
      type: "auth/request-magic-link";
      payload: { email: string; workspaceName?: string };
    }
  | {
      type: "auth/exchange";
      payload: { token: string };
    }
  | { type: "auth/get-session" }
  | { type: "auth/logout" }
  | { type: "workspace/bootstrap" }
  | { type: "documents/list" }
  | { type: "documents/detail"; payload: { id: string } }
  | { type: "connectors/list" }
  | {
      type: "connectors/set-enabled";
      payload: { code: string; enabled: boolean };
    }
  | { type: "preferences/get" }
  | {
      type: "preferences/set";
      payload: Partial<UserPreferences>;
    }
  | {
      type: "capture/upload";
      payload: {
        fileName: string;
        mimeType: string;
        bytes: number[];
        metadata: Record<string, unknown>;
      };
    };

export type BackgroundEnvelope<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export const storage = {
  async getSession() {
    const result = await chrome.storage.local.get(SESSION_KEY);
    return (result[SESSION_KEY] as SessionState | undefined) ?? null;
  },
  async setSession(session: SessionState) {
    await chrome.storage.local.set({ [SESSION_KEY]: session });
  },
  async clearSession() {
    await chrome.storage.local.remove(SESSION_KEY);
  },
  async getPreferences() {
    const result = await chrome.storage.local.get(PREFERENCES_KEY);
    return mergeUserPreferences(
      (result[PREFERENCES_KEY] as Partial<UserPreferences> | undefined) ?? null,
    );
  },
  async setPreferences(preferences: Partial<UserPreferences>) {
    const current = await storage.getPreferences();
    const next = mergeUserPreferences({ ...current, ...preferences });
    await chrome.storage.local.set({ [PREFERENCES_KEY]: next });
    return next;
  },
};

export const productLinks = {
  home: APP_ORIGIN,
  support: `${APP_ORIGIN}/support`,
  privacy: `${APP_ORIGIN}/privacy`,
  terms: `${APP_ORIGIN}/terms`,
  demoPortal: `${APP_ORIGIN}/demo/portal`,
} as const;

export const backgroundRequest = async <T>(message: BackgroundMessage) => {
  const response = (await chrome.runtime.sendMessage(
    message,
  )) as BackgroundEnvelope<T>;
  if (!response.ok) {
    throw new Error(response.error);
  }

  return response.data;
};

export const apiRequest = async <T>(
  path: string,
  options: RequestInit = {},
  session?: SessionState | null,
) => {
  const response = await fetch(`${API_ORIGIN}${path}`, {
    ...options,
    headers: {
      ...(options.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...(session ? { Authorization: `Bearer ${session.token}` } : {}),
      ...(session ? { "x-workspace-id": session.activeWorkspace.id } : {}),
      ...(options.headers ?? {}),
    },
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(
      typeof payload.error === "string"
        ? payload.error
        : `Request failed with ${response.status}`,
    );
  }

  return (await response.json()) as T;
};
