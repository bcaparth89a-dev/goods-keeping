import { bulkSaleRoutes } from "./routes/bulk-sale.routes.js";
import Fastify from "fastify";
import { Prisma } from "@prisma/client";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import { env } from "./config/env.js";
import { AppError } from "./utils/errors.js";
import { sendError } from "./utils/response.js";
import { businessBackupRoutes } from "./routes/business-backup.routes.js";
import { businessSetupRoutes } from "./routes/business-setup.routes.js";
import { healthRoutes } from "./routes/health.routes.js";
import { instructionsRoutes } from "./routes/instructions.routes.js";
import { authRoutes } from "./routes/auth.routes.js";
import { maintenanceAdminRoutes,maintenanceBusinessRoutes } from "./routes/maintenance.routes.js";
import { adminInsightsRoutes } from "./routes/admin-insights.routes.js";
import { adminRoutes } from "./routes/admin.routes.js";
import { permissionRoutes } from "./routes/permission.routes.js";
import { activityRoutes } from "./routes/activity.routes.js";
import { editVerificationRoutes } from "./routes/edit-verification.routes.js";
import { carateRoutes } from "./routes/carate.routes.js";
import { recordActivity } from "./services/activity.service.js";
import { teamRoutes } from "./routes/team.routes.js";
import { analyticsRoutes } from "./routes/analytics.routes.js";
import { finalAccountsRoutes } from "./routes/final-accounts.routes.js";
import { financeRoutes } from "./routes/finance.routes.js";
import { goodsLedgerRoutes } from "./routes/goods-ledger.routes.js";
import { searchRoutes } from "./routes/search.routes.js";
import { partyLedgerRoutes } from "./routes/party-ledger.routes.js";
import { balanceItemRoutes } from "./routes/balance-items.routes.js";
import { inventoryRoutes } from "./routes/inventory.routes.js";
import { masterRoutes } from "./routes/master.routes.js";
import { purchaseRoutes, salesRoutes } from "./routes/purchase.routes.js";
import { runSeed } from "./seed.js";

const fastify = Fastify({
  logger: {
    level: env.LOG_LEVEL,
    transport:
      env.NODE_ENV === "development"
        ? {
            target: "pino-pretty",
            options: {
              colorize: true,
              translateTime: "HH:MM:ss Z",
              ignore: "pid,hostname",
            },
          }
        : undefined,
  },
});

