import argon2 from "argon2";
import { prisma } from "../config/database.js";
import { SYSTEM_PERMISSIONS, DEFAULT_ACCOUNTING_PARTNER_PERMISSIONS } from "../config/permissions.js";

export async function resetDatabase() {
  console.log("=================================================");
  console.log("   GOODS KEEPING CONTROLLED DATABASE RESET");
  console.log("=================================================");

  // 1. Dependency-aware deletion of application transactional & tenant data
  console.log("1. Removing existing transactional and tenant records in dependency order...");

  await prisma.$transaction(async (tx) => {
    const deletedAudits = await tx.auditLog.deleteMany({});
    console.log(`   - Deleted ${deletedAudits.count} audit logs`);

    const deletedLogins = await tx.loginAttempt.deleteMany({});
    console.log(`   - Deleted ${deletedLogins.count} login attempts`);

    const deletedTokens = await tx.passwordResetToken.deleteMany({});
    console.log(`   - Deleted ${deletedTokens.count} password reset tokens`);

    const deletedSessions = await tx.session.deleteMany({});
    console.log(`   - Deleted ${deletedSessions.count} sessions`);

    const deletedUserPerms = await tx.userPermission.deleteMany({});
    console.log(`   - Deleted ${deletedUserPerms.count} user permission overrides`);

    const deletedUserRoles = await tx.userRole.deleteMany({});
    console.log(`   - Deleted ${deletedUserRoles.count} user-role mappings`);

    const deletedUsers = await tx.user.deleteMany({});
    console.log(`   - Deleted ${deletedUsers.count} users`);

    const deletedBusinesses = await tx.business.deleteMany({});
    console.log(`   - Deleted ${deletedBusinesses.count} businesses`);
  });

  console.log("   ✅ Data reset completed. Schema and system structures preserved.");

  // 2. Ensure Core System Roles
  console.log("2. Ensuring Core System Roles...");
  const roles = [
    { name: "PLATFORM_ADMIN", description: "Platform Super Administrator with global multi-tenant oversight" },
    { name: "OWNER", description: "Business Owner with complete administrative and financial authority" },
    { name: "ACCOUNTING_PARTNER", description: "Accounting Partner with restricted operational access" },
  ];

  for (const r of roles) {
    await prisma.role.upsert({
      where: { name: r.name },
      update: { description: r.description },
      create: { name: r.name, description: r.description },
    });
  }
  console.log("   ✅ 3 System Roles confirmed.");

  // 3. Ensure System Permissions & Default Mappings
  console.log("3. Registering System Permissions Registry...");
  for (const p of SYSTEM_PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: p.code },
      update: {
        name: p.name,
        module: p.module,
        action: p.action,
        description: p.description,
      },
      create: {
        code: p.code,
        name: p.name,
        module: p.module,
        action: p.action,
        description: p.description,
      },
    });
  }

  const dbPermissions = await prisma.permission.findMany();
  const permMap = new Map(dbPermissions.map((p) => [p.code, p.id]));
  const ownerRole = await prisma.role.findUniqueOrThrow({ where: { name: "OWNER" } });
  const partnerRole = await prisma.role.findUniqueOrThrow({ where: { name: "ACCOUNTING_PARTNER" } });

  // Map all permissions to Owner
  for (const p of dbPermissions) {
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: { roleId: ownerRole.id, permissionId: p.id },
      },
      update: {},
      create: { roleId: ownerRole.id, permissionId: p.id },
    });
  }

  // Map default permissions to Partner
  for (const code of DEFAULT_ACCOUNTING_PARTNER_PERMISSIONS) {
    const pId = permMap.get(code);
    if (!pId) continue;
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: { roleId: partnerRole.id, permissionId: pId },
      },
      update: {},
      create: { roleId: partnerRole.id, permissionId: pId },
    });
  }
  console.log(`   ✅ ${SYSTEM_PERMISSIONS.length} Permissions and role assignments registered.`);

  // 4. Create Platform Super Administrator
  console.log("4. Creating Platform Super Administrator...");
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: "PLATFORM_ADMIN" } });
  const adminEmail = "admin@goodskeeping.com";
  const adminPassword = "Admin@GoodsKeeping2026!";
  const adminPasswordHash = await argon2.hash(adminPassword, { type: argon2.argon2id });

  const adminUser = await prisma.user.create({
    data: {
      loginId: adminEmail,
      email: adminEmail,
      name: "Platform Administrator",
      phone: "+91-9999999999",
      passwordHash: adminPasswordHash,
      isActive: true,
      businessId: null,
      userRoles: {
        create: { roleId: adminRole.id },
      },
    },
  });
  console.log(`   ✅ Platform Admin created: ${adminUser.email} (Role: PLATFORM_ADMIN)`);

  // 5. Create EXACTLY ONE Sample Company: "Goods Keeping Demo Company"
  console.log("5. Creating Exactly ONE Sample Company ('Goods Keeping Demo Company')...");
  const now = new Date();
  const demoBusiness = await prisma.business.create({
    data: {
      name: "Goods Keeping Demo Company",
      code: "GK-DEMO",
      email: "contact@gkdemo.com",
      phone: "+91-9876543210",
      address: "APMC Market Yard, Vashi, Navi Mumbai, Maharashtra 400703",
      status: "ACTIVE",
      isActive: true,
      activatedAt: now,
      activatedBy: adminEmail,
    },
  });
  console.log(`   ✅ Sample Business created: '${demoBusiness.name}' [${demoBusiness.code}] (ID: ${demoBusiness.id})`);

  // 6. Create EXACTLY ONE Owner Account for Demo Company
  console.log("6. Creating Exactly ONE Owner account for Demo Company...");
  const ownerEmail = "owner@gkdemo.com";
  const ownerPassword = "Owner@GKDemo2026!";
  const ownerPasswordHash = await argon2.hash(ownerPassword, { type: argon2.argon2id });

  const ownerUser = await prisma.user.create({
    data: {
      businessId: demoBusiness.id,
      loginId: ownerEmail,
      email: ownerEmail,
      name: "Demo Company Owner",
      phone: "+91-9876543211",
      passwordHash: ownerPasswordHash,
      isActive: true,
      userRoles: {
        create: { roleId: ownerRole.id },
      },
    },
  });
  console.log(`   ✅ Demo Owner created: ${ownerUser.email} (Role: OWNER, Business: ${demoBusiness.name})`);

  // 7. Initial Immutable Audit Trail Entry
  await prisma.auditLog.create({
    data: {
      businessId: demoBusiness.id,
      userId: adminUser.id,
      actorName: adminUser.name,
      actorRole: "PLATFORM_ADMIN",
      action: "SYSTEM_INITIALIZED",
      module: "system",
      description: "Database reset completed. Exactly ONE sample company and initial accounts provisioned.",
      metadata: {
        businessId: demoBusiness.id,
        businessName: demoBusiness.name,
        businessCode: demoBusiness.code,
        adminUserId: adminUser.id,
        ownerUserId: ownerUser.id,
      },
    },
  });

  console.log("=================================================");
  console.log("   RESET AND INITIALIZATION COMPLETE!");
  console.log("   - Businesses in DB: 1 (Goods Keeping Demo Company)");
  console.log("   - Platform Admins:  1 (admin@goodskeeping.com)");
  console.log("   - Business Owners:  1 (owner@gkdemo.com)");
  console.log("   - Extra Users:      0");
  console.log("   - Extra Companies:  0");
  console.log("=================================================");
}

if (process.argv[1]?.endsWith("reset-database.ts") || process.argv[1]?.endsWith("reset-database.js")) {
  resetDatabase()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("❌ Database reset failed:", err);
      process.exit(1);
    });
}
