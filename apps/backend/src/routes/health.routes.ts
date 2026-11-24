import { FastifyInstance } from "fastify";
import { checkDatabaseConnection } from "../config/database.js";
import { sendError, sendSuccess } from "../utils/response.js";
import { env } from "../config/env.js";

export async function healthRoutes(fastify: FastifyInstance) {
  fastify.get("/health", async (request, reply) => {
    const dbStatus = await checkDatabaseConnection();
    if (!dbStatus.connected) {
      request.log.warn("Database readiness check failed");
      return sendError(reply, "Goods Keeping is temporarily unavailable. Please try again shortly.", 503, "DATABASE_UNAVAILABLE");
    }

    const healthData = {
      app: "Goods Keeping Business Management & Accounting REST API",
      developer: "Pronix Digital",
      version: "1.0.0",
      status: "operational",
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      memory: {
        rssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
        heapUsedMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      },
      database: {
        provider: "MySQL 8.4 LTS",
        status: "connected",
        latencyMs: dbStatus.latencyMs,
        details: "MySQL connection active",
      },
      portals: {
        businessUrl: env.BUSINESS_FRONTEND_URL,
        adminUrl: env.ADMIN_FRONTEND_URL,
      },
    };

    return sendSuccess(reply, healthData, "Goods Keeping API is operational");
  });
}
