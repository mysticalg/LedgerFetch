type Decimalish = { toString(): string };

type ExportDocumentSource = {
  id: string;
  vendorName: string | null;
  invoiceNumber: string | null;
  issueDate: Date | null;
  total: Decimalish | null;
  taxTotal: Decimalish | null;
  currency: string | null;
  status: string;
  syncDestination: string | null;
  sourceUrl: string | null;
  createdAt: Date;
  extractedData: unknown;
};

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

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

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

const formatTotals = (totals: Array<{ currency: string; total: string }>) => {
  if (totals.length === 0) {
    return "No totals available";
  }

  return totals.map((item) => `${item.currency} ${item.total}`).join(" | ");
};

const formatDate = (value: Date | null) =>
  value ? value.toISOString().slice(0, 10) : "Pending";

export const buildExportPackSummary = (documents: ExportDocumentSource[]) => {
  const destinationCounts = new Map<string, number>();
  const vendorBuckets = new Map<
    string,
    {
      documentCount: number;
      totals: Array<{ currency: string | null; total: Decimalish | null }>;
    }
  >();

  for (const document of documents) {
    const destination = document.syncDestination ?? "UNASSIGNED";
    destinationCounts.set(destination, (destinationCounts.get(destination) ?? 0) + 1);

    const vendorName = document.vendorName?.trim() || "Unclassified vendor";
    const vendorBucket = vendorBuckets.get(vendorName) ?? {
      documentCount: 0,
      totals: [],
    };
    vendorBucket.documentCount += 1;
    vendorBucket.totals.push({
      currency: document.currency,
      total: document.total,
    });
    vendorBuckets.set(vendorName, vendorBucket);
  }

  return {
    documentCount: documents.length,
    totals: buildCurrencyTotals(
      documents.map((document) => ({
        currency: document.currency,
        total: document.total,
      })),
    ),
    taxTotals: buildCurrencyTotals(
      documents.map((document) => ({
        currency: document.currency,
        total: document.taxTotal,
      })),
    ),
    duplicateFlags: documents.filter((document) =>
      hasDuplicateFlag(document.extractedData),
    ).length,
    needsReviewCount: documents.filter((document) => document.status === "NEEDS_REVIEW")
      .length,
    readyCount: documents.filter((document) => document.status === "READY_TO_SYNC")
      .length,
    syncedCount: documents.filter((document) => document.status === "SYNCED").length,
    failedCount: documents.filter((document) => document.status === "FAILED").length,
    destinationBreakdown: Array.from(destinationCounts.entries())
      .map(([target, count]) => ({
        target,
        count,
      }))
      .sort((left, right) => right.count - left.count),
    topVendors: Array.from(vendorBuckets.entries())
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
      .slice(0, 6),
  };
};

