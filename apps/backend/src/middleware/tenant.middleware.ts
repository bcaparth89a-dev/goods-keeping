import { FastifyRequest, FastifyReply } from "fastify";
import { ForbiddenTenantError, UnauthorizedError } from "../utils/errors.js";
import type { ResolvedUserSession } from "../services/session.service.js";

export interface TenantContext {
  userId: string;
  businessId: string;
  role: string;
  permissions: string[];
}

declare module "fastify" {
  interface FastifyRequest {
    tenant?: TenantContext;
    userSession?: ResolvedUserSession;
  }
}

/**
 * Architectural Foundation: Multi-tenant isolation guard.
 * Validates that the active session has access to the requested business_id.
 */
export async function tenantGuard(request: FastifyRequest, reply: FastifyReply) {
  const session = request.userSession;
  if (!session) {
    throw new UnauthorizedError("Session expired or invalid.");
  }

  const targetBusinessId =
    (request.headers["x-business-id"] as string) ||
    (request.params as Record<string, string>)?.businessId ||
    (request.query as Record<string, string>)?.businessId ||
    session.businessId;

  if (!targetBusinessId) {
    throw new ForbiddenTenantError("Target business identifier is required.");
  }

  if (session.role === "PLATFORM_ADMIN") {
    request.tenant = {
      userId: session.userId,
      businessId: targetBusinessId,
      role: "PLATFORM_ADMIN",
      permissions: Array.from(session.permissions),
    };
    return;
  }

  if (session.businessId !== targetBusinessId) {
    throw new ForbiddenTenantError("Access denied: You cannot access data outside your registered business.");
  }

  request.tenant = {
    userId: session.userId,
    businessId: targetBusinessId,
    role: session.role,
    permissions: Array.from(session.permissions),
  };
}
