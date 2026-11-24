import { businessPassword } from "../utils/business-password.js";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { Prisma } from "@prisma/client";
import argon2 from "argon2";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { assignedTabs,businessTabs,type BusinessTab } from "../config/business-tabs.js";
import { requireBusinessUser } from "../middleware/auth.middleware.js";
import { requireEditVerification } from "./edit-verification.routes.js";
import { sendError,sendSuccess } from "../utils/response.js";
import { ConflictError,ForbiddenError,NotFoundError,ValidationError } from "../utils/errors.js";
import { lockMasterBusiness } from "../services/master-lock.js";
import { resolveEffectivePermissions } from "../services/session.service.js";

const details={id:true,name:true,loginId:true,email:true,phone:true,createdAt:true,isActive:true} satisfies Prisma.UserSelect;
const sessionSelect={createdAt:true} as const;
const uuid=z.string().uuid();
const password=businessPassword;
const hash=(value:string)=>argon2.hash(value,{type:argon2.argon2id});
const revoked=()=>({isRevoked:true,revokedAt:new Date(),editVerifiedAt:null,editAttempts:0,editRetryAt:null});
const partner=(id:string,businessId:string)=>({id,businessId,isDeleted:false,userRoles:{some:{role:{name:"ACCOUNTING_PARTNER"}}}});
async function owner(request:FastifyRequest) {
  if(request.userSession?.role!=="OWNER")throw new ForbiddenError("Business owner access required.");
}
function safePhoto(value:string|null) {
  if(value===null)return true;
  const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!match)return false;
  const bytes=Buffer.from(match[2],"base64");
  if(bytes.length<12||bytes.length>256*1024||bytes.toString("base64")!==match[2])return false;
  if(match[1]==="png")return bytes.subarray(0,8).toString("hex")==="89504e470d0a1a0a";
  if(match[1]==="jpeg")return bytes.subarray(0,3).toString("hex")==="ffd8ff";
  return bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP";
}
const info=z.object({name:z.string().trim().min(2).max(255),email:z.union([z.string().trim().email().max(255),z.literal("")]),
  phone:z.string().trim().max(50).regex(/^[+\d\s()-]*$/),profilePhoto:z.string().max(350000).nullable().optional()});
const accountScope=(s:NonNullable<FastifyRequest["userSession"]>)=>({id:s.userId,businessId:s.businessId!,isDeleted:false,isActive:true});
function audit(request:FastifyRequest,action:string,target:string,metadata?:Prisma.InputJsonValue) {
  const s=request.userSession!;
  return {businessId:s.businessId,userId:s.userId,actorName:s.name,actorRole:s.role,module:action==="TAB_ACCESS_UPDATED"?"permissions":"users",
    action,description:action.replaceAll("_"," "),entityType:"user",entityId:target,metadata,ipAddress:request.ip,
    userAgent:request.headers["user-agent"]?.slice(0,500)};
}
export const tabUpdateSchema=z.object({tabs:z.array(z.string().refine(tab=>Object.hasOwn(businessTabs,tab))).max(Object.keys(businessTabs).length)});
export async function updatePartnerTabs(req:FastifyRequest,businessId:string,partnerId:string,tabs:string[]){
  const s=req.userSession!;
  const where={...partner(partnerId,businessId),business:{isDeleted:false}};
  const next=[...new Set(tabs)] as BusinessTab[];
  await prisma.$transaction(async tx=>{
    await lockMasterBusiness(tx,businessId);
    const target=await tx.user.findFirst({where,select:{id:true,name:true,partnerTabs:true}});
    if(!target)throw new NotFoundError("Partner");
    const before=assignedTabs(target.partnerTabs,await resolveEffectivePermissions(target.id,"ACCOUNTING_PARTNER",businessId,tx));
    if (before.length===next.length&&before.every(tab=>next.includes(tab))&&target.partnerTabs!==null)return;
    await tx.user.update({where,data:{partnerTabs:next}});
    // Enabling a tab permits its basic reads and entry creation, while granular edit/delete grants remain separate.
    for(const code of new Set(next.filter(tab=>!before.includes(tab)).flatMap(tab=>[...businessTabs[tab]]))){
      const permission=await tx.permission.findUnique({where:{code}});
      if(permission)await tx.userPermission.upsert({where:{userId_permissionId:{userId:target.id,permissionId:permission.id}},
        create:{userId:target.id,permissionId:permission.id,businessId,isGranted:true,grantedByUserId:s.userId},
        update:{isGranted:true,grantedByUserId:s.userId}});
    }
    const other=await tx.session.updateMany({where:{userId:target.id,isRevoked:false},data:revoked()});
    await tx.auditLog.create({data:{...audit(req,"TAB_ACCESS_UPDATED",target.id,{partnerName:target.name,before:{tabs:before},after:{tabs:next},revokedSessions:other.count}),businessId}});
  });
  return next;
}

