import type { FastifyInstance } from "fastify";
import { prisma } from "@ledgerfetch/database";
import { z } from "zod";

import { authenticate, requireRole } from "../lib/auth.js";

const connectorUpdateSchema = z.object({
  enabled: z.boolean(),
});

export const registerConnectorRoutes = async (app: FastifyInstance) => {
  app.get(
    "/v1/connectors",
    {
      preHandler: [authenticate],
    },
    async (request) => {
      const connectors = await prisma.connector.findMany({
        orderBy: { name: "asc" },
      });
      const workspaceOverrides = await prisma.workspaceConnector.findMany({
        where: { workspaceId: request.auth!.workspace.id },
      });

      return connectors.map((connector) => {
        const override = workspaceOverrides.find(
          (item) => item.connectorId === connector.id,
        );
        return {
          code: connector.code,
          name: connector.name,
          description: connector.description,
          version: connector.version,
          hostPatterns: connector.hostPatterns,
          selectorHints: connector.selectorHints,
          enabled: override?.enabled ?? connector.enabledByDefault,
        };
      });
    },
  );

  app.patch(
    "/v1/connectors/:code",
    {
      preHandler: [authenticate, requireRole(["OWNER", "ADMIN"])],
    },
    async (request, reply) => {
      const parsed = connectorUpdateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.flatten() });
      }

      const connector = await prisma.connector.findUnique({
        where: { code: (request.params as { code: string }).code },
      });

      if (!connector) {
        return reply.code(404).send({ error: "Connector not found" });
      }

      const updated = await prisma.workspaceConnector.upsert({
        where: {
          workspaceId_connectorId: {
            workspaceId: request.auth!.workspace.id,
            connectorId: connector.id,
          },
        },
        create: {
          workspaceId: request.auth!.workspace.id,
          connectorId: connector.id,
          enabled: parsed.data.enabled,
        },
        update: {
          enabled: parsed.data.enabled,
        },
      });

      return reply.send({
        code: connector.code,
        enabled: updated.enabled,
      });
    },
  );
};

