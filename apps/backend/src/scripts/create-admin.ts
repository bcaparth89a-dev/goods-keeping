import argon2 from "argon2";
import { prisma } from "../config/database.js";
import { prompt, promptHidden, closePrompt } from "../utils/cli-prompt.js";

function printBanner() {
  console.log("\n=======================================================");
  console.log("   GOODS KEEPING — CREATE PLATFORM ADMINISTRATOR CLI   ");
  console.log("=======================================================\n");
  console.log("Provision a Platform Super Administrator account with global oversight.\n");
}

function isValidEmail(email: string): boolean {
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return regex.test(email);
}

export async function createPlatformAdmin() {
  printBanner();

  try {
    // 1. Prompt and validate Admin Email ID (Used as Login ID)
    let email = await prompt("Enter Admin Email ID: ");
    email = email.trim().toLowerCase();

    if (!email) {
      console.error("\n❌ Error: Admin Email ID is required.");
      process.exit(1);
    }

    if (!isValidEmail(email)) {
      console.error(`\n❌ Error: '${email}' is not a valid email address.`);
      process.exit(1);
    }

    // Check for duplicate account by email or loginId
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [{ email }, { loginId: email }],
      },
      include: { userRoles: { include: { role: true } } },
    });

    if (existingUser) {
      const existingRoles = existingUser.userRoles.map((ur) => ur.role.name).join(", ") || "No role";
      console.error(`\n❌ Error: An administrator or user with email '${email}' already exists (Role: ${existingRoles}).`);
      console.error("Duplicate administrator accounts are not permitted.\n");
      process.exit(1);
    }

    // 2. Prompt Password (Hidden while typing)
    const password = await promptHidden("Enter Admin Password (hidden): ");
    if (!password || password.length < 8) {
      console.error("\n❌ Error: Password must be at least 8 characters long.");
      process.exit(1);
    }

    // 3. Confirm Password (Hidden while typing)
    const confirmPassword = await promptHidden("Confirm Admin Password (hidden): ");
    if (password !== confirmPassword) {
      console.error("\n❌ Error: Passwords do not match. Aborting.");
      process.exit(1);
    }

    console.log("\n⏳ Validating credentials and generating Argon2id cryptographic hash...");

    // 4. Hash password using Argon2id
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65536, // 64 MB
      timeCost: 3,       // 3 iterations
      parallelism: 4,    // 4 threads
    });

    // 5. Ensure PLATFORM_ADMIN role exists
    let adminRole = await prisma.role.findUnique({
      where: { name: "PLATFORM_ADMIN" },
    });

    if (!adminRole) {
      console.log("ℹ️  PLATFORM_ADMIN role not found. Creating role record...");
      adminRole = await prisma.role.create({
        data: {
          name: "PLATFORM_ADMIN",
          description: "Platform Super Administrator with global multi-tenant oversight",
        },
      });
    }

    // 6. Atomic User Creation (businessId: null, loginId: email, name: Platform Administrator)
    const newUser = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          loginId: email,
          name: "Platform Administrator",
          email,
          phone: null,
          passwordHash,
          isActive: true,
          businessId: null, // Platform Super Admin has no business tenant binding
          userRoles: {
            create: {
              roleId: adminRole!.id,
            },
          },
        },
      });

      // Record immutable audit log
      await tx.auditLog.create({
        data: {
          businessId: null,
          userId: user.id,
          actorName: user.name,
          actorRole: "PLATFORM_ADMIN",
          action: "PLATFORM_ADMIN_CREATED",
          module: "admin",
          description: `Platform Administrator account provisioned via CLI for '${user.email}'`,
          entityType: "user",
          entityId: user.id,
          metadata: {
            loginId: user.loginId,
            email: user.email,
            createdVia: "cli_command",
          },
        },
      });

      return user;
    });

    console.log("\n=======================================================");
    console.log("   ✅ PLATFORM ADMINISTRATOR CREATED SUCCESSFULLY!     ");
    console.log("=======================================================");
    console.log(`User ID:     ${newUser.id}`);
    console.log(`Login ID:    ${newUser.loginId}`);
    console.log(`Email:       ${newUser.email}`);
    console.log(`Role:        PLATFORM_ADMIN`);
    console.log(`Tenant:      (none / global root)`);
    console.log(`Status:      ACTIVE`);
    console.log(`Portal URL:  http://localhost:3002/login`);
    console.log("=======================================================\n");
  } catch (error) {
    console.error("\n❌ Unexpected error during administrator creation:", error instanceof Error ? error.message : error);
    process.exit(1);
  } finally {
    closePrompt();
    await prisma.$disconnect();
  }
}

// Execute when invoked directly
createPlatformAdmin().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
