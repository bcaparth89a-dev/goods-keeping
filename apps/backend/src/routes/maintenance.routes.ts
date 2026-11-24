import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { FastifyInstance,FastifyRequest } from "fastify";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { requireBusinessUser,requirePlatformAdmin } from "../middleware/auth.middleware.js";
import { indiaDay } from "../services/finance.service.js";
import { lockMasterBusiness } from "../services/master-lock.js";
import { renderProfessionalReport } from "../services/professional-report-document.js";
import { generateSaleInvoicePdf } from "../services/sale-invoice-document.service.js";
import { workbook } from "../services/report-workbook.js";
import { sendSuccess,sendError } from "../utils/response.js";

const uuid=z.string().uuid();
const date=z.string().date();
const money=z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/);
const cycleStep=360;
const platform="platform";
const businessFilter=z.object({q:z.string().trim().max(120).default(""),status:z.enum(["active","inactive","all"]).default("all"),
  role:z.enum(["OWNER","ACCOUNTING_PARTNER","other","all"]).default("all"),account:z.enum(["active","inactive","all"]).default("all"),
  page:z.coerce.number().int().min(1).max(10000).default(1)});
const listFilter=z.object({q:z.string().trim().max(120).default(""),business:uuid.optional(),
  cycle:z.coerce.number().int().min(1).optional(),year:z.coerce.number().int().min(1900).max(2200).optional(),payment:z.enum(["paid","pending","due","overdue"]).optional(),
  service:z.enum(["provided","pending"]).optional(),dueFrom:date.optional(),dueTo:date.optional(),paidFrom:date.optional(),paidTo:date.optional(),
  sort:z.enum(["due","latest","business"]).default("due"),page:z.coerce.number().int().min(1).max(10000).default(1),
  format:z.enum(["json","xlsx","pdf"]).default("json")});
const edit=z.object({amount:money.optional(),dueDate:date,provided:z.boolean(),paid:z.boolean(),paymentDate:date.nullish(),
  paymentMethod:z.string().trim().max(60).nullish(),paymentReference:z.string().trim().max(120).nullish(),
  notes:z.string().trim().max(2000),revision:z.string().datetime()}).refine(v=>!v.paid||
    Boolean(v.paymentDate&&v.paymentDate<=indiaDay()&&v.paymentMethod&&v.paymentReference));
type Tx=Prisma.TransactionClient;
type Cycle={id:string;businessId:string;businessName:string;code:string;cycle:number;businessCreatedAt:Date;dueDate:string;
  amount:string|null;currency:string;provided:number;paid:number;paymentDate:string|null;paymentMethod:string|null;paymentReference:string|null;notes:string;updatedAt:Date;owner:string|null};
const localCreation=Prisma.sql`DATE(DATE_ADD(b.created_at, INTERVAL 330 MINUTE))`;
const selection=Prisma.sql`SELECT m.id,m.business_id businessId,b.name businessName,b.code,m.cycle,m.business_created_at businessCreatedAt,
  DATE_FORMAT(m.due_date,'%Y-%m-%d') dueDate,CAST(m.amount AS CHAR) amount,m.currency,CAST(m.provided AS DOUBLE) provided,CAST(m.paid AS DOUBLE) paid,
  DATE_FORMAT(m.payment_date,'%Y-%m-%d') paymentDate,m.payment_method paymentMethod,m.payment_reference paymentReference,m.notes,m.updated_at updatedAt,
  (SELECT u.name FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
      WHERE u.business_id=b.id AND u.is_deleted=0 AND r.name='OWNER' ORDER BY u.is_active DESC,u.created_at,u.id LIMIT 1) owner
  FROM business_maintenance m JOIN businesses b ON b.id=m.business_id`;
const textMatch=(term:string,col:Prisma.Sql)=>Prisma.sql`LOCATE(${term},LOWER(${col}))>0`;
const activeBusiness=Prisma.sql`b.is_active=1 AND b.status='ACTIVE'`;

