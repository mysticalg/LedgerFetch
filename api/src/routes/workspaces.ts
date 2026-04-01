import type { FastifyInstance } from "fastify";
import { prisma } from "@ledgerfetch/database";
import { inviteWorkspaceMemberSchema } from "@ledgerfetch/shared";

import {
  authenticate,
  createMagicLinkChallenge,
  requireRole,
} from "../lib/auth.js";
import { recordAuditEvent } from "../lib/audit.js";
import { hashToken } from "../lib/crypto.js";
import { sendInviteEmail } from "../lib/mailer.js";
import { buildWorkspaceOperationsSummary } from "../lib/workspace-insights.js";
import {
  serializeAuditEvent,
  serializeDocumentSummary,
  serializeWorkspace,
  serializeWorkspaceInvite,
  serializeWorkspaceMember,
} from "../lib/serializers.js";

export const registerWorkspaceRoutes = async (app: FastifyInstance) => {
  app.get(
    "/v1/bootstrap",
    {
      preHandler: [authenticate],
    },
    async (request) => {
      const workspaceId = request.auth!.workspace.id;
      const summaryNow = new Date();
      const summaryWindowStart = new Date(
        summaryNow.getTime() - 30 * 24 * 60 * 60 * 1000,
      );

      const [
        recentDocuments,
        members,
        invites,
        counts,
        connections,
        auditEvents,
        summaryDocuments,
        recentSyncJobs,
        recentExportJobs,
      ] = await Promise.all([
          prisma.document.findMany({
            where: { workspaceId },
            include: { connector: true },
            orderBy: { createdAt: "desc" },
            take: 8,
          }),
          prisma.workspaceMember.findMany({
            where: { workspaceId },
            include: {
              user: {
                select: {
                  email: true,
                  displayName: true,
                },
              },
            },
            orderBy: { joinedAt: "asc" },
          }),
          prisma.workspaceInvite.findMany({
            where: { workspaceId },
            orderBy: { createdAt: "desc" },
          }),
          prisma.document.groupBy({
            by: ["status"],
            where: { workspaceId },
            _count: { _all: true },
          }),
          prisma.accountingConnection.findMany({
            where: { workspaceId },
            orderBy: { provider: "asc" },
          }),
          prisma.auditEvent.findMany({
            where: { workspaceId },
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
            take: 20,
          }),
          prisma.document.findMany({
            where: {
              workspaceId,
              createdAt: { gte: summaryWindowStart },
            },
            select: {
              vendorName: true,
              total: true,
              currency: true,
              status: true,
              extractedData: true,
            },
          }),
          prisma.syncJob.findMany({
            where: {
              workspaceId,
              createdAt: { gte: summaryWindowStart },
            },
            select: {
              state: true,
            },
          }),
          prisma.exportJob.findMany({
            where: {
              workspaceId,
              createdAt: { gte: summaryWindowStart },
            },
            select: {
              status: true,
            },
          }),
        ]);

      const countMap = counts.reduce<Record<string, number>>((acc, item) => {
        acc[item.status] = item._count._all;
        return acc;
      }, {});

      const operationsSummary = buildWorkspaceOperationsSummary({
        counts: countMap,
        recentDocuments: summaryDocuments,
        recentSyncJobs,
        recentExportJobs,
        connectedTargets: connections.length,
        now: summaryNow,
      });

      return {
        user: {
          id: request.auth!.user.id,
          email: request.auth!.user.email,
          displayName: request.auth!.user.displayName,
        },
        workspace: serializeWorkspace(
          request.auth!.workspace,
          members.map(serializeWorkspaceMember),
          invites.map(serializeWorkspaceInvite),
        ),
        recentDocuments: recentDocuments.map(serializeDocumentSummary),
        counts: {
          captured: countMap.CAPTURED ?? 0,
          processing: countMap.PROCESSING ?? 0,
          needsReview: countMap.NEEDS_REVIEW ?? 0,
          readyToSync: countMap.READY_TO_SYNC ?? 0,
          synced: countMap.SYNCED ?? 0,
          failed: countMap.FAILED ?? 0,
        },
        integrations: connections.map((connection) => ({
          id: connection.id,
          provider: connection.provider,
          tenantId: connection.tenantId,
          tenantName: connection.tenantName,
          tokenExpiresAt: connection.tokenExpiresAt?.toISOString() ?? null,
          updatedAt: connection.updatedAt.toISOString(),
        })),
        operationsSummary,
        activity: auditEvents.map(serializeAuditEvent),
      };
    },
  );

  app.post(
    "/v1/workspaces/invites",
    {
      preHandler: [authenticate, requireRole(["OWNER", "ADMIN"])],
    },
    async (request, reply) => {
      const parsed = inviteWorkspaceMemberSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.flatten() });
      }

      const { token } = await createMagicLinkChallenge({
        email: parsed.data.email,
        workspaceId: request.auth!.workspace.id,
        workspaceName: request.auth!.workspace.name,
        purpose: `invite:${parsed.data.role}`,
      });

      const invite = await prisma.workspaceInvite.create({
        data: {
          workspaceId: request.auth!.workspace.id,
          invitedById: request.auth!.user.id,
          email: parsed.data.email,
          role: parsed.data.role,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7),
        },
      });

      const inviteLink = `${request.protocol}://${request.hostname}/accept-invite?token=${token}`;
      await sendInviteEmail({
        email: parsed.data.email,
        inviter: request.auth!.user.displayName ?? request.auth!.user.email,
        workspaceName: request.auth!.workspace.name,
        link: inviteLink,
      });

      await recordAuditEvent({
        workspaceId: request.auth!.workspace.id,
        actorUserId: request.auth!.user.id,
        action: "workspace.invite.created",
        objectType: "workspace_invite",
        objectId: invite.id,
        metadata: {
          email: parsed.data.email,
          role: parsed.data.role,
        },
      });

      return reply.send({
        invite: serializeWorkspaceInvite(invite),
        debugToken: process.env.NODE_ENV === "development" ? token : null,
      });
    },
  );

  app.get(
    "/v1/workspaces/activity",
    {
      preHandler: [authenticate],
    },
    async (request) => {
      const events = await prisma.auditEvent.findMany({
        where: { workspaceId: request.auth!.workspace.id },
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
        take: 100,
      });
      return events.map(serializeAuditEvent);
    },
  );
};
