import type { FastifyInstance } from "fastify";
import { prisma } from "@ledgerfetch/database";
import {
  authExchangeSchema,
  authRequestMagicLinkSchema,
} from "@ledgerfetch/shared";

import { config } from "../config.js";
import {
  authenticate,
  createMagicLinkChallenge,
  issueSession,
  revokeSession,
} from "../lib/auth.js";
import { hashToken } from "../lib/crypto.js";
import { sendMagicLinkEmail } from "../lib/mailer.js";
import { consumeRateLimit } from "../lib/rate-limit.js";

export const registerAuthRoutes = async (app: FastifyInstance) => {
  app.post("/v1/auth/magic-link", async (request, reply) => {
    const parsed = authRequestMagicLinkSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const { email, workspaceName } = parsed.data;
    const windowSeconds = config.MAGIC_LINK_TTL_MINUTES * 60;
    const normalizedEmail = email.trim().toLowerCase();

    const [ipLimit, emailLimit] = await Promise.all([
      consumeRateLimit({
        key: `rate-limit:auth:magic-link:ip:${request.ip}`,
        max: 20,
        windowSeconds,
      }),
      consumeRateLimit({
        key: `rate-limit:auth:magic-link:email:${normalizedEmail}`,
        max: 5,
        windowSeconds,
      }),
    ]);

    if (!ipLimit.allowed || !emailLimit.allowed) {
      return reply
        .code(429)
        .header(
          "Retry-After",
          String(
            Math.max(ipLimit.retryAfterSeconds, emailLimit.retryAfterSeconds),
          ),
        )
        .send({
          error:
            "Too many magic link requests. Wait a few minutes before trying again.",
        });
    }

    const existingMember = await prisma.workspaceMember.findFirst({
      where: {
        user: { email: normalizedEmail },
      },
      include: {
        workspace: true,
      },
    });

    const { token } = await createMagicLinkChallenge({
      email: normalizedEmail,
      workspaceId: existingMember?.workspaceId,
      workspaceName,
      purpose: "login",
    });

    const link = `${config.WEB_ORIGIN}/auth/callback?token=${token}`;
    await sendMagicLinkEmail({
      email,
      link,
      workspaceName:
        existingMember?.workspace.name ?? workspaceName ?? "your workspace",
    });

    return reply.send({
      ok: true,
      linkSentTo: normalizedEmail,
      mailPreviewUrl:
        config.NODE_ENV === "development" ? "http://localhost:8025" : null,
      debugToken: config.NODE_ENV === "development" ? token : null,
    });
  });

  app.post("/v1/auth/exchange", async (request, reply) => {
    const parsed = authExchangeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const challenge = await prisma.magicLinkChallenge.findUnique({
      where: { tokenHash: hashToken(parsed.data.token) },
    });

    if (
      !challenge ||
      challenge.purpose !== "login" ||
      challenge.consumedAt ||
      challenge.expiresAt < new Date()
    ) {
      return reply.code(400).send({ error: "Magic link is invalid or expired" });
    }

    let user = await prisma.user.findUnique({ where: { email: challenge.email } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          email: challenge.email,
          displayName: challenge.email.split("@")[0],
        },
      });
    }

    const memberships = await prisma.workspaceMember.findMany({
      where: { userId: user.id },
      include: { workspace: true },
      orderBy: { joinedAt: "asc" },
    });

    let workspace = memberships[0]?.workspace;
    if (!workspace) {
      workspace = await prisma.workspace.create({
        data: {
          name:
            (challenge.payload as { workspaceName?: string } | null)
              ?.workspaceName ?? `${user.displayName ?? user.email}'s workspace`,
          billingPlan: "trial",
        },
      });

      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: user.id,
          role: "OWNER",
        },
      });
    }

    await prisma.magicLinkChallenge.update({
      where: { id: challenge.id },
      data: { consumedAt: new Date() },
    });

    await prisma.user.update({
      where: { id: user.id },
      data: { lastSeenAt: new Date() },
    });

    const { token } = await issueSession({
      userId: user.id,
      workspaceId: workspace.id,
      userAgent: request.headers["user-agent"],
      ipAddress: request.ip,
    });

    const workspaces = await prisma.workspaceMember.findMany({
      where: { userId: user.id },
      include: { workspace: true },
      orderBy: { joinedAt: "asc" },
    });

    return reply.send({
      token,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
      },
      activeWorkspace: {
        id: workspace.id,
        name: workspace.name,
        billingPlan: workspace.billingPlan,
      },
      workspaces: workspaces.map((membership) => ({
        id: membership.workspace.id,
        name: membership.workspace.name,
        billingPlan: membership.workspace.billingPlan,
        role: membership.role,
      })),
    });
  });

  app.get(
    "/v1/auth/me",
    {
      preHandler: [authenticate],
    },
    async (request) => ({
      user: {
        id: request.auth!.user.id,
        email: request.auth!.user.email,
        displayName: request.auth!.user.displayName,
      },
      workspace: {
        id: request.auth!.workspace.id,
        name: request.auth!.workspace.name,
        billingPlan: request.auth!.workspace.billingPlan,
        role: request.auth!.membership.role,
      },
    }),
  );

  app.post(
    "/v1/auth/switch-workspace",
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      const body = request.body as { workspaceId?: string };
      if (!body.workspaceId) {
        return reply.code(400).send({ error: "workspaceId is required" });
      }

      const membership = await prisma.workspaceMember.findFirst({
        where: {
          workspaceId: body.workspaceId,
          userId: request.auth!.user.id,
        },
        include: {
          workspace: true,
        },
      });

      if (!membership) {
        return reply.code(403).send({ error: "Workspace access denied" });
      }

      await prisma.session.update({
        where: { id: request.auth!.session.id },
        data: { workspaceId: body.workspaceId },
      });

      return reply.send({
        workspace: {
          id: membership.workspace.id,
          name: membership.workspace.name,
          billingPlan: membership.workspace.billingPlan,
          role: membership.role,
        },
      });
    },
  );

  app.post(
    "/v1/auth/logout",
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      const authorization = request.headers.authorization;
      if (authorization?.startsWith("Bearer ")) {
        await revokeSession(authorization.slice("Bearer ".length).trim());
      }

      return reply.send({ ok: true });
    },
  );
};
