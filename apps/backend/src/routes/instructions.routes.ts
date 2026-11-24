import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { requireBusinessUser } from "../middleware/auth.middleware.js";
import { sendError,sendSuccess } from "../utils/response.js";

// Change this when publishing a new edition that requires acknowledgement.
export const BUSINESS_INSTRUCTIONS_VERSION="2026-11-24.1";

export async function instructionsRoutes(app:FastifyInstance){
  app.addHook("preHandler",requireBusinessUser);
  app.get("/business/instructions",async(request,reply)=>{
    const {businessId,userId}=request.userSession!;
    const [match]=await prisma.$queryRaw<{acknowledgedAt:Date}[]>`
      SELECT acknowledged_at acknowledgedAt FROM business_instruction_acknowledgements
      WHERE business_id=${businessId!} AND user_id=${userId} AND version=${BUSINESS_INSTRUCTIONS_VERSION}`;
    return sendSuccess(reply,{version:BUSINESS_INSTRUCTIONS_VERSION,acknowledged:Boolean(match)});
  });
  app.post("/business/instructions/acknowledge",async(request,reply)=>{
    const parsed=z.object({version:z.string().max(40),read:z.literal(true)}).strict().safeParse(request.body);
    if(!parsed.success)return sendError(reply,"Confirm that you have read the instructions.",422);
    if(parsed.data.version!==BUSINESS_INSTRUCTIONS_VERSION)
      return sendError(reply,"The instructions have changed. Reopen the current instructions before continuing.",409,"INSTRUCTIONS_VERSION_CHANGED");
    const {businessId,userId}=request.userSession!;
    await prisma.$executeRaw`
      INSERT INTO business_instruction_acknowledgements (business_id,user_id,version)
      VALUES (${businessId!},${userId},${BUSINESS_INSTRUCTIONS_VERSION})
      ON DUPLICATE KEY UPDATE acknowledged_at=acknowledged_at`;
    return sendSuccess(reply,{version:BUSINESS_INSTRUCTIONS_VERSION,acknowledged:true});
  });
}
