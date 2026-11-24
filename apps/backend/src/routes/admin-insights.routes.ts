import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { businessTabs, assignedTabs } from "../config/business-tabs.js";
import { resolveEffectivePermissions } from "../services/session.service.js";
import { tabUpdateSchema, updatePartnerTabs } from "./team.routes.js";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { requirePlatformAdmin } from "../middleware/auth.middleware.js";
import { indiaDay } from "../services/finance.service.js";
import { generateSaleInvoicePdf } from "../services/sale-invoice-document.service.js";
import { workbook } from "../services/report-workbook.js";
import { syncMaintenanceMilestones } from "./maintenance.routes.js";
import { renderProfessionalReport } from "../services/professional-report-document.js";
import { sendError, sendSuccess } from "../utils/response.js";

const reportLabels = {
  registrations: "Business registrations", businessActivity: "Business activity",
  users: "User registrations", partners: "Accounting partners", system: "System activity",
  setup: "Business setup and migration", backup: "Backup and restore", permissions: "Permission changes",
} as const;
const reportKinds = z.enum(["registrations","businessActivity","users","partners","system","setup","backup","permissions"]);
const DAY = 86_400_000;
const filterFields = z.object({
  from: z.string().date(), to: z.string().date(),
  business: z.string().uuid().optional(), businessName:z.string().trim().max(120).optional(), q: z.string().trim().max(120).optional(),
  status: z.enum(["active","inactive"]).optional(),
  role: z.enum(["PLATFORM_ADMIN","OWNER","ACCOUNTING_PARTNER"]).optional(),
  sort: z.enum(["newest","oldest","name"]).default("newest"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  format: z.enum(["json","pdf","xlsx"]).default("json"),
});
const validPeriod = (f: {from:string;to:string}) => f.from <= f.to && f.to <= indiaDay() && Date.parse(f.to)-Date.parse(f.from) <= 1827*DAY;
const filters = filterFields.refine(validPeriod);
type Filter = z.infer<typeof filters>;
type Kind = keyof typeof reportLabels;
type Row = {id:string; createdAt:Date; subject:string; business:string|null; detail:string; status:string; businessId:string|null};
type Bucket = {period:string; count:bigint};
const activeBusiness = Prisma.sql`b.is_active = 1 AND b.status = 'ACTIVE'`;
const allowedAudit = Prisma.sql`LOWER(a.action) NOT REGEXP 'subscription|billing_plan|price_plan'`;
const windows = (f: Filter) => {
  const start = new Date(f.from+"T00:00:00+05:30");
  const end = new Date(Date.parse(f.to+"T00:00:00+05:30")+DAY);
  return { start, end };
};
const dateWhere = (column: Prisma.Sql, start: Date, end: Date) => Prisma.sql`${column} >= ${start} AND ${column} < ${end}`;
const optionalBusiness = (id: string|undefined, column: Prisma.Sql) => id ? Prisma.sql`AND ${column}=${id}` : Prisma.empty;

function reportSource(kind: Kind, f: Filter) {
  const {start,end}=windows(f);
  const search=f.q?.toLowerCase()??"";
  const businessName=f.businessName?.toLowerCase();
  const namedBusiness=businessName?Prisma.sql`AND (LOCATE(${businessName},LOWER(b.name)) OR LOCATE(${businessName},LOWER(b.code)))`:Prisma.empty;
  const auditKind=kind!=="registrations"&&kind!=="users"&&kind!=="partners";
  if(kind==="registrations"){
    return Prisma.sql`SELECT b.id,b.created_at AS createdAt,b.name AS subject,b.name AS business,b.code AS detail,
      IF(${activeBusiness},'Active',IF(b.status='SUSPENDED','Suspended','Inactive')) status,b.id AS businessId
      FROM businesses b WHERE b.is_deleted=0 AND ${dateWhere(Prisma.sql`b.created_at`,start,end)}
      ${optionalBusiness(f.business,Prisma.sql`b.id`)} ${namedBusiness}
      ${f.status==="active"?Prisma.sql`AND (${activeBusiness})`:f.status==="inactive"?Prisma.sql`AND NOT (${activeBusiness})`:Prisma.empty}
      ${search?Prisma.sql`AND (LOCATE(${search},LOWER(b.name)) OR LOCATE(${search},LOWER(b.code)))`:Prisma.empty}`;
  }
  if(!auditKind){
    const role=kind==="partners"?"ACCOUNTING_PARTNER":f.role;
    return Prisma.sql`SELECT u.id,u.created_at AS createdAt,u.name AS subject,b.name AS business,
      CONCAT(u.login_id,' · ',COALESCE((SELECT GROUP_CONCAT(r.name ORDER BY r.name SEPARATOR ', ')
        FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id),'')) detail,
      IF(u.is_active,'Active','Inactive') status,u.business_id AS businessId
      FROM users u LEFT JOIN businesses b ON b.id=u.business_id WHERE u.is_deleted=0
      AND ${dateWhere(Prisma.sql`u.created_at`,start,end)} ${optionalBusiness(f.business,Prisma.sql`u.business_id`)} ${namedBusiness}
      ${f.status?Prisma.sql`AND u.is_active=${f.status==="active"}`:Prisma.empty}
      ${role?Prisma.sql`AND EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.name=${role})`:Prisma.empty}
      ${search?Prisma.sql`AND (LOCATE(${search},LOWER(u.name)) OR LOCATE(${search},LOWER(u.login_id)) OR LOCATE(${search},LOWER(COALESCE(b.name,''))))`:Prisma.empty}`;
  }
  const condition = {
    businessActivity: Prisma.sql`a.business_id IS NOT NULL`, system: Prisma.sql`1=1`,
    setup: Prisma.sql`LOWER(a.module) IN ('business_setup','setup','migration') OR a.action LIKE 'BUSINESS_SETUP%'`,
    backup: Prisma.sql`a.module='backup'`,
    permissions: Prisma.sql`a.module='permissions' OR a.action LIKE '%PERMISSION%' OR a.action LIKE 'TAB_ACCESS%'`,
  }[kind];
  return Prisma.sql`SELECT a.id,a.created_at AS createdAt,a.actor_name AS subject,b.name AS business,
    a.description AS detail,a.action AS status,a.business_id AS businessId
    FROM audit_logs a LEFT JOIN businesses b ON b.id=a.business_id
    WHERE (${condition}) AND ${allowedAudit} AND ${dateWhere(Prisma.sql`a.created_at`,start,end)}
    ${optionalBusiness(f.business,Prisma.sql`a.business_id`)} ${namedBusiness}
    ${f.status==="active"?Prisma.sql`AND (${activeBusiness})`:f.status==="inactive"?Prisma.sql`AND b.id IS NOT NULL AND NOT (${activeBusiness})`:Prisma.empty}
    ${f.role?Prisma.sql`AND a.actor_role=${f.role}`:Prisma.empty}
    ${search?Prisma.sql`AND (LOCATE(${search},LOWER(a.actor_name)) OR LOCATE(${search},LOWER(a.action)) OR LOCATE(${search},LOWER(a.description)) OR LOCATE(${search},LOWER(COALESCE(b.name,''))))`:Prisma.empty}`;
}

