import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { Readable } from "node:stream";

import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import archiver from "archiver";
import { config as loadEnv } from "dotenv";
import {
  type AccountingConnection,
  type Document,
  Prisma,
  prisma,
} from "@ledgerfetch/database";
import { buildDocumentReadinessIssues, queueNames } from "@ledgerfetch/shared";
import { Worker } from "bullmq";
import Redis from "ioredis";
import { z } from "zod";

import { extractMetadata, terminateOcrWorker } from "./extraction.js";
import {
  buildExportPackSummary,
  renderExportSummaryHtml,
} from "./export-summary.js";

const loadWorkspaceEnv = () => {
  const candidates = [
    resolve(process.cwd(), ".env"),
    resolve(process.cwd(), "../.env"),
    resolve(process.cwd(), "../../.env"),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      loadEnv({ path: candidate });
      break;
    }
  }
};

loadWorkspaceEnv();

const env = z
  .object({
    REDIS_URL: z.string().min(1),
    ACCOUNTING_ENCRYPTION_KEY: z.string().min(32),
    QUICKBOOKS_CLIENT_ID: z.string().optional(),
    QUICKBOOKS_CLIENT_SECRET: z.string().optional(),
    QUICKBOOKS_REDIRECT_URI: z.string().optional(),
    QUICKBOOKS_API_BASE_URL: z
      .string()
      .url()
      .default("https://quickbooks.api.intuit.com"),
    XERO_CLIENT_ID: z.string().optional(),
    XERO_CLIENT_SECRET: z.string().optional(),
    XERO_REDIRECT_URI: z.string().optional(),
    S3_ENDPOINT: z.string().min(1),
    S3_REGION: z.string().min(1),
    S3_BUCKET: z.string().min(1),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    S3_FORCE_PATH_STYLE: z
      .union([z.string(), z.boolean()])
      .transform((value) => value === true || value === "true")
      .default(true),
    WORKER_HEALTH_PORT: z.coerce.number().int().positive().default(4100),
  })
  .parse(process.env);

const encryptionKey = Buffer.from(env.ACCOUNTING_ENCRYPTION_KEY).subarray(0, 32);

const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
});

const s3 = new S3Client({
  region: env.S3_REGION,
  endpoint: env.S3_ENDPOINT,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
  credentials: {
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  },
});

const startedAt = new Date().toISOString();
const queueHealth = {
  [queueNames.documentProcessing]: {
    lastCompletedAt: null as string | null,
    lastFailedAt: null as string | null,
    lastError: null as string | null,
  },
  [queueNames.documentExport]: {
    lastCompletedAt: null as string | null,
    lastFailedAt: null as string | null,
    lastError: null as string | null,
  },
  [queueNames.documentSync]: {
    lastCompletedAt: null as string | null,
    lastFailedAt: null as string | null,
    lastError: null as string | null,
  },
};

const streamToBuffer = async (stream: Readable) => {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
};

const recordDocumentAuditEvent = async (input: {
  workspaceId: string;
  documentId: string;
  action: string;
  metadata?: Record<string, unknown>;
}) =>
  prisma.auditEvent.create({
    data: {
      workspaceId: input.workspaceId,
      action: input.action,
      objectType: "document",
      objectId: input.documentId,
      metadata: input.metadata as Prisma.InputJsonValue | undefined,
    },
  });

const getObjectBuffer = async (storageKey: string) => {
  const response = await s3.send(
    new GetObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: storageKey,
    }),
  );
  return streamToBuffer(response.Body as Readable);
};

const uploadBuffer = async (storageKey: string, buffer: Buffer, contentType: string) => {
  await s3.send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: storageKey,
      Body: buffer,
      ContentType: contentType,
    }),
  );
};

