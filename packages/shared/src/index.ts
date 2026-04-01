import { z } from "zod";

const amountInputSchema = z
  .string()
  .trim()
  .regex(/^-?\d+(?:\.\d{1,2})?$/);
const optionalAmountInputSchema = amountInputSchema.nullable();
const optionalDateInputSchema = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)))
  .nullable();

export const workspaceRoleSchema = z.enum(["OWNER", "ADMIN", "MEMBER"]);
export const documentStatusSchema = z.enum([
  "CAPTURED",
  "PROCESSING",
  "NEEDS_REVIEW",
  "READY_TO_SYNC",
  "SYNCED",
  "FAILED",
  "ARCHIVED",
]);
export const captureMethodSchema = z.enum([
  "PDF_DOWNLOAD",
  "IMAGE_RECEIPT",
  "PRINT_TO_PDF",
  "HTML_TO_PDF",
  "MANUAL_UPLOAD",
]);
export const syncTargetSchema = z.enum(["QUICKBOOKS", "XERO", "CSV"]);
export const syncStateSchema = z.enum([
  "PENDING",
  "PROCESSING",
  "SUCCEEDED",
  "FAILED",
]);

export const connectorDescriptorSchema = z.object({
  code: z.string(),
  name: z.string(),
  description: z.string(),
  hostPatterns: z.array(z.string()),
  version: z.string(),
  enabledByDefault: z.boolean().default(true),
  selectorHints: z
    .object({
      actionButtons: z.array(z.string()).default([]),
      invoiceLinks: z.array(z.string()).default([]),
      amountNodes: z.array(z.string()).default([]),
    })
    .default({
      actionButtons: [],
      invoiceLinks: [],
      amountNodes: [],
    }),
});