async function main() {
  try {
    // 1. Build dynamic allowed CORS origins from environment variables
    const allowedOrigins = new Set<string>([
      env.BUSINESS_FRONTEND_URL,
      env.ADMIN_FRONTEND_URL,
      "http://localhost:3001",
      "http://127.0.0.1:3001",
      "http://localhost:3002",
      "http://127.0.0.1:3002",
      "http://goods-keeping-business:3000",
      "http://goods-keeping-admin:3000",
    ]);

    if (env.CORS_ALLOWED_ORIGINS) {
      env.CORS_ALLOWED_ORIGINS.split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((origin) => allowedOrigins.add(origin));
    }

    fastify.log.info({ origins: Array.from(allowedOrigins) }, "Allowed CORS Origins configured");

    await fastify.register(cors, {
      origin: Array.from(allowedOrigins),
      credentials: true,
      exposedHeaders: ["Content-Disposition"],
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    });

    // 2. Register Cookie Parser for HTTP-only Session Cookies
    await fastify.register(cookie, {
      secret: env.COOKIE_SECRET,
      hook: "onRequest",
    });

    // Global anti-cache headers for all API responses
    fastify.addHook("onSend", async (request, reply) => {
      reply.header("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
      reply.header("Pragma", "no-cache");
      reply.header("Expires", "0");
      reply.header("Surrogate-Control", "no-store");
    });

    fastify.addHook("onResponse",async(request,reply)=>{
      const s=request.userSession;
      const route=request.routeOptions.url;
      if(reply.statusCode!==403||!s?.businessId||!route||route.includes("verification")||route.endsWith("/profile/password"))return;
      await recordActivity({businessId:s.businessId,userId:s.userId,actorName:s.name,actorRole:s.role,
        action:"ACCESS_DENIED",module:"auth",description:"Access denied",metadata:{method:request.method,route},
        ipAddress:request.ip,userAgent:request.headers["user-agent"]},fastify.log);
    });

    // 3. Centralized Error Handler
    fastify.setErrorHandler((error, request, reply) => {
      if (error instanceof AppError && error.statusCode < 500) {
        return sendError(reply, error.message, error.statusCode, error.code, error.details);
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2025") return sendError(reply, "The record could not be found.", 404, "NOT_FOUND");
        if (error.code === "P2002") return sendError(reply, "A record with these details already exists.", 409, "CONFLICT");
      }

      const failure = error instanceof Error ? error : undefined;
      const status = failure && "statusCode" in failure ? failure.statusCode : undefined;
      if (status === 400) return sendError(reply, "Check the request details and try again.", 400, "BAD_REQUEST");
      if (status === 413) return sendError(reply, "This submission is too large.", 413, "PAYLOAD_TOO_LARGE");
      if (status === 415) return sendError(reply, "This file or request format is unsupported.", 415, "UNSUPPORTED_MEDIA_TYPE");
      if (typeof status === "number" && status >= 400 && status < 500) {
        return sendError(reply, "The request could not be completed.", status, "REQUEST_REJECTED");
      }

      request.log.error({
        name: failure?.name,
        code: failure && "code" in failure ? failure.code : undefined,
        route: request.routeOptions.url,
        stackFrames: failure?.stack?.split("\n").filter(line => /^\s+at /.test(line)),
      }, "API request failed");
      if (error instanceof Prisma.PrismaClientInitializationError || status === 503) {
        return sendError(reply, "Goods Keeping is temporarily unavailable. Please try again shortly.", 503, "SERVICE_UNAVAILABLE");
      }
      return sendError(reply, "We couldn't complete your request. Please try again.", 500, "SERVER_ERROR");
    });

    fastify.setNotFoundHandler((_request, reply) =>
      sendError(reply, "The requested page or operation could not be found.", 404, "NOT_FOUND")
    );

    // 4. Register API Routes with /api Prefix
    await fastify.register(businessBackupRoutes, { prefix: "/api" });
    await fastify.register(businessSetupRoutes, { prefix: "/api" });
    await fastify.register(healthRoutes, { prefix: "/api" });
    await fastify.register(authRoutes, { prefix: "/api" });
    await fastify.register(instructionsRoutes, { prefix: "/api" });
    await fastify.register(adminRoutes, { prefix: "/api" });
    await fastify.register(adminInsightsRoutes, { prefix: "/api" });
    await fastify.register(maintenanceAdminRoutes, { prefix: "/api" });
    await fastify.register(maintenanceBusinessRoutes, { prefix: "/api" });
    await fastify.register(permissionRoutes, { prefix: "/api" });
    await fastify.register(activityRoutes, { prefix: "/api" });
    await fastify.register(purchaseRoutes, { prefix: "/api" });
    await fastify.register(salesRoutes, { prefix: "/api" });
    await fastify.register(bulkSaleRoutes, { prefix: "/api" });
    await fastify.register(masterRoutes, { prefix: "/api" });
    await fastify.register(inventoryRoutes, { prefix: "/api" });
    await fastify.register(balanceItemRoutes, { prefix: "/api" });
    await fastify.register(partyLedgerRoutes, { prefix: "/api" });
    await fastify.register(searchRoutes, { prefix: "/api" });
    await fastify.register(carateRoutes, { prefix: "/api" });
    await fastify.register(teamRoutes, { prefix: "/api" });
    await fastify.register(financeRoutes, { prefix: "/api" });
    await fastify.register(finalAccountsRoutes, { prefix: "/api" });
    await fastify.register(analyticsRoutes, { prefix: "/api" });
    await fastify.register(goodsLedgerRoutes, { prefix: "/api" });
    await fastify.register(editVerificationRoutes, { prefix: "/api" });

    // Root info
    fastify.get("/", async (request, reply) => {
      return {
        name: "Goods Keeping Business Management & Accounting REST API",
        developer: "Pronix Digital",
        docs: "/api/health",
        status: "operational",
        modules: ["auth", "admin", "permissions", "activities"],
        portals: {
          business: env.BUSINESS_FRONTEND_URL,
          admin: env.ADMIN_FRONTEND_URL,
        },
      };
    });

    // 5. Run Seed to ensure roles and system permissions are active
    try {
      await runSeed();
    } catch (seedErr) {
      fastify.log.warn({ name: seedErr instanceof Error ? seedErr.name : undefined }, "Database seeding did not complete.");
    }

    // 6. Start Server
    const host = env.HOST || "0.0.0.0";
    const port = env.PORT || 5000;

    await fastify.listen({ port, host });
    fastify.log.info(`Goods Keeping Backend API running on http://${host}:${port}`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
}

main();
