import { FastifyInstance } from "fastify";
import { z } from "zod";
import argon2 from "argon2";
import crypto from "crypto";
import { prisma } from "../config/database.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { env } from "../config/env.js";
import { requireAuthentication } from "../middleware/auth.middleware.js";
import { createSession, revokeSession, resolveSession, hashToken, resolveEffectivePermissions } from "../services/session.service.js";
import { recordActivity } from "../services/activity.service.js";

const loginSchema = z.object({
  loginId: z.string().min(2, "Login ID must be at least 2 characters").trim(),
  password: z.string().min(6, "Password must be at least 6 characters"),
  portal: z.enum(["business", "admin"]).default("business"),
});

const forgotPasswordSchema = z.object({
  loginId: z.string().min(2, "Login ID is required").trim(),
});

const resetPasswordSchema = z.object({
  token: z.string().min(10, "Valid reset token required"),
  newPassword: z.string().min(8, "New password must be at least 8 characters"),
});

function getCookieBaseOptions() {
  const isProd = env.NODE_ENV === "production";
  const isLocalHttp =
    env.BUSINESS_FRONTEND_URL.startsWith("http://localhost") ||
    env.ADMIN_FRONTEND_URL.startsWith("http://localhost") ||
    env.BUSINESS_FRONTEND_URL.startsWith("http://127.0.0.1") ||
    env.ADMIN_FRONTEND_URL.startsWith("http://127.0.0.1");

  const secure = env.COOKIE_SECURE !== undefined ? env.COOKIE_SECURE : isProd && !isLocalHttp;

  return {
    path: "/",
    httpOnly: true,
    secure,
    sameSite: (env.COOKIE_SAME_SITE as "lax" | "strict" | "none") || "lax",
    domain: env.COOKIE_DOMAIN || undefined,
  };
}

function getCookieOptions() {
  return {
    ...getCookieBaseOptions(),
    maxAge: 7 * 24 * 60 * 60, // 7 days in seconds
  };
}

function getClearCookieOptions() {
  const base = getCookieBaseOptions();
  return {
    path: base.path,
    httpOnly: base.httpOnly,
    secure: base.secure,
    sameSite: base.sameSite,
    domain: base.domain,
    maxAge: 0,
    expires: new Date(0),
  };
}

