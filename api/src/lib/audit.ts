import { Prisma, prisma } from "@ledgerfetch/database";

export const recordAuditEvent = async (input: {
  workspaceId: string;
  actorUserId?: string;
  action: string;
  objectType: string;
  objectId: string;
  metadata?: Record<string, unknown>;
}) =>
  prisma.auditEvent.create({
    data: {
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      action: input.action,
      objectType: input.objectType,
      objectId: input.objectId,
      metadata: input.metadata as Prisma.InputJsonValue | undefined,
    },
  });
