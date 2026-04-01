import type {
  AuditEvent,
  Connector,
  Decimal,
  Document,
  DocumentFile,
  SyncJob,
  Workspace,
  WorkspaceInvite,
  WorkspaceMember,
} from "@ledgerfetch/database";

const toIso = (value: Date | null) => value?.toISOString() ?? null;
const toDecimalString = (value: Decimal | null) => value?.toString() ?? null;

export const serializeDocumentSummary = (
  document: Document & { connector: Connector | null },
) => ({
  id: document.id,
  vendorName: document.vendorName,
  invoiceNumber: document.invoiceNumber,
  issueDate: toIso(document.issueDate),
  dueDate: toIso(document.dueDate),
  total: toDecimalString(document.total),
  taxTotal: toDecimalString(document.taxTotal),
  subtotal: toDecimalString(document.subtotal),
  currency: document.currency,
  status: document.status,
  confidence: document.confidence ? Number(document.confidence) : null,
  checksum: document.checksum,
  sourceUrl: document.sourceUrl,
  connectorCode: document.connector?.code ?? null,
  clientTag: document.clientTag,
  syncDestination: document.syncDestination,
  createdAt: document.createdAt.toISOString(),
  updatedAt: document.updatedAt.toISOString(),
});

export const serializeDocumentDetail = (
  document: Document & {
    connector: Connector | null;
    files: DocumentFile[];
    syncJobs: SyncJob[];
  },
  fileUrls: Record<string, string>,
  options?: {
    auditEvents?: Array<ReturnType<typeof serializeAuditEvent>>;
    vendorMemory?: {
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
  },
) => ({
  ...serializeDocumentSummary(document),
  sourcePageTitle: document.sourcePageTitle,
  needsReviewReason: document.needsReviewReason,
  extractedData: document.extractedData,
  captureMetadata: document.captureMetadata,
  reviewHistory: document.reviewHistory,
  auditEvents: options?.auditEvents ?? [],
  vendorMemory: options?.vendorMemory ?? null,
  files: document.files.map((file) => ({
    id: file.id,
    kind: file.kind,
    fileName: file.fileName,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    pageCount: file.pageCount,
    checksum: file.checksum,
    url: fileUrls[file.id] ?? null,
  })),
  syncJobs: document.syncJobs.map((job) => ({
    id: job.id,
    target: job.target,
    state: job.state,
    externalId: job.externalId,
    errorCode: job.errorCode,
    errorMessage: job.errorMessage,
    attempts: job.attempts,
    lastAttemptAt: job.lastAttemptAt?.toISOString() ?? null,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  })),
});

export const serializeWorkspaceMember = (
  member: WorkspaceMember & { user: { email: string; displayName: string | null } },
) => ({
  id: member.id,
  role: member.role,
  joinedAt: member.joinedAt.toISOString(),
  invitedAt: member.invitedAt?.toISOString() ?? null,
  user: member.user,
});

export const serializeWorkspaceInvite = (invite: WorkspaceInvite) => ({
  id: invite.id,
  email: invite.email,
  role: invite.role,
  createdAt: invite.createdAt.toISOString(),
  expiresAt: invite.expiresAt.toISOString(),
  acceptedAt: invite.acceptedAt?.toISOString() ?? null,
});

export const serializeWorkspace = (
  workspace: Workspace,
  members: ReturnType<typeof serializeWorkspaceMember>[],
  invites: ReturnType<typeof serializeWorkspaceInvite>[],
) => ({
  id: workspace.id,
  name: workspace.name,
  billingPlan: workspace.billingPlan,
  retentionDays: workspace.retentionDays,
  members,
  invites,
  createdAt: workspace.createdAt.toISOString(),
  updatedAt: workspace.updatedAt.toISOString(),
});

export const serializeAuditEvent = (
  event: AuditEvent & {
    actor?: {
      id: string;
      email: string;
      displayName: string | null;
    } | null;
  },
) => ({
  id: event.id,
  action: event.action,
  objectType: event.objectType,
  objectId: event.objectId,
  metadata: event.metadata,
  actor: event.actor
    ? {
        id: event.actor.id,
        email: event.actor.email,
        displayName: event.actor.displayName,
      }
    : null,
  createdAt: event.createdAt.toISOString(),
});