const encryptSecret = (value: string) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}.${tag.toString("hex")}.${encrypted.toString("hex")}`;
};

const decryptSecret = (value: string) => {
  const [ivHex, tagHex, payloadHex] = value.split(".");
  if (!ivHex || !tagHex || !payloadHex) {
    throw new Error("Invalid encrypted token payload");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey,
    Buffer.from(ivHex, "hex"),
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payloadHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
};

const deduceCurrency = (text: string) => {
  if (text.includes("GBP") || text.includes("£")) {
    return "GBP";
  }
  if (text.includes("EUR") || text.includes("€")) {
    return "EUR";
  }
  if (text.includes("USD") || text.includes("$")) {
    return "USD";
  }
  return null;
};

const extractFieldByLabel = (text: string, labels: string[]) => {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    for (const label of labels) {
      const pattern = new RegExp(`${label}\\s*[:#-]?\\s*(.+)$`, "i");
      const match = line.match(pattern);
      if (match?.[1]) {
        return match[1].trim();
      }
    }
  }

  return null;
};

const buildDocumentWhere = (workspaceId: string, filters: Record<string, unknown>) => {
  const where: Prisma.DocumentWhereInput = {
    workspaceId,
  };

  if (typeof filters.query === "string" && filters.query.trim()) {
    where.OR = [
      { vendorName: { contains: filters.query, mode: "insensitive" } },
      { invoiceNumber: { contains: filters.query, mode: "insensitive" } },
      { sourcePageTitle: { contains: filters.query, mode: "insensitive" } },
    ];
  }

  if (typeof filters.vendor === "string" && filters.vendor.trim()) {
    where.vendorName = { contains: filters.vendor, mode: "insensitive" };
  }

  if (typeof filters.status === "string") {
    where.status = filters.status as Prisma.EnumDocumentStatusFilter["equals"];
  }

  if (typeof filters.connectorCode === "string" && filters.connectorCode.trim()) {
    where.connector = { code: filters.connectorCode };
  }

  if (typeof filters.syncDestination === "string") {
    where.syncDestination =
      filters.syncDestination as Prisma.EnumSyncTargetFilter["equals"];
  }

  if (typeof filters.dateFrom === "string" || typeof filters.dateTo === "string") {
    where.issueDate = {};
    if (typeof filters.dateFrom === "string") {
      where.issueDate.gte = new Date(filters.dateFrom);
    }
    if (typeof filters.dateTo === "string") {
      where.issueDate.lte = new Date(filters.dateTo);
    }
  }

  return where;
};

const csvEscape = (value: unknown) => {
  const text = value == null ? "" : String(value);
  if (text.includes(",") || text.includes('"') || text.includes("\n")) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
};

