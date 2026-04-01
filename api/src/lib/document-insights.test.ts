import { describe, expect, it } from "vitest";

import { deriveVendorMemory } from "./document-insights.js";

describe("deriveVendorMemory", () => {
  it("prefers the most common vendor defaults and recent examples", () => {
    const memory = deriveVendorMemory([
      {
        id: "doc-newest",
        invoiceNumber: "INV-003",
        issueDate: new Date("2026-03-10T00:00:00.000Z"),
        dueDate: new Date("2026-04-09T00:00:00.000Z"),
        total: { toString: () => "180.00" },
        currency: "GBP",
        clientTag: "Operations",
        syncDestination: "XERO",
        status: "SYNCED",
        createdAt: new Date("2026-03-10T12:00:00.000Z"),
      },
      {
        id: "doc-middle",
        invoiceNumber: "INV-002",
        issueDate: new Date("2026-02-12T00:00:00.000Z"),
        dueDate: new Date("2026-03-14T00:00:00.000Z"),
        total: { toString: () => "160.00" },
        currency: "GBP",
        clientTag: "Operations",
        syncDestination: "XERO",
        status: "SYNCED",
        createdAt: new Date("2026-02-12T12:00:00.000Z"),
      },
      {
        id: "doc-oldest",
        invoiceNumber: "INV-001",
        issueDate: new Date("2026-01-10T00:00:00.000Z"),
        dueDate: new Date("2026-02-09T00:00:00.000Z"),
        total: { toString: () => "140.00" },
        currency: "USD",
        clientTag: "Archive",
        syncDestination: "QUICKBOOKS",
        status: "READY_TO_SYNC",
        createdAt: new Date("2026-01-10T12:00:00.000Z"),
      },
    ]);

    expect(memory).toEqual({
      sampleSize: 3,
      lastSeenAt: "2026-03-10T12:00:00.000Z",
      preferredSyncDestination: "XERO",
      preferredCurrency: "GBP",
      preferredClientTag: "Operations",
      preferredDueDays: 30,
      examples: [
        {
          id: "doc-newest",
          invoiceNumber: "INV-003",
          issueDate: "2026-03-10T00:00:00.000Z",
          dueDate: "2026-04-09T00:00:00.000Z",
          total: "180.00",
          currency: "GBP",
          clientTag: "Operations",
          syncDestination: "XERO",
          status: "SYNCED",
          createdAt: "2026-03-10T12:00:00.000Z",
        },
        {
          id: "doc-middle",
          invoiceNumber: "INV-002",
          issueDate: "2026-02-12T00:00:00.000Z",
          dueDate: "2026-03-14T00:00:00.000Z",
          total: "160.00",
          currency: "GBP",
          clientTag: "Operations",
          syncDestination: "XERO",
          status: "SYNCED",
          createdAt: "2026-02-12T12:00:00.000Z",
        },
        {
          id: "doc-oldest",
          invoiceNumber: "INV-001",
          issueDate: "2026-01-10T00:00:00.000Z",
          dueDate: "2026-02-09T00:00:00.000Z",
          total: "140.00",
          currency: "USD",
          clientTag: "Archive",
          syncDestination: "QUICKBOOKS",
          status: "READY_TO_SYNC",
          createdAt: "2026-01-10T12:00:00.000Z",
        },
      ],
    });
  });

  it("returns null when there is no prior vendor history", () => {
    expect(deriveVendorMemory([])).toBeNull();
  });
});