export async function adminInsightsRoutes(app: FastifyInstance){
  app.addHook("preHandler",requirePlatformAdmin);
  app.get("/admin/setup-status",async(_req,reply)=>{
    const [row]=await prisma.$queryRaw<{complete:bigint;draft:bigint;notStarted:bigint}[]>`
      SELECT COUNT(CASE WHEN s.finalized_at IS NOT NULL THEN 1 END) complete,
        COUNT(CASE WHEN s.business_id IS NOT NULL AND s.finalized_at IS NULL THEN 1 END) draft,
        COUNT(CASE WHEN s.business_id IS NULL THEN 1 END) notStarted
      FROM businesses b LEFT JOIN business_setups s ON s.business_id=b.id WHERE b.is_deleted=0`;
    return sendSuccess(reply,{complete:Number(row.complete),draft:Number(row.draft),notStarted:Number(row.notStarted)});
  });
  app.get("/admin/notifications",async(_req,reply)=>{
    await syncMaintenanceMilestones();
    const rows=await prisma.$queryRaw<{id:string;category:string;createdAt:Date;subject:string;detail:string;business:string|null;businessId:string|null;action:string}[]>`
      SELECT a.id,a.created_at createdAt,a.actor_name subject,a.description detail,b.name business,a.business_id businessId,a.action,
      CASE WHEN a.action='BUSINESS_REGISTERED' THEN 'Business registrations' WHEN a.module='backup' THEN 'Backup and restore'
        WHEN a.module='maintenance' THEN 'Maintenance' WHEN a.module='permissions' OR a.action LIKE '%PERMISSION%' OR a.action LIKE 'TAB_ACCESS%' THEN 'Permissions'
        WHEN a.module='auth' OR a.action IN ('LOGIN_FAILED','ACCESS_DENIED','PASSWORD_CHANGE_REJECTED') THEN 'Security'
        ELSE 'System' END category
      FROM audit_logs a LEFT JOIN businesses b ON b.id=a.business_id
      WHERE ${allowedAudit} AND (a.action='BUSINESS_REGISTERED' OR a.module IN ('backup','permissions','system','setup','maintenance')
        OR a.action LIKE '%PERMISSION%' OR a.action LIKE 'TAB_ACCESS%'
        OR a.action IN ('ACCESS_DENIED','LOGIN_FAILED','PASSWORD_CHANGE_REJECTED','BUSINESS_ACTIVATED','BUSINESS_DEACTIVATED'))
      ORDER BY a.created_at DESC,a.id DESC LIMIT 100`;
    return sendSuccess(reply,rows);
  });
  const partnerParams=z.object({businessId:z.string().uuid(),partnerId:z.string().uuid()});
  app.get("/admin/businesses/:businessId/partners/:partnerId/tabs",async(req,reply)=>{
    const parsed=partnerParams.safeParse(req.params);
    if(!parsed.success)return sendError(reply,"Invalid business or partner.",422);
    const {businessId,partnerId}=parsed.data;
    const target=await prisma.user.findFirst({where:{id:partnerId,businessId,isDeleted:false,
      business:{isDeleted:false},userRoles:{some:{role:{name:"ACCOUNTING_PARTNER"}}}},
      select:{id:true,name:true,partnerTabs:true}});
    if(!target)return sendError(reply,"Accounting partner not found.",404);
    const permissions=await resolveEffectivePermissions(partnerId,"ACCOUNTING_PARTNER",businessId);
    return sendSuccess(reply,{name:target.name,tabs:assignedTabs(target.partnerTabs,permissions),catalog:Object.keys(businessTabs)});
  });
  app.put("/admin/businesses/:businessId/partners/:partnerId/tabs",async(req,reply)=>{
    const parsed=partnerParams.safeParse(req.params),body=tabUpdateSchema.safeParse(req.body);
    if(!parsed.success||!body.success)return sendError(reply,"Check the business, partner and selected tabs.",422);
    const {businessId,partnerId}=parsed.data;
    return sendSuccess(reply,{tabs:await updatePartnerTabs(req,businessId,partnerId,body.data.tabs)});
  });
  app.get("/admin/insights",async(req,reply)=>{
    const result=filterFields.extend({grain:z.enum(["day","week","month","year"]).default("month")}).refine(validPeriod).safeParse(req.query);
    if(!result.success)return sendError(reply,"Select a valid reporting period.",422);
    const f=result.data,{start,end}=windows(f);
    const date=Prisma.sql`DATE(DATE_ADD(created_at,INTERVAL 330 MINUTE))`;
    const bucket={day:Prisma.sql`DATE_FORMAT(${date},'%Y-%m-%d')`,week:Prisma.sql`DATE_FORMAT(DATE_SUB(${date},INTERVAL WEEKDAY(${date}) DAY),'%Y-%m-%d')`,month:Prisma.sql`DATE_FORMAT(${date},'%Y-%m')`,year:Prisma.sql`DATE_FORMAT(${date},'%Y')`}[f.grain];
    const series=(table:Prisma.Sql,where:Prisma.Sql)=>prisma.$queryRaw<Bucket[]>`
      SELECT ${bucket} period,COUNT(*) count FROM ${table}
      WHERE ${dateWhere(Prisma.sql`created_at`,start,end)} AND ${where}
      GROUP BY 1 ORDER BY 1`;
    const interval={gte:start,lt:end};
    const prior={gte:new Date(2*start.getTime()-end.getTime()),lt:start};
    const day30=new Date(Date.now()-30*DAY);
    const [businessSeries,userSeries,activitySeries,activeUsers,newBusinesses,previousBusinesses,newUsers,previousUsers,mostActive,noRecentActivity,systemAlerts]=await Promise.all([
      series(Prisma.sql`businesses`,Prisma.sql`is_deleted=0`),series(Prisma.sql`users`,Prisma.sql`is_deleted=0`),
      series(Prisma.sql`audit_logs a`,allowedAudit),prisma.user.count({where:{isDeleted:false,isActive:true}}),
      prisma.business.count({where:{isDeleted:false,createdAt:interval}}),prisma.business.count({where:{isDeleted:false,createdAt:prior}}),
      prisma.user.count({where:{isDeleted:false,createdAt:interval}}),prisma.user.count({where:{isDeleted:false,createdAt:prior}}),
      prisma.$queryRaw<{id:string;name:string;count:bigint}[]>`SELECT b.id,b.name,COUNT(*) count FROM audit_logs a JOIN businesses b ON b.id=a.business_id
        WHERE b.is_deleted=0 AND ${allowedAudit} AND ${dateWhere(Prisma.sql`a.created_at`,start,end)} GROUP BY b.id,b.name ORDER BY count DESC,b.id LIMIT 8`,
      prisma.$queryRaw<{count:bigint}[]>`SELECT COUNT(*) count FROM businesses b WHERE b.is_deleted=0 AND b.created_at < ${day30}
        AND NOT EXISTS(SELECT 1 FROM audit_logs a WHERE a.business_id=b.id AND a.created_at >= ${day30} AND ${allowedAudit})`,
      prisma.auditLog.count({where:{createdAt:interval,action:{in:["ACCESS_DENIED","PASSWORD_CHANGE_REJECTED","LOGIN_FAILED","BUSINESS_BACKUP_FAILED"]}}}),
    ]);
    const values=(rows:Bucket[])=>rows.map(row=>({period:row.period,count:Number(row.count)}));
    return sendSuccess(reply,{businessSeries:values(businessSeries),userSeries:values(userSeries),activitySeries:values(activitySeries),
      activeUsers,newBusinesses,previousBusinesses,newUsers,previousUsers,mostActive:mostActive.map(row=>({...row,count:Number(row.count)})),
      noRecentActivity:Number(noRecentActivity[0]?.count??0),systemAlerts,updatedAt:new Date()});
  });

  app.get("/admin/report/:kind",async(req,reply)=>{
    const kind=reportKinds.safeParse((req.params as {kind:string}).kind);
    const parsed=filters.safeParse(req.query);
    if(!kind.success||!parsed.success)return sendError(reply,"Check the report and date filters.",422);
    const f=parsed.data,source=reportSource(kind.data,f);
    const pageSize=25,exportLimit=2000,limit=f.format==="json"?pageSize:exportLimit+1;
    const order={newest:Prisma.sql`createdAt DESC,id DESC`,oldest:Prisma.sql`createdAt ASC,id ASC`,name:Prisma.sql`subject ASC,id ASC`}[f.sort];
    const rowsQuery=prisma.$queryRaw<Row[]>`SELECT * FROM (${source}) report ORDER BY ${order}
      LIMIT ${limit} OFFSET ${f.format==="json"?(f.page-1)*pageSize:0}`;
    if(f.format==="json"){
      const [rows,counts]=await prisma.$transaction([rowsQuery,prisma.$queryRaw<{count:bigint}[]>`SELECT COUNT(*) count FROM (${source}) report`]);
      return sendSuccess(reply,{rows,total:Number(counts[0]?.count??0),pageSize});
    }
    const rows=await rowsQuery;
    if(rows.length>exportLimit)return sendError(reply,"This export includes more than 2,000 records. Narrow the date range or filters.",422);
    const time=new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"});
    const headers=["Date and time (IST)","Name / actor","Business","Details","Status / action"];
    const cells=rows.map(row=>[time.format(row.createdAt),row.subject,row.business??"Platform",row.detail,row.status]);
    const name="goods-keeping-"+kind.data;
    if(f.format==="xlsx"){
      return reply.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        .header("Content-Disposition",'attachment; filename="'+name+'.xlsx"').send(await workbook(headers,cells));
    }
    const title=reportLabels[kind.data];
    const html=renderProfessionalReport({title,basis:"Goods Keeping platform records",status:"verified-records",tables:[{title,headers,rows:cells.map(cells=>({cells}))}],notes:[]},
      {business:{name:"Goods Keeping",code:"Platform administration",address:null,phone:null,email:null},reference:name,from:f.from,to:f.to,financialYear:"",currency:null,scopeLabel:"Report source",generatedAt:new Date().toISOString(),generatedBy:req.userSession!.name,filters:[]},true);
    try {
      const pdf=await generateSaleInvoicePdf(html);
      return reply.type("application/pdf").header("Content-Disposition",'attachment; filename="'+name+'.pdf"').send(pdf);
    } catch(error) {
      req.log.warn({name:error instanceof Error?error.name:undefined},"Admin report PDF rendering failed");
      return sendError(reply,"The PDF renderer is temporarily unavailable. Try again or download Excel.",503,"PDF_UNAVAILABLE");
    }
  });
}
