import type { FastifyReply, FastifyRequest } from "fastify";
import { DateTime } from "luxon";
import { prisma } from "@ledgerfetch/database";

import { config } from "../config.js";
import { createOpaqueToken, hashToken } from "./crypto.js";

const sessionTtlDays = 30;

const getBearerToken = (request: FastifyRequest) => {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return null;
  }

  return header.slice("Bearer ".length).trim();
};

export const issueSession = async (input: {
  userId: string;
  workspaceId: string;
  userAgent?: string;
  ipAddress?: string;
}) => {
  const token = createOpaqueToken(48);
  const session = await prisma.session.create({
    data: {
      userId: input.userId,
      workspaceId: input.workspaceId,
      tokenHash: hashToken(token),
      userAgent: input.userAgent,
      ipAddress: input.ipAddress,
      expiresAt: DateTime.utc().plus({ days: sessionTtlDays }).toJSDate(),
    },
  });

  return { session, token };
};

export const authenticate = async (
  request: FastifyRequest,
  reply: FastifyReply,
) => {
  const token = getBearerToken(request);
  if (!token) {
    return reply.code(401).send({ error: "Missing bearer token" });
  }

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
  });

  if (!session || session.revokedAt || session.expiresAt < new Date()) {
    return reply.code(401).send({ error: "Invalid or expired session" });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
  });

  if (!user) {
    return reply.code(401).send({ error: "User not found for session" });
  }

  const targetWorkspaceId =
    request.headers["x-workspace-id"]?.toString() ?? session.workspaceId;
  if (!targetWorkspaceId) {
    return reply.code(400).send({ error: "No workspace selected for session" });
  }

  const membership = await prisma.workspaceMember.findFirst({
    where: {
      userId: user.id,
      workspaceId: targetWorkspaceId,
    },
  });

  if (!membership) {
    return reply.code(403).send({ error: "User is not a member of workspace" });
  }

  const workspace = await prisma.workspace.findUnique({
    where: { id: targetWorkspaceId },
  });

  if (!workspace) {
    return reply.code(404).send({ error: "Workspace not found" });
  }

  request.auth = {
    session,
    user,
    workspace,
    membership,
  };
};

export const requireRole =
  (roles: Array<"OWNER" | "ADMIN" | "MEMBER">) =>
  async (request: FastifyRequest, reply: FastifyReply) => {
    const auth = request.auth;
    if (!auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    if (!roles.includes(auth.membership.role)) {
      return reply.code(403).send({ error: "Insufficient role" });
    }
  };

export const revokeSession = async (token: string) =>
  prisma.session.updateMany({
    where: { tokenHash: hashToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });

export const createMagicLinkChallenge = async (input: {
  email: string;
  workspaceId?: string;
  workspaceName?: string;
  purpose: string;
}) => {
  const token = createOpaqueToken(32);
  const challenge = await prisma.magicLinkChallenge.create({
    data: {
      email: input.email,
      workspaceId: input.workspaceId,
      purpose: input.purpose,
      tokenHash: hashToken(token),
      payload: input.workspaceName ? { workspaceName: input.workspaceName } : {},
      expiresAt: DateTime.utc()
        .plus({ minutes: config.MAGIC_LINK_TTL_MINUTES })
        .toJSDate(),
    },
  });

  return { challenge, token };
};
