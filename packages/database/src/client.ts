import { PrismaClient } from "../generated/client/index.js";

declare global {
  var __ledgerfetchPrisma: PrismaClient | undefined;
}

export const prisma =
  globalThis.__ledgerfetchPrisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["error", "warn"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.__ledgerfetchPrisma = prisma;
}

