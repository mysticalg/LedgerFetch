import "dotenv/config";

import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import multipart from "@fastify/multipart";
import { prisma } from "@ledgerfetch/database";
import Fastify from "fastify";

import { config, isAllowedCorsOrigin } from "./config.js";
import { ensureConnectorCatalog } from "./lib/connectors.js";
import { redis } from "./lib/redis.js";
import { ensureBucket } from "./lib/storage.js";
import { registerRoutes } from "./routes/index.js";

const bootstrap = async () => {
  const app = Fastify({
    logger: true,
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  });
  await app.register(cors, {
    origin(origin, callback) {
      callback(null, isAllowedCorsOrigin(origin));
    },
    credentials: false,
    allowedHeaders: ["Authorization", "Content-Type", "x-workspace-id"],
  });
  await app.register(cookie);
  await app.register(multipart, {
    limits: {
      fileSize: 25 * 1024 * 1024,
      files: 1,
    },
  });

  await ensureBucket();
  await ensureConnectorCatalog();
  await registerRoutes(app);

  await app.listen({
    host: "0.0.0.0",
    port: config.PORT,
  });

  const gracefulShutdown = async () => {
    await app.close();
    await redis.quit();
    await prisma.$disconnect();
  };

  process.on("SIGINT", () => {
    void gracefulShutdown();
  });
  process.on("SIGTERM", () => {
    void gracefulShutdown();
  });
};

void bootstrap();
