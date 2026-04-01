import type { FastifyInstance } from "fastify";
import { HeadBucketCommand } from "@aws-sdk/client-s3";
import { prisma } from "@ledgerfetch/database";

import { config } from "../config.js";
import { redis } from "../lib/redis.js";
import { s3 } from "../lib/storage.js";
import { registerAuthRoutes } from "./auth.js";
import { registerConnectorRoutes } from "./connectors.js";
import { registerDocumentRoutes } from "./documents.js";
import { registerIntegrationRoutes } from "./integrations.js";
import { registerWorkspaceRoutes } from "./workspaces.js";

export const registerRoutes = async (app: FastifyInstance) => {
  app.get("/health", async () => ({ ok: true }));
  app.get("/ready", async (request, reply) => {
    try {
      await Promise.all([
        prisma.$queryRaw`SELECT 1`,
        redis.ping(),
        s3.send(new HeadBucketCommand({ Bucket: config.S3_BUCKET })),
      ]);

      return {
        ok: true,
        services: {
          database: "ok",
          redis: "ok",
          storage: "ok",
        },
      };
    } catch (error) {
      request.log.error({ err: error }, "Readiness check failed");
      return reply.code(503).send({
        ok: false,
        error: error instanceof Error ? error.message : "Service dependency unavailable",
      });
    }
  });

  await registerAuthRoutes(app);
  await registerConnectorRoutes(app);
  await registerDocumentRoutes(app);
  await registerIntegrationRoutes(app);
  await registerWorkspaceRoutes(app);
};
