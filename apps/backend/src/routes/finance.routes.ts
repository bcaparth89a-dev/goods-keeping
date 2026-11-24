import type { FastifyInstance } from "fastify";
import { auditMutation } from "../services/activity.service.js";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { requirePermission } from "../middleware/auth.middleware.js";
import { requireEditVerification } from "./edit-verification.routes.js";
import { sendError,sendSuccess } from "../utils/response.js";
import { ConflictError } from "../utils/errors.js";
import { lockMasterBusiness } from "../services/master-lock.js";
import { assertAdvanceBalances,assertInvoiceCashBalances,auditVoucher,canFinance,duesSource,indiaDay,postVoucher,voucherInput } from "../services/finance.service.js";

const uuid=z.string().uuid();
const view=requirePermission("accounting:view");
const page=z.coerce.number().int().min(1).max(100000).default(1);
const date=z.string().date().optional();
const time=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional();
const text=z.string().trim().max(160).optional();
const clean=(data:unknown)=>JSON.parse(JSON.stringify(data,(_,v)=>typeof v==="bigint"?Number(v):v));
const rows=z.object({from:date,to:date,fromTime:time,toTime:time,q:text,category:text,mode:text,partyId:uuid.optional(),
  accountId:uuid.optional(),direction:z.enum(["IN","OUT"]).optional(),kind:z.enum(["CASH","BANK"]).optional(),page,
  report:z.enum(["flow","book","income","expense","summary"]).default("flow"),limit:z.coerce.number().int().min(1).max(1000).default(25)});