export const documentSummarySchema = z.object({
  id: z.string(),
  vendorName: z.string().nullable(),
  invoiceNumber: z.string().nullable(),
  issueDate: z.string().nullable(),
  dueDate: z.string().nullable(),
  total: z.string().nullable(),
  taxTotal: z.string().nullable(),
  subtotal: z.string().nullable(),
  currency: z.string().nullable(),
  status: documentStatusSchema,
  confidence: z.number().nullable(),
  checksum: z.string(),
  sourceUrl: z.string().nullable(),
  connectorCode: z.string().nullable(),
  clientTag: z.string().nullable(),
  syncDestination: syncTargetSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const reviewDocumentInputSchema = z.object({
  vendorName: z.string().trim().min(1),
  invoiceNumber: z.string().trim().min(1),
  issueDate: optionalDateInputSchema,
  dueDate: optionalDateInputSchema,
  subtotal: optionalAmountInputSchema,
  taxTotal: optionalAmountInputSchema,
  total: optionalAmountInputSchema,
  currency: z.string().trim().nullable(),
  clientTag: z.string().trim().nullable(),
  syncDestination: syncTargetSchema.nullable(),
  markReady: z.boolean().default(false),
});

export const inviteWorkspaceMemberSchema = z.object({
  email: z.email(),
  role: workspaceRoleSchema,
});

export const searchDocumentsSchema = z.object({
  query: z.string().trim().optional(),
  vendor: z.string().trim().optional(),
  status: documentStatusSchema.optional(),
  connectorCode: z.string().trim().optional(),
  syncDestination: syncTargetSchema.optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  minTotal: z.string().optional(),
  maxTotal: z.string().optional(),
});

export const captureUploadInputSchema = z.object({
  connectorCode: z.string().optional(),
  sourceUrl: z.string().url().optional(),
  captureMethod: captureMethodSchema,
  captureEvidence: z.record(z.string(), z.unknown()).default({}),
});

export const authRequestMagicLinkSchema = z.object({
  email: z.email(),
  workspaceName: z.string().trim().min(2).max(80).optional(),
});

export const authExchangeSchema = z.object({
  token: z.string().min(10),
});

export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>;
export type DocumentStatus = z.infer<typeof documentStatusSchema>;
export type CaptureMethod = z.infer<typeof captureMethodSchema>;
export type SyncTarget = z.infer<typeof syncTargetSchema>;
export type SyncState = z.infer<typeof syncStateSchema>;
export type ConnectorDescriptor = z.infer<typeof connectorDescriptorSchema>;
export type DocumentSummary = z.infer<typeof documentSummarySchema>;
export type ReviewDocumentInput = z.infer<typeof reviewDocumentInputSchema>;
export type InviteWorkspaceMemberInput = z.infer<
  typeof inviteWorkspaceMemberSchema
>;
export type SearchDocumentsInput = z.infer<typeof searchDocumentsSchema>;
export type CaptureUploadInput = z.infer<typeof captureUploadInputSchema>;
export type AuthRequestMagicLinkInput = z.infer<
  typeof authRequestMagicLinkSchema
>;
export type AuthExchangeInput = z.infer<typeof authExchangeSchema>;
export type DocumentReadinessInput = {
  vendorName: string | null | undefined;
  invoiceNumber: string | null | undefined;
  issueDate: string | Date | null | undefined;
  dueDate: string | Date | null | undefined;
  subtotal: string | number | null | undefined;
  taxTotal: string | number | null | undefined;
  total: string | number | null | undefined;
};

export const queueNames = {
  documentProcessing: "document-processing",
  documentExport: "document-export",
  documentSync: "document-sync",
} as const;

const parseOptionalNumber = (value: string | number | null | undefined) => {
  if (value == null || value === "") {
    return null;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  const normalized = value.trim();
  if (!normalized) {
    return null;
  }

  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

const parseOptionalDate = (value: string | Date | null | undefined) => {
  if (value == null || value === "") {
    return null;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const amountsReconcile = (
  subtotal: string | number | null | undefined,
  taxTotal: string | number | null | undefined,
  total: string | number | null | undefined,
) => {
  const parsedSubtotal = parseOptionalNumber(subtotal);
  const parsedTaxTotal = parseOptionalNumber(taxTotal);
  const parsedTotal = parseOptionalNumber(total);

  if (parsedSubtotal == null || parsedTaxTotal == null || parsedTotal == null) {
    return true;
  }

  return Math.abs(parsedSubtotal + parsedTaxTotal - parsedTotal) < 0.02;
};

export const buildDocumentReadinessIssues = (
  input: DocumentReadinessInput,
) => {
  const issues: string[] = [];
  const vendorName = input.vendorName?.trim() ?? "";
  const invoiceNumber = input.invoiceNumber?.trim() ?? "";
  const issueDate = parseOptionalDate(input.issueDate);
  const dueDate = parseOptionalDate(input.dueDate);
  const total = parseOptionalNumber(input.total);

  if (!vendorName) {
    issues.push("Vendor name is required");
  }

  if (!invoiceNumber) {
    issues.push("Invoice number is required");
  }

  if (total == null) {
    issues.push("Total amount is required");
  } else if (total <= 0) {
    issues.push("Total amount must be greater than zero");
  }

  if (issueDate == null && input.issueDate != null && input.issueDate !== "") {
    issues.push("Issue date must be a valid date");
  }

  if (dueDate == null && input.dueDate != null && input.dueDate !== "") {
    issues.push("Due date must be a valid date");
  }

  if (issueDate != null && dueDate != null && dueDate.getTime() < issueDate.getTime()) {
    issues.push("Due date cannot be earlier than the issue date");
  }

  if (!amountsReconcile(input.subtotal, input.taxTotal, input.total)) {
    issues.push("Subtotal plus tax must equal the total");
  }

  return issues;
};

export const isDocumentReadyForSync = (input: DocumentReadinessInput) =>
  buildDocumentReadinessIssues(input).length === 0;

const escapeRegex = (value: string) =>
  value.replace(/[|\\{}()[\]^$+?.]/g, "\\$&");

export const matchesHostPattern = (input: string | URL, pattern: string) => {
  const url = typeof input === "string" ? new URL(input) : input;
  const match = pattern.match(/^(\*|http|https):\/\/([^/]+)(\/.*)$/);

  if (!match) {
    return false;
  }

  const [, scheme, hostPattern, pathPattern] = match;

  if (!scheme || !hostPattern || !pathPattern || !pathPattern.startsWith("/")) {
    return false;
  }

  if (scheme !== "*" && `${scheme}:` !== url.protocol) {
    return false;
  }

  if (hostPattern === "*") {
    return true;
  }

  if (hostPattern.startsWith("*.")) {
    const bareHost = hostPattern.slice(2);
    if (url.hostname !== bareHost && !url.hostname.endsWith(`.${bareHost}`)) {
      return false;
    }
  } else if (url.host !== hostPattern) {
    return false;
  }

  const pathRegex = new RegExp(`^${escapeRegex(pathPattern).replaceAll("*", ".*")}$`);
  return pathRegex.test(url.pathname);
};

export const defaultConnectors: ConnectorDescriptor[] = [
  {
    code: "ledgerfetch-demo",
    name: "LedgerFetch Demo Portal",
    description:
      "Lets reviewers and prospects test browser capture on LedgerFetch's public demo invoice page.",
    hostPatterns: ["https://ledgerfetch.promptshieldapp.co.uk/demo/*"],
    version: "1.0.0",
    enabledByDefault: true,
    selectorHints: {
      actionButtons: ["a[href*='ledgerfetch-demo-invoice.pdf']", "a[href*='invoice']"],
      invoiceLinks: ["a[href$='.pdf']", "a[href*='invoice']"],
      amountNodes: [".demo-total", "[data-demo='invoice-total']", "strong"],
    },
  },
  {
    code: "openai",
    name: "OpenAI Billing",
    description:
      "Captures invoice downloads from the OpenAI billing and invoices surfaces.",
    hostPatterns: ["https://platform.openai.com/*", "https://pay.openai.com/*"],
    version: "1.0.0",
    enabledByDefault: true,
    selectorHints: {
      actionButtons: [
        "a[href*='invoice']",
        "button[data-testid*='invoice']",
        "button[aria-label*='invoice']",
      ],
      invoiceLinks: ["a[href$='.pdf']", "a[href*='invoice']", "a[href*='receipt']"],
      amountNodes: ["[data-testid*='amount']", "[class*='amount']", "td"],
    },
  },
  {
    code: "stripe",
    name: "Stripe Billing",
    description:
      "Captures receipts and invoices exposed in Stripe-hosted billing pages.",
    hostPatterns: ["https://billing.stripe.com/*", "https://dashboard.stripe.com/*"],
    version: "1.0.0",
    enabledByDefault: true,
    selectorHints: {
      actionButtons: [
        "a[href*='invoice']",
        "a[href$='.pdf']",
        "button[data-testid*='receipt']",
      ],
      invoiceLinks: [
        "a[href$='.pdf']",
        "a[href*='/receipts/']",
        "a[href*='/invoices/']",
      ],
      amountNodes: ["[data-testid*='amount']", "[class*='Amount']", "strong"],
    },
  },
  {
    code: "aws",
    name: "AWS Billing",
    description:
      "Captures billing statements and invoice PDFs from the AWS billing console.",
    hostPatterns: ["https://console.aws.amazon.com/*", "https://*.console.aws.amazon.com/*"],
    version: "1.0.0",
    enabledByDefault: true,
    selectorHints: {
      actionButtons: [
        "a[href*='invoice']",
        "button[aria-label*='Download']",
        "button[data-testid*='download']",
      ],
      invoiceLinks: ["a[href$='.pdf']", "a[href*='invoice']"],
      amountNodes: ["[data-testid*='total']", "td", "[class*='currency']"],
    },
  },
  {
    code: "google-ads",
    name: "Google Ads",
    description:
      "Captures billing statements from Google Ads account billing views.",
    hostPatterns: ["https://ads.google.com/*", "https://payments.google.com/*"],
    version: "1.0.0",
    enabledByDefault: true,
    selectorHints: {
      actionButtons: [
        "a[href*='statement']",
        "a[href*='invoice']",
        "button[aria-label*='Download']",
      ],
      invoiceLinks: ["a[href$='.pdf']", "a[href*='statement']", "a[href*='invoice']"],
      amountNodes: ["[data-field*='amount']", "td", "[class*='currency']"],
    },
  },
  {
    code: "adobe",
    name: "Adobe",
    description:
      "Captures subscription invoices from Adobe account billing pages.",
    hostPatterns: ["https://account.adobe.com/*", "https://commerce.adobe.com/*"],
    version: "1.0.0",
    enabledByDefault: true,
    selectorHints: {
      actionButtons: [
        "a[href*='invoice']",
        "button[aria-label*='invoice']",
        "button[data-testid*='download']",
      ],
      invoiceLinks: ["a[href$='.pdf']", "a[href*='invoice']", "a[href*='receipt']"],
      amountNodes: ["[data-testid*='amount']", "[class*='Price']", "strong"],
    },
  },
];

export const connectorByCode = new Map(
  defaultConnectors.map((connector) => [connector.code, connector]),
);
