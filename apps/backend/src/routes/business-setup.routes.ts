import { randomUUID, createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { requireBusinessUser } from "../middleware/auth.middleware.js";
import { requireEditVerification } from "./edit-verification.routes.js";
import { auditMutation } from "../services/activity.service.js";
import { indiaDay, postVoucherInTransaction } from "../services/finance.service.js";
import { lockMasterBusiness } from "../services/master-lock.js";
import { ConflictError, ForbiddenError } from "../utils/errors.js";
import { sendError, sendSuccess } from "../utils/response.js";
import { contactSchema, goodSchema, nextSerial } from "./master.routes.js";

const draft = z.object({
  mode: z.enum(["new", "transfer"]), date: z.string().date(),
  contacts: z.array(contactSchema.refine(row=>row.type!=="WORKER"&&row.type!=="OTHER")).max(500), goods: z.array(goodSchema).max(500),
  balances: z.array(z.object({
    accountId: z.string().uuid(),
    amount: z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/),
  })).max(40),
});
type Draft = z.output<typeof draft>;
const editable = <T extends z.ZodRawShape>(shape:T) => z.object(shape).partial().strict();
const field = z.string().max(2000);
const stagedDraft = z.object({
  mode: z.enum(["new","transfer"]), date: z.string().max(10),
  contacts: z.array(editable({name:field,type:field,mobile:field,address:field,state:field,note:field})).max(500),
  goods: z.array(editable({name:field,unit:field,note:field})).max(500),
  balances: z.array(editable({accountId:field,amount:field})).max(40),
}).strict();
type Setup = { draft: unknown; revision: string; finalizedAt: Date | null };

export async function requireOwner(request: FastifyRequest) {
  if (request.userSession?.role !== "OWNER") throw new ForbiddenError("Business owner access required.");
}

function read(tx: Prisma.TransactionClient, business: string) {
  return tx.$queryRaw<Setup[]>`SELECT draft,revision,finalized_at AS finalizedAt FROM business_setups WHERE business_id=${business}`;
}

const keyOf = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();

async function review(tx: Prisma.TransactionClient, businessId: string, data: Draft) {
  const issues: { section: string; row: number; code: string }[] = [];
  const [contacts, goods, accounts, vouchers] = await Promise.all([
    tx.contact.findMany({where:{businessId},select:{nameKey:true,mobile:true}}),
    tx.good.findMany({where:{businessId},select:{nameKey:true}}),
    tx.financeAccount.findMany({where:{businessId},select:{id:true,kind:true}}),
    tx.financeVoucher.findMany({where:{businessId,cancelledAt:null},select:{direction:true,postedOn:true,accountId:true,destinationId:true}}),
  ]);
  const names = new Set(contacts.map(row=>row.nameKey));
  const phones = new Set(contacts.map(row=>row.mobile).filter(Boolean));
  const goodsKeys = new Set(goods.map(row=>row.nameKey));
  const used = new Set<string>();
  if (data.date > indiaDay()) issues.push({section:"date",row:0,code:"futureDate"});
  data.contacts.forEach((row,i)=>{
    const key = keyOf(row.name);
    if (!key || key.length > 191) issues.push({section:"contacts",row:i+1,code:"invalidName"});
    if (names.has(key) || !!row.mobile && phones.has(row.mobile)) issues.push({section:"contacts",row:i+1,code:"duplicate"});
    if (!row.type) issues.push({section:"contacts",row:i+1,code:"requiredRole"});
    names.add(key);
    if (row.mobile) phones.add(row.mobile);
  });
  data.goods.forEach((row,i)=>{
    const key = keyOf(row.name);
    if (!key || key.length > 191) issues.push({section:"goods",row:i+1,code:"invalidName"});
    if (goodsKeys.has(key)) issues.push({section:"goods",row:i+1,code:"duplicate"});
    goodsKeys.add(key);
  });
  const total = { CASH: new Prisma.Decimal(0), BANK: new Prisma.Decimal(0) };
  data.balances.forEach((row,i)=>{
    const account = accounts.find(account=>account.id===row.accountId);
    const amount = new Prisma.Decimal(row.amount);
    if (!account) issues.push({section:"balances",row:i+1,code:"unknownAccount"});
    else if (account.kind==="CASH" || account.kind==="BANK") total[account.kind]=total[account.kind].plus(amount);
    if (used.has(row.accountId)) issues.push({section:"balances",row:i+1,code:"duplicate"});
    used.add(row.accountId);
    if (!amount.isZero() && vouchers.some(v=>
      (v.accountId===row.accountId||v.destinationId===row.accountId) &&
      (v.direction==="OPENING" || v.postedOn.toISOString().slice(0,10)<data.date)))
      issues.push({section:"balances",row:i+1,code:"openingConflict"});
  });
  return {issues,customers:data.contacts.filter(row=>row.type!=="SUPPLIER").length,
    suppliers:data.contacts.filter(row=>row.type!=="CUSTOMER").length,goods:data.goods.length,
    cash:total.CASH.toFixed(2),bank:total.BANK.toFixed(2),openingEquity:total.CASH.plus(total.BANK).toFixed(2)};
}