const processDocumentJob = async (documentId: string) => {
  const document = await prisma.document.findUnique({
    where: { id: documentId },
    include: {
      files: true,
      connector: true,
    },
  });

  if (!document) {
    return;
  }

  const sourceFile = document.files.find((file) => file.kind === "SOURCE");
  if (!sourceFile) {
    await prisma.document.update({
      where: { id: documentId },
      data: {
        status: "FAILED",
        needsReviewReason: "No source file available for processing",
      },
    });
    await recordDocumentAuditEvent({
      workspaceId: document.workspaceId,
      documentId,
      action: "document.processing.failed",
      metadata: {
        reason: "No source file available for processing",
      },
    });
    return;
  }

  await prisma.document.update({
    where: { id: documentId },
    data: {
      status: "PROCESSING",
      needsReviewReason: null,
    },
  });
  await recordDocumentAuditEvent({
    workspaceId: document.workspaceId,
    documentId,
    action: "document.processing.started",
    metadata: {
      fileName: sourceFile.fileName,
      mimeType: sourceFile.mimeType,
      connectorCode: document.connector?.code ?? null,
    },
  });

  const buffer = await getObjectBuffer(sourceFile.storageKey);
  const extracted = await extractMetadata(buffer, sourceFile.mimeType);

  const duplicate = await prisma.document.findFirst({
    where: {
      workspaceId: document.workspaceId,
      id: { not: document.id },
      OR: [
        { checksum: document.checksum },
        {
          vendorName: extracted.vendorName ?? undefined,
          invoiceNumber: extracted.invoiceNumber ?? undefined,
          total:
            extracted.total != null
              ? new Prisma.Decimal(extracted.total.toFixed(2))
              : undefined,
        },
      ],
    },
    select: {
      id: true,
      vendorName: true,
      invoiceNumber: true,
    },
  });

  const reviewIssues = buildDocumentReadinessIssues({
    vendorName: extracted.vendorName,
    invoiceNumber: extracted.invoiceNumber,
    issueDate: extracted.issueDate,
    dueDate: extracted.dueDate,
    subtotal: extracted.subtotal,
    taxTotal: extracted.taxTotal,
    total: extracted.total,
  });

  if (extracted.confidence < 70) {
    reviewIssues.push(
      `Extraction confidence ${Math.round(extracted.confidence)} is below the auto-ready threshold`,
    );
  }

  if (duplicate) {
    reviewIssues.push(`Potential duplicate of ${duplicate.id}`);
  }

  const status = reviewIssues.length > 0 ? "NEEDS_REVIEW" : "READY_TO_SYNC";
  const needsReviewReason = reviewIssues[0] ?? null;

  await prisma.document.update({
    where: { id: document.id },
    data: {
      vendorName:
        extracted.vendorName ??
        document.connector?.name ??
        document.vendorName,
      invoiceNumber: extracted.invoiceNumber,
      issueDate: extracted.issueDate,
      dueDate: extracted.dueDate,
      subtotal:
        extracted.subtotal != null
          ? new Prisma.Decimal(extracted.subtotal.toFixed(2))
          : null,
      taxTotal:
        extracted.taxTotal != null
          ? new Prisma.Decimal(extracted.taxTotal.toFixed(2))
          : null,
      total:
        extracted.total != null
          ? new Prisma.Decimal(extracted.total.toFixed(2))
          : null,
      currency: extracted.currency,
      confidence: new Prisma.Decimal(extracted.confidence.toFixed(2)),
      status,
      needsReviewReason,
      extractedData: {
        strategy: extracted.strategy,
        textPreview: extracted.text.slice(0, 5000),
        vendorName: extracted.vendorName,
        invoiceNumber: extracted.invoiceNumber,
        reviewIssues,
        autoReadyThreshold: 70,
        duplicate,
      },
    },
  });
  await recordDocumentAuditEvent({
    workspaceId: document.workspaceId,
    documentId: document.id,
    action: "document.processing.completed",
    metadata: {
      strategy: extracted.strategy,
      confidence: Number(extracted.confidence.toFixed(2)),
      status,
      vendorName: extracted.vendorName,
      invoiceNumber: extracted.invoiceNumber,
      duplicateId: duplicate?.id ?? null,
      reviewIssues,
    },
  });
};

