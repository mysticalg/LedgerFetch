import { describe, expect, it } from "vitest";

import { buildWorkspaceOperationsSummary } from "./workspace-insights.js";

describe("buildWorkspaceOperationsSummary", () => {
  it("builds executive metrics from recent documents, sync jobs, and exports", () => {
    const summary = buildWorkspaceOperationsSummary({
      counts: {
        NEEDS_REVIEW: 3,
        READY_TO_SYNC: 2,
        FAILED: 1,
      },
      recentDocuments: [
        {
          vendorName: "Acme Supplies",
          total: { toString: () => "240.00" },
          currency: "GBP",
          status: "SYNCED",
          extractedData: {
            reviewIssues: [],
          },
        },
        {
          vendorName: "Acme Supplies",
          total: { toString: () => "120.00" },
          currency: "GBP",
          status: "READY_TO_SYNC",
          extractedData: {
            reviewIssues: ["Potential duplicate of doc-1"],
            duplicate: {
              id: "doc-1",
            },
          },
        },
        {
          vendorName: "Orbital Labs",
          total: { toString: () => "450.00" },
          currency: "USD",
          status: "NEEDS_REVIEW",
          extractedData: {
            reviewIssues: ["Missing due date"],
          },
        },
        {
          vendorName: "Still processing",
          total: { toString: () => "90.00" },
          currency: "GBP",
          status: "PROCESSING",
          extractedData: null,
        },
      ],
      recentSyncJobs: [
        { state: "SUCCEEDED" },
        { state: "SUCCEEDED" },
        { state: "FAILED" },
        { state: "PENDING" },
      ],
      recentExportJobs: [
        { status: "SUCCEEDED" },
        { status: "FAILED" },
      ],
      connectedTargets: 2,
      now: new Date("2026-03-30T12:00:00.000Z"),
    });

    expect(summary).toMatchObject({
      windowDays: 30,
      processedDocuments: 3,
      autoReadyCount: 1,
      autoReadyRate: 33,
      reviewRequiredCount: 2,
      duplicateFlags: 1,
      syncAttemptCount: 3,
      syncSuccessCount: 2,
      syncSuccessRate: 67,
      needsReviewBacklog: 3,
      readyBacklog: 2,
      failedBacklog: 1,
      exportsGenerated: 1,
      connectedTargets: 2,
    });

    expect(summary.processedTotals).toEqual([
      { currency: "USD", total: "450.00" },
      { currency: "GBP", total: "360.00" },
    ]);
    expect(summary.topVendors).toEqual([
      {
        name: "Orbital Labs",
        documentCount: 1,
        totals: [{ currency: "USD", total: "450.00" }],
      },
      {
        name: "Acme Supplies",
        documentCount: 2,
        totals: [{ currency: "GBP", total: "360.00" }],
      },
    ]);
  });
});
