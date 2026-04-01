import path from "node:path";

import type { FastifyInstance } from "fastify";
import { Prisma, prisma } from "@ledgerfetch/database";
import {
  buildDocumentReadinessIssues,
  captureUploadInputSchema,
  reviewDocumentInputSchema,
  searchDocumentsSchema,
  syncTargetSchema,
} from "@ledgerfetch/shared";

import { authenticate } from "../lib/auth.js";
import { recordAuditEvent } from "../lib/audit.js";
import { createOpaqueToken, hashToken } from "../lib/crypto.js";
import {
  documentExportQueue,
  documentProcessingQueue,
  documentSyncQueue,
} from "../lib/queues.js";
import {
  serializeDocumentDetail,
  serializeAuditEvent,
  serializeDocumentSummary,
} from "../lib/serializers.js";
import { deriveVendorMemory } from "../lib/document-insights.js";
import { getObjectDownloadUrl, uploadObject } from "../lib/storage.js";

const buildDocumentWhere = (
  workspaceId: string,
  filters: ReturnType<typeof searchDocumentsSchema.parse>,
) => {
  const where: Prisma.DocumentWhereInput = {
    workspaceId,
  };

  if (filters.query) {
    where.OR = [
      { vendorName: { contains: filters.query, mode: "insensitive" } },
      { invoiceNumber: { contains: filters.query, mode: "insensitive" } },
      { sourcePageTitle: { contains: filters.query, mode: "insensitive" } },
    ];
  }

  if (filters.vendor) {
    where.vendorName = { contains: filters.vendor, mode: "insensitive" };
  }

  if (filters.status) {
    where.status = filters.status;
  }

  if (filters.connectorCode) {
    where.connector = { code: filters.connectorCode };
  }

  if (filters.syncDestination) {
    where.syncDestination = filters.syncDestination;
  }

  if (filters.dateFrom || filters.dateTo) {
    where.issueDate = {};
    if (filters.dateFrom) {
      where.issueDate.gte = new Date(filters.dateFrom);
    }
    if (filters.dateTo) {
      where.issueDate.lte = new Date(filters.dateTo);
    }
  }

  if (filters.minTotal || filters.maxTotal) {
    where.total = {};
    if (filters.minTotal) {
      where.total.gte = new Prisma.Decimal(filters.minTotal);
    }
    if (filters.maxTotal) {
      where.total.lte = new Prisma.Decimal(filters.maxTotal);
    }
  }

  return where;
};

