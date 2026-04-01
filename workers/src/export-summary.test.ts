import { describe, expect, it } from "vitest";

import {
  buildExportPackSummary,
  renderExportSummaryHtml,
} from "./export-summary.js";

describe("buildExportPackSummary", () => {
  it("summarizes totals, routing, and vendor breakdowns for an export pack", () => {
    const documents = [
      {
        id: "doc-1",
        vendorName: "Atlas Office",
        invoiceNumber: "INV-1001",
        issueDate: new Date("2026-03-14T00:00:00.000Z"),
        total: { toString: () => "240.00" },
        taxTotal: { toString: () => "40.00" },
        currency: "GBP",
        status: "SYNCED",
        syncDestination: "XERO",
        sourceUrl: null,
        createdAt: new Date("2026-03-14T12:00:00.000Z"),
        extractedData: {
          reviewIssues: [],
        },
      },
      {
        id: "doc-2",
        vendorName: "Atlas Office",
        invoiceNumber: "INV-1002",
        issueDate: new Date("2026-03-18T00:00:00.000Z"),
        total: { toString: () => "120.00" },
        taxTotal: { toString: () => "20.00" },
        currency: "GBP",
        status: "NEEDS_REVIEW",
        syncDestination: "QUICKBOOKS",
        sourceUrl: null,
        createdAt: new Date("2026-03-18T12:00:00.000Z"),
        extractedData: {
          reviewIssues: ["Potential duplicate of doc-1"],
          duplicate: {
            id: "doc-1",
          },
        },
      },
      {
        id: "doc-3",
        vendorName: "Nova Freight",
        invoiceNumber: "NF-3001",
        issueDate: new Date("2026-03-22T00:00:00.000Z"),
        total: { toString: () => "410.00" },
        taxTotal: { toString: () => "0.00" },
        currency: "USD",
        status: "READY_TO_SYNC",
        syncDestination: null,
        sourceUrl: null,
        createdAt: new Date("2026-03-22T12:00:00.000Z"),
        extractedData: {
          reviewIssues: ["Missing due date"],
        },
      },
    ];

    const summary = buildExportPackSummary(documents);

    expect(summary).toEqual({
      documentCount: 3,
      totals: [
        { currency: "USD", total: "410.00" },
        { currency: "GBP", total: "360.00" },
      ],
      taxTotals: [{ currency: "GBP", total: "60.00" }],
      duplicateFlags: 1,
      needsReviewCount: 1,
      readyCount: 1,
      syncedCount: 1,
      failedCount: 0,
      destinationBreakdown: [
        { target: "XERO", count: 1 },
        { target: "QUICKBOOKS", count: 1 },
        { target: "UNASSIGNED", count: 1 },
      ],
      topVendors: [
        {
          name: "Nova Freight",
          documentCount: 1,
          totals: [{ currency: "USD", total: "410.00" }],
        },
        {
          name: "Atlas Office",
          documentCount: 2,
          totals: [{ currency: "GBP", total: "360.00" }],
        },
      ],
    });
  });

  it("renders a client-facing HTML summary", () => {
    const documents = [
      {
        id: "doc-1",
        vendorName: "Atlas Office",
        invoiceNumber: "INV-1001",
        issueDate: new Date("2026-03-14T00:00:00.000Z"),
        total: { toString: () => "240.00" },
        taxTotal: { toString: () => "40.00" },
        currency: "GBP",
        status: "SYNCED",
        syncDestination: "XERO",
        sourceUrl: null,
        createdAt: new Date("2026-03-14T12:00:00.000Z"),
        extractedData: {
          reviewIssues: [],
        },
      },
    ];
    const summary = buildExportPackSummary(documents);

    const html = renderExportSummaryHtml({
      workspaceName: "LedgerFetch Test Workspace",
      exportJobId: "exp_123",
      generatedAt: new Date("2026-03-30T13:00:00.000Z"),
      filters: {
        status: "SYNCED",
      },
      documents,
      summary,
    });

    expect(html).toContain("LedgerFetch Test Workspace");
    expect(html).toContain("LedgerFetch export pack");
    expect(html).toContain("status");
    expect(html).toContain("SYNCED");
    expect(html).toContain("Atlas Office");
    expect(html).toContain("GBP 240.00");
  });
});