export async function initialMaintenanceCycles(tx:Tx,business?: string){
  await tx.$executeRaw`INSERT INTO business_maintenance (id,business_id,cycle,business_created_at,due_date,amount)
    SELECT UUID(),b.id,1,b.created_at,DATE_ADD(${localCreation},INTERVAL ${cycleStep} DAY),COALESCE(o.amount,d.amount)
    FROM businesses b LEFT JOIN maintenance_rates o ON o.scope_id=b.id LEFT JOIN maintenance_rates d ON d.scope_id=${platform}
    WHERE b.is_deleted=0 ${business?Prisma.sql`AND b.id=${business}`:Prisma.empty}
    AND NOT EXISTS(SELECT 1 FROM business_maintenance c WHERE c.business_id=b.id AND c.cycle=1)
    ON DUPLICATE KEY UPDATE business_maintenance.id=business_maintenance.id`;
}
async function getCycle(tx:Tx,id:string){
  const [row]=await tx.$queryRaw<Cycle[]>`${selection} WHERE m.id=${id} AND b.is_deleted=0`;return row;
}
async function audit(tx:Tx,req:FastifyRequest,businessId:string|null,id:string,action:string,meta:unknown){
  const user=req.userSession!;
  await tx.auditLog.create({data:{businessId,userId:user.userId,actorName:user.name,actorRole:user.role,module:"maintenance",
    entityType:"maintenance",entityId:id,action,description:action.replaceAll("_"," "),
    metadata:JSON.parse(JSON.stringify(meta)) as Prisma.InputJsonValue}});
}
function userRoleClause(role:string){
  if(role==="all")return Prisma.empty;
  const special=Prisma.sql`EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.name IN ('OWNER','ACCOUNTING_PARTNER'))`;
  return role==="other"?Prisma.sql`AND NOT ${special}`:Prisma.sql`AND EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.name=${role})`;
}
const details=(cycle:Cycle)=>({id:cycle.id,cycle:cycle.cycle,businessName:cycle.businessName,dueDate:cycle.dueDate,amount:cycle.amount,
  currency:cycle.currency,provided:cycle.provided===1,paid:cycle.paid===1,paymentDate:cycle.paymentDate});
export function reminderDay(due:string,today:string){
  const index=(Date.parse(today)-Date.parse(due))/86400000+1;
  return index>=1&&index<=5?index:0;
}
async function logDueMilestones(tx:Tx,today:string,business?:string){
  await tx.$executeRaw`INSERT INTO audit_logs(id,business_id,actor_name,actor_role,module,action,description,entity_type,entity_id,metadata)
    SELECT MD5(CONCAT(m.id,e.action)),m.business_id,'Goods Keeping','SYSTEM','maintenance',e.action,e.description,'maintenance',m.id,
      JSON_OBJECT('cycle',m.cycle,'dueDate',DATE_FORMAT(m.due_date,'%Y-%m-%d'))
    FROM business_maintenance m JOIN businesses b ON b.id=m.business_id
    CROSS JOIN (SELECT 'MAINTENANCE_DUE' action,'Annual maintenance became due' description
      UNION ALL SELECT 'MAINTENANCE_OVERDUE','Annual maintenance payment is overdue') e
    WHERE b.is_deleted=0 AND m.paid=0 AND m.due_date<=${today} AND (e.action='MAINTENANCE_DUE' OR m.due_date<${today})
      ${business?Prisma.sql`AND m.business_id=${business}`:Prisma.empty}
      AND NOT EXISTS (SELECT 1 FROM audit_logs a WHERE a.id=MD5(CONCAT(m.id,e.action)))
    ON DUPLICATE KEY UPDATE audit_logs.id=audit_logs.id`;
}

export async function syncMaintenanceMilestones(){
  await initialMaintenanceCycles(prisma);
  await logDueMilestones(prisma,indiaDay());
}

