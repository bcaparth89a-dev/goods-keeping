import argon2 from "argon2";
import { prisma } from "./config/database.js";
import { SYSTEM_PERMISSIONS, DEFAULT_ACCOUNTING_PARTNER_PERMISSIONS } from "./config/permissions.js";

export async function runSeed() {
  console.log("🌱 Starting Goods Keeping Database Seeding...");

  // 1. Seed Roles
  console.log("1. Seeding Roles...");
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
  console.log("   ✅ 3 Roles ensured.");

  // 2. Seed System Permissions
  console.log("2. Seeding Permissions Registry...");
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
  console.log(`   ✅ ${SYSTEM_PERMISSIONS.length} Permissions registered.`);

  // 3. Seed Default Role Permissions
  console.log("3. Seeding Default Role Permissions...");
  const dbPermissions = await prisma.permission.findMany();
  const permMap = new Map(dbPermissions.map((p) => [p.code, p.id]));

  const ownerRole = await prisma.role.findUnique({ where: { name: "OWNER" } });
  const partnerRole = await prisma.role.findUnique({ where: { name: "ACCOUNTING_PARTNER" } });

  if (ownerRole) {
    // Owner gets all permissions
    for (const p of dbPermissions) {
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: ownerRole.id,
            permissionId: p.id,
          },
        },
        update: {},
        create: {
          roleId: ownerRole.id,
          permissionId: p.id,
        },
      });
    }
  }

  if (partnerRole) {
    // Partner gets default allowed operational permissions
    for (const code of DEFAULT_ACCOUNTING_PARTNER_PERMISSIONS) {
      const pId = permMap.get(code);
      if (!pId) continue;

      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: partnerRole.id,
            permissionId: pId,
          },
        },
        update: {},
        create: {
          roleId: partnerRole.id,
          permissionId: pId,
        },
      });
    }
  }
  console.log("   ✅ Default Role-Permission assignments configured.");

  // 4. Seed Default Platform Admin User
  console.log("4. Seeding Default Platform Admin User...");
  const adminRole = await prisma.role.findUnique({ where: { name: "PLATFORM_ADMIN" } });
  if (adminRole) {
    const adminLoginId = "admin";
    const adminPassword = "AdminPassword2026!";
    const passwordHash = await argon2.hash(adminPassword, { type: argon2.argon2id });

    const existingAdmin = await prisma.user.findUnique({ where: { loginId: adminLoginId } });
    if (!existingAdmin) {
      await prisma.user.create({
        data: {
          loginId: adminLoginId,
          name: "Platform Super Administrator",
          email: "admin@pronixdigital.com",
          phone: "+91-9999999999",
          passwordHash,
          isActive: true,
          userRoles: {
            create: { roleId: adminRole.id },
          },
        },
      });
      console.log(`   ✅ Platform Admin created: loginId = '${adminLoginId}'`);
    } else {
      console.log(`   ℹ️ Platform Admin already exists.`);
    }
  }

  console.log("🎉 Seeding completed successfully!");
}

// Execute directly if run as a script
if (process.argv[1]?.endsWith("seed.ts") || process.argv[1]?.endsWith("seed.js")) {
  runSeed()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error("❌ Seed failed:", e);
      process.exit(1);
    });
}