export async function businessSetupRoutes(app: FastifyInstance) {
  const owner = [requireBusinessUser, requireOwner];
  app.get("/business/setup",{preHandler:owner},async(req,reply)=>{
    const id=req.userSession!.businessId!;
    const [[setup],accounts]=await Promise.all([read(prisma,id),prisma.financeAccount.findMany({where:{businessId:id},orderBy:{name:"asc"}})]);
    reply.header("Cache-Control","no-store");
    return sendSuccess(reply,{setup:setup??null,accounts});
  });
  app.post("/business/setup/preview",{preHandler:owner,bodyLimit:4_000_000},async(req,reply)=>{
    const parsed=draft.safeParse(req.body);
    if (!parsed.success) return sendSuccess(reply,{issues:parsed.error.issues.map(issue=>({
      section:String(issue.path[0]??"setup"),row:typeof issue.path[1]==="number"?issue.path[1]+1:0,code:"invalidField",
      field:issue.path[2],
    }))});
    return sendSuccess(reply,await review(prisma,req.userSession!.businessId!,parsed.data));
  });
  app.put("/business/setup",{preHandler:owner,bodyLimit:4_000_000},async(req,reply)=>{
    const input=z.object({data:stagedDraft,revision:z.string().uuid().nullable()}).safeParse(req.body);
    if (!input.success) return sendError(reply,"Invalid draft.",400);
    const fields=input.data;
    const id=req.userSession!.businessId!;
    return sendSuccess(reply,await prisma.$transaction(async tx=>{
      await lockMasterBusiness(tx,id);
      const [existing]=await read(tx,id);
      if (existing?.finalizedAt || (existing?.revision??null)!==fields.revision) throw new ConflictError("Reload the current setup before saving.");
      const revision=randomUUID();
      const json=JSON.stringify(fields.data);
      await tx.$executeRaw`INSERT INTO business_setups (business_id,draft,revision) VALUES (${id},${json},${revision})
        ON DUPLICATE KEY UPDATE draft=${json},revision=${revision}`;
      return {revision};
    }));
  });
  app.post("/business/setup/finalize",{preHandler:[...owner,requireEditVerification]},async(req,reply)=>{
    const input=z.object({revision:z.string().uuid()}).safeParse(req.body);
    if(!input.success)return sendError(reply,"Invalid setup revision.",400);
    const user=req.userSession!;
    const businessId=user.businessId!;
    return sendSuccess(reply,await prisma.$transaction(async tx=>{
      await lockMasterBusiness(tx,businessId);
      const [existing]=await read(tx,businessId);
      if (!existing || existing.revision!==input.data.revision) throw new ConflictError("Reload and review the latest draft.");
      if(existing.finalizedAt)return {finalizedAt:existing.finalizedAt};
      const parsed=draft.safeParse(existing.draft);
      if(!parsed.success) throw new ConflictError("Correct the opening setup before finalizing.");
      const data=parsed.data;
      const summary=await review(tx,businessId,data);
      if(summary.issues.length) throw new ConflictError("Preview and correct the setup before finalizing.");
      for(const row of data.contacts) await tx.contact.create({data:{businessId,name:row.name,nameKey:keyOf(row.name),
        serialNumber:await nextSerial(tx,businessId,"CONTACTS"),type:row.type||null,address:row.address||null,state:row.state||null,mobile:row.mobile||null,note:row.note||null}});
      for(const row of data.goods) await tx.good.create({data:{businessId,name:row.name,nameKey:keyOf(row.name),
        serialNumber:await nextSerial(tx,businessId,"GOODS"),unit:row.unit||null,note:row.note||null}});
      for(const row of data.balances) if(!new Prisma.Decimal(row.amount).isZero()){
        const hash=createHash("sha256").update(existing.revision+row.accountId).digest("hex");
        const requestId=hash.slice(0,8)+"-"+hash.slice(8,12)+"-4"+hash.slice(13,16)+"-a"+hash.slice(17,20)+"-"+hash.slice(20,32);
        await postVoucherInTransaction(tx,{...user,businessId},{date:data.date,direction:"OPENING",requestId,accountId:row.accountId,
          lines:[{category:"openingDebit",amount:row.amount,mode:null,particulars:"Business opening setup"}],reference:"Business opening setup"});
      }
      const finalizedAt=new Date();
      await tx.$executeRaw`UPDATE business_setups SET finalized_at=${finalizedAt} WHERE business_id=${businessId}`;
      await auditMutation(tx,req,"setup","BUSINESS_SETUP_FINALIZED","business",businessId,{date:data.date,summary});
      return {finalizedAt,summary};
    },{timeout:60_000}));
  });
}
