import type { SyncTarget } from "@ledgerfetch/database";

type VendorMemorySource = {
  id: string;
  invoiceNumber: string | null;
  issueDate: Date | null;
  dueDate: Date | null;
  total: { toString(): string } | null;
  currency: string | null;
  clientTag: string | null;
  syncDestination: SyncTarget | null;
  status: string;
  createdAt: Date;
};

const pickMostFrequent = <T extends string | number>(
  values: Array<T | null | undefined>,
) => {
  const counts = new Map<T, number>();

  for (const value of values) {
    if (value == null) {
      continue;
    }

    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  let winner: T | null = null;
  let winnerCount = 0;

  for (const [value, count] of counts.entries()) {
    if (count > winnerCount) {
      winner = value;
      winnerCount = count;
    }
  }

  return winner;
};

const getDueDays = (document: VendorMemorySource) => {
  if (!document.issueDate || !document.dueDate) {
    return null;
  }

  const milliseconds = document.dueDate.getTime() - document.issueDate.getTime();
  if (milliseconds < 0) {
    return null;
  }

  return Math.round(milliseconds / (1000 * 60 * 60 * 24));
};

export const deriveVendorMemory = (documents: VendorMemorySource[]) => {
  if (documents.length === 0) {
    return null;
  }

  return {
    sampleSize: documents.length,
    lastSeenAt: documents[0].createdAt.toISOString(),
    preferredSyncDestination: pickMostFrequent(
      documents.map((document) => document.syncDestination),
    ),
    preferredCurrency: pickMostFrequent(
      documents.map((document) => document.currency?.trim() || null),
    ),
    preferredClientTag: pickMostFrequent(
      documents.map((document) => document.clientTag?.trim() || null),
    ),
    preferredDueDays: pickMostFrequent(documents.map(getDueDays)),
    examples: documents.slice(0, 5).map((document) => ({
      id: document.id,
      invoiceNumber: document.invoiceNumber,
      issueDate: document.issueDate?.toISOString() ?? null,
      dueDate: document.dueDate?.toISOString() ?? null,
      total: document.total?.toString() ?? null,
      currency: document.currency,
      clientTag: document.clientTag,
      syncDestination: document.syncDestination,
      status: document.status,
      createdAt: document.createdAt.toISOString(),
    })),
  };
};
