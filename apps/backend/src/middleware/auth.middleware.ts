import { apiTabs } from "../config/business-tabs.js";
import { FastifyRequest, FastifyReply } from "fastify";
import { UnauthorizedError, ForbiddenError, ForbiddenTenantError } from "../utils/errors.js";
import { env } from "../config/env.js";
import { resolveSession, ResolvedUserSession } from "../services/session.service.js";

declare module "fastify" {
  interface FastifyRequest {
    userSession?: ResolvedUserSession;
  }
}

/**
 * Extracts session token from cookies or Authorization header.
 * Context-aware: intelligently selects the appropriate cookie based on x-portal header,
 * URL route prefixes (/admin vs /business), or Referer/Origin to avoid localhost cookie cross-talk.
 */
function extractToken(request: FastifyRequest): string | null {
  const businessCookie = request.cookies[env.BUSINESS_COOKIE_NAME];
  const adminCookie = request.cookies[env.ADMIN_COOKIE_NAME];
  const authHeader = request.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith("Bearer ")
      ? authHeader.substring(7).trim()
      : null;

  // Determine portal context from x-portal header, URL, or Referer/Origin
  const portalHeader = request.headers["x-portal"];
  const url = request.url || "";
  const referer = ((request.headers.referer || request.headers.origin || "") as string).toLowerCase();

  const isAdminContext =
    portalHeader === "admin" ||
    url.startsWith("/api/admin") ||
    url.startsWith("/admin") ||
    referer.includes(":3002") ||
    referer.includes("/admin");

  const isBusinessContext =
    portalHeader === "business" ||
    url.startsWith("/api/business") ||
    url.startsWith("/business") ||
    referer.includes(":3001") ||
    referer.includes("/owner") ||
    referer.includes("/partner");

  if (isAdminContext) {
    if (adminCookie) return adminCookie;
    if (bearerToken) return bearerToken;
    if (businessCookie) return businessCookie;
  } else if (isBusinessContext) {
    if (businessCookie) return businessCookie;
    if (bearerToken) return bearerToken;
    if (adminCookie) return adminCookie;
  } else {
    // Shared or unspecified context
    if (businessCookie) return businessCookie;
    if (adminCookie) return adminCookie;
    if (bearerToken) return bearerToken;
  }

  return null;
}

/**
 * Authenticates the request using session cookie or Bearer token.
 * Populates request.userSession with active user and effective permissions.
 */
export async function requireAuthentication(request: FastifyRequest, reply: FastifyReply) {
  const token = extractToken(request);

  if (!token) {
    throw new UnauthorizedError("Authentication required. Please sign in.");
  }

  const userSession = await resolveSession(token);

  if (!userSession) {
    throw new UnauthorizedError("Session expired, invalid, or account deactivated.");
  }

  request.userSession = userSession;
}

/**
 * Enforces that the authenticated user is a PLATFORM_ADMIN.
 * Verifies admin cookie directly if available to prevent session shadowing.
 */
export async function requirePlatformAdmin(request: FastifyRequest, reply: FastifyReply) {
  const adminCookie = request.cookies[env.ADMIN_COOKIE_NAME];
  if (adminCookie && (!request.userSession || request.userSession.role !== "PLATFORM_ADMIN")) {
    const adminSession = await resolveSession(adminCookie);
    if (adminSession && adminSession.role === "PLATFORM_ADMIN") {
      request.userSession = adminSession;
    }
  }

  await requireAuthentication(request, reply);

  if (request.userSession?.role !== "PLATFORM_ADMIN") {
    throw new ForbiddenError("Platform administrator privileges required.");
  }
}

/**
 * Enforces that the authenticated user belongs to an active business (OWNER or ACCOUNTING_PARTNER).
 * Verifies business cookie directly if available to prevent session shadowing.
 */
export async function requireBusinessUser(request: FastifyRequest, reply: FastifyReply) {
  const businessCookie = request.cookies[env.BUSINESS_COOKIE_NAME];
  if (businessCookie && (!request.userSession || !request.userSession.businessId)) {
    const businessSession = await resolveSession(businessCookie);
    if (businessSession && businessSession.businessId) {
      request.userSession = businessSession;
    }
  }

  await requireAuthentication(request, reply);

  const session = request.userSession;
  if (!session?.businessId || !["OWNER","ACCOUNTING_PARTNER"].includes(session.role)) {
    throw new ForbiddenError("Business context required.");
  }

  if (session.role === "ACCOUNTING_PARTNER") {
    const allowed = apiTabs(request.routeOptions.url??request.url.split("?")[0],request.method,request.query,request.body);
    if (allowed && !allowed.some(tab=>session.tabs.includes(tab))) throw new ForbiddenError("This tab has not been approved by the business owner.");
  }

  if (!session.isBusinessActive || session.businessStatus !== "ACTIVE") {
    throw new ForbiddenError("This business account has been deactivated or suspended.");
  }
}

/**
 * Validates tenant isolation: user can only access their own business unless they are PLATFORM_ADMIN.
 */
export function requireBusinessAccess(targetBusinessIdParam?: string) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    await requireAuthentication(request, reply);

    const session = request.userSession!;
    if (session.role === "PLATFORM_ADMIN") {
      return; // Platform admin has cross-tenant oversight
    }

    const targetId =
      targetBusinessIdParam ||
      (request.params as Record<string, string>)?.businessId ||
      (request.headers["x-business-id"] as string) ||
      session.businessId;

    if (session.businessId !== targetId) {
      throw new ForbiddenTenantError("Access denied: cross-tenant access is strictly prohibited.");
    }
  };
}

/**
 * Higher-order middleware factory that enforces a specific permission code.
 * Denies access by default if permission is not in the user's effective permissions.
 * Owners automatically pass business permissions.
 */
export function requirePermission(permissionCode: string) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    await requireBusinessUser(request, reply);

    const session = request.userSession!;

    // Platform admin bypass
    if (session.role === "PLATFORM_ADMIN") return;

    // Owners have full access to all business modules
    if (session.role === "OWNER") return;

    // Check effective permissions for Accounting Partner or other roles
    if (!session.permissions.has(permissionCode)) {
      throw new ForbiddenError(
        `Access denied: You do not have the required permission (${permissionCode}) to perform this action.`
      );
    }
  };
}

// Aliases for compatibility
export const businessAuthGuard = requireBusinessUser;
export const adminAuthGuard = requirePlatformAdmin;
export const authGuard = requireAuthentication;
