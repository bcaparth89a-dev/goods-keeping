import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { sendSuccess,sendError } from "../utils/response.js";
import { requireBusinessUser } from "../middleware/auth.middleware.js";
import { ForbiddenError } from "../utils/errors.js";
import { formatToIST } from "../utils/date-format.js";
import { sanitizeMetadata } from "../services/activity.service.js";

const day=z.string().date();
const time=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const lookup=z.string().trim().max(160);
const filters=z.object({page:z.coerce.number().int().min(1).max(100000).default(1),
  limit:z.coerce.number().int().min(1).max(100).default(25),userId:z.string().uuid().optional(),
  role:z.enum(["OWNER","ACCOUNTING_PARTNER","PLATFORM_ADMIN"]).optional(),module:lookup.optional(),action:lookup.optional(),
  search:lookup.optional(),startDate:day.optional(),endDate:day.optional(),fromTime:time.optional(),toTime:time.optional()});
const istDay=(d:Date)=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(d);
const start=(d:string)=>new Date(d+"T00:00:00+05:30");
function ref(value:Prisma.JsonValue){
  const item=value as {serialNumber?:number;before?:{serialNumber?:number;number?:number};after?:{serialNumber?:number;number?:number}};
  return item?.serialNumber??item?.after?.serialNumber??item?.after?.number??item?.before?.serialNumber??item?.before?.number??null;
}
export async function activityRoutes(app:FastifyInstance){
  app.addHook("preHandler",requireBusinessUser);
  app.addHook("preHandler",async req=>{if(req.userSession?.role!=="OWNER")throw new ForbiddenError("Business owner access required.");});
  app.get("/business/activities",async(req,reply)=>{
    const parsed=filters.safeParse(req.query);
    if(!parsed.success)return sendError(reply,"Invalid activity filters.",400);
    const f=parsed.data,b=req.userSession!.businessId!;
    if((f.startDate&&f.endDate&&f.startDate>f.endDate)||(f.fromTime&&f.toTime&&f.fromTime>f.toTime))return sendError(reply,"Invalid date or time range.",400);
    const where=Prisma.sql`business_id=${b}
      ${f.userId?Prisma.sql`AND user_id=${f.userId}`:Prisma.empty}
      ${f.role?Prisma.sql`AND actor_role=${f.role}`:Prisma.empty}
      ${f.module?Prisma.sql`AND module=${f.module}`:Prisma.empty}
      ${f.action?Prisma.sql`AND action=${f.action}`:Prisma.empty}
      ${f.startDate?Prisma.sql`AND created_at>=${start(f.startDate)}`:Prisma.empty}
      ${f.endDate?Prisma.sql`AND created_at<${new Date(start(f.endDate).getTime()+86400000)}`:Prisma.empty}
      ${f.fromTime?Prisma.sql`AND DATE_FORMAT(DATE_ADD(created_at,INTERVAL 330 MINUTE),'%H:%i')>=${f.fromTime}`:Prisma.empty}
      ${f.toTime?Prisma.sql`AND DATE_FORMAT(DATE_ADD(created_at,INTERVAL 330 MINUTE),'%H:%i')<=${f.toTime}`:Prisma.empty}
      ${f.search?Prisma.sql`AND (actor_name LIKE ${"%"+f.search+"%"} OR description LIKE ${"%"+f.search+"%"} OR action LIKE ${"%"+f.search+"%"} OR entity_id=${f.search}
        OR COALESCE(JSON_UNQUOTE(JSON_EXTRACT(metadata,'$.serialNumber')),JSON_UNQUOTE(JSON_EXTRACT(metadata,'$.after.serialNumber')),JSON_UNQUOTE(JSON_EXTRACT(metadata,'$.after.number')))=${f.search.replace(/^([RPT]-|#)/i,"").replace(/^0+(?=\d)/,"")})`:Prisma.empty}`;
    const [ids,counts]=await prisma.$transaction([
      prisma.$queryRaw<{id:string}[]>`SELECT id FROM audit_logs WHERE ${where} ORDER BY created_at DESC,id DESC LIMIT ${f.limit} OFFSET ${(f.page-1)*f.limit}`,
      prisma.$queryRaw<{total:bigint}[]>`SELECT COUNT(*) total FROM audit_logs WHERE ${where}`,
    ]);
    const logs=await prisma.auditLog.findMany({where:{businessId:b,id:{in:ids.map(x=>x.id)}},orderBy:[{createdAt:"desc"},{id:"desc"}]});
    const items=logs.map(({metadata,userAgent:_,...log})=>({...log,reference:ref(metadata),...formatToIST(log.createdAt),timestampIST:formatToIST(log.createdAt).formattedIST}));
    const groupedByDate:Record<string,typeof items>={};
    for(const item of items)(groupedByDate[item.dateIST]??=[]).push(item);
    const total=Number(counts[0].total);
    return sendSuccess(reply,{items,groupedByDate,pagination:{page:f.page,limit:f.limit,total,totalPages:Math.ceil(total/f.limit)},viewer:{role:"OWNER",canViewAll:true}});
  });
  app.get("/business/activities/summary",async(req,reply)=>{
    const b=req.userSession!.businessId!;
    const today=start(istDay(new Date()));
    const [total,owner,partner,todayCount,dimensions]=await prisma.$transaction([
      prisma.auditLog.count({where:{businessId:b}}),prisma.auditLog.count({where:{businessId:b,actorRole:"OWNER"}}),
      prisma.auditLog.count({where:{businessId:b,actorRole:"ACCOUNTING_PARTNER"}}),prisma.auditLog.count({where:{businessId:b,createdAt:{gte:today}}}),
      prisma.auditLog.groupBy({by:["module","action"],where:{businessId:b},orderBy:[{module:"asc"},{action:"asc"}]}),
    ]);
    return sendSuccess(reply,{total,owner,partner,today:todayCount,modules:[...new Set(dimensions.map(x=>x.module))].sort(),actions:[...new Set(dimensions.map(x=>x.action))].sort()});
  });
  app.get<{Params:{id:string}}>("/business/activities/:id",async(req,reply)=>{
    const item=await prisma.auditLog.findFirst({where:{id:req.params.id,businessId:req.userSession!.businessId!}});
    return item?sendSuccess(reply,{...item,metadata:sanitizeMetadata(item.metadata),reference:ref(item.metadata)}):sendError(reply,"Activity record not found.",404);
  });
}
