import type { CurrencyTotal, OperationsSummary } from "./api";

const formatCurrencyAmount = (currency: string, total: string) => {
  const numeric = Number(total);
  if (!Number.isFinite(numeric)) {
    return `${currency} ${total}`;
  }

  if (currency === "UNSPECIFIED") {
    return total;
  }

  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: numeric >= 1000 ? 0 : 2,
    }).format(numeric);
  } catch {
    return `${currency} ${total}`;
  }
};

export const formatCurrencyTotals = (totals: CurrencyTotal[]) => {
  const [primary, ...rest] = totals;
  if (!primary) {
    return "No value captured";
  }

  if (rest.length === 0) {
    return formatCurrencyAmount(primary.currency, primary.total);
  }

  return `${formatCurrencyAmount(primary.currency, primary.total)} + ${rest.length} other ${rest.length === 1 ? "currency" : "currencies"}`;
};

export const buildOperationsHeadline = (summary: OperationsSummary) =>
  `${summary.processedDocuments} ${summary.processedDocuments === 1 ? "document" : "documents"} through LedgerFetch in the last ${summary.windowDays} days.`;

export const buildOperationsNarrative = (summary: OperationsSummary) => {
  const autoReady =
    summary.autoReadyRate == null
      ? "Auto-ready coverage is still warming up."
      : `${summary.autoReadyRate}% flowed straight through review.`;
  const sync =
    summary.syncSuccessRate == null
      ? "No completed sync attempts yet."
      : `${summary.syncSuccessRate}% of completed sync attempts succeeded.`;
  const backlog =
    summary.needsReviewBacklog + summary.readyBacklog > 0
      ? `${summary.needsReviewBacklog} need review and ${summary.readyBacklog} are ready to hand off now.`
      : "No review backlog is building.";

  return `${autoReady} ${sync} ${backlog}`;
};
