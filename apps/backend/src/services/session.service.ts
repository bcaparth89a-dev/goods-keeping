import crypto from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";
import { assignedTabs, type BusinessTab } from "../config/business-tabs.js";
import { ALL_PERMISSION_CODES } from "../config/permissions.js";

export interface ResolvedUserSession {
  sessionId: string;
  editVerified: boolean;
  userId: string;
  loginId: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: "PLATFORM_ADMIN" | "OWNER" | "ACCOUNTING_PARTNER";
  portal: "business" | "admin";
  businessId: string | null;
  businessCode: string | null;
  businessName: string | null;
  isBusinessActive: boolean;
  businessStatus: string | null;
  isUserActive: boolean;
  permissions: Set<string>;
  tabs: BusinessTab[];
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateSecureToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

/**
 * Creates a new active session record for an authenticated user.
 */
export async function createSession(params: {
  userId: string;
  businessId?: string | null;
  portal: "business" | "admin";
  ipAddress?: string | null;
  userAgent?: string | null;
  durationDays?: number;
}): Promise<{ sessionToken: string; expiresAt: Date }> {
  const sessionToken = generateSecureToken();
  const tokenHash = hashToken(sessionToken);
  const duration = params.durationDays || 7;
  const expiresAt = new Date(Date.now() + duration * 24 * 60 * 60 * 1000);

  await prisma.session.create({
    data: {
      tokenHash,
      userId: params.userId,
      businessId: params.businessId || undefined,
      portal: params.portal,
      ipAddress: params.ipAddress || undefined,
      userAgent: params.userAgent || undefined,
      expiresAt,
    },
  });

  return { sessionToken, expiresAt };
}

/**
 * Resolves effective permissions for a user:
 * - PLATFORM_ADMIN: all permissions
 * - OWNER: all business permissions
 * - ACCOUNTING_PARTNER: role permissions + user-specific grant overrides - user-specific deny overrides
 */
export async function resolveEffectivePermissions(
  userId: string,
  role: string,
  businessId?: string | null,
  db:Prisma.TransactionClient=prisma,
): Promise<Set<string>> {
  if (role === "PLATFORM_ADMIN" || role === "OWNER") {
    return new Set(ALL_PERMISSION_CODES);
  }

  // 1. Fetch base role permissions from role_permissions
  const roleRecord = await db.role.findUnique({
    where: { name: role },
    include: {
      rolePermissions: {
        include: { permission: true },
      },
    },
  });

  const effective = new Set<string>();

  if (roleRecord) {
    for (const rp of roleRecord.rolePermissions) {
      effective.add(rp.permission.code);
    }
  }

  // 2. Fetch user-specific overrides from user_permissions
  if (businessId) {
    const overrides = await db.userPermission.findMany({
      where: { userId, businessId },
      include: { permission: true },
    });

    for (const override of overrides) {
      if (override.isGranted) {
        effective.add(override.permission.code);
      } else {
        effective.delete(override.permission.code);
      }
    }
  }

  return effective;
}

/**
 * Validates a session token and returns the populated ResolvedUserSession.
 * Returns null if token is missing, expired, revoked, or user/business is inactive.
 */
export async function resolveSession(token: string): Promise<ResolvedUserSession | null> {
  if (!token) return null;

  const tokenHash = hashToken(token);

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        omit: {profilePhoto:true},
        include: {
          userRoles: {
            include: { role: true },
          },
          business: true,
        },
      },
      business: true,
    },
  });

  if (!session) return null;

  // Check revocation and expiration
  if (session.isRevoked || session.expiresAt <= new Date()) {
    return null;
  }

  // Check user active and soft-deletion status
  if (!session.user.isActive || session.user.isDeleted) {
    return null;
  }

  // Resolve role
  const primaryRole = session.user.userRoles[0]?.role?.name;
  if(primaryRole!=="PLATFORM_ADMIN"&&primaryRole!=="OWNER"&&primaryRole!=="ACCOUNTING_PARTNER")return null;
  if(primaryRole!=="PLATFORM_ADMIN"&&session.businessId&&session.businessId!==session.user.businessId)return null;

  const business = session.business || session.user.business;

  // For non-admin users, check business active and non-deleted status
  if (primaryRole !== "PLATFORM_ADMIN") {
    if (!business || !business.isActive || business.status !== "ACTIVE" || business.isDeleted) {
      return null;
    }
  }

  const effectivePermissions = await resolveEffectivePermissions(
    session.user.id,
    primaryRole,
    session.businessId
  );

  const isBusinessActive = business ? (business.isActive && business.status === "ACTIVE") : true;
  const businessStatus = business?.status || (primaryRole === "PLATFORM_ADMIN" ? "ACTIVE" : null);

  return {
    sessionId: session.id,
    editVerified: Boolean(session.editVerifiedAt),
    userId: session.user.id,
    loginId: session.user.loginId,
    name: session.user.name,
    email: session.user.email,
    phone: session.user.phone,
    role: primaryRole,
    portal: session.portal as "business" | "admin",
    businessId: session.businessId || session.user.businessId || null,
    businessCode: business?.code || null,
    businessName: business?.name || null,
    isBusinessActive,
    businessStatus,
    isUserActive: session.user.isActive,
    permissions: effectivePermissions,
    tabs: assignedTabs(primaryRole==="ACCOUNTING_PARTNER"?session.user.partnerTabs:null,effectivePermissions),
  };
}

/**
 * Revokes a session by ID or token.
 */
export async function revokeSession(token: string): Promise<void> {
  const tokenHash = hashToken(token);
  await prisma.session.updateMany({
    where: { tokenHash, isRevoked: false },
    data: {
      isRevoked: true,
      revokedAt: new Date(), editVerifiedAt: null, editAttempts: 0, editRetryAt: null,
    },
  });
}

