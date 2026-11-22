import { PrismaClient } from "./apps/backend/node_modules/@prisma/client/default.js";

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL || "mysql://goods_keeping_app:goods_keeping_docker_secure_password_2026@localhost:3306/goods_keeping_db",
    },
  },
});

async function main() {
  const logs = await prisma.auditLog.findMany({
    where: {
      OR: [
        { businessId: "9609dbd0-6561-48e6-852e-2efd2b7ca092" },
        { description: { contains: "pronix" } },
        { description: { contains: "shivam" } },
        { description: { contains: "pawar" } },
      ],
    },
    orderBy: { createdAt: "desc" },
  });
  console.log(`Found ${logs.length} audit logs:`);
  for (const l of logs) {
    console.log(`[${l.createdAt.toISOString()}] ${l.action} (${l.module}) - ${l.description}`);
  }

  // Also check password reset tokens or login attempts
  const attempts = await prisma.loginAttempt.findMany({
    where: {
      loginId: { contains: "pawar" },
    },
    orderBy: { createdAt: "desc" },
    take: 10,
  });
  console.log(`\nFound ${attempts.length} login attempts for pawar:`);
  for (const a of attempts) {
    console.log(`[${a.createdAt.toISOString()}] loginId=${a.loginId} success=${a.isSuccessful} reason=${a.failureReason}`);
  }

  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error("Error:", e);
  await prisma.$disconnect();
  process.exit(1);
});
