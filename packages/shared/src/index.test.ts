import { describe, expect, it } from "vitest";

import {
  amountsReconcile,
  buildDocumentReadinessIssues,
  captureUploadInputSchema,
  defaultConnectors,
  matchesHostPattern,
  reviewDocumentInputSchema,
} from "./index";

describe("defaultConnectors", () => {
  it("ships a launch-ready connector catalog", () => {
    expect(defaultConnectors.length).toBeGreaterThanOrEqual(5);
    expect(defaultConnectors.map((connector) => connector.code)).toEqual(
      expect.arrayContaining([
        "ledgerfetch-demo",
        "openai",
        "stripe",
        "aws",
        "google-ads",
        "adobe",
      ]),
    );
  });
});

describe("matchesHostPattern", () => {
  it("supports exact and wildcard host/path matching", () => {
    expect(
      matchesHostPattern(
        "https://ledgerfetch.promptshieldapp.co.uk/demo/portal",
        "https://ledgerfetch.promptshieldapp.co.uk/demo/*",
      ),
    ).toBe(true);
    expect(
      matchesHostPattern(
        "https://dashboard.stripe.com/invoices/test",
        "https://dashboard.stripe.com/*",
      ),
    ).toBe(true);
    expect(
      matchesHostPattern(
        "https://eu-west-2.console.aws.amazon.com/billing/home",
        "https://*.console.aws.amazon.com/*",
      ),
    ).toBe(true);
    expect(
      matchesHostPattern(
        "https://ledgerfetch.promptshieldapp.co.uk/privacy",
        "https://ledgerfetch.promptshieldapp.co.uk/demo/*",
      ),
    ).toBe(false);
  });
});

describe("captureUploadInputSchema", () => {
  it("accepts manual upload payloads", () => {
    const parsed = captureUploadInputSchema.parse({
      captureMethod: "MANUAL_UPLOAD",
      sourceUrl: "https://example.com/invoice/123",
      captureEvidence: {
        pageTitle: "Example invoice",
      },
    });

    expect(parsed.captureMethod).toBe("MANUAL_UPLOAD");
    expect(parsed.captureEvidence.pageTitle).toBe("Example invoice");
  });
});

describe("reviewDocumentInputSchema", () => {
  it("rejects missing vendor names", () => {
    expect(() =>
      reviewDocumentInputSchema.parse({
        vendorName: "",
        invoiceNumber: "INV-100",
        issueDate: null,
        dueDate: null,
        subtotal: null,
        taxTotal: null,
        total: "120.00",
        currency: "GBP",
        clientTag: null,
        syncDestination: "CSV",
        markReady: true,
      }),
    ).toThrow();
  });

  it("rejects invalid review amounts", () => {
    expect(() =>
      reviewDocumentInputSchema.parse({
        vendorName: "LedgerFetch Ltd",
        invoiceNumber: "INV-100",
        issueDate: "2026-03-30",
        dueDate: "2026-04-30",
        subtotal: "abc",
        taxTotal: null,
        total: "120.00",
        currency: "GBP",
        clientTag: null,
        syncDestination: "CSV",
        markReady: false,
      }),
    ).toThrow();
  });
});

describe("buildDocumentReadinessIssues", () => {
  it("accepts sync-ready documents", () => {
    expect(
      buildDocumentReadinessIssues({
        vendorName: "LedgerFetch Ltd",
        invoiceNumber: "INV-100",
        issueDate: "2026-03-30",
        dueDate: "2026-04-30",
        subtotal: "100.00",
        taxTotal: "20.00",
        total: "120.00",
      }),
    ).toEqual([]);
  });

  it("flags inconsistent dates and totals", () => {
    expect(
      buildDocumentReadinessIssues({
        vendorName: "LedgerFetch Ltd",
        invoiceNumber: "INV-100",
        issueDate: "2026-04-30",
        dueDate: "2026-03-30",
        subtotal: "100.00",
        taxTotal: "20.00",
        total: "150.00",
      }),
    ).toEqual([
      "Due date cannot be earlier than the issue date",
      "Subtotal plus tax must equal the total",
    ]);
  });
});

describe("amountsReconcile", () => {
  it("tolerates missing fields and enforces balanced totals", () => {
    expect(amountsReconcile(null, null, "120.00")).toBe(true);
    expect(amountsReconcile("100.00", "20.00", "120.00")).toBe(true);
    expect(amountsReconcile("100.00", "20.00", "121.00")).toBe(false);
  });
});
