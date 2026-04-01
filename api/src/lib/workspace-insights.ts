import type { DocumentStatus, SyncState, SyncTarget } from "@ledgerfetch/database";

type Decimalish = { toString(): string };

type RecentDocumentSource = {
  vendorName: string | null;
  total: Decimalish | null;
  currency: string | null;
  status: DocumentStatus;
  extractedData: unknown;
};

type RecentSyncJobSource = {
  state: SyncState;
};

type RecentExportJobSource = {
  status: SyncState;
};

type CurrencyTotal = {
  currency: string;
  total: string;
};

type VendorSpotlight = {
  name: string;
  documentCount: number;
  totals: CurrencyTotal[];
};

const WINDOW_DAYS = 30;
const excludedProcessingStatuses = new Set<DocumentStatus>(["CAPTURED", "PROCESSING"]);

const toMinorUnits = (value: Decimalish | null | undefined) => {
  if (!value) {
    return 0;
  }

  const normalized = value.toString().trim();
  if (!normalized) {
    return 0;
  }

  const isNegative = normalized.startsWith("-");
  const unsigned = isNegative ? normalized.slice(1) : normalized;
  const [wholePart, fractionalPart = ""] = unsigned.split(".");
  const whole = Number.parseInt(wholePart || "0", 10);
  const fraction = Number.parseInt((fractionalPart + "00").slice(0, 2), 10);
  const amount = whole * 100 + fraction;
  return isNegative ? -amount : amount;
};

const fromMinorUnits = (value: number) => (value / 100).toFixed(2);

const getReviewIssues = (value: unknown) => {
  if (!value || typeof value !== "object") {
    return [] as string[];
  }

  const candidate = (value as { reviewIssues?: unknown }).reviewIssues;
  if (!Array.isArray(candidate)) {
    return [] as string[];
  }

  return candidate.filter((item): item is string => typeof item === "string");
};

const hasDuplicateFlag = (value: unknown) => {
  if (!value || typeof value !== "object") {
    return false;
  }

  const duplicate = (value as { duplicate?: unknown }).duplicate;
  if (duplicate && typeof duplicate === "object") {
    return true;
  }

  return getReviewIssues(value).some((issue) => /duplicate/i.test(issue));
};

const buildCurrencyTotals = (
  entries: Array<{ currency: string | null; total: Decimalish | null }>,
) => {
  const totals = new Map<string, number>();

  for (const entry of entries) {
    const currency = entry.currency?.trim().toUpperCase() || "UNSPECIFIED";
    const nextTotal = (totals.get(currency) ?? 0) + toMinorUnits(entry.total);
    if (nextTotal === 0) {
      totals.delete(currency);
      continue;
    }
    totals.set(currency, nextTotal);
  }

  return Array.from(totals.entries())
    .sort((left, right) => Math.abs(right[1]) - Math.abs(left[1]))
    .map(([currency, total]) => ({
      currency,
      total: fromMinorUnits(total),
    }));
};

export const buildWorkspaceOperationsSummary = (input: {
  counts: Record<string, number>;
  recentDocuments: RecentDocumentSource[];
  recentSyncJobs: RecentSyncJobSource[];
  recentExportJobs: RecentExportJobSource[];
  connectedTargets: number;
  now?: Date;
}) => {
  const now = input.now ?? new Date();
  const periodStart = new Date(now.getTime() - WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const processedDocuments = input.recentDocuments.filter(
    (document) => !excludedProcessingStatuses.has(document.status),
  );

  const autoReadyCount = processedDocuments.filter(
    (document) => getReviewIssues(document.extractedData).length === 0,
  ).length;
  const duplicateFlags = processedDocuments.filter((document) =>
    hasDuplicateFlag(document.extractedData),
  ).length;
  const reviewRequiredCount = processedDocuments.length - autoReadyCount;

  const completedSyncJobs = input.recentSyncJobs.filter(
    (job) => job.state === "SUCCEEDED" || job.state === "FAILED",
  );
  const syncSuccessCount = completedSyncJobs.filter(
    (job) => job.state === "SUCCEEDED",
  ).length;

  const vendorBuckets = new Map<
    string,
    { documentCount: number; totals: Array<{ currency: string | null; total: Decimalish | null }> }
  >();
  for (const document of processedDocuments) {
    const name = document.vendorName?.trim() || "Unclassified vendor";
    const bucket = vendorBuckets.get(name) ?? { documentCount: 0, totals: [] };
    bucket.documentCount += 1;
    bucket.totals.push({
      currency: document.currency,
      total: document.total,
    });
    vendorBuckets.set(name, bucket);
  }

  const topVendors: VendorSpotlight[] = Array.from(vendorBuckets.entries())
    .map(([name, bucket]) => ({
      name,
      documentCount: bucket.documentCount,
      totals: buildCurrencyTotals(bucket.totals),
    }))
    .sort((left, right) => {
      const leftPrimary = left.totals[0]?.total ? Number(left.totals[0].total) : 0;
      const rightPrimary = right.totals[0]?.total ? Number(right.totals[0].total) : 0;
      if (rightPrimary !== leftPrimary) {
        return rightPrimary - leftPrimary;
      }
      return right.documentCount - left.documentCount;
    })
    .slice(0, 4);

  return {
    windowDays: WINDOW_DAYS,
    periodStart: periodStart.toISOString(),
    periodEnd: now.toISOString(),
    processedDocuments: processedDocuments.length,
    processedTotals: buildCurrencyTotals(
      processedDocuments.map((document) => ({
        currency: document.currency,
        total: document.total,
      })),
    ),
    autoReadyCount,
    autoReadyRate:
      processedDocuments.length > 0
        ? Math.round((autoReadyCount / processedDocuments.length) * 100)
        : null,
    reviewRequiredCount,
    duplicateFlags,
    syncAttemptCount: completedSyncJobs.length,
    syncSuccessCount,
    syncSuccessRate:
      completedSyncJobs.length > 0
        ? Math.round((syncSuccessCount / completedSyncJobs.length) * 100)
        : null,
    needsReviewBacklog: input.counts.NEEDS_REVIEW ?? 0,
    readyBacklog: input.counts.READY_TO_SYNC ?? 0,
    failedBacklog: input.counts.FAILED ?? 0,
    exportsGenerated: input.recentExportJobs.filter((job) => job.status === "SUCCEEDED")
      .length,
    connectedTargets: input.connectedTargets,
    topVendors,
  };
};