const buildExportArchive = async (exportJobId: string) => {
  const exportJob = await prisma.exportJob.findUnique({
    where: { id: exportJobId },
    include: {
      workspace: {
        select: {
          name: true,
        },
      },
    },
  });
  if (!exportJob) {
    return;
  }

  await prisma.exportJob.update({
    where: { id: exportJob.id },
    data: { status: "PROCESSING" },
  });

  const documents = await prisma.document.findMany({
    where: buildDocumentWhere(exportJob.workspaceId, (exportJob.filters as Record<string, unknown>) ?? {}),
    include: {
      connector: true,
      files: true,
    },
    orderBy: { createdAt: "desc" },
  });

  const archive = archiver("zip", { zlib: { level: 9 } });
  const buffers: Buffer[] = [];
  archive.on("data", (chunk: Buffer | Uint8Array) => {
    buffers.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  });

  const csvHeader = [
    "Document ID",
    "Vendor",
    "Invoice Number",
    "Issue Date",
    "Total",
    "Tax",
    "Currency",
    "Status",
    "Sync Destination",
    "Source URL",
  ].join(",");
  const csvLines = documents.map((document) =>
    [
      document.id,
      document.vendorName,
      document.invoiceNumber,
      document.issueDate?.toISOString() ?? "",
      document.total?.toString() ?? "",
      document.taxTotal?.toString() ?? "",
      document.currency,
      document.status,
      document.syncDestination,
      document.sourceUrl,
    ]
      .map(csvEscape)
      .join(","),
  );

  archive.append([csvHeader, ...csvLines].join("\n"), {
    name: "ledgerfetch-export.csv",
  });

  const exportSummary = buildExportPackSummary(documents);
  archive.append(
    renderExportSummaryHtml({
      workspaceName: exportJob.workspace.name,
      exportJobId: exportJob.id,
      generatedAt: new Date(),
      filters: ((exportJob.filters as Record<string, unknown>) ?? {}),
      documents: documents.map((document) => ({
        id: document.id,
        vendorName: document.vendorName,
        invoiceNumber: document.invoiceNumber,
        issueDate: document.issueDate,
        total: document.total,
        taxTotal: document.taxTotal,
        currency: document.currency,
        status: document.status,
        syncDestination: document.syncDestination,
        sourceUrl: document.sourceUrl,
        createdAt: document.createdAt,
        extractedData: document.extractedData,
      })),
      summary: exportSummary,
    }),
    {
      name: "ledgerfetch-summary.html",
    },
  );
  archive.append(
    JSON.stringify(
      {
        workspaceName: exportJob.workspace.name,
        exportJobId: exportJob.id,
        generatedAt: new Date().toISOString(),
        filters: ((exportJob.filters as Record<string, unknown>) ?? {}),
        summary: exportSummary,
      },
      null,
      2,
    ),
    {
      name: "ledgerfetch-summary.json",
    },
  );

  for (const document of documents) {
    const sourceFile = document.files.find((file) => file.kind === "SOURCE");
    if (!sourceFile) {
      continue;
    }

    const buffer = await getObjectBuffer(sourceFile.storageKey);
    archive.append(buffer, {
      name: `documents/${document.id}-${sourceFile.fileName}`,
    });
  }

  await archive.finalize();
  const zipBuffer = Buffer.concat(buffers);
  const storageKey = `workspaces/${exportJob.workspaceId}/exports/${exportJob.id}.zip`;

  await uploadBuffer(storageKey, zipBuffer, "application/zip");

  await prisma.exportJob.update({
    where: { id: exportJob.id },
    data: {
      status: "SUCCEEDED",
      storageKey,
      completedAt: new Date(),
    },
  });
};

const ensureFreshAccessToken = async (connection: AccountingConnection) => {
  if (
    connection.tokenExpiresAt &&
    connection.tokenExpiresAt.getTime() > Date.now() + 2 * 60 * 1000
  ) {
    return decryptSecret(connection.accessTokenEncrypted);
  }

  const provider = connection.provider === "QUICKBOOKS" ? "quickbooks" : "xero";
  const clientId =
    provider === "quickbooks" ? env.QUICKBOOKS_CLIENT_ID : env.XERO_CLIENT_ID;
  const clientSecret =
    provider === "quickbooks"
      ? env.QUICKBOOKS_CLIENT_SECRET
      : env.XERO_CLIENT_SECRET;
  const tokenUrl =
    provider === "quickbooks"
      ? "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer"
      : "https://identity.xero.com/connect/token";

  if (!clientId || !clientSecret) {
    throw new Error(`${provider} OAuth credentials are not configured`);
  }

  const refreshResponse = await fetch(tokenUrl, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: decryptSecret(connection.refreshTokenEncrypted),
    }),
  });

  if (!refreshResponse.ok) {
    throw new Error(`Failed to refresh ${provider} OAuth token`);
  }

  const tokens = (await refreshResponse.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    scope: string;
  };

  await prisma.accountingConnection.update({
    where: { id: connection.id },
    data: {
      accessTokenEncrypted: encryptSecret(tokens.access_token),
      refreshTokenEncrypted: encryptSecret(tokens.refresh_token),
      scope: tokens.scope,
      tokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
    },
  });

  return tokens.access_token;
};

const assertSyncableDocument = (
  document: Document,
): asserts document is Document & {
  vendorName: string;
  invoiceNumber: string;
  total: Prisma.Decimal;
} => {
  if (!document.vendorName || !document.invoiceNumber || !document.total) {
    throw new Error("Document is missing vendor, invoice number, or total");
  }
};