export async function maintenanceAdminRoutes(app:FastifyInstance){
  app.addHook("preHandler",requirePlatformAdmin);
  app.get("/admin/hierarchy",async(req,reply)=>{
    const f=businessFilter.safeParse(req.query);
    if(!f.success)return sendError(reply,"Check the hierarchy filters.",422);
    const {q,status,role,account,page}=f.data;
    const search=q.toLowerCase(),size=20;
    const match=Prisma.sql`(${textMatch(search,Prisma.sql`u.name`)} OR ${textMatch(search,Prisma.sql`u.login_id`)} OR ${textMatch(search,Prisma.sql`COALESCE(u.email,'')`)})`;
    const matchBusiness=Prisma.sql`(${textMatch(search,Prisma.sql`b.name`)} OR ${textMatch(search,Prisma.sql`b.code`)} OR b.id=${search})`;
    const userStatus=account==="all"?Prisma.empty:Prisma.sql`AND u.is_active=${account==="active"}`;
    const member=Prisma.sql`u.is_deleted=0 ${userRoleClause(role)} ${userStatus}`;
    const directory=Prisma.sql`FROM businesses b WHERE b.is_deleted=0
      ${status==="all"?Prisma.empty:status==="active"?Prisma.sql`AND (${activeBusiness})`:Prisma.sql`AND NOT (${activeBusiness})`}
      ${!search&&role==="all"&&account==="all"?Prisma.empty:Prisma.sql`AND (
        ${role==="all"&&account==="all"&&search?Prisma.sql`${matchBusiness} OR`:Prisma.empty}
        EXISTS(SELECT 1 FROM users u WHERE u.business_id=b.id AND ${member}
          ${search?Prisma.sql`AND (${matchBusiness} OR ${match})`:Prisma.empty}))`}`;
    const [businesses,total]=await Promise.all([
      prisma.$queryRaw<{id:string;name:string;code:string;createdAt:Date;status:string;whole:number}[]>`SELECT b.id,b.name,b.code,b.created_at createdAt,
        IF(${activeBusiness},'Active','Inactive') status,IF(${matchBusiness},1,0) whole ${directory}
        ORDER BY b.name,b.id LIMIT ${size} OFFSET ${(page-1)*size}`,
      prisma.$queryRaw<{count:bigint}[]>`SELECT COUNT(*) count ${directory}`,
    ]);
    const ids=businesses.map(b=>b.id);
    const users=ids.length?await prisma.user.findMany({where:{businessId:{in:ids},isDeleted:false},orderBy:[{name:"asc"},{id:"asc"}],
      select:{id:true,businessId:true,name:true,loginId:true,email:true,phone:true,isActive:true,userRoles:{select:{role:{select:{name:true}}}},
        sessions:{select:{createdAt:true},take:1,orderBy:{createdAt:"desc"}}}}):[];
    return sendSuccess(reply,{total:Number(total[0]?.count??0),page,size,businesses:businesses.map(({whole,...b})=>({...b,
      users:users.filter(u=>u.businessId===b.id).flatMap(({userRoles,sessions,...u})=>{
        const roles=userRoles.map(r=>r.role.name),category=roles.includes("OWNER")?"OWNER":roles.includes("ACCOUNTING_PARTNER")?"ACCOUNTING_PARTNER":"other";
        if(role!=="all"&&(role==="other"?category!=="other":!roles.includes(role)))return [];
        if(account!=="all"&&u.isActive!==(account==="active"))return [];
        if(search&&!Number(whole)&&![u.name,u.loginId,u.email??""].some(s=>s.toLowerCase().includes(search)))return [];
        return [{...u,roles,category,lastLogin:sessions[0]?.createdAt??null}];
      })}))});
  });
  app.get("/admin/maintenance/rate",async(req,reply)=>{
    const business=uuid.optional().safeParse((req.query as {business?:string}).business);
    if(!business.success)return sendError(reply,"Invalid business identifier.",422);
    const [rate]=await prisma.$queryRaw<{amount:string}[]>`SELECT CAST(amount AS CHAR) amount FROM maintenance_rates WHERE scope_id=${business.data??platform}`;
    return sendSuccess(reply,{amount:rate?.amount??null});
  });
  app.put("/admin/maintenance/rate",async(req,reply)=>{
    const parsed=z.object({business:uuid.optional(),amount:money.nullable()}).safeParse(req.body);
    if(!parsed.success||(!parsed.data.business&&parsed.data.amount===null))return sendError(reply,"Enter a valid maintenance amount.",422);
    const {business,amount}=parsed.data,scope=business??platform;
    if(business&&!await prisma.business.count({where:{id:business,isDeleted:false}}))return sendError(reply,"Business not found.",404);
    await prisma.$transaction(async tx=>{
      const [previous]=await tx.$queryRaw<{amount:string}[]>`SELECT CAST(amount AS CHAR) amount FROM maintenance_rates WHERE scope_id=${scope} FOR UPDATE`;
      if(amount===null)await tx.$executeRaw`DELETE FROM maintenance_rates WHERE scope_id=${scope}`;
      else await tx.$executeRaw`INSERT INTO maintenance_rates(scope_id,amount) VALUES (${scope},${amount}) ON DUPLICATE KEY UPDATE amount=${amount}`;
      await tx.$executeRaw`UPDATE business_maintenance c LEFT JOIN maintenance_rates o ON o.scope_id=c.business_id
        LEFT JOIN maintenance_rates d ON d.scope_id=${platform} SET c.amount=COALESCE(o.amount,d.amount),c.updated_at=CURRENT_TIMESTAMP(3)
        WHERE c.amount IS NULL AND NOT c.paid AND NOT c.provided ${business?Prisma.sql`AND c.business_id=${business}`:Prisma.empty}`;
      await audit(tx,req,business??null,business??scope,"MAINTENANCE_RATE_UPDATED",{before:previous?.amount??null,after:amount});
    });
    return sendSuccess(reply,{amount});
  });
  app.get("/admin/maintenance",async(req,reply)=>{
    const f=listFilter.safeParse(req.query);
    if(!f.success)return sendError(reply,"Check the maintenance filters.",422);
    const filter=f.data,today=indiaDay();
    await initialMaintenanceCycles(prisma,filter.business);
    if(filter.format==="json")await logDueMilestones(prisma,today,filter.business);
    const search=filter.q.toLowerCase();
    const payment={paid:Prisma.sql`AND m.paid=1`,pending:Prisma.sql`AND m.paid=0`,
      due:Prisma.sql`AND m.paid=0 AND m.due_date=${today}`,overdue:Prisma.sql`AND m.paid=0 AND m.due_date<${today}`};
    const where=Prisma.sql`WHERE b.is_deleted=0
      ${filter.business?Prisma.sql`AND b.id=${filter.business}`:Prisma.empty}
      ${search?Prisma.sql`AND (${textMatch(search,Prisma.sql`b.name`)} OR ${textMatch(search,Prisma.sql`b.code`)} OR b.id=${search})`:Prisma.empty}
      ${filter.cycle?Prisma.sql`AND m.cycle=${filter.cycle}`:Prisma.empty}
      ${filter.year?Prisma.sql`AND YEAR(m.due_date)=${filter.year}`:Prisma.empty}
      ${filter.payment?payment[filter.payment]:Prisma.empty}
      ${filter.service?Prisma.sql`AND m.provided=${filter.service==="provided"}`:Prisma.empty}
      ${filter.dueFrom?Prisma.sql`AND m.due_date>=${filter.dueFrom}`:Prisma.empty}
      ${filter.dueTo?Prisma.sql`AND m.due_date<=${filter.dueTo}`:Prisma.empty}
      ${filter.paidFrom?Prisma.sql`AND m.payment_date>=${filter.paidFrom}`:Prisma.empty}
      ${filter.paidTo?Prisma.sql`AND m.payment_date<=${filter.paidTo}`:Prisma.empty}`;
    const order={due:Prisma.sql`m.due_date ASC,m.id`,latest:Prisma.sql`m.due_date DESC,m.id`,business:Prisma.sql`b.name,b.id,m.cycle`}[filter.sort];
    const size=25,limit=filter.format==="json"?size:2001,offset=filter.format==="json"?(filter.page-1)*size:0;
    const rows=await prisma.$queryRaw<Cycle[]>`${selection} ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`;
    const [summary]=await prisma.$queryRaw<Array<Record<string,string|bigint>>>`SELECT COUNT(*) total,COUNT(DISTINCT m.business_id) businesses,
      COUNT(CASE WHEN m.provided=1 THEN 1 END) completed,COUNT(CASE WHEN m.provided=0 THEN 1 END) pending,
      COUNT(CASE WHEN m.paid=0 AND m.due_date=${today} THEN 1 END) due,
      COUNT(CASE WHEN m.paid=0 AND m.due_date<${today} THEN 1 END) overdue,
      CAST(COALESCE(SUM(CASE WHEN m.paid=0 AND m.due_date<=${today} THEN m.amount ELSE 0 END),0) AS CHAR) amountDue,
      CAST(COALESCE(SUM(CASE WHEN m.paid=1 THEN m.amount ELSE 0 END),0) AS CHAR) received
      FROM business_maintenance m JOIN businesses b ON b.id=m.business_id ${where}`;
    if(filter.format!=="json"){
      if(rows.length>2000)return sendError(reply,"Narrow the filters to export up to 2,000 records.",422);
      const title="Annual maintenance",headers=["Business","Code","Owner","Cycle","Due date (IST)","Amount (INR)","Service","Payment","Payment date"];
      const cells=rows.map(row=>[row.businessName,row.code,row.owner??"—",String(row.cycle),row.dueDate,row.amount??"Not configured",
        row.provided?"Completed":"Pending",row.paid?"Paid":row.dueDate<today?"Overdue":row.dueDate===today?"Due":"Pending",row.paymentDate??"—"]);
      const totals=[
        ["Service completed",String(summary.completed)],["Service pending",String(summary.pending)],["Due today",String(summary.due)],
        ["Overdue payments",String(summary.overdue)],["Amount due (INR)",String(summary.amountDue)],["Amount received (INR)",String(summary.received)],
      ];
      if(filter.format==="xlsx")return reply.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        .header("Content-Disposition",'attachment; filename="annual-maintenance.xlsx"').send(await workbook(headers,[...cells,[],["Collection summary"],...totals]));
      const dueDates=rows.map(row=>row.dueDate).sort();
      const html=renderProfessionalReport({title,basis:"Goods Keeping maintenance records",status:"verified-records",
        tables:[{title,headers,rows:cells.map(cells=>({cells}))}],
        notes:[totals.slice(0,4).map(([label,value])=>label+" "+value).join(" · "),totals.slice(4).map(([label,value])=>label+" "+value).join(" · ")]},
        {business:{name:"Goods Keeping",code:"Platform administration",address:null,phone:null,email:null},reference:"annual-maintenance",
          from:filter.dueFrom??dueDates[0]??today,to:filter.dueTo??dueDates.at(-1)??today,scopeLabel:"Report source",
          financialYear:"",generatedAt:new Date().toISOString(),generatedBy:req.userSession!.name,filters:[]},true);
      try {
        const pdf=await generateSaleInvoicePdf(html);
        return reply.type("application/pdf").header("Content-Disposition",'attachment; filename="annual-maintenance.pdf"').send(pdf);
      } catch {return sendError(reply,"PDF rendering is temporarily unavailable. Try again or export Excel.",503);}
    }
    return sendSuccess(reply,{rows,size,today,summary:Object.fromEntries(Object.entries(summary).map(([key,value])=>[key,typeof value==="bigint"?Number(value):value]))});
  });
  app.put<{Params:{id:string}}>("/admin/maintenance/:id",async(req,reply)=>{
    const id=uuid.safeParse(req.params.id),parsed=edit.safeParse(req.body);
    if(!id.success||!parsed.success)return sendError(reply,"Enter valid dates and payment details. A confirmed payment needs a date, method, and reference.",422);
    const next=parsed.data,initial=await getCycle(prisma,id.data);
    if(!initial)return sendError(reply,"Maintenance record not found.",404);
    const result=await prisma.$transaction(async tx=>{
      await lockMasterBusiness(tx,initial.businessId);
      const before=await getCycle(tx,initial.id);
      if(!before||before.updatedAt.toISOString()!==next.revision)return {error:"This record changed. Reload it before saving.",status:409};
      const createdDate=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(before.businessCreatedAt);
      if(next.paid&&next.paymentDate!<createdDate)return {error:"The payment date must be on or after business registration.",status:422};
      if(next.dueDate<createdDate)
        return {error:"The due date must be on or after business registration.",status:422};
      if(next.paid&&next.amount===undefined&&before.amount===null)return {error:"Set the maintenance amount before confirming payment.",status:422};
      if(before.paid&&next.paid&&next.amount!==undefined&&!new Prisma.Decimal(next.amount).equals(before.amount!))
        return {error:"Clear payment confirmation before correcting the amount on a paid cycle.",status:422};
      await tx.$executeRaw`UPDATE business_maintenance SET amount=COALESCE(${next.amount??null},amount),due_date=${next.dueDate},
        completed_at=CASE WHEN ${next.provided} AND provided=0 THEN CURRENT_TIMESTAMP(3) WHEN NOT ${next.provided} THEN NULL ELSE completed_at END,
        completed_by=CASE WHEN ${next.provided} AND provided=0 THEN ${req.userSession!.userId} WHEN NOT ${next.provided} THEN NULL ELSE completed_by END,
        provided=${next.provided},paid=${next.paid},payment_date=${next.paid?next.paymentDate:null},
        payment_method=${next.paid?next.paymentMethod:null},payment_reference=${next.paid?next.paymentReference:null},
        notes=${next.notes},updated_at=GREATEST(CURRENT_TIMESTAMP(3),TIMESTAMPADD(MICROSECOND,1000,updated_at)) WHERE id=${id.data}`;
      const after=(await getCycle(tx,id.data))!;
      await audit(tx,req,before.businessId,id.data,"MAINTENANCE_UPDATED",{before,after});
      if(next.paid&&!before.paid)await audit(tx,req,before.businessId,id.data,"MAINTENANCE_PAYMENT_RECEIVED",{cycle:before.cycle,amount:after.amount,date:next.paymentDate});
      if(next.provided&&!before.provided)await audit(tx,req,before.businessId,id.data,"MAINTENANCE_COMPLETED",{cycle:before.cycle});
      if(next.provided&&next.paid){
        await tx.$executeRaw`INSERT INTO business_maintenance(id,business_id,cycle,business_created_at,due_date,amount)
          SELECT ${randomUUID()},b.id,${before.cycle+1},${before.businessCreatedAt},DATE_ADD(
          DATE(DATE_ADD(${before.businessCreatedAt},INTERVAL 330 MINUTE)),INTERVAL ${cycleStep*(before.cycle+1)} DAY),COALESCE(o.amount,d.amount)
          FROM businesses b LEFT JOIN maintenance_rates o ON o.scope_id=b.id LEFT JOIN maintenance_rates d ON d.scope_id=${platform}
          WHERE b.id=${before.businessId} ON DUPLICATE KEY UPDATE business_maintenance.id=business_maintenance.id`;
      }
      return {after};
    });
    return result.after?sendSuccess(reply,result.after):sendError(reply,result.error,result.status);
  });
  app.get<{Params:{id:string}}>("/admin/maintenance/:id/history",async(req,reply)=>{
    const id=uuid.safeParse(req.params.id);
    if(!id.success)return sendError(reply,"Invalid maintenance record.",422);
    const cycle=await getCycle(prisma,id.data);
    if(!cycle)return sendError(reply,"Maintenance record not found.",404);
    const [audit,reminders]=await Promise.all([
      prisma.auditLog.findMany({where:{businessId:cycle.businessId,entityId:cycle.id,module:"maintenance"},orderBy:{createdAt:"desc"},
        select:{id:true,action:true,actorName:true,createdAt:true,metadata:true}}),
      prisma.$queryRaw`SELECT r.user_id userId,u.name,r.user_role role,DATE_FORMAT(r.reminder_date,'%Y-%m-%d') date,
        r.day_number dayNumber,r.acknowledged_at acknowledgedAt FROM maintenance_reminders r JOIN users u ON u.id=r.user_id
        WHERE r.maintenance_id=${cycle.id} ORDER BY r.reminder_date DESC,r.user_id`,
    ]);
    return sendSuccess(reply,{cycle,audit,reminders});
  });
}