export async function financeRoutes(app:FastifyInstance) {
  app.get("/finance/parties",{preHandler:view},async(req,reply)=>{
    const f=z.object({q:text,direction:z.enum(["IN","OUT"]).optional()}).safeParse(req.query);
    if(!f.success)return sendError(reply,"Invalid party search.",400);
    const auth=actor(req.userSession!);
    const direction=f.data.direction;
    if(direction&&!canFinance(auth,direction==="IN"?"sales:view":"purchases:view"))return sendError(reply,"Invoice view permission is required.",403);
    if(direction&&!f.data.q)return sendSuccess(reply,[]);
    const contacts=await prisma.contact.findMany({
      where:{businessId:auth.businessId,archivedAt:null,name:{contains:f.data.q ?? ""},
        ...(direction&&{type:{in:[direction==="IN"?"CUSTOMER":"SUPPLIER","BOTH"]}})},
      select:{id:true,name:true,serialNumber:true,mobile:!!direction},orderBy:[{name:"asc"},{id:"asc"}],take:12,
    });
    if(!direction||!contacts.length)return sendSuccess(reply,contacts);
    const balances=await prisma.$queryRaw<{partyId:string;total:Prisma.Decimal}[]>`
      SELECT partyId,SUM(GREATEST(outstanding,0)) total FROM (${duesSource(direction,auth.businessId,undefined,undefined,contacts.map(c=>c.id))}) dues GROUP BY partyId`;
    return sendSuccess(reply,contacts.map(contact=>({...contact,outstanding:balances.find(r=>r.partyId===contact.id)?.total.toFixed(2)??"0.00"})));
  });
  app.get("/finance/accounts",{preHandler:view},async(req,reply)=>sendSuccess(reply,await prisma.financeAccount.findMany({
    where:{businessId:req.userSession!.businessId!},orderBy:[{kind:"asc"},{name:"asc"}],
  })));
  app.post("/finance/accounts",{preHandler:[view,requirePermission("accounting:create")]},async(req,reply)=>{
    const f=z.object({name:z.string().trim().min(1).max(100),kind:z.enum(["CASH","BANK"])}).safeParse(req.body);
    if(!f.success)return sendError(reply,"Enter an account name and type.",400);
    const businessId=req.userSession!.businessId!;
    return sendSuccess(reply,await prisma.$transaction(async tx=>{
      await lockMasterBusiness(tx,businessId);
      if(await tx.financeAccount.findFirst({where:{businessId,name:f.data.name}}))throw new ConflictError("An account with that name already exists.");
      const account=await tx.financeAccount.create({data:{businessId,...f.data}});
      await auditMutation(tx,req,"accounting","FINANCE_ACCOUNT_CREATED","finance_account",account.id,{after:account});
      return account;
    }),"Account created",201);
  });
  const actor=(session:NonNullable<import("fastify").FastifyRequest["userSession"]>)=>({...session,businessId:session.businessId!});
  app.get<{Params:{id:string}}>("/finance/vouchers/:id",{preHandler:view},async(req,reply)=>{
    const voucher=await prisma.financeVoucher.findFirst({where:{id:req.params.id,businessId:req.userSession!.businessId!},include:{lines:{where:{supersededAt:null}},account:true,destination:true}});
    const session=req.userSession!;
    if(voucher&&session.role==="ACCOUNTING_PARTNER"&&!session.tabs.includes("reports")&&
      !(voucher.direction==="IN"?(session.tabs.includes("aavak")||session.tabs.includes("aavak-report")):
        voucher.direction==="OUT"?(session.tabs.includes("javak")||session.tabs.includes("javak-report")):false))return sendError(reply,"Voucher access denied.",403);
    return voucher?sendSuccess(reply,voucher):sendError(reply,"Voucher not found.",404);
  });
  app.post("/finance/vouchers",{preHandler:[view,requirePermission("accounting:create")]},async(req,reply)=>{
    const f=voucherInput.safeParse(req.body);
    if(!f.success){
      const path=f.error.issues[0]?.path??[];
      return sendError(reply,"Check the highlighted voucher field.",400,"VALIDATION_ERROR",{reason:path.at(-1)==="amount"?"amount":path[0]==="date"?"date":"fields",row:path[0]==="lines"?path[1]:undefined});
    }
    return sendSuccess(reply,await postVoucher(actor(req.userSession!),f.data),"Voucher recorded",201);
  });
  app.patch<{Params:{id:string}}>("/finance/vouchers/:id",{preHandler:[view,requirePermission("accounting:edit"),requireEditVerification]},async(req,reply)=>{
    const f=voucherInput.safeParse(req.body);
    if(!f.success)return sendError(reply,"Invalid voucher fields.",400);
    return sendSuccess(reply,await postVoucher(actor(req.userSession!),f.data,req.params.id));
  });
  app.post<{Params:{id:string}}>("/finance/vouchers/:id/cancel",{preHandler:[view,requirePermission("accounting:delete"),requireEditVerification]},async(req,reply)=>{
    const auth=actor(req.userSession!);
    return sendSuccess(reply,await prisma.$transaction(async tx=>{
      await lockMasterBusiness(tx,auth.businessId);
      const old=await tx.financeVoucher.findFirst({where:{id:req.params.id,businessId:auth.businessId},include:{lines:{where:{supersededAt:null}}}});
      if(!old)throw new ConflictError("Voucher not found.");
      if(old.cancelledAt)return old;
      const current=await tx.financeVoucher.update({where:{id:old.id},data:{cancelledAt:new Date()},include:{lines:{where:{supersededAt:null}}}});
      await assertInvoiceCashBalances(tx,auth.businessId,old.lines);
      await assertAdvanceBalances(tx,auth.businessId,old.lines.flatMap(line=>line.partyId?[line.partyId]:[]));
      await auditVoucher(tx,auth,old.id,"cancel_voucher",old,current);
      return current;
    }));
  });
  app.get("/finance/outstanding",{preHandler:view},async(req,reply)=>{
    const f=z.object({direction:z.enum(["IN","OUT"]),q:text,partyId:uuid.optional(),invoiceId:uuid.optional(),editing:uuid.optional(),includePaid:z.literal("true").optional(),group:z.literal("party").optional(),page,limit:z.coerce.number().int().min(1).max(40).default(20)}).safeParse(req.query);
    if(!f.success)return sendError(reply,"Invalid invoice filters.",400);
    const auth=actor(req.userSession!);
    const d=f.data;
    if(!canFinance(auth,d.direction==="IN"?"sales:view":"purchases:view"))return sendError(reply,"Invoice view permission is required.",403);
    const source=duesSource(d.direction,auth.businessId,d.editing,d.invoiceId,d.partyId?[d.partyId]:undefined);
    const pattern="%"+d.q+"%";
    const filters=Prisma.sql`(outstanding>0 ${d.includePaid&&!d.group?Prisma.sql`OR cashPaid>0`:Prisma.empty})
      ${d.partyId?Prisma.sql`AND partyId=${d.partyId}`:Prisma.empty}
      ${d.q?Prisma.sql`AND (partyName LIKE ${pattern} OR CAST(serial AS CHAR)=${d.q.replace(/^#/,"")})`:Prisma.empty}`;
    if(d.group==="party"){
      const grouped=Prisma.sql`SELECT partyId,MAX(partyName) partyName,COUNT(*) invoices,SUM(outstanding) outstanding
        FROM (${source}) dues WHERE ${filters} AND partyId IS NOT NULL GROUP BY partyId`;
      const [parties,totals]=await prisma.$transaction([
        prisma.$queryRaw`SELECT * FROM (${grouped}) parties ORDER BY outstanding DESC,partyName,partyId LIMIT ${d.limit} OFFSET ${(d.page-1)*d.limit}`,
        prisma.$queryRaw<{count:bigint;total:Prisma.Decimal}[]>`SELECT COUNT(*) count,COALESCE(SUM(outstanding),0) total FROM (${grouped}) parties`,
      ]);
      return sendSuccess(reply,clean({rows:parties,...totals[0]}));
    }
    const [list,total]=await prisma.$transaction([
      prisma.$queryRaw`SELECT * FROM (${source}) dues WHERE ${filters} ORDER BY date DESC, invoiceId, partyId LIMIT ${d.limit} OFFSET ${(d.page-1)*d.limit}`,
      prisma.$queryRaw<{count:bigint,total:Prisma.Decimal}[]>`SELECT COUNT(*) count,COALESCE(SUM(outstanding),0) total FROM (${source}) dues WHERE ${filters}`,
    ]);
    const party=d.partyId ? await prisma.contact.findFirst({where:{id:d.partyId,businessId:auth.businessId,
      type:{in:[d.direction==="IN"?"CUSTOMER":"SUPPLIER","BOTH"]}},select:{name:true,mobile:true}}):null;
    const [history,recent]=party?await Promise.all([
      prisma.$queryRaw<{paid:Prisma.Decimal}[]>`SELECT COALESCE(SUM(cashPaid),0) paid FROM (${source}) dues WHERE partyId=${d.partyId}`,
      prisma.financeLine.findFirst({where:{partyId:d.partyId,supersededAt:null,mode:{not:null},voucher:{businessId:auth.businessId,
        direction:d.direction,cancelledAt:null}},orderBy:[{voucher:{postedAt:"desc"}},{id:"desc"}],select:{mode:true,voucher:{select:{accountId:true}}}}),
    ]):[null,null];
    return sendSuccess(reply,clean({rows:list,...total[0],party,previouslyPaid:history?.[0]?.paid??null,recentMode:recent?.mode,recentAccountId:recent?.voucher.accountId}));
  });
  app.get("/finance/dashboard",{preHandler:view},async(req,reply)=>{
    const f=z.object({from:date,to:date}).safeParse(req.query);
    if(!f.success)return sendError(reply,"Invalid dashboard filters.",400);
    const auth=actor(req.userSession!);
    const businessId=auth.businessId;
    const between=f.data.from||f.data.to?{gte:f.data.from?new Date(f.data.from+"T00:00:00Z"):undefined,lte:f.data.to?new Date(f.data.to+"T00:00:00Z"):undefined}:undefined;
    const [sales,purchases,waste,advances]=await Promise.all([
      canFinance(auth,"sales:view")?prisma.salesInvoice.aggregate({where:{businessId,status:"COMPLETED",invoiceDate:between},_sum:{netAmount:true}}):null,
      canFinance(auth,"purchases:view")?prisma.purchaseInvoice.aggregate({where:{businessId,status:"COMPLETED",invoiceDate:between},_sum:{netAmount:true}}):null,
      canFinance(auth,"inventory:view")?prisma.balanceItem.aggregate({where:{businessId,cancelledAt:null,recordedDate:between},_sum:{loss:true}}):null,
      prisma.financeLine.groupBy({by:["category"],where:{supersededAt:null,category:{in:["advanceReceived","advancePaid","applyCustomerAdvance","applySupplierAdvance"]},voucher:{businessId,cancelledAt:null}},_sum:{amount:true}}),
    ]);
    const value=(a:Prisma.Decimal|null|undefined)=>a?.toFixed(2)??"0.00";
    const balance=(category:string,applied:string)=>(advances.find(x=>x.category===category)?._sum.amount ?? new Prisma.Decimal(0))
      .minus(advances.find(x=>x.category===applied)?._sum.amount ?? 0).toFixed(2);
    return sendSuccess(reply,{sales:sales?value(sales._sum.netAmount):null,purchases:purchases?value(purchases._sum.netAmount):null,waste:waste?value(waste._sum.loss):null,
      advanceReceived:balance("advanceReceived","applyCustomerAdvance"),advancePaid:balance("advancePaid","applySupplierAdvance")});
  });
  app.get("/finance/report",{preHandler:view},async(req,reply)=>{
    const f=rows.safeParse(req.query);
    if(!f.success)return sendError(reply,"Invalid report filters.",400);
    const d=f.data;
    if((d.from&&d.to&&d.from>d.to)||(d.fromTime&&d.toTime&&d.fromTime>d.toTime))return sendError(reply,"Check the period and time ranges.",400);
    const b=req.userSession!.businessId!;
    const q="%"+d.q+"%";
    const today=indiaDay();
    const dateObj=new Date(today+"T00:00:00Z");
    dateObj.setUTCDate(dateObj.getUTCDate()-(dateObj.getUTCDay()+6)%7);
    const week=dateObj.toISOString().slice(0,10);
    const month=today.slice(0,7)+"-01";
    const book=d.report==="book";
    const source=Prisma.sql`
      SELECT l.id,v.direction,v.number,v.id voucherId,v.posted_on day,v.posted_at happened,
        DATE_FORMAT(DATE_ADD(v.posted_at,INTERVAL 330 MINUTE),'%H:%i') localClock,
        v.reference,l.party_id partyId,l.party_name party,l.invoice_id invoiceId,l.invoice_serial serial,
        l.category,l.mode,l.particulars,l.amount,l.note,l.debit,l.credit,v.account_id accountId,v.destination_id destinationId,
        CASE WHEN l.debit LIKE 'CASHBANK:%'
          AND (${d.accountId ?? null} IS NULL OR SUBSTRING(l.debit,10)=${d.accountId ?? null})
          AND (${d.kind ?? null} IS NULL OR da.kind=${d.kind ?? null}) THEN l.amount ELSE 0 END debitCash,
        CASE WHEN l.credit LIKE 'CASHBANK:%'
          AND (${d.accountId ?? null} IS NULL OR SUBSTRING(l.credit,10)=${d.accountId ?? null})
          AND (${d.kind ?? null} IS NULL OR ca.kind=${d.kind ?? null}) THEN l.amount ELSE 0 END creditCash
      FROM finance_lines l JOIN finance_vouchers v ON v.id=l.voucher_id
      LEFT JOIN finance_accounts da ON da.id=SUBSTRING(l.debit,10) AND da.business_id=v.business_id
      LEFT JOIN finance_accounts ca ON ca.id=SUBSTRING(l.credit,10) AND ca.business_id=v.business_id
      WHERE v.business_id=${b} AND v.cancelled_at IS NULL AND l.superseded_at IS NULL`;
    const kind= d.report==="income" ? Prisma.sql`AND credit LIKE 'INCOME:%'` :
      d.report==="expense" ? Prisma.sql`AND debit LIKE 'EXPENSE:%'` : Prisma.empty;
    const bookScope = Prisma.sql`(debitCash<>0 OR creditCash<>0)`;
    const voucherCode=/^([RP])-(\d{1,9})$/i.exec(d.q??"");
    const search=d.q?(voucherCode
      ? Prisma.sql`AND number=${Number(voucherCode[2])} AND direction=${voucherCode[1].toUpperCase()==="R"?"IN":"OUT"}`
      : Prisma.sql`AND (party LIKE ${q} OR particulars LIKE ${q} OR reference LIKE ${q} OR CAST(number AS CHAR)=${d.q.replace(/^#/,"")} OR CAST(serial AS CHAR)=${d.q.replace(/^#/,"")})`):Prisma.empty;
    const common=Prisma.sql`TRUE ${kind}
      ${book?Prisma.sql`AND ${bookScope}`:Prisma.empty}
      ${!book&&d.accountId?Prisma.sql`AND (accountId=${d.accountId} OR destinationId=${d.accountId})`:Prisma.empty}
      ${d.direction?Prisma.sql`AND direction=${d.direction}`:Prisma.empty}
      ${d.partyId?Prisma.sql`AND partyId=${d.partyId}`:Prisma.empty}
      ${d.category?Prisma.sql`AND category=${d.category}`:Prisma.empty}
      ${d.mode?Prisma.sql`AND mode=${d.mode}`:Prisma.empty}
      ${d.fromTime?Prisma.sql`AND localClock>=${d.fromTime}`:Prisma.empty}
      ${d.toTime?Prisma.sql`AND localClock<=${d.toTime}`:Prisma.empty}
      ${search}`;
    const period=Prisma.sql`TRUE ${d.from?Prisma.sql`AND day>=${d.from}`:Prisma.empty} ${d.to?Prisma.sql`AND day<=${d.to}`:Prisma.empty}`;
    const order=book?Prisma.sql`day,(direction='OPENING') DESC,happened,id`:Prisma.sql`day DESC,happened DESC,id DESC`;
    const result=await prisma.$transaction([
      prisma.$queryRaw`WITH entries AS (${source}), running AS (
        SELECT *,SUM(debitCash-creditCash) OVER (ORDER BY day,(direction='OPENING') DESC,happened,id ROWS UNBOUNDED PRECEDING) runningBalance
        FROM entries WHERE ${book?bookScope:common}
      ) SELECT * FROM running WHERE ${common} AND ${period} ORDER BY ${order} LIMIT ${d.limit} OFFSET ${(d.page-1)*d.limit}`,
      prisma.$queryRaw`WITH entries AS (${source}) SELECT COUNT(*) count,
        COALESCE(SUM(IF(mode IS NOT NULL AND direction='IN',amount,0)),0) received,
        COALESCE(SUM(IF(mode IS NOT NULL AND direction='OUT',amount,0)),0) paid,
        COALESCE(SUM(IF(credit LIKE 'INCOME:%',amount,0)),0) income,
        COALESCE(SUM(IF(debit LIKE 'EXPENSE:%',amount,0)),0) expense,
        COALESCE(SUM(IF(direction<>'OPENING',debitCash,0)),0) debit,COALESCE(SUM(IF(direction<>'OPENING',creditCash,0)),0) credit
        FROM entries WHERE ${common} AND ${period}`,
      prisma.$queryRaw`WITH entries AS (${source}) SELECT
        COALESCE(SUM(IF(${d.from?Prisma.sql`day<${d.from} OR (direction='OPENING' AND day=${d.from})`:Prisma.sql`direction='OPENING'`},debitCash-creditCash,0)),0) opening,
        COALESCE(SUM(IF(${d.to?Prisma.sql`day<=${d.to}`:Prisma.sql`TRUE`},debitCash-creditCash,0)),0) closing,
        COALESCE(SUM(IF(direction='OPENING' AND (${d.from?Prisma.sql`day>${d.from}`:Prisma.sql`FALSE`}) AND (${d.to?Prisma.sql`day<=${d.to}`:Prisma.sql`TRUE`}),debitCash-creditCash,0)),0) openingAdjustments,
        COALESCE(SUM(IF(day=${today} AND direction<>'TRANSFER' AND mode IS NOT NULL,amount,0)),0) today,
        COALESCE(SUM(IF(day BETWEEN ${week} AND ${today} AND direction<>'TRANSFER' AND mode IS NOT NULL,amount,0)),0) week,
        COALESCE(SUM(IF(day BETWEEN ${month} AND ${today} AND direction<>'TRANSFER' AND mode IS NOT NULL,amount,0)),0) month
        FROM entries WHERE ${book?bookScope:common}`,
      prisma.$queryRaw`WITH entries AS (${source}) SELECT category,SUM(amount) amount FROM entries WHERE ${common} AND ${period} GROUP BY category ORDER BY category`,
    ]);
    const [list,totals,balances,groups]=result as [unknown[],unknown[],unknown[],unknown[]];
    return sendSuccess(reply,clean({rows:list,totals:totals[0],balances:balances[0],groups,pageSize:d.limit}));
  });
}
