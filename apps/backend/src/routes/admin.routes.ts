import { initialMaintenanceCycles } from "./maintenance.routes.js";
import type { Prisma } from "@prisma/client";
import { FastifyInstance } from "fastify";
import { z } from "zod";
import argon2 from "argon2";
import { prisma } from "../config/database.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { requirePlatformAdmin } from "../middleware/auth.middleware.js";
import { recordActivity } from "../services/activity.service.js";
import { DEFAULT_ACCOUNTING_PARTNER_PERMISSIONS } from "../config/permissions.js";
import { formatToIST } from "../utils/date-format.js";

// Helper to convert empty strings to undefined
const emptyToUndefined = (val: unknown) => (typeof val === "string" && val.trim() === "" ? undefined : val);

// Validation Schemas
const initialUserSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").trim(),
  email: z.preprocess(emptyToUndefined, z.string().email("Valid email required").optional()),
  loginId: z.preprocess(emptyToUndefined, z.string().min(3, "Login ID must be at least 3 characters").optional()),
  password: z.string().min(6, "Password must be at least 6 characters"),
  phone: z.preprocess(emptyToUndefined, z.string().optional()),
});

const registerBusinessSchema = z.object({
  name: z.string().min(2, "Business name is required").trim(),
  code: z
    .string()
    .min(2, "Business code must be at least 2 characters")
    .max(50)
    .regex(/^[A-Za-z0-9_-]+$/, "Code must contain only letters, numbers, hyphens or underscores")
    .transform((val) => val.toUpperCase().trim()),
  email: z.preprocess(emptyToUndefined, z.string().email("Valid email required").optional()),
  phone: z.preprocess(emptyToUndefined, z.string().min(6, "Valid phone required").optional()),
  address: z.preprocess(emptyToUndefined, z.string().optional()),

  // Multi-user dynamic arrays
  owners: z.array(initialUserSchema).min(1, "At least one Owner is required").optional(),
  accountingPartners: z.array(initialUserSchema).optional(),

  // Legacy / Flat fields (for backwards compatibility)
  ownerName: z.preprocess(emptyToUndefined, z.string().min(2, "Owner name is required").trim().optional()),
  ownerLoginId: z.preprocess(emptyToUndefined, z.string().min(3, "Owner login ID must be at least 3 characters").trim().optional()),
  ownerPassword: z.preprocess(emptyToUndefined, z.string().min(6, "Owner password must be at least 6 characters").optional()),
  ownerEmail: z.preprocess(emptyToUndefined, z.string().email("Valid owner email required").optional()),
  ownerPhone: z.preprocess(emptyToUndefined, z.string().optional()),

  // Accounting Partner credentials (optional on initial registration)
  partnerName: z.preprocess(emptyToUndefined, z.string().min(2, "Accounting partner name is required").trim().optional()),
  partnerLoginId: z.preprocess(emptyToUndefined, z.string().min(3, "Partner login ID must be at least 3 characters").trim().optional()),
  partnerPassword: z.preprocess(emptyToUndefined, z.string().min(6, "Partner password must be at least 6 characters").optional()),
  partnerEmail: z.preprocess(emptyToUndefined, z.string().email("Valid partner email required").optional()),
  partnerPhone: z.preprocess(emptyToUndefined, z.string().optional()),
});

const updateBusinessSchema = z.object({
  name: z.string().min(2, "Business name must be at least 2 characters").trim(),
  email: z.preprocess(emptyToUndefined, z.string().email("Valid email required").optional()),
  phone: z.preprocess(emptyToUndefined, z.string().optional()),
  address: z.preprocess(emptyToUndefined, z.string().optional()),
});

const updateBusinessStatusSchema = z
  .object({
    status: z.enum(["ACTIVE", "SUSPENDED", "INACTIVE"]),
    isActive: z.boolean().optional(),
    reason: z.preprocess(emptyToUndefined, z.string().optional()),
  })
  .refine(
    (data) => {
      if (data.status !== "ACTIVE" && (!data.reason || data.reason.trim().length < 3)) {
        return false;
      }
      return true;
    },
    {
      message: "A mandatory deactivation reason of at least 3 characters is required when deactivating or suspending a business.",
      path: ["reason"],
    }
  );

const createGlobalUserSchema = z
  .object({
    name: z.string().min(2, "Name must be at least 2 characters").trim(),
    loginId: z.preprocess(emptyToUndefined, z.string().min(3, "Login ID must be at least 3 characters").optional()),
    email: z.preprocess(emptyToUndefined, z.string().email("Valid email required").optional()),
    phone: z.preprocess(emptyToUndefined, z.string().optional()),
    password: z.string().min(6, "Password must be at least 6 characters"),
    isActive:z.boolean().default(true),
    role: z.enum(["PLATFORM_ADMIN", "OWNER", "ACCOUNTING_PARTNER"]),
    businessId: z.preprocess(emptyToUndefined, z.string().uuid("Valid business ID required").optional()),
  })
  .refine(
    (data) => {
      if (data.role !== "PLATFORM_ADMIN" && !data.businessId) {
        return false;
      }
      return true;
    },
    {
      message: "A business assignment is mandatory for Owners and Accounting Partners.",
      path: ["businessId"],
    }
  );

const updateGlobalUserSchema = z.object({
  name: z.preprocess(emptyToUndefined, z.string().min(2, "Name must be at least 2 characters").trim().optional()),
  email: z.preprocess(emptyToUndefined, z.string().email("Valid email required").optional()),
  phone: z.preprocess(emptyToUndefined, z.string().optional()),
  role: z.enum(["PLATFORM_ADMIN", "OWNER", "ACCOUNTING_PARTNER"]).optional(),
  businessId: z.preprocess(emptyToUndefined, z.string().uuid().nullable().optional()),
});

const updateProfileSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").trim(),
  email: z.string().email("Valid email required").trim(),
  phone: z.preprocess(emptyToUndefined, z.string().optional()),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z.string().min(6, "New password must be at least 6 characters"),
});

const addUserSchema = z.object({
  name: z.string().min(2, "Name is required").trim(),
  loginId: z.preprocess(emptyToUndefined, z.string().min(3, "Login ID must be at least 3 characters").optional()),
  password: z.string().min(6, "Password must be at least 6 characters"),
  role: z.enum(["OWNER", "ACCOUNTING_PARTNER"]),
  email: z.preprocess(emptyToUndefined, z.string().email("Valid email required").optional()),
  phone: z.preprocess(emptyToUndefined, z.string().optional()),
});

const updateUserSchema = z.object({
  name: z.preprocess(emptyToUndefined, z.string().min(2, "Name must be at least 2 characters").trim().optional()),
  email: z.preprocess(emptyToUndefined, z.string().email("Valid email required").optional()),
  phone: z.preprocess(emptyToUndefined, z.string().optional()),
});

const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(6, "Password must be at least 6 characters"),
});

