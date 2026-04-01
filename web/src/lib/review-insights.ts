import type {
  DocumentAuditEvent,
  DocumentVendorMemory,
} from "./api";

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const compactWhitespace = (value: string) => value.replace(/\s+/g, " ").trim();

const getDateVariants = (isoDate: string | null) => {
  if (!isoDate) {
    return [];
  }

  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return [];
  }

  const pad = (value: number) => String(value).padStart(2, "0");
  const day = pad(date.getUTCDate());
  const month = pad(date.getUTCMonth() + 1);
  const year = String(date.getUTCFullYear());
  const shortMonth = date.toLocaleDateString("en-GB", {
    timeZone: "UTC",
    month: "short",
  });
  const longMonth = date.toLocaleDateString("en-GB", {
    timeZone: "UTC",
    month: "long",
  });

  return [
    `${year}-${month}-${day}`,
    `${day}/${month}/${year}`,
    `${day}-${month}-${year}`,
    `${day} ${shortMonth} ${year}`,
    `${day} ${longMonth} ${year}`,
  ];
};

const getAmountVariants = (amount: string | null) => {
  if (!amount) {
    return [];
  }

  const numeric = Number.parseFloat(amount);
  if (Number.isNaN(numeric)) {
    return [amount];
  }

  return [
    amount,
    numeric.toFixed(2),
    numeric.toString(),
    numeric.toLocaleString("en-GB", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }),
  ];
};

const findSnippet = (text: string, candidates: string[]) => {
  const normalizedText = compactWhitespace(text);
  for (const candidate of candidates) {
    const normalizedCandidate = compactWhitespace(candidate);
    if (!normalizedCandidate) {
      continue;
    }

    const match = new RegExp(escapeRegExp(normalizedCandidate), "i").exec(
      normalizedText,
    );
    if (!match?.index && match?.index !== 0) {
      continue;
    }

    const start = Math.max(0, match.index - 72);
    const end = Math.min(
      normalizedText.length,
      match.index + normalizedCandidate.length + 72,
    );
    const prefix = start > 0 ? "..." : "";
    const suffix = end < normalizedText.length ? "..." : "";
    return `${prefix}${normalizedText.slice(start, end)}${suffix}`;
  }

  return null;
};

export const buildReviewHighlightTerms = (input: {
  vendorName: string | null;
  invoiceNumber: string | null;
  issueDate: string | null;
  dueDate: string | null;
  total: string | null;
}) => {
  const terms = new Set<string>();

  for (const value of [
    input.vendorName,
    input.invoiceNumber,
    ...getDateVariants(input.issueDate),
    ...getDateVariants(input.dueDate),
    ...getAmountVariants(input.total),
  ]) {
    const normalized = value?.trim();
    if (normalized) {
      terms.add(normalized);
    }
  }

  return [...terms];
};

export const buildFieldEvidence = (
  textPreview: string | undefined,
  input: {
    vendorName: string | null;
    invoiceNumber: string | null;
    issueDate: string | null;
    dueDate: string | null;
    total: string | null;
  },
) => {
  if (!textPreview) {
    return [];
  }

  const fields = [
    {
      label: "Vendor",
      value: input.vendorName,
      candidates: input.vendorName ? [input.vendorName] : [],
    },
    {
      label: "Invoice number",
      value: input.invoiceNumber,
      candidates: input.invoiceNumber ? [input.invoiceNumber] : [],
    },
    {
      label: "Issue date",
      value: input.issueDate,
      candidates: getDateVariants(input.issueDate),
    },
    {
      label: "Due date",
      value: input.dueDate,
      candidates: getDateVariants(input.dueDate),
    },
    {
      label: "Total",
      value: input.total,
      candidates: getAmountVariants(input.total),
    },
  ];

  return fields
    .map((field) => ({
      label: field.label,
      value: field.value,
      snippet: findSnippet(textPreview, field.candidates),
    }))
    .filter((field) => field.value || field.snippet);
};

export const buildTimelineTitle = (event: DocumentAuditEvent) => {
  switch (event.action) {
    case "document.captured":
      return "Captured";
    case "document.processing.started":
      return "Extraction started";
    case "document.processing.completed":
      return "Extraction completed";
    case "document.processing.failed":
      return "Extraction failed";
    case "document.review.updated":
      return "Review updated";
    case "document.sync.queued":
      return "Sync queued";
    case "document.sync.started":
      return "Sync started";
    case "document.sync.succeeded":
      return "Sync succeeded";
    case "document.sync.failed":
      return "Sync failed";
    default:
      return event.action;
  }
};

export const buildTimelineDescription = (event: DocumentAuditEvent) => {
  const metadata =
    event.metadata && typeof event.metadata === "object"
      ? (event.metadata as Record<string, unknown>)
      : null;

  switch (event.action) {
    case "document.processing.completed":
      return [
        metadata?.strategy ? `Strategy: ${metadata.strategy}` : null,
        metadata?.confidence != null ? `Confidence: ${metadata.confidence}%` : null,
        metadata?.status ? `Result: ${metadata.status}` : null,
      ]
        .filter(Boolean)
        .join(" | ");
    case "document.processing.failed":
      return typeof metadata?.reason === "string" ? metadata.reason : "";
    case "document.review.updated":
      return typeof metadata?.markReady === "boolean"
        ? metadata.markReady
          ? "Marked ready for sync"
          : "Saved as needing review"
        : "";
    case "document.sync.queued":
    case "document.sync.started":
      return typeof metadata?.target === "string" ? `Target: ${metadata.target}` : "";
    case "document.sync.succeeded":
      return [
        typeof metadata?.target === "string" ? `Target: ${metadata.target}` : null,
        typeof metadata?.externalId === "string"
          ? `External ID: ${metadata.externalId}`
          : null,
      ]
        .filter(Boolean)
        .join(" | ");
    case "document.sync.failed":
      return [
        typeof metadata?.target === "string" ? `Target: ${metadata.target}` : null,
        typeof metadata?.errorMessage === "string" ? metadata.errorMessage : null,
      ]
        .filter(Boolean)
        .join(" | ");
    default:
      return "";
  }
};

export const buildActorLabel = (event: DocumentAuditEvent) =>
  event.actor?.displayName?.trim() ||
  event.actor?.email ||
  "LedgerFetch";

export const buildVendorMemorySummary = (
  vendorMemory: DocumentVendorMemory,
) => {
  if (!vendorMemory) {
    return [];
  }

  return [
    vendorMemory.preferredSyncDestination
      ? {
          label: "Sync target",
          value: vendorMemory.preferredSyncDestination,
        }
      : null,
    vendorMemory.preferredCurrency
      ? {
          label: "Currency",
          value: vendorMemory.preferredCurrency,
        }
      : null,
    vendorMemory.preferredClientTag
      ? {
          label: "Client tag",
          value: vendorMemory.preferredClientTag,
        }
      : null,
    vendorMemory.preferredDueDays != null
      ? {
          label: "Due offset",
          value: `${vendorMemory.preferredDueDays} days`,
        }
      : null,
  ].filter((value): value is { label: string; value: string } => Boolean(value));
};