const readProviderError = async (response: Response, fallback: string) => {
  const text = (await response.text()).trim();
  return text
    ? `${fallback} (${response.status} ${response.statusText}): ${text}`
    : `${fallback} (${response.status} ${response.statusText})`;
};

const queryQuickBooks = async (
  accessToken: string,
  realmId: string,
  query: string,
) => {
  const url = new URL(`/v3/company/${realmId}/query`, env.QUICKBOOKS_API_BASE_URL);
  url.searchParams.set("query", query);
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!response.ok) {
    throw new Error(
      await readProviderError(response, "QuickBooks query request failed"),
    );
  }
  return response.json();
};

const createQuickBooksBill = async (
  accessToken: string,
  connection: AccountingConnection,
  document: Document & { files: { storageKey: string; fileName: string; kind: string }[] },
) => {
  if (!document.vendorName || !document.invoiceNumber || !document.total) {
    throw new Error("Document is missing vendor, invoice number, or total");
  }
  const totalAmount = Number(document.total.toString());

  const escapedVendorName = document.vendorName.replaceAll("'", "\\'");
  const vendorQuery = (await queryQuickBooks(
    accessToken,
    connection.tenantId,
    `select * from Vendor where DisplayName = '${escapedVendorName}'`,
  )) as {
    QueryResponse?: { Vendor?: Array<{ Id: string; DisplayName: string }> };
  };
  let vendorId = vendorQuery.QueryResponse?.Vendor?.[0]?.Id;

  if (!vendorId) {
    const vendorResponse = await fetch(
      new URL(
        `/v3/company/${connection.tenantId}/vendor`,
        env.QUICKBOOKS_API_BASE_URL,
      ),
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          DisplayName: document.vendorName,
        }),
      },
    );

    if (!vendorResponse.ok) {
      throw new Error(
        await readProviderError(vendorResponse, "Unable to create QuickBooks vendor"),
      );
    }
    const vendorPayload = (await vendorResponse.json()) as {
      Vendor?: { Id?: string };
    };
    vendorId = vendorPayload.Vendor?.Id;
  }

  const accountQuery = (await queryQuickBooks(
    accessToken,
    connection.tenantId,
    "select * from Account where AccountType = 'Expense' maxresults 1",
  )) as {
    QueryResponse?: { Account?: Array<{ Id: string }> };
  };
  const accountId = accountQuery.QueryResponse?.Account?.[0]?.Id;
  if (!vendorId || !accountId) {
    throw new Error("Unable to resolve QuickBooks vendor or expense account");
  }

  const billResponse = await fetch(
    new URL(
      `/v3/company/${connection.tenantId}/bill`,
      env.QUICKBOOKS_API_BASE_URL,
    ),
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        VendorRef: { value: vendorId },
        TxnDate: document.issueDate?.toISOString().slice(0, 10),
        DueDate: document.dueDate?.toISOString().slice(0, 10),
        PrivateNote: `Imported by LedgerFetch (${document.id})`,
        Line: [
          {
            Amount: totalAmount,
            DetailType: "AccountBasedExpenseLineDetail",
            Description: document.invoiceNumber,
            AccountBasedExpenseLineDetail: {
              AccountRef: {
                value: accountId,
              },
            },
          },
        ],
      }),
    },
  );

  if (!billResponse.ok) {
    throw new Error(
      await readProviderError(billResponse, "QuickBooks bill creation failed"),
    );
  }

  const billPayload = (await billResponse.json()) as {
    Bill?: { Id?: string };
  };
  return billPayload.Bill?.Id ?? "quickbooks-bill";
};