export async function adminRoutes(fastify: FastifyInstance) {
  // All admin routes require Platform Admin authentication
  fastify.addHook("preHandler", requirePlatformAdmin);

  // ==========================================
  // GET /admin/businesses
  // List businesses with user counts, status and search
  // ==========================================
  fastify.get("/admin/businesses", async (request, reply) => {
    const directory = z.object({search:z.string().trim().max(120).optional(),status:z.string().max(20).optional(),
      page:z.coerce.number().int().min(1).max(100000).optional(),limit:z.coerce.number().int().min(1).max(100).default(20),
      sort:z.enum(["newest","oldest","name"]).default("newest")}).safeParse(request.query);
    if(!directory.success)return sendError(reply,"Check business filters.",422);
    const {search,status,page,limit,sort}=directory.data;

    const where: Prisma.BusinessWhereInput = page ? {isDeleted:false} : {};

    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { name: { contains: q } },
        { code: { contains: q } },
        { email: { contains: q } },
        { phone: { contains: q } },
      ];
    }

    if(status==="ACTIVE")Object.assign(where,{status:"ACTIVE",isActive:true});
    else if(status==="INACTIVE")where.AND=[{OR:[{status:{not:"ACTIVE"}},{isActive:false}]}];
    else if(status&&status!=="all")where.status=status;

    const businesses = await prisma.business.findMany({
      where,
      orderBy: sort==="name"?[{name:"asc"},{id:"asc"}]:[{createdAt:sort==="oldest"?"asc":"desc"},{id:"desc"}],
      ...(page?{skip:(page-1)*limit,take:limit}:{}),
      include: {
        users: {
          select: {
            id: true,
            loginId: true,
            name: true,
            email: true,
            phone: true,
            isActive: true,
            createdAt: true,
            userRoles: {
              include: { role: true },
            },
          },
        },
        _count: {
          select: {
            users: true,
            auditLogs: true,
          },
        },
      },
    });

    const formatted = businesses.map((b) => {
      const owners = b.users.filter((u) => u.userRoles.some((ur) => ur.role.name === "OWNER"));
      const partners = b.users.filter((u) => u.userRoles.some((ur) => ur.role.name === "ACCOUNTING_PARTNER"));
      const activeUsers = b.users.filter((u) => u.isActive);
      const inactiveUsers = b.users.filter((u) => !u.isActive);
      const ist = formatToIST(b.createdAt);

      return {
        id: b.id,
        name: b.name,
        code: b.code,
        email: b.email,
        phone: b.phone,
        address: b.address,
        status: b.status,
        isActive: b.isActive && b.status === "ACTIVE",
        createdAt: b.createdAt,
        createdAtIST: ist.formattedIST,
        createdDateIST: ist.dateIST,
        counts: {
          totalOwners: owners.length,
          totalPartners: partners.length,
          activeUsers: activeUsers.length,
          inactiveUsers: inactiveUsers.length,
          totalUsers: b.users.length,
          auditLogs: b._count.auditLogs,
        },
        users: b.users.map((u) => ({
          id: u.id,
          loginId: u.loginId,
          name: u.name,
          email: u.email,
          phone: u.phone,
          isActive: u.isActive,
          role: u.userRoles[0]?.role?.name || "ACCOUNTING_PARTNER",
        })),
      };
    });

    if(page){
      const [total,totalRegistered,activeCount]=await Promise.all([prisma.business.count({where}),prisma.business.count({where:{isDeleted:false}}),
        prisma.business.count({where:{isDeleted:false,isActive:true,status:"ACTIVE"}})]);
      return sendSuccess(reply,{items:formatted,total,totalRegistered,activeCount});
    }
    return sendSuccess(reply, formatted);
  });

  // ==========================================
  // POST /admin/businesses
  // Register business with Owner & optional Accounting Partner
  // ==========================================
  fastify.post("/admin/businesses", async (request, reply) => {
    const parseResult = registerBusinessSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const data = parseResult.data;

    // Normalize Owners
    const ownersToCreate: Array<{ name: string; email?: string; loginId: string; password: string; phone?: string }> = [];
    if (data.owners && data.owners.length > 0) {
      for (const o of data.owners) {
        const loginId = o.loginId?.trim() || o.email?.trim();
        if (!loginId) {
          return sendError(reply, `Owner '${o.name}' must have either an Email or Login ID.`, 422, "VALIDATION_ERROR");
        }
        ownersToCreate.push({
          name: o.name,
          email: o.email?.trim() || undefined,
          loginId,
          password: o.password,
          phone: o.phone?.trim() || undefined,
        });
      }
    } else if (data.ownerName && data.ownerPassword) {
      const loginId = data.ownerLoginId?.trim() || data.ownerEmail?.trim() || data.ownerName.toLowerCase().replace(/\s+/g, "_");
      ownersToCreate.push({
        name: data.ownerName,
        email: data.ownerEmail?.trim() || undefined,
        loginId,
        password: data.ownerPassword,
        phone: data.ownerPhone?.trim() || undefined,
      });
    }

    if (ownersToCreate.length === 0) {
      return sendError(reply, "At least one Business Owner account is required.", 422, "OWNER_REQUIRED");
    }

    // Normalize Accounting Partners
    const partnersToCreate: Array<{ name: string; email?: string; loginId: string; password: string; phone?: string }> = [];
    if (data.accountingPartners && data.accountingPartners.length > 0) {
      for (const p of data.accountingPartners) {
        if (!p.name?.trim() && !p.password) continue;
        const loginId = p.loginId?.trim() || p.email?.trim();
        if (!loginId) {
          return sendError(reply, `Accounting Partner '${p.name}' must have either an Email or Login ID.`, 422, "VALIDATION_ERROR");
        }
        partnersToCreate.push({
          name: p.name,
          email: p.email?.trim() || undefined,
          loginId,
          password: p.password,
          phone: p.phone?.trim() || undefined,
        });
      }
    } else if (data.partnerName && data.partnerPassword) {
      const loginId = data.partnerLoginId?.trim() || data.partnerEmail?.trim() || data.partnerName.toLowerCase().replace(/\s+/g, "_");
      partnersToCreate.push({
        name: data.partnerName,
        email: data.partnerEmail?.trim() || undefined,
        loginId,
        password: data.partnerPassword,
        phone: data.partnerPhone?.trim() || undefined,
      });
    }

    // Check unique business code
    const existingCode = await prisma.business.findUnique({
      where: { code: data.code },
    });
    if (existingCode) {
      return sendError(reply, `Business code '${data.code}' is already registered.`, 409, "DUPLICATE_CODE");
    }

    // Check intra-batch duplicate login IDs
    const allUsersToCreate = [...ownersToCreate, ...partnersToCreate];
    const seenLoginIds = new Set<string>();
    for (const u of allUsersToCreate) {
      const lower = u.loginId.toLowerCase();
      if (seenLoginIds.has(lower)) {
        return sendError(reply, `Duplicate login ID '${u.loginId}' found in user list. Each user must have a unique identifier.`, 422, "DUPLICATE_LOGIN_ID");
      }
      seenLoginIds.add(lower);
    }

    // Check intra-batch duplicate emails
    const seenEmails = new Set<string>();
    for (const u of allUsersToCreate) {
      if (u.email) {
        const lower = u.email.toLowerCase();
        if (seenEmails.has(lower)) {
          return sendError(reply, `Duplicate email '${u.email}' found in user list. Each user must have a unique email address.`, 422, "DUPLICATE_EMAIL");
        }
        seenEmails.add(lower);
      }
    }

    // Check database duplicate login IDs
    const loginIdsToCheck = allUsersToCreate.map((u) => u.loginId);
    const existingUsers = await prisma.user.findMany({
      where: {
        loginId: { in: loginIdsToCheck },
      },
    });

    if (existingUsers.length > 0) {
      const taken = existingUsers.map((u) => u.loginId).join(", ");
      return sendError(reply, `Login ID(s) already in use: ${taken}`, 409, "DUPLICATE_LOGIN_ID");
    }

    // Check database duplicate emails
    const emailsToCheck = allUsersToCreate.map((u) => u.email).filter(Boolean) as string[];
    if (emailsToCheck.length > 0) {
      const existingEmailUsers = await prisma.user.findMany({
        where: { email: { in: emailsToCheck } },
      });
      if (existingEmailUsers.length > 0) {
        const takenEmails = existingEmailUsers.map((u) => u.email).join(", ");
        return sendError(reply, `Email address(es) already in use: ${takenEmails}`, 409, "DUPLICATE_EMAIL");
      }
    }

    // Ensure roles exist
    const ownerRole = await prisma.role.findUnique({ where: { name: "OWNER" } });
    const partnerRole = await prisma.role.findUnique({ where: { name: "ACCOUNTING_PARTNER" } });

    if (!ownerRole || !partnerRole) {
      return sendError(reply, "Platform roles are not initialized. Please run database seeding.", 500, "ROLES_UNINITIALIZED");
    }

    // Pre-hash all passwords with Argon2id
    const hashedOwners = await Promise.all(
      ownersToCreate.map(async (o) => ({
        ...o,
        passwordHash: await argon2.hash(o.password, {
          type: argon2.argon2id,
          memoryCost: 65536,
          timeCost: 3,
          parallelism: 4,
        }),
      }))
    );

    const hashedPartners = await Promise.all(
      partnersToCreate.map(async (p) => ({
        ...p,
        passwordHash: await argon2.hash(p.password, {
          type: argon2.argon2id,
          memoryCost: 65536,
          timeCost: 3,
          parallelism: 4,
        }),
      }))
    );

    // Execute atomic transaction
    const result = await prisma.$transaction(async (tx) => {
      // 1. Create Business
      const business = await tx.business.create({
        data: {
          name: data.name,
          code: data.code,
          email: data.email || null,
          phone: data.phone || null,
          address: data.address || null,
          status: "ACTIVE",
          isActive: true,
        },
      });

      await initialMaintenanceCycles(tx,business.id);

      // 2. Create Owner Users
      const createdOwners = [];
      for (const owner of hashedOwners) {
        const user = await tx.user.create({
          data: {
            businessId: business.id,
            loginId: owner.loginId,
            name: owner.name,
            email: owner.email || null,
            phone: owner.phone || null,
            passwordHash: owner.passwordHash,
            isActive: true,
            userRoles: {
              create: { roleId: ownerRole.id },
            },
          },
        });
        createdOwners.push(user);
      }

      // 3. Create Accounting Partner Users (if any)
      const createdPartners = [];
      const dbPermissions = await tx.permission.findMany();
      const permMap = new Map(dbPermissions.map((p) => [p.code, p.id]));

      for (const partner of hashedPartners) {
        const user = await tx.user.create({
          data: {
            businessId: business.id,
            loginId: partner.loginId,
            name: partner.name,
            email: partner.email || null,
            phone: partner.phone || null,
            passwordHash: partner.passwordHash,
            partnerTabs: [],
            isActive: true,
            userRoles: {
              create: { roleId: partnerRole.id },
            },
          },
        });

        // Seed default partner permissions
        for (const code of DEFAULT_ACCOUNTING_PARTNER_PERMISSIONS) {
          const permId = permMap.get(code);
          if (permId) {
            await tx.userPermission.create({
              data: {
                userId: user.id,
                permissionId: permId,
                businessId: business.id,
                isGranted: true,
                grantedByUserId: createdOwners[0]?.id || request.userSession!.userId,
              },
            });
          }
        }

        createdPartners.push(user);
      }

      // 4. Initial Audit Logs
      await tx.auditLog.create({
        data: {
          businessId: business.id,
          userId: request.userSession!.userId,
          actorName: request.userSession!.name,
          actorRole: request.userSession!.role,
          action: "BUSINESS_REGISTERED",
          module: "admin",
          description: `Platform Administrator registered business '${business.name}' [${business.code}] with ${createdOwners.length} Owner(s) and ${createdPartners.length} Accounting Partner(s)`,
          entityType: "business",
          entityId: business.id,
          metadata: {
            businessCode: business.code,
            totalOwners: createdOwners.length,
            totalPartners: createdPartners.length,
          },
          ipAddress: request.ip,
          userAgent: request.headers["user-agent"],
        },
      });

      return { business, owners: createdOwners, partners: createdPartners };
    });

    fastify.log.info({ businessId: result.business.id, code: result.business.code }, "New business registered by admin");

    return sendSuccess(
      reply,
      {
        business: {
          id: result.business.id,
          name: result.business.name,
          code: result.business.code,
          email: result.business.email,
          phone: result.business.phone,
          address: result.business.address,
          status: result.business.status,
          isActive: result.business.isActive,
          createdAt: result.business.createdAt,
        },
        owners: result.owners.map((u) => ({
          id: u.id,
          name: u.name,
          loginId: u.loginId,
          email: u.email,
          role: "OWNER",
        })),
        partners: result.partners.map((u) => ({
          id: u.id,
          name: u.name,
          loginId: u.loginId,
          email: u.email,
          role: "ACCOUNTING_PARTNER",
        })),
        owner: {
          id: result.owners[0].id,
          name: result.owners[0].name,
          loginId: result.owners[0].loginId,
          email: result.owners[0].email,
          role: "OWNER",
        },
        partner: result.partners[0]
          ? {
              id: result.partners[0].id,
              name: result.partners[0].name,
              loginId: result.partners[0].loginId,
              email: result.partners[0].email,
              role: "ACCOUNTING_PARTNER",
            }
          : null,
      },
      `Business '${result.business.name}' and ${result.owners.length + result.partners.length} account(s) registered successfully.`,
      201
    );
  });

  // ==========================================
  // GET /admin/businesses/:id
  // Single business details with categorized users, stats, and audit logs
  // ==========================================
  fastify.get("/admin/businesses/:id", async (request, reply) => {
    const { id } = request.params as { id: string };

    const business = await prisma.business.findUnique({
      where: { id },
      include: {
        users: {
          orderBy: { createdAt: "desc" },
          include: {
            userRoles: { include: { role: true } },
          },
        },
        auditLogs: {
          take: 50,
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!business) {
      return sendError(reply, "Business not found.", 404, "NOT_FOUND");
    }

    const formattedUsers = business.users.map((u) => ({
      id: u.id,
      loginId: u.loginId,
      name: u.name,
      email: u.email,
      phone: u.phone,
      isActive: u.isActive,
      role: u.userRoles[0]?.role?.name || "ACCOUNTING_PARTNER",
      createdAt: u.createdAt,
    }));

    const owners = formattedUsers.filter((u) => u.role === "OWNER");
    const partners = formattedUsers.filter((u) => u.role === "ACCOUNTING_PARTNER");
    const activeUsers = formattedUsers.filter((u) => u.isActive);
    const inactiveUsers = formattedUsers.filter((u) => !u.isActive);

    return sendSuccess(reply, {
      id: business.id,
      name: business.name,
      code: business.code,
      email: business.email,
      phone: business.phone,
      address: business.address,
      status: business.status,
      isActive: business.isActive && business.status === "ACTIVE",
      createdAt: business.createdAt,
      stats: {
        totalOwners: owners.length,
        totalPartners: partners.length,
        activeUsers: activeUsers.length,
        inactiveUsers: inactiveUsers.length,
        totalUsers: formattedUsers.length,
      },
      owners,
      partners,
      users: formattedUsers,
      auditLogs: business.auditLogs,
    });
  });

  // ==========================================
  // PUT /admin/businesses/:id
  // Edit business details
  // ==========================================
  fastify.put("/admin/businesses/:id", async (request, reply) => {
    const { id } = request.params as { id: string };

    const business = await prisma.business.findUnique({ where: { id } });
    if (!business) {
      return sendError(reply, "Business not found.", 404, "NOT_FOUND");
    }

    const parseResult = updateBusinessSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const data = parseResult.data;

    const updated = await prisma.business.update({
      where: { id },
      data: {
        name: data.name,
        email: data.email || null,
        phone: data.phone || null,
        address: data.address || null,
      },
    });

    await recordActivity(
      {
        businessId: id,
        userId: request.userSession!.userId,
        actorName: request.userSession!.name,
        actorRole: request.userSession!.role,
        action: "BUSINESS_UPDATED",
        module: "admin",
        description: `Platform Administrator updated business details for '${updated.name}' [${updated.code}]`,
        entityType: "business",
        entityId: id,
        metadata: {
          updatedFields: data,
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, updated, "Business details updated successfully.");
  });

  // ==========================================
  // PATCH /admin/businesses/:id/status
  // Activate, deactivate, or suspend a business
  // ==========================================
  fastify.patch("/admin/businesses/:id/status", async (request, reply) => {
    const { id } = request.params as { id: string };

    const business = await prisma.business.findUnique({ where: { id } });
    if (!business) {
      return sendError(reply, "Business not found.", 404, "NOT_FOUND");
    }

    const parseResult = updateBusinessStatusSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const { status, isActive, reason } = parseResult.data;
    const computedIsActive = status === "ACTIVE" ? true : isActive !== undefined ? isActive : false;
    const adminIdentity = request.userSession!.email || request.userSession!.name;

    const dataToUpdate: any = {
      status,
      isActive: computedIsActive,
    };

    if (status !== "ACTIVE" || !computedIsActive) {
      dataToUpdate.deactivatedAt = new Date();
      dataToUpdate.deactivatedBy = adminIdentity;
      dataToUpdate.deactivationReason = reason || "Deactivated by administrator";
    } else {
      dataToUpdate.activatedAt = new Date();
      dataToUpdate.activatedBy = adminIdentity;
      dataToUpdate.deactivationReason = null;
    }

    const updated = await prisma.business.update({
      where: { id },
      data: dataToUpdate,
    });

    // If suspended or deactivated, revoke all active sessions for this business immediately
    if (status !== "ACTIVE" || !computedIsActive) {
      await prisma.session.updateMany({
        where: { businessId: id, isRevoked: false },
        data: { isRevoked: true, revokedAt: new Date(), editVerifiedAt: null, editAttempts: 0, editRetryAt: null },
      });
    }

    await recordActivity(
      {
        businessId: id,
        userId: request.userSession!.userId,
        actorName: request.userSession!.name,
        actorRole: request.userSession!.role,
        action: status === "ACTIVE" ? "BUSINESS_ACTIVATED" : "BUSINESS_DEACTIVATED",
        module: "admin",
        description: `Platform Administrator ${status === "ACTIVE" ? "activated" : "deactivated"} business '${business.name}' (Reason: ${reason || "N/A"})`,
        entityType: "business",
        entityId: id,
        metadata: {
          previousStatus: business.status,
          newStatus: status,
          isActive: computedIsActive,
          reason: reason || null,
          adminIdentity,
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, updated, `Business '${business.name}' successfully ${status === "ACTIVE" ? "activated" : "deactivated"}.`);
  });

  // ==========================================
  // POST /admin/businesses/:id/users
  // Create an additional Owner or Accounting Partner
  // ==========================================
  fastify.post("/admin/businesses/:id/users", async (request, reply) => {
    const { id } = request.params as { id: string };

    const business = await prisma.business.findUnique({ where: { id } });
    if (!business) {
      return sendError(reply, "Business not found.", 404, "NOT_FOUND");
    }

    const parseResult = addUserSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const data = parseResult.data;
    const effectiveLoginId = (data.loginId && data.loginId.trim()) || data.email;
    if (!effectiveLoginId) {
      return sendError(reply, "Either Email or Login ID must be provided.", 422, "VALIDATION_ERROR");
    }

    // Check unique loginId
    const existingLogin = await prisma.user.findUnique({ where: { loginId: effectiveLoginId } });
    if (existingLogin) {
      return sendError(reply, `Login ID '${effectiveLoginId}' is already in use.`, 409, "DUPLICATE_LOGIN_ID");
    }

    // Check unique email if provided
    if (data.email) {
      const existingEmail = await prisma.user.findUnique({ where: { email: data.email } });
      if (existingEmail) {
        return sendError(reply, `Email '${data.email}' is already in use by another user.`, 409, "DUPLICATE_EMAIL");
      }
    }

    const targetRole = await prisma.role.findUnique({ where: { name: data.role } });
    if (!targetRole) {
      return sendError(reply, "Invalid role specified.", 400, "INVALID_ROLE");
    }

    const passwordHash = await argon2.hash(data.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    const newUser = await prisma.user.create({
      data: {
        businessId: business.id,
        loginId: effectiveLoginId,
        name: data.name,
        email: data.email || null,
        phone: data.phone || null,
        passwordHash,
        ...(targetRole.name==="ACCOUNTING_PARTNER"&&{partnerTabs:[]}),
        isActive: true,
        userRoles: {
          create: { roleId: targetRole.id },
        },
      },
      include: {
        userRoles: { include: { role: true } },
      },
    });

    await recordActivity(
      {
        businessId: business.id,
        userId: request.userSession!.userId,
        actorName: request.userSession!.name,
        actorRole: request.userSession!.role,
        action: "USER_CREATED",
        module: "admin",
        description: `Platform Administrator provisioned user '${newUser.name}' (${newUser.loginId}) with role ${data.role} under business '${business.name}'`,
        entityType: "user",
        entityId: newUser.id,
        metadata: {
          loginId: newUser.loginId,
          role: data.role,
          email: newUser.email,
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(
      reply,
      {
        id: newUser.id,
        loginId: newUser.loginId,
        name: newUser.name,
        email: newUser.email,
        phone: newUser.phone,
        role: targetRole.name,
        isActive: newUser.isActive,
        createdAt: newUser.createdAt,
      },
      `User account created successfully with ${data.role} role.`,
      201
    );
  });

  // ==========================================
  // PUT /admin/businesses/:id/users/:userId
  // Edit user information (Name, Email, Phone)
  // ==========================================
  fastify.put("/admin/businesses/:id/users/:userId", async (request, reply) => {
    const { id, userId } = request.params as { id: string; userId: string };

    const targetUser = await prisma.user.findFirst({
      where: { id: userId, businessId: id },
    });

    if (!targetUser) {
      return sendError(reply, "User not found in this business.", 404, "USER_NOT_FOUND");
    }

    const parseResult = updateUserSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const data = parseResult.data;

    // Check unique email if modified
    if (data.email && data.email !== targetUser.email) {
      const existingEmail = await prisma.user.findUnique({ where: { email: data.email } });
      if (existingEmail) {
        return sendError(reply, `Email '${data.email}' is already in use by another user.`, 409, "DUPLICATE_EMAIL");
      }
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.email !== undefined ? { email: data.email || null } : {}),
        ...(data.phone !== undefined ? { phone: data.phone || null } : {}),
      },
    });

    await recordActivity(
      {
        businessId: id,
        userId: request.userSession!.userId,
        actorName: request.userSession!.name,
        actorRole: request.userSession!.role,
        action: "USER_UPDATED",
        module: "admin",
        description: `Platform Administrator updated profile for '${updated.name}' (${updated.loginId})`,
        entityType: "user",
        entityId: updated.id,
        metadata: {
          updatedFields: data,
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, updated, "User profile updated successfully.");
  });

  // ==========================================
  // PATCH /admin/businesses/:id/users/:userId/status
  // Toggle user activation (Active / Deactivated)
  // ==========================================
  fastify.patch("/admin/businesses/:id/users/:userId/status", async (request, reply) => {
    const { id, userId } = request.params as { id: string; userId: string };

    const targetUser = await prisma.user.findFirst({
      where: { id: userId, businessId: id },
    });

    if (!targetUser) {
      return sendError(reply, "User not found in this business.", 404, "USER_NOT_FOUND");
    }

    const parseResult = updateUserStatusSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const { isActive } = parseResult.data;

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { isActive },
    });

    // If deactivated, revoke all active sessions for this user immediately
    if (!isActive) {
      await prisma.session.updateMany({
        where: { userId, isRevoked: false },
        data: { isRevoked: true, revokedAt: new Date(), editVerifiedAt: null, editAttempts: 0, editRetryAt: null },
      });
    }

    await recordActivity(
      {
        businessId: id,
        userId: request.userSession!.userId,
        actorName: request.userSession!.name,
        actorRole: request.userSession!.role,
        action: "USER_STATUS_CHANGE",
        module: "admin",
        description: `Platform Administrator ${isActive ? "activated" : "deactivated"} user account '${targetUser.name}' (${targetUser.loginId})`,
        entityType: "user",
        entityId: targetUser.id,
        metadata: {
          previousStatus: targetUser.isActive,
          newStatus: isActive,
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, updated, `User account ${isActive ? "activated" : "deactivated"} successfully.`);
  });

  // ==========================================
  // POST /admin/businesses/:id/users/:userId/reset-password
  // Platform Admin resets a user's password securely
  // ==========================================
  fastify.post("/admin/businesses/:id/users/:userId/reset-password", async (request, reply) => {
    const { id, userId } = request.params as { id: string; userId: string };

    const targetUser = await prisma.user.findFirst({
      where: { id: userId, businessId: id },
    });

    if (!targetUser) {
      return sendError(reply, "User not found in this business.", 404, "USER_NOT_FOUND");
    }

    const parseResult = resetPasswordSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const { newPassword } = parseResult.data;

    const passwordHash = await argon2.hash(newPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    // Revoke all active sessions for this user so they must sign in with the new password
    await prisma.session.updateMany({
      where: { userId, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date(), editVerifiedAt: null, editAttempts: 0, editRetryAt: null },
    });

    await recordActivity(
      {
        businessId: id,
        userId: request.userSession!.userId,
        actorName: request.userSession!.name,
        actorRole: request.userSession!.role,
        action: "PASSWORD_RESET_ADMIN",
        module: "admin",
        description: `Platform Administrator securely reset password for user '${targetUser.name}' (${targetUser.loginId})`,
        entityType: "user",
        entityId: targetUser.id,
        metadata: {
          targetUserId: targetUser.id,
          targetLoginId: targetUser.loginId,
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, { reset: true }, `Password for '${targetUser.name}' reset successfully.`);
  });

  // ==========================================
  // DELETE /admin/businesses/:id
  // Soft-delete / deactivate business and revoke all user sessions
  // ==========================================
  fastify.delete("/admin/businesses/:id", async (request, reply) => {
    const { id } = request.params as { id: string };

    const business = await prisma.business.findUnique({ where: { id } });
    if (!business) {
      return sendError(reply, "Business not found.", 404, "NOT_FOUND");
    }

    // Soft delete: transition status to INACTIVE, isActive to false, record deletedAt
    const updated = await prisma.business.update({
      where: { id },
      data: {
        status: "INACTIVE",
        isActive: false,
        isDeleted: true,
        deletedAt: new Date(),
      },
    });

    // Revoke all active sessions for this business immediately
    await prisma.session.updateMany({
      where: { businessId: id, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date(), editVerifiedAt: null, editAttempts: 0, editRetryAt: null },
    });

    await recordActivity(
      {
        businessId: id,
        userId: request.userSession!.userId,
        actorName: request.userSession!.name,
        actorRole: request.userSession!.role,
        action: "BUSINESS_DELETED",
        module: "admin",
        description: `Platform Administrator soft-deleted/deactivated business '${business.name}' [${business.code}]`,
        entityType: "business",
        entityId: id,
        metadata: {
          previousStatus: business.status,
          newStatus: "INACTIVE",
          deletedAt: new Date().toISOString(),
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, updated, `Business '${business.name}' has been soft-deleted and deactivated.`);
  });

  // ==========================================
  // DELETE /admin/businesses/:id/users/:userId
  // Soft-delete / deactivate user from business and revoke sessions
  // ==========================================
  fastify.delete("/admin/businesses/:id/users/:userId", async (request, reply) => {
    const { id, userId } = request.params as { id: string; userId: string };

    const targetUser = await prisma.user.findFirst({
      where: { id: userId, businessId: id },
      include: { userRoles: { include: { role: true } } },
    });

    if (!targetUser) {
      return sendError(reply, "User not found in this business.", 404, "USER_NOT_FOUND");
    }

    // Prevent deleting own session
    if (request.userSession?.userId === userId) {
      return sendError(reply, "You cannot delete your own active administrator account.", 403, "CANNOT_DELETE_SELF");
    }

    // Soft-delete user by setting isActive = false and recording deletedAt
    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        isActive: false,
        isDeleted: true,
        deletedAt: new Date(),
      },
    });

    // Revoke all active sessions for this user
    await prisma.session.updateMany({
      where: { userId, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date(), editVerifiedAt: null, editAttempts: 0, editRetryAt: null },
    });

    await recordActivity(
      {
        businessId: id,
        userId: request.userSession!.userId,
        actorName: request.userSession!.name,
        actorRole: request.userSession!.role,
        action: "USER_DELETED",
        module: "admin",
        description: `Platform Administrator deactivated/removed user '${targetUser.name}' (${targetUser.loginId}) from business`,
        entityType: "user",
        entityId: targetUser.id,
        metadata: {
          userName: targetUser.name,
          loginId: targetUser.loginId,
          role: targetUser.userRoles[0]?.role?.name,
          deletedAt: new Date().toISOString(),
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, updated, `User account '${targetUser.name}' has been deactivated and removed.`);
  });

  // ==========================================
  // GET /admin/activities
  // Global & business-wise audit activity feed with filters & IST timestamps
  // ==========================================
  fastify.get("/admin/activities", async (request, reply) => {
    const query = request.query as {
      page?: string;
      limit?: string;
      businessId?: string;
      userId?: string;
      role?: string;
      action?: string;
      module?: string;
      search?: string;
      startDate?: string;
      endDate?: string;
      targetUserId?: string;
    };

    const page = Math.max(1, parseInt(query.page || "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(query.limit || "25", 10)));
    const skip = (page - 1) * limit;

    const where: Prisma.AuditLogWhereInput = {NOT:{OR:[{action:{contains:"SUBSCRIPTION"}},{action:{contains:"BILLING_PLAN"}},{action:{contains:"PRICE_PLAN"}}]}};

    if (query.businessId && query.businessId !== "all") {
      where.businessId = query.businessId;
    }

    if(query.targetUserId)where.AND=[{OR:[{userId:query.targetUserId},{entityType:"user",entityId:query.targetUserId}]}];

    if (query.userId) {
      where.userId = query.userId;
    }

    if (query.role) {
      where.actorRole = query.role;
    }

    if (query.action) {
      where.action = query.action;
    }

    if (query.module) {
      where.module = query.module;
    }

    if (query.search && query.search.trim()) {
      const s = query.search.trim();
      where.OR = [
        { description: { contains: s } },
        { actorName: { contains: s } },
        { action: { contains: s } },
        { module: { contains: s } },
      ];
    }

    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) {
        where.createdAt.gte = new Date(query.startDate+"T00:00:00+05:30");
      }
      if (query.endDate) {
        const end = new Date(Date.parse(query.endDate+"T00:00:00+05:30")+86_400_000-1);
        where.createdAt.lte = end;
      }
    }

    const [total, logs, businesses] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        include: {
          business: {
            select: { id: true, name: true, code: true },
          },
          user: {
            select: { id: true, name: true, email: true, loginId: true },
          },
        },
      }),
      prisma.business.findMany({
        select: { id: true, name: true, code: true },
        orderBy: { name: "asc" },
      }),
    ]);

    const formattedItems = logs.map((log) => {
      const ist = formatToIST(log.createdAt);
      return {
        id: log.id,
        businessId: log.businessId,
        businessName: log.business?.name || "Platform / Global",
        businessCode: log.business?.code || "PLATFORM",
        userId: log.userId,
        actorName: log.actorName,
        actorEmail: log.user?.email || null,
        actorLoginId: log.user?.loginId || null,
        actorRole: log.actorRole,
        action: log.action,
        module: log.module,
        description: log.description,
        entityType: log.entityType,
        entityId: log.entityId,
        metadata: log.metadata,
        ipAddress: log.ipAddress,
        createdAt: log.createdAt,
        timestampIST: ist.formattedIST,
        dateIST: ist.dateIST,
        timeIST: ist.timeIST,
        yearIST: ist.yearIST,
      };
    });

    return sendSuccess(reply, {
      items: formattedItems,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      businesses,
    });
  });

  // ==========================================
  // GET /admin/stats
  // High-level KPIs and recent activities for the simplified Platform Admin Dashboard
  // ==========================================
  fastify.get("/admin/stats", async (request, reply) => {
    const [
      totalBusinesses,
      activeBusinesses,
      deactivatedBusinesses,
      totalUsers,
      totalOwners,
      totalPartners,
      recentLogs,
      recentBusinesses,
    ] = await Promise.all([
      prisma.business.count({ where: { isDeleted: false } }),
      prisma.business.count({ where: { isDeleted: false, isActive: true, status: "ACTIVE" } }),
      prisma.business.count({
        where: {
          isDeleted: false,
          OR: [{ isActive: false }, { status: { not: "ACTIVE" } }],
        },
      }),
      prisma.user.count({ where: { isDeleted: false } }),
      prisma.userRole.count({
        where: {
          role: { name: "OWNER" },
          user: { isDeleted: false },
        },
      }),
      prisma.userRole.count({
        where: {
          role: { name: "ACCOUNTING_PARTNER" },
          user: { isDeleted: false },
        },
      }),
      prisma.auditLog.findMany({
        where:{NOT:{OR:[{action:{contains:"SUBSCRIPTION"}},{action:{contains:"BILLING_PLAN"}},{action:{contains:"PRICE_PLAN"}}]}},
        take: 12,
        orderBy: { createdAt: "desc" },
        include: {
          business: { select: { id: true, name: true, code: true } },
          user: { select: { id: true, name: true, email: true, loginId: true } },
        },
      }),
      prisma.business.findMany({
        where: { isDeleted: false },
        take: 8,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true, name: true, code: true, status: true, isActive: true, createdAt: true },
      }),
    ]);

    const formattedActivities = recentLogs.map((log) => {
      const ist = formatToIST(log.createdAt);
      return {
        id: log.id,
        businessId: log.businessId,
        businessName: log.business?.name || "Platform / Global",
        businessCode: log.business?.code || "PLATFORM",
        userId: log.userId,
        actorName: log.actorName,
        actorEmail: log.user?.email || null,
        actorRole: log.actorRole,
        action: log.action,
        module: log.module,
        description: log.description,
        createdAt: log.createdAt,
        timestampIST: ist.formattedIST,
        dateIST: ist.dateIST,
        timeIST: ist.timeIST,
      };
    });

    return sendSuccess(reply, {
      totalBusinesses,
      activeBusinesses,
      deactivatedBusinesses,
      totalUsers,
      totalOwners,
      totalPartners,
      recentActivities: formattedActivities,
      recentBusinesses,
    });
  });

  // ==========================================
  // GET /admin/users
  // Dedicated user management list across all businesses with search, filters & pagination
  // ==========================================
  fastify.get("/admin/users", async (request, reply) => {
    const query = request.query as {
      search?: string;
      businessId?: string;
      role?: string;
      status?: string;
      page?: string;
      limit?: string;
      sort?: string;
    };

    const page = Math.min(100000,Math.max(1,parseInt(query.page||"1",10)||1));
    const limit = Math.min(100, Math.max(1,parseInt(query.limit||"20",10)||20));
    const skip = (page - 1) * limit;

    const where: any = { isDeleted: false };

    if (query.search && query.search.trim()) {
      const s = query.search.trim();
      where.OR = [
        { name: { contains: s } },
        { email: { contains: s } },
        { loginId: { contains: s } },
        { phone: { contains: s } },
      ];
    }

    if (query.businessId && query.businessId !== "all") {
      if (query.businessId === "none" || query.businessId === "platform") {
        where.businessId = null;
      } else {
        where.businessId = query.businessId;
      }
    }

    if (query.status && query.status !== "all") {
      where.isActive = query.status === "active";
    }

    if (query.role && query.role !== "all") {
      where.userRoles = {
        some: {
          role: { name: query.role },
        },
      };
    }

    const scope:Prisma.UserWhereInput={isDeleted:false,userRoles:where.userRoles,businessId:where.businessId};
    const [total, users, businesses, statusCounts, newAccounts, platformAdmins, businessOwners, accountingPartners] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: query.sort==="name"?[{name:"asc"},{id:"asc"}]:[{createdAt:query.sort==="oldest"?"asc":"desc"},{id:"desc"}],
        include: {
          business: { select: { id: true, name: true, code: true, status: true, isActive: true } },
          userRoles: { include: { role: true } },
          _count: { select: { sessions: true } },
        },
      }),
      prisma.business.findMany({
        where: { isDeleted: false },
        select: { id: true, name: true, code: true, status: true, isActive: true },
        orderBy: { name: "asc" },
      }),
      prisma.user.groupBy({by:["isActive"],where:scope,_count:{_all:true}}),
      prisma.user.count({where:{...scope,createdAt:{gte:new Date(Date.now()-30*86400000)}}}),
      ...["PLATFORM_ADMIN","OWNER","ACCOUNTING_PARTNER"].map(name=>prisma.user.count({where:{isDeleted:false,
        businessId:where.businessId,userRoles:{some:{role:{name}}}}})),
    ]);
    const active=statusCounts.find(group=>group.isActive)?._count._all??0;
    const inactive=statusCounts.find(group=>!group.isActive)?._count._all??0;

    const formattedUsers = users.map((u) => {
      const primaryRole = u.userRoles[0]?.role?.name || "ACCOUNTING_PARTNER";
      const ist = formatToIST(u.createdAt);
      return {
        id: u.id,
        name: u.name,
        loginId: u.loginId,
        email: u.email,
        phone: u.phone,
        role: primaryRole,
        businessId: u.businessId,
        businessName: u.business?.name || "Platform Administration",
        businessCode: u.business?.code || "PLATFORM",
        businessStatus: u.business?.status || null,
        isActive: u.isActive,
        createdAt: u.createdAt,
        createdAtIST: ist.formattedIST,
        activeSessions: u._count.sessions,
      };
    });

    return sendSuccess(reply, {
      items: formattedUsers,
      businesses,
      summary:{active,inactive,newAccounts,platformAdmins,businessOwners,accountingPartners},
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  });

  // ==========================================
  // POST /admin/users
  // Create a new user (OWNER, ACCOUNTING_PARTNER, or PLATFORM_ADMIN)
  // ==========================================
  fastify.post("/admin/users", async (request, reply) => {
    const parseResult = createGlobalUserSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const data = parseResult.data;
    const effectiveLoginId = (data.loginId && data.loginId.trim()) || data.email;
    if (!effectiveLoginId) {
      return sendError(reply, "Either an Email address or Login ID is required.", 422, "VALIDATION_ERROR");
    }

    // Check duplicate loginId
    const existingLogin = await prisma.user.findUnique({ where: { loginId: effectiveLoginId } });
    if (existingLogin) {
      return sendError(reply, `Login ID '${effectiveLoginId}' is already registered.`, 409, "DUPLICATE_LOGIN_ID");
    }

    // Check duplicate email
    if (data.email) {
      const existingEmail = await prisma.user.findUnique({ where: { email: data.email } });
      if (existingEmail) {
        return sendError(reply, `Email address '${data.email}' is already in use.`, 409, "DUPLICATE_EMAIL");
      }
    }

    // Verify role exists
    const targetRole = await prisma.role.findUnique({ where: { name: data.role } });
    if (!targetRole) {
      return sendError(reply, "Invalid role specified.", 400, "INVALID_ROLE");
    }

    // Verify business exists if not platform admin
    let targetBusiness: any = null;
    if (data.role !== "PLATFORM_ADMIN") {
      targetBusiness = await prisma.business.findFirst({
        where: { id: data.businessId, isDeleted: false },
      });
      if (!targetBusiness) {
        return sendError(reply, "Assigned business not found or has been deactivated.", 404, "BUSINESS_NOT_FOUND");
      }
    }

    const passwordHash = await argon2.hash(data.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    const newUser = await prisma.$transaction(async (tx) => {
      return tx.user.create({
        data: {
          businessId: data.role === "PLATFORM_ADMIN" ? null : data.businessId,
          loginId: effectiveLoginId,
          name: data.name,
          email: data.email || null,
          phone: data.phone || null,
          passwordHash,
          ...(targetRole.name==="ACCOUNTING_PARTNER"&&{partnerTabs:[]}),
          isActive:data.isActive,
          userRoles: {
            create: { roleId: targetRole.id },
          },
        },
        include: {
          userRoles: { include: { role: true } },
          business: { select: { id: true, name: true, code: true } },
        },
      });
    });

    await recordActivity(
      {
        businessId: newUser.businessId,
        userId: request.userSession!.userId,
        actorName: request.userSession!.name,
        actorRole: request.userSession!.role,
        action: "USER_CREATED",
        module: "admin",
        description: `Platform Administrator created user '${newUser.name}' (${newUser.loginId}) with role ${data.role}`,
        entityType: "user",
        entityId: newUser.id,
        metadata: {
          userName: newUser.name,
          loginId: newUser.loginId,
          email: newUser.email,
          role: data.role,
          businessId: newUser.businessId,
          businessName: newUser.business?.name,
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(
      reply,
      {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        loginId: newUser.loginId,
        role: data.role,
        businessId: newUser.businessId,
        businessName: newUser.business?.name || "Platform Administration",
        isActive: newUser.isActive,
        createdAt: newUser.createdAt,
      },
      "User created successfully.",
      201
    );
  });

  // ==========================================
  // GET /admin/users/:userId
  // Get full details of a specific user
  // ==========================================
  fastify.get("/admin/users/:userId", async (request, reply) => {
    const { userId } = request.params as { userId: string };

    const targetUser = await prisma.user.findFirst({
      where: { id: userId, isDeleted: false },
      include: {
        business: { select: { id: true, name: true, code: true, status: true, isActive: true } },
        userRoles: { include: { role: true } },
        _count: { select: { sessions: true, auditLogs: true } },
      },
    });

    if (!targetUser) {
      return sendError(reply, "User not found.", 404, "USER_NOT_FOUND");
    }

    const ist = formatToIST(targetUser.createdAt);
    return sendSuccess(reply, {
      id: targetUser.id,
      name: targetUser.name,
      loginId: targetUser.loginId,
      email: targetUser.email,
      phone: targetUser.phone,
      role: targetUser.userRoles[0]?.role?.name || "ACCOUNTING_PARTNER",
      businessId: targetUser.businessId,
      businessName: targetUser.business?.name || "Platform Administration",
      businessCode: targetUser.business?.code || "PLATFORM",
      businessStatus: targetUser.business?.status || null,
      isActive: targetUser.isActive,
      createdAt: targetUser.createdAt,
      createdAtIST: ist.formattedIST,
      activeSessions: targetUser._count.sessions,
      auditLogsCount: targetUser._count.auditLogs,
    });
  });

  // ==========================================
  // PUT /admin/users/:userId
  // Edit user details, role and business assignment
  // ==========================================
  fastify.put("/admin/users/:userId", async (request, reply) => {
    const { userId } = request.params as { userId: string };

    const targetUser = await prisma.user.findFirst({
      where: { id: userId, isDeleted: false },
      include: { userRoles: { include: { role: true } } },
    });

    if (!targetUser) {
      return sendError(reply, "User not found.", 404, "USER_NOT_FOUND");
    }

    const parseResult = updateGlobalUserSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const data = parseResult.data;

    // Check unique email if updating email
    if (data.email && data.email !== targetUser.email) {
      const emailConflict = await prisma.user.findFirst({
        where: { email: data.email, id: { not: userId } },
      });
      if (emailConflict) {
        return sendError(reply, `Email '${data.email}' is already in use by another user.`, 409, "DUPLICATE_EMAIL");
      }
    }

    // Role and business update logic
    let targetRoleId: string | undefined;
    if (data.role) {
      const roleRecord = await prisma.role.findUnique({ where: { name: data.role } });
      if (!roleRecord) {
        return sendError(reply, "Invalid role specified.", 400, "INVALID_ROLE");
      }
      targetRoleId = roleRecord.id;
    }

    // Validate target business if updating business
    if (data.businessId !== undefined && data.businessId !== null) {
      const biz = await prisma.business.findFirst({ where: { id: data.businessId, isDeleted: false } });
      if (!biz) {
        return sendError(reply, "Target business not found.", 404, "BUSINESS_NOT_FOUND");
      }
    }

    const updatedUser = await prisma.$transaction(async (tx) => {
      const updateData: any = {};
      if (data.role==="ACCOUNTING_PARTNER"&&(targetRoleId||data.businessId!==undefined)) updateData.partnerTabs=[];
      if (data.name !== undefined) updateData.name = data.name;
      if (data.email !== undefined) updateData.email = data.email || null;
      if (data.phone !== undefined) updateData.phone = data.phone || null;
      if (data.businessId !== undefined) {
        updateData.businessId = data.role === "PLATFORM_ADMIN" ? null : data.businessId;
      }

      const u = await tx.user.update({
        where: { id: userId },
        data: updateData,
        include: {
          userRoles: { include: { role: true } },
          business: { select: { id: true, name: true, code: true } },
        },
      });

      if (targetRoleId) {
        await tx.userRole.deleteMany({ where: { userId } });
        await tx.userRole.create({ data: { userId, roleId: targetRoleId } });
      }

      return u;
    });

    await recordActivity(
      {
        businessId: updatedUser.businessId,
        userId: request.userSession!.userId,
        actorName: request.userSession!.name,
        actorRole: request.userSession!.role,
        action: "USER_UPDATED",
        module: "admin",
        description: `Platform Administrator updated user profile for '${updatedUser.name}' (${updatedUser.loginId})`,
        entityType: "user",
        entityId: updatedUser.id,
        metadata: {
          updatedFields: data,
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, updatedUser, "User updated successfully.");
  });

  // ==========================================
  // PATCH /admin/users/:userId/status
  // Activate or deactivate user access
  // ==========================================
  fastify.patch("/admin/users/:userId/status", async (request, reply) => {
    const { userId } = request.params as { userId: string };

    const targetUser = await prisma.user.findFirst({
      where: { id: userId, isDeleted: false },
    });

    if (!targetUser) {
      return sendError(reply, "User not found.", 404, "USER_NOT_FOUND");
    }

    // Prevent deactivating own account
    if (request.userSession?.userId === userId) {
      return sendError(reply, "You cannot deactivate your own Platform Administrator account.", 403, "CANNOT_DEACTIVATE_SELF");
    }

    const parseResult = updateUserStatusSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const { isActive } = parseResult.data;

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { isActive },
    });

    // If deactivated, revoke all active sessions immediately
    if (!isActive) {
      await prisma.session.updateMany({
        where: { userId, isRevoked: false },
        data: { isRevoked: true, revokedAt: new Date(), editVerifiedAt: null, editAttempts: 0, editRetryAt: null },
      });
    }

    await recordActivity(
      {
        businessId: targetUser.businessId,
        userId: request.userSession!.userId,
        actorName: request.userSession!.name,
        actorRole: request.userSession!.role,
        action: isActive ? "USER_ACTIVATED" : "USER_DEACTIVATED",
        module: "admin",
        description: `Platform Administrator ${isActive ? "activated" : "deactivated"} user '${targetUser.name}' (${targetUser.loginId})`,
        entityType: "user",
        entityId: targetUser.id,
        metadata: {
          targetUserId: targetUser.id,
          isActive,
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, updated, `User account successfully ${isActive ? "activated" : "deactivated"}.`);
  });

  // ==========================================
  // POST /admin/users/:userId/reset-password
  // Securely reset user password from admin portal
  // ==========================================
  fastify.post("/admin/users/:userId/reset-password", async (request, reply) => {
    const { userId } = request.params as { userId: string };

    const targetUser = await prisma.user.findFirst({
      where: { id: userId, isDeleted: false },
    });

    if (!targetUser) {
      return sendError(reply, "User not found.", 404, "USER_NOT_FOUND");
    }

    const parseResult = resetPasswordSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const { newPassword } = parseResult.data;

    const passwordHash = await argon2.hash(newPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    // Revoke all existing sessions so the user must sign in with the new password
    await prisma.session.updateMany({
      where: { userId, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date(), editVerifiedAt: null, editAttempts: 0, editRetryAt: null },
    });

    await recordActivity(
      {
        businessId: targetUser.businessId,
        userId: request.userSession!.userId,
        actorName: request.userSession!.name,
        actorRole: request.userSession!.role,
        action: "PASSWORD_RESET_ADMIN",
        module: "admin",
        description: `Platform Administrator reset password for user '${targetUser.name}' (${targetUser.loginId})`,
        entityType: "user",
        entityId: targetUser.id,
        metadata: {
          targetUserId: targetUser.id,
          targetLoginId: targetUser.loginId,
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, { reset: true }, `Password for '${targetUser.name}' reset successfully.`);
  });

  // ==========================================
  // DELETE /admin/users/:userId
  // Safe soft-delete / archival of user across businesses
  // ==========================================
  fastify.delete("/admin/users/:userId", async (request, reply) => {
    const { userId } = request.params as { userId: string };

    const targetUser = await prisma.user.findFirst({
      where: { id: userId, isDeleted: false },
      include: { userRoles: { include: { role: true } } },
    });

    if (!targetUser) {
      return sendError(reply, "User not found.", 404, "USER_NOT_FOUND");
    }

    // Prevent deleting self
    if (request.userSession?.userId === userId) {
      return sendError(reply, "You cannot delete your own active administrator account.", 403, "CANNOT_DELETE_SELF");
    }

    // Soft delete user: set isDeleted = true, deletedAt = NOW, isActive = false
    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        isActive: false,
        isDeleted: true,
        deletedAt: new Date(),
      },
    });

    // Revoke all active sessions for this user
    await prisma.session.updateMany({
      where: { userId, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date(), editVerifiedAt: null, editAttempts: 0, editRetryAt: null },
    });

    await recordActivity(
      {
        businessId: targetUser.businessId,
        userId: request.userSession!.userId,
        actorName: request.userSession!.name,
        actorRole: request.userSession!.role,
        action: "USER_DELETED",
        module: "admin",
        description: `Platform Administrator soft-deleted user '${targetUser.name}' (${targetUser.loginId})`,
        entityType: "user",
        entityId: targetUser.id,
        metadata: {
          userName: targetUser.name,
          loginId: targetUser.loginId,
          role: targetUser.userRoles[0]?.role?.name,
          deletedAt: new Date().toISOString(),
        },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, updated, `User '${targetUser.name}' has been soft-deleted and archived.`);
  });

  // ==========================================
  // GET /admin/profile
  // Get currently authenticated Platform Admin profile
  // ==========================================
  fastify.get("/admin/profile", async (request, reply) => {
    const adminUser = await prisma.user.findUnique({
      where: { id: request.userSession!.userId },
      include: { userRoles: { include: { role: true } } },
    });

    if (!adminUser) {
      return sendError(reply, "Admin user not found.", 404, "NOT_FOUND");
    }

    const ist = formatToIST(adminUser.createdAt);
    return sendSuccess(reply, {
      id: adminUser.id,
      name: adminUser.name,
      email: adminUser.email,
      loginId: adminUser.loginId,
      phone: adminUser.phone,
      role: adminUser.userRoles[0]?.role?.name || "PLATFORM_ADMIN",
      createdAt: adminUser.createdAt,
      createdAtIST: ist.formattedIST,
    });
  });

  // ==========================================
  // PUT /admin/profile
  // Update currently authenticated Platform Admin profile details
  // ==========================================
  fastify.put("/admin/profile", async (request, reply) => {
    const parseResult = updateProfileSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const { name, email, phone } = parseResult.data;
    const adminId = request.userSession!.userId;

    // Check email uniqueness if changed
    const emailConflict = await prisma.user.findFirst({
      where: { email, id: { not: adminId } },
    });
    if (emailConflict) {
      return sendError(reply, `Email '${email}' is already registered to another account.`, 409, "DUPLICATE_EMAIL");
    }

    const updated = await prisma.user.update({
      where: { id: adminId },
      data: {
        name,
        email,
        phone: phone || null,
      },
    });

    await recordActivity(
      {
        businessId: null,
        userId: adminId,
        actorName: name,
        actorRole: "PLATFORM_ADMIN",
        action: "ADMIN_PROFILE_UPDATED",
        module: "admin",
        description: `Platform Administrator updated profile information`,
        entityType: "user",
        entityId: adminId,
        metadata: { name, email, phone },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, updated, "Admin profile updated successfully.");
  });

  // ==========================================
  // POST /admin/profile/change-password
  // Securely update Platform Admin password
  // ==========================================
  fastify.post("/admin/profile/change-password", async (request, reply) => {
    const parseResult = changePasswordSchema.safeParse(request.body);
    if (!parseResult.success) {
      return sendError(reply, "Validation failed", 422, "VALIDATION_ERROR", parseResult.error.format());
    }

    const { currentPassword, newPassword } = parseResult.data;
    const adminId = request.userSession!.userId;

    const user = await prisma.user.findUnique({ where: { id: adminId } });
    if (!user) {
      return sendError(reply, "Admin user not found.", 404, "NOT_FOUND");
    }

    const validCurrent = await argon2.verify(user.passwordHash, currentPassword);
    if (!validCurrent) {
      return sendError(reply, "Current password does not match.", 400, "INVALID_CURRENT_PASSWORD");
    }

    const newHash = await argon2.hash(newPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    await prisma.user.update({
      where: { id: adminId },
      data: { passwordHash: newHash },
    });

    await recordActivity(
      {
        businessId: null,
        userId: adminId,
        actorName: user.name,
        actorRole: "PLATFORM_ADMIN",
        action: "ADMIN_PASSWORD_CHANGED",
        module: "admin",
        description: `Platform Administrator changed account password`,
        entityType: "user",
        entityId: adminId,
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      },
      fastify.log
    );

    return sendSuccess(reply, { changed: true }, "Password successfully changed.");
  });
}