export async function teamRoutes(app:FastifyInstance) {
  app.addHook("preHandler",requireBusinessUser);
  app.get("/business/profile",async(req,reply)=>{
    const s=req.userSession!;
    const user=await prisma.user.findFirstOrThrow({where:accountScope(s),select:{
      ...details,profilePhoto:true,sessions:{orderBy:{createdAt:"desc"},take:1,select:sessionSelect},
    }});
    const {sessions,...data}=user;
    return sendSuccess(reply,{...data,business:s.businessName,role:s.role,lastLogin:sessions[0]?.createdAt??null});
  });
  app.put("/business/profile",async(req,reply)=>{
    const f=info.safeParse(req.body);
    if(!f.success||(f.data.profilePhoto!==undefined&&!safePhoto(f.data.profilePhoto)))return sendError(reply,"Invalid profile fields or photo.",422);
    const s=req.userSession!;
    const {profilePhoto,...data}=f.data;
    try {
      return sendSuccess(reply,await prisma.$transaction(async tx=>{
        await lockMasterBusiness(tx,s.businessId!);
        const before=await tx.user.findFirstOrThrow({where:accountScope(s),select:details});
        if(data.email&&await tx.user.findFirst({where:{id:{not:s.userId},OR:[{email:data.email},{loginId:data.email}]}}))throw new ConflictError("Email is already in use.");
        const after=await tx.user.update({where:accountScope(s),data:{...data,email:data.email||null,phone:data.phone||null,profilePhoto},select:details});
        await tx.auditLog.create({data:audit(req,"PROFILE_UPDATED",s.userId,JSON.parse(JSON.stringify({before,after,photoChanged:profilePhoto!==undefined})))});
        return after;
      }));
    }catch(err){if(err instanceof Prisma.PrismaClientKnownRequestError&&err.code==="P2002")throw new ConflictError("Email is already in use.");throw err;}
  });
  app.post("/business/profile/password",async(req,reply)=>{
    const f=z.object({current:z.string().min(1).max(1024),password}).safeParse(req.body);
    if(!f.success)return sendError(reply,"Invalid password fields.",422);
    const s=req.userSession!;
    const user=await prisma.user.findFirstOrThrow({where:accountScope(s),select:{passwordHash:true}});
    if(!await argon2.verify(user.passwordHash,f.data.current)) {
      await prisma.auditLog.create({data:audit(req,"PASSWORD_CHANGE_REJECTED",s.userId)});
      return sendError(reply,"The current password is incorrect.",403,"BAD_CURRENT_PASSWORD");
    }
    if(f.data.current===f.data.password)throw new ValidationError("Choose a different password.");
    const passwordHash=await hash(f.data.password);
    await prisma.$transaction(async tx=>{
      const changed=await tx.user.updateMany({where:{...accountScope(s),passwordHash:user.passwordHash},data:{passwordHash}});
      if(!changed.count)throw new ConflictError("The password changed elsewhere. Sign in again.");
      const other=await tx.session.updateMany({where:{userId:s.userId,id:{not:s.sessionId},isRevoked:false},data:revoked()});
      await tx.session.update({where:{id:s.sessionId},data:{editVerifiedAt:null,editAttempts:0,editRetryAt:null}});
      await tx.passwordResetToken.updateMany({where:{userId:s.userId,isUsed:false},data:{isUsed:true}});
      await tx.auditLog.create({data:audit(req,"PASSWORD_CHANGED",s.userId,{revokedSessions:other.count})});
    });
    return sendSuccess(reply,{changed:true});
  });
  app.post<{Params:{id:string}}>("/business/partners/:id/reset-password",{preHandler:[owner,requireEditVerification]},async(req,reply)=>{
    const f=z.object({password}).safeParse(req.body);
    if(!uuid.safeParse(req.params.id).success||!f.success)return sendError(reply,"Invalid reset fields.",422);
    const s=req.userSession!;
    const where=partner(req.params.id,s.businessId!);
    const passwordHash=await hash(f.data.password);
    await prisma.$transaction(async tx=>{
      await lockMasterBusiness(tx,s.businessId!);
      const target=await tx.user.findFirst({where,select:{id:true,name:true,passwordHash:true}});
      if(!target)throw new NotFoundError("Partner");
      if(await argon2.verify(target.passwordHash,f.data.password))throw new ValidationError("Choose a different password.");
      if(!(await tx.user.updateMany({where:{...where,passwordHash:target.passwordHash},data:{passwordHash}})).count)throw new ConflictError("The password changed elsewhere.");
      await tx.passwordResetToken.updateMany({where:{userId:target.id,isUsed:false},data:{isUsed:true}});
      const other=await tx.session.updateMany({where:{userId:target.id,isRevoked:false},data:revoked()});
      await tx.auditLog.create({data:audit(req,"PARTNER_PASSWORD_RESET",target.id,{partnerName:target.name,revokedSessions:other.count})});
    });
    return sendSuccess(reply,{reset:true});
  });
  app.get("/business/tab-catalog",{preHandler:owner},async(_,reply)=>sendSuccess(reply,Object.keys(businessTabs)));
  app.put<{Params:{id:string}}>("/business/partners/:id/tabs",{preHandler:owner},async(req,reply)=>{
    const f=tabUpdateSchema.safeParse(req.body);
    if(!uuid.safeParse(req.params.id).success||!f.success)return sendError(reply,"Invalid tabs.",422);
    const next=await updatePartnerTabs(req,req.userSession!.businessId!,req.params.id,f.data.tabs);
    return sendSuccess(reply,{tabs:next});
  });
}
