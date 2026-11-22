import argon2 from "argon2";
import { prisma } from "../config/database.js";
import { DEFAULT_ACCOUNTING_PARTNER_PERMISSIONS } from "../config/permissions.js";

async function seedCustomAccounts() {
  console.log("=================================================");
  console.log("   SEEDING REQUESTED ACCOUNTS & SAMPLE BUSINESS  ");
  console.log("=================================================");

  // 1. Ensure Roles Exist
  const adminRole = await prisma.role.findUnique({ where: { name: "PLATFORM_ADMIN" } });
  const ownerRole = await prisma.role.findUnique({ where: { name: "OWNER" } });
  const partnerRole = await prisma.role.findUnique({ where: { name: "ACCOUNTING_PARTNER" } });

  if (!adminRole || !ownerRole || !partnerRole) {
    throw new Error("System roles not initialized. Please ensure roles exist in database.");
  }

  // 2. Create 'SampleBusiness' only if it does not already exist
  let sampleBiz = await prisma.business.findFirst({
    where: {
      OR: [{ name: "SampleBusiness" }, { code: "SAMPLE-BIZ" }, { code: "SAMPLEBUSINESS" }],
      isDeleted: false,
    },
  });

  if (!sampleBiz) {
    sampleBiz = await prisma.business.create({
      data: {
        name: "SampleBusiness",
        code: "SAMPLE-BIZ",
        email: "contact@samplebusiness.com",
        phone: "+91-9876543210",
        address: "Main Market Yard, Pune",
        status: "ACTIVE",
        isActive: true,
      },
    });
    console.log(`✅ Created business: 'SampleBusiness' [${sampleBiz.code}] (ID: ${sampleBiz.id})`);
  } else {
    console.log(`ℹ️ Business already exists: '${sampleBiz.name}' [${sampleBiz.code}] (ID: ${sampleBiz.id})`);
  }

  // Helper function to create or update account with Argon2id password
  async function upsertUser(params: {
    name: string;
    email: string;
    loginId: string;
    passwordPlain: string;
    roleId: string;
    roleName: string;
    businessId: string | null;
  }) {
    const passwordHash = await argon2.hash(params.passwordPlain, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    // Check if user exists by loginId or email
    const existing = await prisma.user.findFirst({
      where: {
        OR: [{ loginId: params.loginId }, { email: params.email }],
      },
      include: { userRoles: true },
    });

    if (existing) {
      // Update password and ensure active, assign role & business
      const updated = await prisma.user.update({
        where: { id: existing.id },
        data: {
          name: params.name,
          email: params.email,
          loginId: params.loginId,
          passwordHash,
          businessId: params.businessId,
          isActive: true,
          isDeleted: false,
          deletedAt: null,
        },
      });

      // Ensure user role
      await prisma.userRole.deleteMany({ where: { userId: existing.id } });
      await prisma.userRole.create({
        data: {
          userId: existing.id,
          roleId: params.roleId,
        },
      });

      console.log(`🔄 Updated existing user: ${params.email} (Role: ${params.roleName})`);
      return updated;
    } else {
      // Create user
      const created = await prisma.user.create({
        data: {
          name: params.name,
          email: params.email,
          loginId: params.loginId,
          passwordHash,
          businessId: params.businessId,
          isActive: true,
          isDeleted: false,
          userRoles: {
            create: { roleId: params.roleId },
          },
        },
      });

      console.log(`✅ Created user: ${params.email} (Role: ${params.roleName})`);
      return created;
    }
  }

  // 3. Account 1: Platform Administrator (Independent of business)
  const adminUser = await upsertUser({
    name: "Platform Administrator",
    email: "pawarparth233@gmail.com",
    loginId: "pawarparth233@gmail.com",
    passwordPlain: "12345678",
    roleId: adminRole.id,
    roleName: "PLATFORM_ADMIN",
    businessId: null,
  });

  // 4. Account 2: Business Owner (Associated with SampleBusiness)
  const ownerUser = await upsertUser({
    name: "Shivam Pawar (Owner)",
    email: "pawarshivam147@gmail.com",
    loginId: "pawarshivam147@gmail.com",
    passwordPlain: "123456",
    roleId: ownerRole.id,
    roleName: "OWNER",
    businessId: sampleBiz.id,
  });

  // 5. Account 3: Accounting Partner (Associated with SampleBusiness)
  const partnerUser = await upsertUser({
    name: "Parth Pawar (Accounting Partner)",
    email: "bcaparth89a@gmail.com",
    loginId: "bcaparth89a@gmail.com",
    passwordPlain: "123456",
    roleId: partnerRole.id,
    roleName: "ACCOUNTING_PARTNER",
    businessId: sampleBiz.id,
  });

  // Grant default permissions to Accounting Partner for SampleBusiness
  const permissions = await prisma.permission.findMany({
    where: { code: { in: DEFAULT_ACCOUNTING_PARTNER_PERMISSIONS } },
  });

  for (const perm of permissions) {
    await prisma.userPermission.upsert({
      where: {
        userId_permissionId: {
          userId: partnerUser.id,
          permissionId: perm.id,
        },
      },
      update: {
        businessId: sampleBiz.id,
        isGranted: true,
      },
      create: {
        userId: partnerUser.id,
        permissionId: perm.id,
        businessId: sampleBiz.id,
        isGranted: true,
        grantedByUserId: ownerUser.id,
      },
    });
  }

  console.log(`✅ Granted ${permissions.length} default permissions to Accounting Partner (${partnerUser.email})`);

  // Record audit log
  await prisma.auditLog.create({
    data: {
      businessId: sampleBiz.id,
      userId: adminUser.id,
      actorName: adminUser.name,
      actorRole: "PLATFORM_ADMIN",
      action: "CUSTOM_ACCOUNTS_INITIALIZED",
      module: "admin",
      description: `Initialized SampleBusiness and provisioned 3 accounts: Platform Admin (${adminUser.email}), Owner (${ownerUser.email}), and Accounting Partner (${partnerUser.email})`,
      metadata: {
        businessId: sampleBiz.id,
        businessName: sampleBiz.name,
        accounts: [
          { email: adminUser.email, role: "PLATFORM_ADMIN" },
          { email: ownerUser.email, role: "OWNER" },
          { email: partnerUser.email, role: "ACCOUNTING_PARTNER" },
        ],
      },
    },
  });

  console.log("\n=================================================");
  console.log("   PROVISIONING SUMMARY:                         ");
  console.log(`   - Business:           ${sampleBiz.name} (Code: ${sampleBiz.code}, ID: ${sampleBiz.id})`);
  console.log(`   - Platform Admin:     pawarparth233@gmail.com (Role: PLATFORM_ADMIN)`);
  console.log(`   - Business Owner:     pawarshivam147@gmail.com (Role: OWNER)`);
  console.log(`   - Accounting Partner: bcaparth89a@gmail.com (Role: ACCOUNTING_PARTNER)`);
  console.log("=================================================");
}

seedCustomAccounts()
  .catch((err) => {
    console.error("Failed to seed custom accounts:", err);
    process.exit(1);
  })
  .finally(() => {
    prisma.$disconnect();
  });
