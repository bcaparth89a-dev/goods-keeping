import { businessPassword } from "../utils/business-password.js";
import { assignedTabs } from "../config/business-tabs.js";
import { resolveEffectivePermissions } from "../services/session.service.js";
import { Prisma } from "@prisma/client";
import { FastifyInstance } from "fastify";
import { z } from "zod";
import argon2 from "argon2";
import { prisma } from "../config/database.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { requireBusinessUser } from "../middleware/auth.middleware.js";
import { recordActivity } from "../services/activity.service.js";
import { SYSTEM_PERMISSIONS, DEFAULT_ACCOUNTING_PARTNER_PERMISSIONS } from "../config/permissions.js";

const safePartner={id:true,name:true,loginId:true,isActive:true,email:true,phone:true,createdAt:true} as const;
const partnerRole={some:{role:{name:"ACCOUNTING_PARTNER"}}};
const addPartnerSchema = z.object({
  name: z.string().trim().min(2).max(255),
  loginId: z.string().trim().min(3).max(100),
  email: z.string().trim().email().max(255).optional().or(z.literal("")),
  phone: z.string().trim().max(50).regex(/^[+\d\s()-]*$/).optional(),
  password: businessPassword,
});

const updatePartnerSchema = z.object({
  name: z.string().trim().min(2).max(255).optional(),
  email: z.string().trim().email().max(255).optional().or(z.literal("")),
  phone: z.string().trim().max(50).regex(/^[+\d\s()-]*$/).optional(),
});

const updatePermissionsSchema = z.object({
  permissions: z.array(
    z.object({
      code: z.string().min(2),
      isGranted: z.boolean(),
    })
  ),
});

function duplicatePartnerCode(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") return;
  const target = String(error.meta?.target ?? "");
  if (target.includes("email")) return "DUPLICATE_EMAIL";
  if (/login_?id/i.test(target)) return "DUPLICATE_LOGIN_ID";
}