const fetchDocumentAuditEvents = async (workspaceId: string, documentId: string) => {
  const events = await prisma.auditEvent.findMany({
    where: {
      workspaceId,
      objectType: "document",
      objectId: documentId,
    },
    include: {
      actor: {
        select: {
          id: true,
          email: true,
          displayName: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return events.map(serializeAuditEvent);
};

const fetchVendorMemory = async (
  workspaceId: string,
  documentId: string,
  vendorName: string | null,
) => {
  const normalizedVendorName = vendorName?.trim();
  if (!normalizedVendorName) {
    return null;
  }

  const recentVendorDocuments = await prisma.document.findMany({
    where: {
      workspaceId,
      id: { not: documentId },
      vendorName: {
        equals: normalizedVendorName,
        mode: "insensitive",
      },
      status: {
        in: ["NEEDS_REVIEW", "READY_TO_SYNC", "SYNCED", "FAILED"],
      },
    },
    select: {
      id: true,
      invoiceNumber: true,
      issueDate: true,
      dueDate: true,
      total: true,
      currency: true,
      clientTag: true,
      syncDestination: true,
      status: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 12,
  });

  return deriveVendorMemory(recentVendorDocuments);
};

export const registerDocumentRoutes = async (app: FastifyInstance) => {
  app.get(
    "/v1/documents",
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      const parsed = searchDocumentsSchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.flatten() });
      }

      const documents = await prisma.document.findMany({
        where: buildDocumentWhere(request.auth!.workspace.id, parsed.data),
        include: { connector: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      });

      return documents.map(serializeDocumentSummary);
    },
  );

  app.get(
    "/v1/documents/:id",
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      const document = await prisma.document.findFirst({
        where: {
          id: (request.params as { id: string }).id,
          workspaceId: request.auth!.workspace.id,
        },
        include: {
          connector: true,
          files: true,
          syncJobs: {
            orderBy: { createdAt: "desc" },
          },
        },
      });

      if (!document) {
        return reply.code(404).send({ error: "Document not found" });
      }

      const [fileUrlEntries, auditEvents, vendorMemory] = await Promise.all([
        Promise.all(
        document.files.map(async (file) => [
          file.id,
          await getObjectDownloadUrl(file.storageKey),
        ]),
        ),
        fetchDocumentAuditEvents(request.auth!.workspace.id, document.id),
        fetchVendorMemory(
          request.auth!.workspace.id,
          document.id,
          document.vendorName,
        ),
      ]);

      return serializeDocumentDetail(
        document,
        Object.fromEntries(fileUrlEntries),
        {
          auditEvents,
          vendorMemory,
        },
      );
    },
  );

  app.post(
    "/v1/documents/upload",
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      const parts = request.parts();
      let uploadBuffer: Buffer | null = null;
      let fileName = "capture.bin";
      let mimeType = "application/octet-stream";
      let metadataString = "{}";

      for await (const part of parts) {
        if (part.type === "file") {
          uploadBuffer = await part.toBuffer();
          fileName = part.filename ?? fileName;
          mimeType = part.mimetype;
        } else if (part.fieldname === "metadata") {
          metadataString = String(part.value);
        }
      }

      if (!uploadBuffer) {
        return reply.code(400).send({ error: "File upload is required" });
      }

      let parsedMetadataInput: unknown;
      try {
        parsedMetadataInput = JSON.parse(metadataString);
      } catch {
        return reply.code(400).send({ error: "Invalid metadata payload" });
      }

      const parsedMetadata = captureUploadInputSchema.safeParse(
        parsedMetadataInput,
      );
      if (!parsedMetadata.success) {
        return reply.code(400).send({ error: parsedMetadata.error.flatten() });
      }

      const connector = parsedMetadata.data.connectorCode
        ? await prisma.connector.findUnique({
            where: { code: parsedMetadata.data.connectorCode },
          })
        : null;

      const checksum = hashToken(uploadBuffer);
      const storageKey = [
        "workspaces",
        request.auth!.workspace.id,
        "documents",
        `${createOpaqueToken(12)}${path.extname(fileName) || ".bin"}`,
      ].join("/");

      await uploadObject({
        storageKey,
        body: uploadBuffer,
        contentType: mimeType,
      });

      const document = await prisma.document.create({
        data: {
          workspaceId: request.auth!.workspace.id,
          createdById: request.auth!.user.id,
          connectorId: connector?.id,
          captureMethod: parsedMetadata.data.captureMethod,
          checksum,
          sourceUrl: parsedMetadata.data.sourceUrl,
          sourcePageTitle:
            typeof parsedMetadata.data.captureEvidence.pageTitle === "string"
              ? parsedMetadata.data.captureEvidence.pageTitle
              : null,
          captureMetadata: parsedMetadata.data.captureEvidence,
          status: "CAPTURED",
          files: {
            create: {
              kind: "SOURCE",
              storageKey,
              fileName,
              mimeType,
              sizeBytes: uploadBuffer.byteLength,
              checksum,
            },
          },
        },
        include: { connector: true },
      });

      await documentProcessingQueue.add("process-document", {
        documentId: document.id,
        workspaceId: request.auth!.workspace.id,
      });

      await recordAuditEvent({
        workspaceId: request.auth!.workspace.id,
        actorUserId: request.auth!.user.id,
        action: "document.captured",
        objectType: "document",
        objectId: document.id,
        metadata: {
          fileName,
          connectorCode: connector?.code ?? null,
          mimeType,
        },
      });

      return reply.code(201).send(serializeDocumentSummary(document));
    },
  );

  app.patch(
    "/v1/documents/:id/review",
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      const parsed = reviewDocumentInputSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.flatten() });
      }

      const document = await prisma.document.findFirst({
        where: {
          id: (request.params as { id: string }).id,
          workspaceId: request.auth!.workspace.id,
        },
      });

      if (!document) {
        return reply.code(404).send({ error: "Document not found" });
      }

      const history = Array.isArray(document.reviewHistory)
        ? document.reviewHistory
        : [];
      const reviewIssues = buildDocumentReadinessIssues({
        vendorName: parsed.data.vendorName,
        invoiceNumber: parsed.data.invoiceNumber,
        issueDate: parsed.data.issueDate,
        dueDate: parsed.data.dueDate,
        subtotal: parsed.data.subtotal,
        taxTotal: parsed.data.taxTotal,
        total: parsed.data.total,
      });

      if (parsed.data.markReady && reviewIssues.length > 0) {
        return reply.code(400).send({
          error: "Document is not ready to sync",
          issues: reviewIssues,
        });
      }

      const updated = await prisma.document.update({
        where: { id: document.id },
        data: {
          vendorName: parsed.data.vendorName,
          invoiceNumber: parsed.data.invoiceNumber,
          issueDate: parsed.data.issueDate ? new Date(parsed.data.issueDate) : null,
          dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null,
          subtotal: parsed.data.subtotal
            ? new Prisma.Decimal(parsed.data.subtotal)
            : null,
          taxTotal: parsed.data.taxTotal
            ? new Prisma.Decimal(parsed.data.taxTotal)
            : null,
          total: parsed.data.total ? new Prisma.Decimal(parsed.data.total) : null,
          currency: parsed.data.currency,
          clientTag: parsed.data.clientTag,
          syncDestination: parsed.data.syncDestination,
          status: parsed.data.markReady ? "READY_TO_SYNC" : "NEEDS_REVIEW",
          needsReviewReason: parsed.data.markReady
            ? null
            : reviewIssues[0] ??
              document.needsReviewReason ??
              "Waiting for review completion",
          reviewHistory: [
            ...history,
            {
              actorUserId: request.auth!.user.id,
              at: new Date().toISOString(),
              action: parsed.data.markReady ? "mark-ready" : "edit",
              payload: parsed.data,
            },
          ],
        },
        include: { connector: true },
      });

      await recordAuditEvent({
        workspaceId: request.auth!.workspace.id,
        actorUserId: request.auth!.user.id,
        action: "document.review.updated",
        objectType: "document",
        objectId: document.id,
        metadata: {
          markReady: parsed.data.markReady,
          syncDestination: parsed.data.syncDestination,
        },
      });

      return reply.send(serializeDocumentSummary(updated));
    },
  );

  app.post(
    "/v1/documents/:id/sync",
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      const body = request.body as { target?: unknown };
      const parsedTarget = syncTargetSchema.safeParse(body.target);
      if (!parsedTarget.success) {
        return reply.code(400).send({ error: "A valid sync target is required" });
      }

      const document = await prisma.document.findFirst({
        where: {
          id: (request.params as { id: string }).id,
          workspaceId: request.auth!.workspace.id,
        },
      });

      if (!document) {
        return reply.code(404).send({ error: "Document not found" });
      }

      if (document.status === "SYNCED") {
        return reply.code(409).send({
          error: "Document has already been synced",
        });
      }

      if (!["READY_TO_SYNC", "FAILED"].includes(document.status)) {
        return reply.code(409).send({
          error: "Document must be review-approved before it can be synced",
        });
      }

      const syncIssues = buildDocumentReadinessIssues({
        vendorName: document.vendorName,
        invoiceNumber: document.invoiceNumber,
        issueDate: document.issueDate,
        dueDate: document.dueDate,
        subtotal: document.subtotal?.toString() ?? null,
        taxTotal: document.taxTotal?.toString() ?? null,
        total: document.total?.toString() ?? null,
      });

      if (syncIssues.length > 0) {
        return reply.code(409).send({
          error: "Document is not ready to sync",
          issues: syncIssues,
        });
      }

      const job = await prisma.syncJob.create({
        data: {
          workspaceId: request.auth!.workspace.id,
          documentId: document.id,
          target: parsedTarget.data,
          state: "PENDING",
        },
      });

      await prisma.document.update({
        where: { id: document.id },
        data: {
          syncDestination: parsedTarget.data,
          status: "READY_TO_SYNC",
        },
      });

      await documentSyncQueue.add("sync-document", {
        documentId: document.id,
        syncJobId: job.id,
        workspaceId: request.auth!.workspace.id,
      });

      await recordAuditEvent({
        workspaceId: request.auth!.workspace.id,
        actorUserId: request.auth!.user.id,
        action: "document.sync.queued",
        objectType: "document",
        objectId: document.id,
        metadata: {
          target: parsedTarget.data,
          syncJobId: job.id,
        },
      });

      return reply.code(202).send({
        id: job.id,
        target: job.target,
        state: job.state,
      });
    },
  );

  app.post(
    "/v1/exports",
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      const parsed = searchDocumentsSchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.flatten() });
      }

      const exportJob = await prisma.exportJob.create({
        data: {
          workspaceId: request.auth!.workspace.id,
          filters: parsed.data,
          status: "PENDING",
        },
      });

      await documentExportQueue.add("build-export", {
        exportJobId: exportJob.id,
        workspaceId: request.auth!.workspace.id,
      });

      return reply.code(202).send({
        id: exportJob.id,
        status: exportJob.status,
      });
    },
  );

  app.get(
    "/v1/exports",
    {
      preHandler: [authenticate],
    },
    async (request) => {
      const jobs = await prisma.exportJob.findMany({
        where: { workspaceId: request.auth!.workspace.id },
        orderBy: { createdAt: "desc" },
        take: 20,
      });

      return Promise.all(
        jobs.map(async (job) => ({
          id: job.id,
          status: job.status,
          createdAt: job.createdAt.toISOString(),
          completedAt: job.completedAt?.toISOString() ?? null,
          downloadUrl: job.storageKey
            ? await getObjectDownloadUrl(job.storageKey)
            : null,
        })),
      );
    },
  );
};
