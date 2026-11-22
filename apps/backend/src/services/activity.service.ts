import type { Prisma } from "@prisma/client";
import type { FastifyRequest } from "fastify";
import { prisma } from "../config/database.js";
import { FastifyBaseLogger } from "fastify";

export interface RecordActivityParams {
  businessId?: string | null;
  userId?: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  module: string;
  description: string;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

// Keys that MUST NEVER be stored in audit metadata
const SENSITIVE_KEYS = new Set([
  "password",
  "passwordhash",
  "token",
  "tokenhash",
  "secret",
  "cookiesecret",
  "sessionsecret",
  "authorization",
  "creditcard",
  "cvv",
  "pin",
]);

/**
 * Recursively sanitizes metadata by removing or redacting sensitive keys.
 */
export function sanitizeMetadata(data: unknown): unknown {
  if (!data || typeof data !== "object") return data;

  if (Array.isArray(data)) {
    return data.map(sanitizeMetadata);
  }

  const sanitized: Record<string, unknown> = Object.create(null);
  for (const [key, val] of Object.entries(data as Record<string, unknown>)) {
    const lowerKey = key.toLowerCase();
    if (SENSITIVE_KEYS.has(lowerKey) || lowerKey.includes("password") || lowerKey.includes("token")) {
      sanitized[key] = "[REDACTED]";
    } else if (val && typeof val === "object") {
      sanitized[key] = sanitizeMetadata(val);
    } else {
      sanitized[key] = val;
    }
  }
  return sanitized;
}

/**
 * Creates an immutable audit log record in the database.
 * Never throws an uncaught error that would interrupt business transactions.
 */
export function auditMutation(tx:Prisma.TransactionClient,request:FastifyRequest,module:string,action:string,entityType:string,entityId:string,metadata?:unknown) {
  const user=request.userSession!;
  return tx.auditLog.create({data:{businessId:user.businessId,userId:user.userId,actorName:user.name,actorRole:user.role,module,action,
    description:action.replaceAll("_"," "),entityType,entityId,metadata:metadata?sanitizeMetadata(JSON.parse(JSON.stringify(metadata))) as Prisma.InputJsonValue:undefined,
    ipAddress:request.ip,userAgent:request.headers["user-agent"]?.slice(0,500)}});
}

export async function recordActivity(
  params: RecordActivityParams,
  logger?: FastifyBaseLogger
): Promise<void> {
  try {
    const cleanMetadata = params.metadata ? (sanitizeMetadata(params.metadata) as Record<string, any>) : undefined;

    await prisma.auditLog.create({
      data: {
        businessId: params.businessId || undefined,
        userId: params.userId || undefined,
        actorName: params.actorName,
        actorRole: params.actorRole,
        action: params.action,
        module: params.module,
        description: params.description,
        entityType: params.entityType || undefined,
        entityId: params.entityId || undefined,
        metadata: cleanMetadata ?? undefined,
        ipAddress: params.ipAddress || undefined,
        userAgent: params.userAgent ? params.userAgent.substring(0, 500) : undefined,
      },
    });

    if (logger) {
      logger.info(
        {
          action: params.action,
          module: params.module,
          actorName: params.actorName,
          businessId: params.businessId,
        },
        `[AUDIT] ${params.description}`
      );
    }
  } catch (err) {
    if (logger) {
      logger.error(err, `Failed to record audit activity for action: ${params.action}`);
    } else {
      console.error(`Failed to record audit activity:`, err);
    }
  }
}