const createXeroBill = async (
  accessToken: string,
  connection: AccountingConnection,
  document: Document,
) => {
  if (!document.vendorName || !document.invoiceNumber || !document.total) {
    throw new Error("Document is missing vendor, invoice number, or total");
  }
  const totalAmount = Number(document.total.toString());

  const invoiceResponse = await fetch("https://api.xero.com/api.xro/2.0/Invoices", {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "xero-tenant-id": connection.tenantId,
    },
    body: JSON.stringify({
      Type: "ACCPAY",
      Contact: {
        Name: document.vendorName,
      },
      InvoiceNumber: document.invoiceNumber,
      DateString: document.issueDate?.toISOString().slice(0, 10),
      DueDateString: document.dueDate?.toISOString().slice(0, 10),
      Status: "DRAFT",
      LineItems: [
        {
          Description: `Imported by LedgerFetch (${document.id})`,
          Quantity: 1,
          UnitAmount: totalAmount,
        },
      ],
    }),
  });

  if (!invoiceResponse.ok) {
    throw new Error(
      await readProviderError(invoiceResponse, "Xero bill creation failed"),
    );
  }

  const invoicePayload = (await invoiceResponse.json()) as {
    Invoices?: Array<{ InvoiceID?: string }>;
  };

  return invoicePayload.Invoices?.[0]?.InvoiceID ?? "xero-invoice";
};

const syncDocumentJob = async (syncJobId: string) => {
  const syncJob = await prisma.syncJob.findUnique({
    where: { id: syncJobId },
    include: {
      document: {
        include: {
          files: true,
        },
      },
    },
  });

  if (!syncJob) {
    return;
  }

  await prisma.syncJob.update({
    where: { id: syncJob.id },
    data: {
      state: "PROCESSING",
      attempts: { increment: 1 },
      lastAttemptAt: new Date(),
    },
  });
  await recordDocumentAuditEvent({
    workspaceId: syncJob.workspaceId,
    documentId: syncJob.documentId,
    action: "document.sync.started",
    metadata: {
      syncJobId: syncJob.id,
      target: syncJob.target,
      attempt: syncJob.attempts + 1,
    },
  });

  if (syncJob.target === "CSV") {
    await prisma.syncJob.update({
      where: { id: syncJob.id },
      data: {
        state: "SUCCEEDED",
        externalId: `csv-${syncJob.documentId}`,
      },
    });
    await prisma.document.update({
      where: { id: syncJob.documentId },
      data: { status: "SYNCED" },
    });
    await recordDocumentAuditEvent({
      workspaceId: syncJob.workspaceId,
      documentId: syncJob.documentId,
      action: "document.sync.succeeded",
      metadata: {
        syncJobId: syncJob.id,
        target: syncJob.target,
        externalId: `csv-${syncJob.documentId}`,
      },
    });
    return;
  }

  const connection = await prisma.accountingConnection.findFirst({
    where: {
      workspaceId: syncJob.workspaceId,
      provider: syncJob.target,
    },
    orderBy: { updatedAt: "desc" },
  });

  if (!connection) {
    await prisma.syncJob.update({
      where: { id: syncJob.id },
      data: {
        state: "FAILED",
        errorCode: "NO_CONNECTION",
        errorMessage: `No ${syncJob.target} connection is configured for this workspace`,
      },
    });
    await prisma.document.update({
      where: { id: syncJob.documentId },
      data: {
        status: "FAILED",
        needsReviewReason: `No ${syncJob.target} integration is connected`,
      },
    });
    await recordDocumentAuditEvent({
      workspaceId: syncJob.workspaceId,
      documentId: syncJob.documentId,
      action: "document.sync.failed",
      metadata: {
        syncJobId: syncJob.id,
        target: syncJob.target,
        errorCode: "NO_CONNECTION",
        errorMessage: `No ${syncJob.target} integration is connected`,
      },
    });
    return;
  }

  try {
    const accessToken = await ensureFreshAccessToken(connection);
    const externalId =
      connection.provider === "QUICKBOOKS"
        ? await createQuickBooksBill(accessToken, connection, syncJob.document)
        : await createXeroBill(accessToken, connection, syncJob.document);

    await prisma.syncJob.update({
      where: { id: syncJob.id },
      data: {
        state: "SUCCEEDED",
        externalId,
        errorCode: null,
        errorMessage: null,
      },
    });
    await prisma.document.update({
      where: { id: syncJob.documentId },
      data: {
        status: "SYNCED",
        needsReviewReason: null,
      },
    });
    await recordDocumentAuditEvent({
      workspaceId: syncJob.workspaceId,
      documentId: syncJob.documentId,
      action: "document.sync.succeeded",
      metadata: {
        syncJobId: syncJob.id,
        target: syncJob.target,
        externalId,
      },
    });
  } catch (error) {
    await prisma.syncJob.update({
      where: { id: syncJob.id },
      data: {
        state: "FAILED",
        errorCode: "SYNC_FAILED",
        errorMessage:
          error instanceof Error ? error.message : "Provider sync failed",
      },
    });
    await prisma.document.update({
      where: { id: syncJob.documentId },
      data: {
        status: "FAILED",
        needsReviewReason:
          error instanceof Error ? error.message : "Provider sync failed",
      },
    });
    await recordDocumentAuditEvent({
      workspaceId: syncJob.workspaceId,
      documentId: syncJob.documentId,
      action: "document.sync.failed",
      metadata: {
        syncJobId: syncJob.id,
        target: syncJob.target,
        errorCode: "SYNC_FAILED",
        errorMessage:
          error instanceof Error ? error.message : "Provider sync failed",
      },
    });
  }
};