export const renderExportSummaryHtml = (input: {
  workspaceName: string;
  exportJobId: string;
  generatedAt: Date;
  filters: Record<string, unknown>;
  documents: ExportDocumentSource[];
  summary: ReturnType<typeof buildExportPackSummary>;
}) => {
  const filterEntries = Object.entries(input.filters).filter(
    ([, value]) => value != null && value !== "",
  );
  const headlineDocuments =
    input.summary.documentCount === 1 ? "1 document" : `${input.summary.documentCount} documents`;
  const generatedAt = input.generatedAt.toISOString().replace("T", " ").slice(0, 16);
  const topVendorRows = input.summary.topVendors
    .map(
      (vendor) => `
        <tr>
          <td>${escapeHtml(vendor.name)}</td>
          <td>${vendor.documentCount}</td>
          <td>${escapeHtml(formatTotals(vendor.totals))}</td>
        </tr>`,
    )
    .join("");
  const documentRows = input.documents
    .slice(0, 18)
    .map(
      (document) => `
        <tr>
          <td>${escapeHtml(document.vendorName ?? "Unclassified vendor")}</td>
          <td>${escapeHtml(document.invoiceNumber ?? document.id)}</td>
          <td>${escapeHtml(formatDate(document.issueDate))}</td>
          <td>${escapeHtml(document.currency?.toUpperCase() ?? "UNSPECIFIED")} ${escapeHtml(
            document.total?.toString() ?? "0.00",
          )}</td>
          <td>${escapeHtml(document.status)}</td>
        </tr>`,
    )
    .join("");
  const destinationItems = input.summary.destinationBreakdown
    .map(
      (item) =>
        `<li><strong>${escapeHtml(item.target)}</strong><span>${item.count}</span></li>`,
    )
    .join("");
  const filterItems =
    filterEntries.length > 0
      ? filterEntries
          .map(
            ([key, value]) =>
              `<li><span>${escapeHtml(key)}</span><strong>${escapeHtml(String(value))}</strong></li>`,
          )
          .join("")
      : `<li><span>filters</span><strong>Full workspace export</strong></li>`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>LedgerFetch export summary</title>
    <style>
      :root {
        color-scheme: dark;
        --bg: #11100d;
        --panel: rgba(255, 248, 232, 0.06);
        --panel-strong: rgba(255, 248, 232, 0.1);
        --text: #f5eddc;
        --muted: #b9ae9a;
        --accent: #d7ff6f;
        --border: rgba(255, 248, 232, 0.12);
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 32px;
        font-family: "Segoe UI", Arial, sans-serif;
        background:
          radial-gradient(circle at top left, rgba(215, 255, 111, 0.16), transparent 28%),
          radial-gradient(circle at right center, rgba(255, 147, 93, 0.12), transparent 32%),
          var(--bg);
        color: var(--text);
      }
      .sheet {
        max-width: 1120px;
        margin: 0 auto;
        display: grid;
        gap: 18px;
      }
      .hero,
      .grid,
      .panel {
        border: 1px solid var(--border);
        border-radius: 28px;
        background: var(--panel);
        overflow: hidden;
      }
      .hero {
        padding: 26px;
        display: grid;
        gap: 18px;
      }
      .eyebrow {
        margin: 0;
        color: var(--accent);
        text-transform: uppercase;
        letter-spacing: 0.18em;
        font-size: 12px;
      }
      h1, h2, p {
        margin: 0;
      }
      h1 {
        font-size: 40px;
        line-height: 0.98;
        max-width: 12ch;
      }
      .lede {
        color: var(--muted);
        max-width: 60ch;
        line-height: 1.6;
      }
      .hero-meta,
      .metric-row,
      .split {
        display: grid;
        gap: 14px;
      }
      .hero-meta {
        grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      }
      .hero-meta div,
      .metric {
        padding: 16px 18px;
        background: var(--panel-strong);
        border: 1px solid var(--border);
        border-radius: 20px;
      }
      .hero-meta span,
      .metric span,
      .list span {
        display: block;
        color: var(--muted);
        font-size: 12px;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        margin-bottom: 6px;
      }
      .hero-meta strong,
      .metric strong {
        font-size: 22px;
      }
      .grid {
        display: grid;
        grid-template-columns: minmax(0, 1.4fr) minmax(280px, 0.9fr);
      }
      .panel {
        padding: 20px;
      }
      .split {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .metric-row {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }
      ul {
        list-style: none;
        padding: 0;
        margin: 0;
      }
      .list li {
        display: flex;
        justify-content: space-between;
        gap: 16px;
        padding: 14px 0;
        border-bottom: 1px solid var(--border);
      }
      table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 12px;
      }
      th, td {
        text-align: left;
        padding: 12px 10px;
        border-bottom: 1px solid var(--border);
        vertical-align: top;
      }
      th {
        color: var(--muted);
        font-size: 12px;
        text-transform: uppercase;
        letter-spacing: 0.08em;
      }
      .muted {
        color: var(--muted);
      }
      @media (max-width: 880px) {
        body { padding: 18px; }
        .grid,
        .split,
        .metric-row {
          grid-template-columns: 1fr;
        }
        h1 {
          font-size: 32px;
        }
      }
    </style>
  </head>
  <body>
    <div class="sheet">
      <section class="hero">
        <div>
          <p class="eyebrow">LedgerFetch export pack</p>
          <h1>${escapeHtml(input.workspaceName)}</h1>
        </div>
        <p class="lede">
          This pack contains ${headlineDocuments}, the normalized CSV, and the original source files.
          The summary below is designed to be client-ready without opening the raw archive structure first.
        </p>
        <div class="hero-meta">
          <div>
            <span>Generated</span>
            <strong>${escapeHtml(generatedAt)}</strong>
          </div>
          <div>
            <span>Export job</span>
            <strong>${escapeHtml(input.exportJobId)}</strong>
          </div>
          <div>
            <span>Total value</span>
            <strong>${escapeHtml(formatTotals(input.summary.totals))}</strong>
          </div>
        </div>
      </section>

      <section class="grid">
        <div class="panel">
          <p class="eyebrow">Operations snapshot</p>
          <div class="metric-row">
            <div class="metric">
              <span>Needs review</span>
              <strong>${input.summary.needsReviewCount}</strong>
            </div>
            <div class="metric">
              <span>Ready</span>
              <strong>${input.summary.readyCount}</strong>
            </div>
            <div class="metric">
              <span>Synced</span>
              <strong>${input.summary.syncedCount}</strong>
            </div>
            <div class="metric">
              <span>Duplicate flags</span>
              <strong>${input.summary.duplicateFlags}</strong>
            </div>
          </div>

          <div class="split" style="margin-top: 18px;">
            <div>
              <p class="eyebrow">Top vendors</p>
              <table>
                <thead>
                  <tr>
                    <th>Vendor</th>
                    <th>Docs</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  ${topVendorRows || `<tr><td colspan="3" class="muted">No vendor history in this pack.</td></tr>`}
                </tbody>
              </table>
            </div>
            <div>
              <p class="eyebrow">Pack settings</p>
              <ul class="list">
                ${filterItems}
              </ul>
            </div>
          </div>
        </div>

        <div class="panel">
          <p class="eyebrow">Routing mix</p>
          <ul class="list" style="margin-top: 10px;">
            ${destinationItems || `<li><span>routing</span><strong>Unassigned</strong></li>`}
          </ul>
          <div style="margin-top: 20px;">
            <p class="eyebrow">Tax total</p>
            <h2>${escapeHtml(formatTotals(input.summary.taxTotals))}</h2>
            <p class="muted" style="margin-top: 8px;">
              Original source documents are stored in the <strong>documents/</strong> folder and the normalized rows live in <strong>ledgerfetch-export.csv</strong>.
            </p>
          </div>
        </div>
      </section>

      <section class="panel">
        <p class="eyebrow">Included documents</p>
        <table>
          <thead>
            <tr>
              <th>Vendor</th>
              <th>Invoice</th>
              <th>Issue date</th>
              <th>Total</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${documentRows || `<tr><td colspan="5" class="muted">No documents matched this export.</td></tr>`}
          </tbody>
        </table>
      </section>
    </div>
  </body>
</html>`;
};