export async function permissionRoutes(fastify: FastifyInstance) {
  // All permission routes require authenticated business context
  fastify.addHook("preHandler", requireBusinessUser);

  // ==========================================
  // GET /business/permissions
  // Returns master catalog of all registered modules and permission actions
  // ==========================================
  fastify.get("/business/permissions", async (request, reply) => {
    if(request.userSession?.role!=="OWNER")return sendError(reply,"Business owner access required.",403);
    // Return system permission catalog with module groupings
    const grouped = SYSTEM_PERMISSIONS.reduce((acc, curr) => {
      if (!acc[curr.module]) {
        acc[curr.module] = [];
      }
      acc[curr.module].push(curr);
      return acc;
    }, {} as Record<string, typeof SYSTEM_PERMISSIONS>);

    return sendSuccess(reply, {
      all: SYSTEM_PERMISSIONS,
      grouped,
      modules: Object.keys(grouped),
    });
  });

  // ==========================================
  // GET /business/partners
  // Returns list of all accounting partners in the current business
  // ==========================================
  fastify.get("/business/partners", async (request, reply) => {
    const session = request.userSession!;

    if (session.role !== "OWNER" && session.role !== "PLATFORM_ADMIN") {
      return sendError(reply, "Access denied: Only business owners can manage partner permissions.", 403, "FORBIDDEN");
    }

    const partners = await prisma.user.findMany({
      where: {
        businessId: session.businessId!,
        isDeleted:false,
        userRoles: {
          some: {
            role: { name: "ACCOUNTING_PARTNER" },
          },
        },
      },
      select: {
        id: true,
        loginId: true,
        name: true,
        email: true,
        phone: true,
        isActive: true,
        createdAt: true,
        partnerTabs:true,
        sessions:{orderBy:{createdAt:"desc"},take:1,select:{createdAt:true}},
        userPermissions: {
          select: {
            id: true,
            isGranted: true,
            permission: {
              select: {
                code: true,
                module: true,
                name: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = await Promise.all(partners.map(async (p) => ({
      id: p.id,
      loginId: p.loginId,
      name: p.name,
      email: p.email,
      phone: p.phone,
      isActive: p.isActive,
      createdAt: p.createdAt,
      lastLogin:p.sessions[0]?.createdAt??null,
      tabs:assignedTabs(p.partnerTabs,await resolveEffectivePermissions(p.id,"ACCOUNTING_PARTNER",session.businessId)),
      overrideCount: p.userPermissions.length,
      grantedOverrides: p.userPermissions.filter((up) => up.isGranted).map((up) => up.permission.code),
      revokedOverrides: p.userPermissions.filter((up) => !up.isGranted).map((up) => up.permission.code),
    })));

    return sendSuccess(reply, formatted);
  });

  // ==========================================
  // POST /business/partners
  // Owner provisions a new Accounting Partner under their own business
  // ==========================================
  fastify.post("/business/partners", async (request, reply) => {
    const session = request.userSession!;

    if (session.role !== "OWNER" && session.role !== "PLATFORM_ADMIN") {
      return sendError(reply, "Access denied: Only business owners can add accounting partners.", 403, "FORBIDDEN");
    }

    const parseResult = addPartnerSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const data = parseResult.data;

    // Check unique loginId
    const existingLogin = await prisma.user.findFirst({ where: { OR:[{loginId:data.loginId},{email:data.loginId}] } });
    if (existingLogin) {
      return sendError(reply, "This login ID is already in use.", 409, "DUPLICATE_LOGIN_ID");
    }

    // Check unique email if provided
    if (data.email) {
      const existingEmail = await prisma.user.findFirst({ where: { OR:[{email:data.email},{loginId:data.email}] } });
      if (existingEmail) {
        return sendError(reply, "This email address is already registered.", 409, "DUPLICATE_EMAIL");
      }
    }

    const partnerRole = await prisma.role.findUnique({ where: { name: "ACCOUNTING_PARTNER" } });
    if (!partnerRole) {
      return sendError(reply, "Accounting Partner role uninitialized.", 500, "ROLE_NOT_FOUND");
    }

    const passwordHash = await argon2.hash(data.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    const newPartner = await prisma.user.create({
      select: safePartner,
      data: {
        businessId: session.businessId!,
        loginId: data.loginId,
        name: data.name,
        email: data.email || null,
        phone: data.phone || null,
        passwordHash,
        isActive: true,
        partnerTabs: [],
        userRoles: {
          create: { roleId: partnerRole.id },
        },
      },
    }).catch((error: unknown) => {
      const code = duplicatePartnerCode(error);
      if (!code) throw error;
      return code;
    });
    if (typeof newPartner === "string") {
      const message = newPartner === "DUPLICATE_EMAIL"
        ? "This email address is already registered."
        : "This login ID is already in use.";
      return sendError(reply, message, 409, newPartner);
    }

    await recordActivity(
      {
        businessId: session.businessId,
        userId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: "PARTNER_CREATED",
        module: "users",
        description: `Owner '${session.name}' added accounting partner '${newPartner.name}' (${newPartner.loginId})`,
        entityType: "user",
        entityId: newPartner.id,
        metadata: {
          partnerId: newPartner.id,
          loginId: newPartner.loginId,
          email: newPartner.email,
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(
      reply,
      {
        id: newPartner.id,
        loginId: newPartner.loginId,
        name: newPartner.name,
        email: newPartner.email,
        phone: newPartner.phone,
        isActive: newPartner.isActive,
        createdAt: newPartner.createdAt,
      },
      "Accounting partner successfully created.",
      201
    );
  });

  // ==========================================
  // PUT /business/partners/:id
  // Owner updates an Accounting Partner's details
  // ==========================================
  fastify.put("/business/partners/:id", async (request, reply) => {
    const session = request.userSession!;
    const { id: partnerId } = request.params as { id: string };

    if (session.role !== "OWNER" && session.role !== "PLATFORM_ADMIN") {
      return sendError(reply, "Access denied: Only business owners can update partners.", 403, "FORBIDDEN");
    }

    const targetPartner = await prisma.user.findFirst({
      where: { id: partnerId, businessId: session.businessId!,isDeleted:false,userRoles:partnerRole }, select:safePartner,
    });

    if (!targetPartner) {
      return sendError(reply, "Accounting partner not found in your business.", 404, "NOT_FOUND");
    }

    const parseResult = updatePartnerSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const data = parseResult.data;

    // Check unique email if modified
    if (data.email && data.email !== targetPartner.email) {
      const existingEmail = await prisma.user.findFirst({ where: {id:{not:partnerId},OR:[{email:data.email},{loginId:data.email}]} });
      if (existingEmail) {
        return sendError(reply, "This email address is already registered.", 409, "DUPLICATE_EMAIL");
      }
    }

    const updated = await prisma.user.update({
      where: { id: partnerId,businessId:session.businessId!,isDeleted:false,userRoles:partnerRole }, select:safePartner,
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.email !== undefined ? { email: data.email || null } : {}),
        ...(data.phone !== undefined ? { phone: data.phone || null } : {}),
      },
    }).catch((error: unknown) => {
      if (duplicatePartnerCode(error) !== "DUPLICATE_EMAIL") throw error;
      return null;
    });
    if (!updated) return sendError(reply, "This email address is already registered.", 409, "DUPLICATE_EMAIL");

    await recordActivity(
      {
        businessId: session.businessId,
        userId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: "PARTNER_UPDATED",
        module: "users",
        description: `Owner '${session.name}' updated accounting partner '${updated.name}' profile`,
        entityType: "user",
        entityId: updated.id,
        metadata: {
          before:{name:targetPartner.name,email:targetPartner.email,phone:targetPartner.phone},
          after:{name:updated.name,email:updated.email,phone:updated.phone},
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, updated, "Partner details updated successfully.");
  });

  // ==========================================
  // PATCH /business/partners/:id/status
  // Owner toggles Accounting Partner active/deactivated status
  // ==========================================
  fastify.patch("/business/partners/:id/status", async (request, reply) => {
    const session = request.userSession!;
    const { id: partnerId } = request.params as { id: string };
    const status=z.object({isActive:z.boolean()}).safeParse(request.body);
    if(!status.success)return sendError(reply,"Invalid account status.",422);
    const {isActive}=status.data;

    if (session.role !== "OWNER" && session.role !== "PLATFORM_ADMIN") {
      return sendError(reply, "Access denied: Only business owners can change partner status.", 403, "FORBIDDEN");
    }

    const targetPartner = await prisma.user.findFirst({
      where: { id: partnerId, businessId: session.businessId!,isDeleted:false,userRoles:partnerRole }, select:safePartner,
    });

    if (!targetPartner) {
      return sendError(reply, "Accounting partner not found in your business.", 404, "NOT_FOUND");
    }

    const updated=await prisma.$transaction(async tx=>{
      const result=await tx.user.update({where:{id:partnerId,businessId:session.businessId!,isDeleted:false,userRoles:partnerRole},select:safePartner,data:{isActive}});
      if(!isActive)await tx.session.updateMany({where:{userId:partnerId,isRevoked:false},
        data:{isRevoked:true,revokedAt:new Date(),editVerifiedAt:null,editAttempts:0,editRetryAt:null}});
      return result;
    });

    await recordActivity(
      {
        businessId: session.businessId,
        userId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: "PARTNER_STATUS_CHANGE",
        module: "users",
        description: `Owner '${session.name}' ${isActive ? "activated" : "deactivated"} partner '${targetPartner.name}'`,
        entityType: "user",
        entityId: targetPartner.id,
        metadata: {
          previousStatus: targetPartner.isActive,
          newStatus: isActive,
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, updated, `Partner account ${isActive ? "activated" : "deactivated"} successfully.`);
  });

  // ==========================================
  // DELETE /business/partners/:id
  // Owner soft-deletes/removes an Accounting Partner from their business
  // ==========================================
  fastify.delete("/business/partners/:id", async (request, reply) => {
    const session = request.userSession!;
    const { id: partnerId } = request.params as { id: string };

    if (session.role !== "OWNER" && session.role !== "PLATFORM_ADMIN") {
      return sendError(reply, "Access denied: Only business owners can remove partners.", 403, "FORBIDDEN");
    }

    const targetPartner = await prisma.user.findFirst({
      where: { id: partnerId, businessId: session.businessId!,isDeleted:false,userRoles:partnerRole }, select:safePartner,
    });

    if (!targetPartner) {
      return sendError(reply, "Accounting partner not found in your business.", 404, "NOT_FOUND");
    }

    const updated=await prisma.$transaction(async tx=>{
      const result=await tx.user.update({where:{id:partnerId,businessId:session.businessId!,isDeleted:false,userRoles:partnerRole},select:safePartner,
        data:{isActive:false,isDeleted:true,deletedAt:new Date()}});
      await tx.session.updateMany({where:{userId:partnerId,isRevoked:false},
        data:{isRevoked:true,revokedAt:new Date(),editVerifiedAt:null,editAttempts:0,editRetryAt:null}});
      await tx.passwordResetToken.updateMany({where:{userId:partnerId,isUsed:false},data:{isUsed:true}});
      return result;
    });

    await recordActivity(
      {
        businessId: session.businessId,
        userId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: "PARTNER_REMOVED",
        module: "users",
        description: `Owner '${session.name}' removed accounting partner '${targetPartner.name}' (${targetPartner.loginId}) from business`,
        entityType: "user",
        entityId: targetPartner.id,
        metadata: {
          partnerName: targetPartner.name,
          loginId: targetPartner.loginId,
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, updated, `Accounting partner '${targetPartner.name}' removed successfully.`);
  });

  // ==========================================
  // GET /business/users/:id/permissions
  // Owner inspects effective permissions and overrides for a team member
  // ==========================================
  fastify.get("/business/users/:id/permissions", async (request, reply) => {
    const session = request.userSession!;
    const { id: targetUserId } = request.params as { id: string };

    // Only OWNER or PLATFORM_ADMIN can inspect user permissions
    if (session.role !== "OWNER" && session.role !== "PLATFORM_ADMIN") {
      return sendError(reply, "Access denied: Only business owners can manage team permissions.", 403, "FORBIDDEN");
    }

    // Verify target user belongs to the same business
    const targetUser = await prisma.user.findFirst({
      where: {
        id: targetUserId,
        businessId: session.businessId!,isDeleted:false,userRoles:partnerRole,
      },
      include: {
        userRoles: { include: { role: true } },
        userPermissions: { include: { permission: true } },
      },
    });

    if (!targetUser) {
      return sendError(reply, "User not found in your business organization.", 404, "USER_NOT_FOUND");
    }

    const targetRole = targetUser.userRoles[0]?.role?.name || "ACCOUNTING_PARTNER";

    // 1. Determine base role permissions
    let baseCodes = new Set<string>();
    if (targetRole === "OWNER") {
      baseCodes = new Set(SYSTEM_PERMISSIONS.map((p) => p.code));
    } else {
      const roleRecord = await prisma.role.findUnique({
        where: { name: targetRole },
        include: {
          rolePermissions: { include: { permission: true } },
        },
      });

      if (roleRecord && roleRecord.rolePermissions.length > 0) {
        roleRecord.rolePermissions.forEach((rp) => baseCodes.add(rp.permission.code));
      } else {
        DEFAULT_ACCOUNTING_PARTNER_PERMISSIONS.forEach((p) => baseCodes.add(p));
      }
    }

    // 2. Map existing overrides
    const overridesMap = new Map<string, boolean>();
    targetUser.userPermissions.forEach((up) => {
      overridesMap.set(up.permission.code, up.isGranted);
    });

    // 3. Compute effective state for each system permission
    const permissionsMatrix = SYSTEM_PERMISSIONS.map((perm) => {
      const isBaseAllowed = baseCodes.has(perm.code);
      const hasOverride = overridesMap.has(perm.code);
      const overrideVal = overridesMap.get(perm.code);

      // Effective = override value if present, else base role default
      const isEffective = hasOverride ? overrideVal! : isBaseAllowed;

      return {
        code: perm.code,
        module: perm.module,
        action: perm.action,
        name: perm.name,
        description: perm.description,
        isSensitive: perm.isSensitive || false,
        isBaseAllowed,
        hasOverride,
        overrideValue: hasOverride ? overrideVal : null,
        isEffective,
      };
    });

    return sendSuccess(reply, {
      user: {
        id: targetUser.id,
        name: targetUser.name,
        loginId: targetUser.loginId,
        role: targetRole,
        isActive: targetUser.isActive,
      },
      permissions: permissionsMatrix,
    });
  });

  // ==========================================
  // PUT /business/users/:id/permissions
  // Owner updates page-by-page permission overrides for an Accounting Partner
  // ==========================================
  fastify.put("/business/users/:id/permissions", async (request, reply) => {
    const session = request.userSession!;
    const { id: targetUserId } = request.params as { id: string };

    // 1. Strict Authorization: Only Business Owner can modify team permissions
    if (session.role !== "OWNER" && session.role !== "PLATFORM_ADMIN") {
      return sendError(reply, "Access denied: Only business owners can modify team permissions.", 403, "FORBIDDEN");
    }

    // 2. Prevent Accounting Partner or any user from modifying their own permissions
    if (session.userId === targetUserId) {
      return sendError(reply, "Security constraint: You cannot modify your own permissions.", 403, "SELF_PERMISSION_MODIFICATION");
    }

    // 3. Verify target user belongs to same business
    const targetUser = await prisma.user.findFirst({
      where: {
        id: targetUserId,
        businessId: session.businessId!,isDeleted:false,userRoles:partnerRole,
      },
      include: {
        userRoles: { include: { role: true } },
      },
    });

    if (!targetUser) {
      return sendError(reply, "Target user not found in your business organization.", 404, "USER_NOT_FOUND");
    }

    // Parse payload
    const parseResult = updatePermissionsSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const { permissions } = parseResult.data;

    // Fetch all DB permission records
    const dbPermissions = await prisma.permission.findMany();
    const permMap = new Map(dbPermissions.map((p) => [p.code, p.id]));

    const before=Array.from(await resolveEffectivePermissions(targetUser.id,"ACCOUNTING_PARTNER",session.businessId));
    const modifiedCodes: string[] = [];

    // Execute atomic upsert
    await prisma.$transaction(async (tx) => {
      for (const item of permissions) {
        const permId = permMap.get(item.code);
        if (!permId) continue;

        await tx.userPermission.upsert({
          where: {
            userId_permissionId: {
              userId: targetUser.id,
              permissionId: permId,
            },
          },
          create: {
            userId: targetUser.id,
            permissionId: permId,
            businessId: session.businessId!,
            isGranted: item.isGranted,
            grantedByUserId: session.userId,
          },
          update: {
            isGranted: item.isGranted,
            grantedByUserId: session.userId,
            updatedAt: new Date(),
          },
        });

        modifiedCodes.push(`${item.code}=${item.isGranted}`);
      }
    });

    // Record immutable audit log
    await recordActivity(
      {
        businessId: session.businessId,
        userId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: "PERMISSIONS_UPDATED",
        module: "permissions",
        description: `Owner '${session.name}' updated permissions for user '${targetUser.name}' (${targetUser.loginId}) [${modifiedCodes.length} permissions configured]`,
        entityType: "user",
        entityId: targetUser.id,
        metadata: {
          targetUserId: targetUser.id,
          targetLoginId: targetUser.loginId,
          before:{permissions:before},after:{permissions:Array.from(await resolveEffectivePermissions(targetUser.id,"ACCOUNTING_PARTNER",session.businessId))},
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, { updated: true, count: modifiedCodes.length }, "Permissions successfully saved and applied.");
  });
}