const processingWorker = new Worker(
  queueNames.documentProcessing,
  async (job) => {
    try {
      await processDocumentJob(job.data.documentId);
    } catch (error) {
      await prisma.document.update({
        where: { id: job.data.documentId },
        data: {
          status: "FAILED",
          needsReviewReason:
            error instanceof Error
              ? error.message
              : "Document processing failed",
        },
      });
      await recordDocumentAuditEvent({
        workspaceId: job.data.workspaceId,
        documentId: job.data.documentId,
        action: "document.processing.failed",
        metadata: {
          reason:
            error instanceof Error ? error.message : "Document processing failed",
        },
      });
      throw error;
    }
  },
  {
    connection: redis.duplicate(),
  },
);

const exportWorker = new Worker(
  queueNames.documentExport,
  async (job) => {
    await buildExportArchive(job.data.exportJobId);
  },
  {
    connection: redis.duplicate(),
  },
);

const syncWorker = new Worker(
  queueNames.documentSync,
  async (job) => {
    await syncDocumentJob(job.data.syncJobId);
  },
  {
    connection: redis.duplicate(),
  },
);

const attachWorkerHealth = (
  queueName: keyof typeof queueHealth,
  worker: Worker,
) => {
  worker.on("completed", () => {
    queueHealth[queueName].lastCompletedAt = new Date().toISOString();
    queueHealth[queueName].lastError = null;
  });

  worker.on("failed", (_job, error) => {
    queueHealth[queueName].lastFailedAt = new Date().toISOString();
    queueHealth[queueName].lastError =
      error instanceof Error ? error.message : String(error);
  });
};

attachWorkerHealth(queueNames.documentProcessing, processingWorker);
attachWorkerHealth(queueNames.documentExport, exportWorker);
attachWorkerHealth(queueNames.documentSync, syncWorker);

const healthServer = createServer((request, response) => {
  if (request.url !== "/health") {
    response.statusCode = 404;
    response.end("Not found");
    return;
  }

  response.setHeader("Content-Type", "application/json");
  response.end(
    JSON.stringify({
      ok: true,
      startedAt,
      queues: queueHealth,
    }),
  );
});

healthServer.listen(env.WORKER_HEALTH_PORT, "0.0.0.0");

const gracefulShutdown = async () => {
  await Promise.allSettled([
    processingWorker.close(),
    exportWorker.close(),
    syncWorker.close(),
    new Promise<void>((resolve, reject) => {
      healthServer.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    }),
    terminateOcrWorker(),
  ]);
  await prisma.$disconnect();
  await redis.quit();
};

process.on("SIGINT", () => {
  void gracefulShutdown();
});
process.on("SIGTERM", () => {
  void gracefulShutdown();
});
