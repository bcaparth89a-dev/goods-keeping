import { PrismaClient } from "@prisma/client";
import { env } from "./env.js";

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

export const prisma =
  global.__prisma ||
  new PrismaClient({
    errorFormat: "minimal",
  });

if (env.NODE_ENV !== "production") {
  global.__prisma = prisma;
}

export async function checkDatabaseConnection(): Promise<{ connected: boolean; latencyMs?: number }> {
  const start = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { connected: true, latencyMs: Date.now() - start };
  } catch {
    return { connected: false };
  }
}

