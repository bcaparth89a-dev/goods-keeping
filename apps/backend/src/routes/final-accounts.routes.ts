import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { requirePermission } from "../middleware/auth.middleware.js";
import { sendError, sendSuccess } from "../utils/response.js";
import { indiaDay } from "../services/finance.service.js";
import { buildFinancialReport, reportIds, type ReportId } from "../services/final-accounts.service.js";
import { renderProfessionalReport, type ReportIdentity } from "../services/professional-report-document.js";
import { generateSaleInvoicePdf } from "../services/sale-invoice-document.service.js";

const term=z.string().trim().min(1).max(160).optional();
const date=z.string().date();
const filters=z.object({from:date,to:date,previousFrom:date.optional(),previousTo:date.optional(),account:term,q:term,party:term,goods:term,
  group:z.enum(["day","month","party","goods","category"]).optional(),
  mode:z.enum(["cash","bankTransfer","upi","cheque","other"]).optional(),format:z.enum(["preview","pdf"]).default("preview"),
  orientation:z.enum(["portrait","landscape"]).default("portrait"),revision:z.string().regex(/^[a-f0-9]{64}$/).optional()});
const requirements: Partial<Record<ReportId,string[]>> = {
  sales:["sales:view"],purchases:["purchases:view"],"closing-stock":["inventory:view"],
  receivables:["sales:view"],payables:["purchases:view"],
  trading:["sales:view","purchases:view","inventory:view"],"profit-loss":["sales:view","purchases:view","inventory:view"],
  ratios:["sales:view","purchases:view","inventory:view"],comparatives:["sales:view","purchases:view","inventory:view"],
};
function year(day:string){
  const y=Number(day.slice(0,4))-Number(day.slice(5,7)<"04");
  return y+"–"+(y+1);
}

export async function finalAccountsRoutes(app:FastifyInstance){
  const preHandler=requirePermission("accounting:view");
  app.get("/final-accounts/accounts",{preHandler},async(req,reply)=>{
    const business=req.userSession!.businessId!;
    const values=await prisma.$queryRaw<{key:string;label:string}[]>`
      WITH postings AS (
        SELECT l.debit code FROM finance_lines l JOIN finance_vouchers v ON v.id=l.voucher_id
          WHERE v.business_id=${business} AND v.cancelled_at IS NULL AND l.superseded_at IS NULL
        UNION
        SELECT l.credit code FROM finance_lines l JOIN finance_vouchers v ON v.id=l.voucher_id
          WHERE v.business_id=${business} AND v.cancelled_at IS NULL AND l.superseded_at IS NULL
      ) SELECT code AS \`key\`,COALESCE(a.name,code) label FROM postings p
        LEFT JOIN finance_accounts a ON p.code=CONCAT('CASHBANK:',a.id) AND a.business_id=${business}
        ORDER BY label`;
    return sendSuccess(reply,values);
  });
  app.get<{Params:{report:string}}>("/final-accounts/:report",{preHandler},async(req,reply)=>{
    const id=z.enum(reportIds).safeParse(req.params.report),query=filters.safeParse(req.query);
    if(!id.success||!query.success)return sendError(reply,"Check report and date filters.",400);
    const session=req.userSession!,f=query.data,reportId=id.data;
    if(session.role!=="OWNER"&&!(requirements[reportId]??[]).every(permission=>session.permissions.has(permission))) {
      return sendError(reply,"You don’t have permission to view this report’s source records.",403);
    }
    const today=indiaDay();
    if(f.from>f.to||f.to>today||(Date.parse(f.to)-Date.parse(f.from))/86400000>731||
      Boolean(f.previousFrom)!==Boolean(f.previousTo)||
      (f.previousFrom&&f.previousTo&&(f.previousFrom>f.previousTo||f.previousTo>=f.from||
        (Date.parse(f.previousTo)-Date.parse(f.previousFrom))/86400000>731))){
      return sendError(reply,"Use valid periods up to two years. A comparison period must end before the current period starts.",400);
    }
    const allowedGroups=reportId==="sales"||reportId==="purchases"?["day","month","party","goods"]:
      reportId==="receipts"||reportId==="payments"?["day","month","party","category"]:[];
    if((f.group&&!allowedGroups.includes(f.group))||(f.account&&reportId!=="ledger")||(f.mode&&!["receipts","payments","journal"].includes(reportId))||
      (f.q&&!["sales","purchases","receipts","payments","journal","receivables","payables"].includes(reportId))||
      (f.party&&!["sales","purchases","receipts","payments","journal","receivables","payables"].includes(reportId))||
      (f.goods&&!["sales","purchases","closing-stock"].includes(reportId))||
      (f.previousFrom&&!["ratios","comparatives"].includes(reportId))){
      return sendError(reply,"One or more filters do not apply to the selected report.",400);
    }
    const businessId=session.businessId!;
    const previous=f.previousFrom&&f.previousTo?{from:f.previousFrom,to:f.previousTo}:undefined;
    const [business,report]=await prisma.$transaction(async tx=>[
      await tx.business.findUniqueOrThrow({where:{id:businessId},select:{name:true,code:true,address:true,phone:true,email:true}}),
      await buildFinancialReport(tx,businessId,reportId,{...f,previous}),
    ] as const,{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:20000});
    const revision=createHash("sha256").update(JSON.stringify([businessId,reportId,
      {...f,format:undefined,revision:undefined},report])).digest("hex");
    const asOf=["trial-balance","closing-stock","receivables","payables"].includes(reportId);
    const identity:ReportIdentity={
      business,from:asOf?f.to:f.from,to:f.to,financialYear:asOf||year(f.from)===year(f.to)?year(f.to):year(f.from)+" to "+year(f.to),
      generatedAt:new Date().toISOString(),generatedBy:session.name,reference:"GK-"+revision.slice(0,12).toUpperCase(),
      previous,filters:[f.group&&"Summary group · "+f.group,f.account&&"Account · "+f.account,f.party&&"Party · "+f.party,f.goods&&"Goods · "+f.goods,
        f.q&&"Document / reference · "+f.q,f.mode&&"Payment mode · "+f.mode].filter((value):value is string=>Boolean(value)),
    };
    const landscape=f.orientation==="landscape";
    const html=renderProfessionalReport(report,identity,landscape);
    reply.header("Cache-Control","private, no-store");
    if(f.format==="pdf"){
      if(report.status==="unavailable")return sendError(reply,report.notes[0]??"This report is unavailable.",422);
      if(f.revision!==revision)return sendError(reply,"Report data changed. Refresh the preview before downloading.",409);
      try{
        const pdf=await generateSaleInvoicePdf(html);
        return reply.type("application/pdf").header("Content-Disposition",'attachment; filename="GoodsKeeping_'+reportId.replaceAll("-","_")+'_'+f.from+'_to_'+f.to+'.pdf"').send(pdf);
      }catch(error){
        req.log.error({err:error,reportId},"Financial report PDF rendering failed");
        return sendError(reply,"PDF rendering is unavailable. You can print or save as PDF from the report preview.",503);
      }
    }
    return sendSuccess(reply,{report,identity,html,revision});
  });
}
