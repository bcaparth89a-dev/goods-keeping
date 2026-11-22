import argon2 from "argon2";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { requireBusinessUser } from "../middleware/auth.middleware.js";
import { AppError } from "../utils/errors.js";
import { sendError, sendSuccess } from "../utils/response.js";

export async function requireEditVerification(request: FastifyRequest) {
  const session = request.userSession!;
  if (!session.editVerified) throw new AppError("Verify your password to enable editing.", 403, "EDIT_VERIFICATION_REQUIRED");
}

export async function editVerificationRoutes(app: FastifyInstance) {
  app.get("/edit-entries/verification", { preHandler: requireBusinessUser }, async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    return sendSuccess(reply, { verified: request.userSession!.editVerified });
  });

  app.post("/edit-entries/verification", { preHandler: requireBusinessUser }, async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const auth = request.userSession!;
    const parsed = z.object({ password: z.string().min(1).max(1024) }).safeParse(request.body);
    if (!parsed.success) return sendError(reply, "Enter your account password.", 400);
    const result = await prisma.$transaction(async tx => {
      // Serialize attempts in this login session, including concurrent browser tabs.
      await tx.$queryRaw`SELECT id FROM sessions WHERE id = ${auth.sessionId} FOR UPDATE`;
      const session = await tx.session.findFirst({
        where: { id: auth.sessionId, userId: auth.userId, isRevoked: false, expiresAt: { gt: new Date() }, user: { isActive: true, isDeleted: false } },
        select: { editVerifiedAt: true, editAttempts: true, editRetryAt: true, user: { select: { passwordHash: true } } },
      });
      if (!session) return "expired";
      if (session.editVerifiedAt) return "verified";
      if (session.editRetryAt && session.editRetryAt > new Date()) return "limited";
      if (await argon2.verify(session.user.passwordHash, parsed.data.password)) {
        await tx.session.update({ where: { id: auth.sessionId }, data: { editVerifiedAt: new Date(), editRetryAt: null, editAttempts: 0 } });
        return "verified";
      }
      const failures = (session.editRetryAt ? 0 : session.editAttempts) + 1;
      await tx.session.update({ where: { id: auth.sessionId }, data: {
        editAttempts: failures, editRetryAt: failures >= 5 ? new Date(Date.now() + 5 * 60_000) : null,
      } });
      return failures >= 5 ? "limited" : "invalid";
    }, { timeout: 12_000 });
    if (result === "expired") return sendError(reply, "Session expired. Sign in again.", 401);
    if (result === "limited") return sendError(reply, "Too many attempts. Try again in five minutes.", 429, "EDIT_PASSWORD_LIMIT");
    if (result === "invalid") return sendError(reply, "Incorrect password.", 403, "EDIT_PASSWORD_INVALID");
    return sendSuccess(reply, { verified: true });
  });
}