export async function maintenanceBusinessRoutes(app:FastifyInstance){
  app.addHook("preHandler",requireBusinessUser);
  app.get("/business/maintenance",async(req,reply)=>{
    const business=req.userSession!.businessId!,today=indiaDay();
    await initialMaintenanceCycles(prisma,business);
    const rows=await prisma.$queryRaw<Cycle[]>`${selection} WHERE m.business_id=${business} AND b.is_deleted=0 ORDER BY m.cycle DESC`;
    return sendSuccess(reply,{cycles:rows.map(details),today});
  });
  app.post("/business/maintenance/reminder",async(req,reply)=>{
    const {businessId,userId,role}=req.userSession!,business=businessId!,today=indiaDay();
    const reminder=await prisma.$transaction(async tx=>{
      await lockMasterBusiness(tx,business);
      await initialMaintenanceCycles(tx,business);
      const [cycle]=await tx.$queryRaw<Cycle[]>`${selection} WHERE m.business_id=${business} AND b.is_deleted=0
        AND m.paid=0 AND m.provided=0 AND m.due_date<=${today} ORDER BY m.due_date DESC,m.cycle DESC LIMIT 1`;
      await logDueMilestones(tx,today,business);
      if(!cycle)return null;
      const day=reminderDay(cycle.dueDate,today);
      if(!day)return null;
      const previous=await tx.$queryRaw`SELECT 1 FROM maintenance_reminders r JOIN business_maintenance m ON r.maintenance_id=m.id
        WHERE m.business_id=${business} AND r.user_id=${userId} AND r.reminder_date=${today}` as unknown[];
      if(previous.length)return null;
      await tx.$executeRaw`INSERT INTO maintenance_reminders(maintenance_id,user_id,reminder_date,user_role,day_number)
        VALUES (${cycle.id},${userId},${today},${role},${day})`;
      await audit(tx,req,business,cycle.id,"MAINTENANCE_REMINDER_SHOWN",{day,date:today});
      return {...details(cycle),day,today};
    });
    return sendSuccess(reply,{reminder});
  });
  app.post<{Params:{id:string}}>("/business/maintenance/:id/acknowledge",async(req,reply)=>{
    const id=uuid.safeParse(req.params.id),body=z.object({date}).safeParse(req.body);
    if(!id.success||!body.success)return sendError(reply,"Invalid maintenance reminder.",422);
    const {businessId,userId}=req.userSession!;
    const changed=await prisma.$executeRaw`UPDATE maintenance_reminders r JOIN business_maintenance m ON m.id=r.maintenance_id
      SET r.acknowledged_at=COALESCE(r.acknowledged_at,CURRENT_TIMESTAMP(3))
      WHERE r.maintenance_id=${id.data} AND m.business_id=${businessId} AND r.user_id=${userId} AND r.reminder_date=${body.data.date}`;
    if(!changed){
      const [existing]=await prisma.$queryRaw<{found:number}[]>`SELECT 1 found FROM maintenance_reminders r
        JOIN business_maintenance m ON m.id=r.maintenance_id WHERE r.maintenance_id=${id.data} AND m.business_id=${businessId}
        AND r.user_id=${userId} AND r.reminder_date=${body.data.date}`;
      if(!existing)return sendError(reply,"Maintenance reminder not found.",404);
    }
    return sendSuccess(reply,{acknowledged:true});
  });
}