export async function authRoutes(fastify: FastifyInstance) {
  // ==========================================
  // POST /auth/login
  // ==========================================
  fastify.post("/auth/login", async (request, reply) => {
    const parseResult = loginSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Invalid input format", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const { loginId, password, portal } = parseResult.data;
    const ipAddress = request.ip || (request.headers["x-forwarded-for"] as string) || "127.0.0.1";
    const userAgent = request.headers["user-agent"] || "unknown";

    // Lookup User by loginId or email (No failed attempt limits, lockouts, or cooldowns)
    const user = await prisma.user.findFirst({
      where: {
        OR: [{ loginId }, { email: loginId }],
      },
      include: {
        userRoles: { include: { role: true } },
        business: true,
      },
    });

    if (!user) {
      return sendError(reply, "Invalid email or password.", 401, "INVALID_CREDENTIALS");
    }

    // Verify Password with Argon2id
    let passwordValid = false;
    try {
      passwordValid = await argon2.verify(user.passwordHash, password);
    } catch {
      passwordValid = false;
    }

    if (!passwordValid) {
      if(user.businessId)await recordActivity({businessId:user.businessId,userId:user.id,actorName:user.name,
        actorRole:user.userRoles[0]?.role.name??"ACCOUNTING_PARTNER",action:"LOGIN_FAILED",module:"auth",description:"Login rejected",ipAddress,userAgent},fastify.log);
      return sendError(reply, "Invalid email or password.", 401, "INVALID_CREDENTIALS");
    }

    // Verify Account Active & Non-Deleted Status
    if (!user.isActive || user.isDeleted) {
      await prisma.loginAttempt.create({
        data: {
          loginId,
          ipAddress,
          userAgent,
          isSuccessful: false,
          failureReason: user.isDeleted ? "Account deleted" : "Account deactivated",
        },
      });
      return sendError(reply, "Your user account has been deactivated or removed. Please contact your administrator.", 403, "ACCOUNT_DISABLED");
    }

    // Primary Role
    const primaryRole = (user.userRoles[0]?.role?.name as
      | "PLATFORM_ADMIN"
      | "OWNER"
      | "ACCOUNTING_PARTNER") || "ACCOUNTING_PARTNER";

    if(!user.userRoles[0]?.role?.name || !["OWNER","ACCOUNTING_PARTNER","PLATFORM_ADMIN"].includes(user.userRoles[0].role.name)) {
      return sendError(reply,"Access denied: No active account role.",403,"FORBIDDEN_PORTAL");
    }

    // Portal Separation Verification
    if (portal === "admin") {
      if (primaryRole !== "PLATFORM_ADMIN") {
        return sendError(reply, "Access denied: Platform Administrator privileges required.", 403, "FORBIDDEN_PORTAL");
      }
    } else {
      // Business Portal Verification
      if (primaryRole === "PLATFORM_ADMIN") {
        return sendError(reply, "Platform Administrators must sign in through the Admin Portal.", 403, "FORBIDDEN_PORTAL");
      }
      if (!user.business || !user.business.isActive || user.business.status !== "ACTIVE" || user.business.isDeleted) {
        return sendError(reply, "Your business account has been suspended or deactivated. Please contact platform administration.", 403, "BUSINESS_DISABLED");
      }
    }

    // Successful Login
    await prisma.loginAttempt.create({
      data: {
        loginId,
        ipAddress,
        userAgent,
        isSuccessful: true,
      },
    });

    // Create Session
    const { sessionToken, expiresAt } = await createSession({
      userId: user.id,
      businessId: user.businessId,
      portal,
      ipAddress,
      userAgent,
      durationDays: 7,
    });

    // Set Cookie
    const cookieName = portal === "admin" ? env.ADMIN_COOKIE_NAME : env.BUSINESS_COOKIE_NAME;
    reply.setCookie(cookieName, sessionToken, getCookieOptions());

    // Resolve Effective Permissions
    const effectivePermissions = await resolveEffectivePermissions(
      user.id,
      primaryRole,
      user.businessId
    );

    // Record Audit Log
    await recordActivity(
      {
        businessId: user.businessId,
        userId: user.id,
        actorName: user.name,
        actorRole: primaryRole,
        action: "USER_LOGIN",
        module: "auth",
        description: `User '${user.name}' (${loginId}) signed in via ${portal} portal`,
        ipAddress,
        userAgent,
      },
      fastify.log
    );

    // Role-based redirect target
    let redirectUrl = "/owner/dashboard";
    if (primaryRole === "PLATFORM_ADMIN") {
      redirectUrl = "/admin/dashboard";
    } else if (primaryRole === "ACCOUNTING_PARTNER") {
      redirectUrl = "/partner/dashboard";
    }

    return sendSuccess(
      reply,
      {
        user: {
          id: user.id,
          loginId: user.loginId,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: primaryRole,
          isActive: user.isActive,
        },
        business: user.business
          ? {
              id: user.business.id,
              name: user.business.name,
              code: user.business.code,
              isActive: user.business.isActive,
              status: user.business.status,
            }
          : null,
        portal,
        token: sessionToken,
        expiresAt,
        redirectUrl,
        permissions: Array.from(effectivePermissions),
      },
      "Sign in successful."
    );
  });

  // ==========================================
  // POST /auth/logout
  // ==========================================
  fastify.post("/auth/logout", async (request, reply) => {
    const businessCookie = request.cookies[env.BUSINESS_COOKIE_NAME];
    const adminCookie = request.cookies[env.ADMIN_COOKIE_NAME];
    const authHeader = request.headers.authorization;
    const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.substring(7).trim() : null;

    // Collect all candidate tokens present in the request
    const candidateTokens = [businessCookie, adminCookie, bearerToken].filter(
      (t): t is string => typeof t === "string" && t.trim().length > 0
    );

    // Resolve user session before revoking to record audit log
    let userSession = request.userSession;
    if (!userSession) {
      for (const token of candidateTokens) {
        try {
          const resolved = await resolveSession(token);
          if (resolved) {
            userSession = resolved;
            break;
          }
        } catch {
          // Ignore resolution failure on logout
        }
      }
    }

    // Revoke all candidate sessions in database
    for (const token of candidateTokens) {
      try {
        await revokeSession(token);
      } catch (err) {
        fastify.log.warn({ err, tokenHash: hashToken(token) }, "Failed to revoke session token during logout");
      }
    }

    // Clear cookies with EXACT matching attributes (Path, Domain, Secure, SameSite, HttpOnly)
    const clearOpts = getClearCookieOptions();
    reply.clearCookie(env.BUSINESS_COOKIE_NAME, clearOpts);
    reply.clearCookie(env.ADMIN_COOKIE_NAME, clearOpts);

    // Also clear without domain to ensure host-only cookies are purged across all browsers
    if (clearOpts.domain) {
      reply.clearCookie(env.BUSINESS_COOKIE_NAME, { ...clearOpts, domain: undefined });
      reply.clearCookie(env.ADMIN_COOKIE_NAME, { ...clearOpts, domain: undefined });
    }

    // Record immutable audit log
    if (userSession) {
      await recordActivity(
        {
          businessId: userSession.businessId,
          userId: userSession.userId,
          actorName: userSession.name,
          actorRole: userSession.role,
          action: "USER_LOGOUT",
          module: "auth",
          description: `User '${userSession.name}' (${userSession.loginId}) signed out`,
          ipAddress: request.ip,
          userAgent: request.headers["user-agent"],
        },
        fastify.log
      );
    }

    return sendSuccess(reply, { loggedOut: true }, "Signed out successfully.");
  });

  // ==========================================
  // GET /auth/me
  // ==========================================
  fastify.get("/auth/me", { preHandler: [requireAuthentication] }, async (request, reply) => {
    const session = request.userSession!;

    return sendSuccess(reply, {
      user: {
        id: session.userId,
        loginId: session.loginId,
        name: session.name,
        email: session.email,
        phone: session.phone,
        role: session.role,
        isActive: session.isUserActive,
      },
      business: session.businessId
        ? {
            id: session.businessId,
            code: session.businessCode,
            name: session.businessName,
            isActive: session.isBusinessActive,
            status: session.businessStatus,
          }
        : null,
      portal: session.portal,
      permissions: Array.from(session.permissions),
      tabs: session.tabs,
    });
  });

  // ==========================================
  // POST /auth/forgot-password
  // ==========================================
  fastify.post("/auth/forgot-password", async (request, reply) => {
    const parseResult = forgotPasswordSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Invalid login ID", 422, "VALIDATION_ERROR");
    }

    const { loginId } = parseResult.data;
    const user = await prisma.user.findUnique({ where: { loginId } });

    // Always return success message to prevent user enumeration
    if (!user || !user.isActive) {
      return sendSuccess(
        reply,
        { requested: true },
        "If a valid account exists, password reset instructions have been recorded."
      );
    }

    const resetToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashToken(resetToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    await recordActivity(
      {
        businessId: user.businessId,
        userId: user.id,
        actorName: user.name,
        actorRole: "USER",
        action: "PASSWORD_RESET_REQUESTED",
        module: "auth",
        description: `Password reset token requested for login ID '${loginId}'`,
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(
      reply,
      {
        requested: true,
        // In local development, expose reset token for testing convenience
        devToken: env.NODE_ENV !== "production" ? resetToken : undefined,
      },
      "Password reset token generated."
    );
  });

  // ==========================================
  // POST /auth/reset-password
  // ==========================================
  fastify.post("/auth/reset-password", async (request, reply) => {
    const parseResult = resetPasswordSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Invalid password format", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const { token, newPassword } = parseResult.data;
    const tokenHash = hashToken(token);

    const resetRecord = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!resetRecord || resetRecord.isUsed || resetRecord.expiresAt <= new Date()) {
      return sendError(reply, "Reset token is invalid or has expired.", 400, "INVALID_TOKEN");
    }

    const newPasswordHash = await argon2.hash(newPassword, { type: argon2.argon2id });

    await prisma.$transaction([
      prisma.user.update({
        where: { id: resetRecord.userId },
        data: { passwordHash: newPasswordHash },
      }),
      prisma.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { isUsed: true, usedAt: new Date() },
      }),
      // Revoke all existing sessions for security
      prisma.session.updateMany({
        where: { userId: resetRecord.userId, isRevoked: false },
        data: { isRevoked: true, revokedAt: new Date(), editVerifiedAt: null, editAttempts: 0, editRetryAt: null },
      }),
    ]);

    await recordActivity(
      {
        businessId: resetRecord.user.businessId,
        userId: resetRecord.user.id,
        actorName: resetRecord.user.name,
        actorRole: "USER",
        action: "PASSWORD_RESET_COMPLETED",
        module: "auth",
        description: `Password reset successfully completed for user '${resetRecord.user.name}'`,
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, { reset: true }, "Password has been reset successfully. Please sign in with your new password.");
  });
}

