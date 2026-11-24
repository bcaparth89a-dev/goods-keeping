import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { lockMasterBusiness } from "./master-lock.js";
import { ConflictError, ValidationError } from "../utils/errors.js";
import { prisma } from "../config/database.js";
import { z } from "zod";

const D = Prisma.Decimal;
export const indiaDay = () => new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Kolkata"}).format(new Date());
export const categories = {
  IN: ["customerPayment","advanceReceived","otherIncome","interestIncome","commissionIncome","discountReceived","discountGiven","applyCustomerAdvance","capital","loanReceived","otherReceipt"],
  OUT: ["supplierPayment","advancePaid","expense","salary","rent","transport","loading","electricity","water","telephone","repairs","fuel","packaging","officeSupplies","bankCharges","commissionExpense","marketFees","warehouseRent","weighingCharges","vehicleFuel","tollParking","insurance","professionalFees","cleaningSupplies","discountGiven","discountReceived","applySupplierAdvance","loanRepayment","withdrawal","otherPayment"],
  TRANSFER: ["transfer"],
  OPENING: ["openingDebit","openingCredit"],
} as const;

export const voucherInput = z.object({
  direction:z.enum(["IN","OUT","TRANSFER","OPENING"]), requestId:z.string().uuid(),
  accountId:z.string().uuid().nullable(), destinationId:z.string().uuid().nullable().optional(),
  reference:z.string().trim().max(120).optional(),
  date:z.string().date(), expectedUpdatedAt:z.string().datetime().optional(),
  lines:z.array(z.object({
    category:z.string().max(32), partyId:z.string().uuid().nullable().optional(), partyName:z.string().trim().max(160).optional(), invoiceId:z.string().uuid().nullable().optional(),
    mode:z.enum(["cash","bankTransfer","upi","cheque","other"]).nullable().optional(),
    particulars:z.string().trim().max(200), note:z.string().trim().max(500).optional(),
    amount:z.string().regex(/^-?\d{1,12}(\.\d{1,2})?$/).refine(v=>/[1-9]/.test(v)),
  })).min(1).max(40),
});
type Direction = "IN"|"OUT";
type Actor = { businessId:string;userId:string;name:string;role:string;permissions:Set<string> };
export const canFinance = (a:Actor,code:string) => a.role==="OWNER" || a.permissions.has(code);
type Due = {invoiceId:string;serial:number;date:Date; partyId:string;partyName:string; net:Prisma.Decimal; settled:Prisma.Decimal; cashPaid:Prisma.Decimal; outstanding:Prisma.Decimal};
export function duesSource(direction:Direction, business:string, exclude?:string, onlyInvoice?:string, partyIds?:string[]) {
  const sale = direction==="IN";
  const invoice = sale ? Prisma.sql`sales_invoices` : Prisma.sql`purchase_invoices`;
  const lines = sale ? Prisma.sql`sales_invoice_lines` : Prisma.sql`purchase_invoice_lines`;
  const key = sale ? Prisma.sql`l.sales_invoice_id` : Prisma.sql`l.purchase_invoice_id`;
  return Prisma.sql`
    SELECT bills.*, COALESCE(payments.settled,0) settled, COALESCE(payments.cashPaid,0) cashPaid,
      COALESCE(payments.credits,0) credits,
      COALESCE(payments.invoiceDiscount,0) invoiceDiscount, payments.paymentModes, payments.paymentReferences, bills.net-COALESCE(payments.settled,0) outstanding
    FROM (
      SELECT i.id invoiceId, i.serial_number serial, i.invoice_date date,
        COALESCE(l.contact_id,i.contact_id) partyId,
        COALESCE(MAX(l.customer_name),MAX(c.name)) partyName,
        COALESCE(SUM(l.amount-l.less),MAX(i.net_amount)) net
      FROM ${invoice} i LEFT JOIN ${lines} l ON ${key}=i.id AND l.business_id=i.business_id
      LEFT JOIN contacts c ON c.id=i.contact_id AND c.business_id=i.business_id
      WHERE i.business_id=${business} AND i.status='COMPLETED' AND COALESCE(l.contact_id,i.contact_id) IS NOT NULL
        ${onlyInvoice?Prisma.sql`AND i.id=${onlyInvoice}`:Prisma.empty}
        ${partyIds?.length?Prisma.sql`AND COALESCE(l.contact_id,i.contact_id) IN (${Prisma.join(partyIds)})`:Prisma.empty}
      GROUP BY i.id,i.serial_number,i.invoice_date,COALESCE(l.contact_id,i.contact_id)
    ) bills LEFT JOIN (
      SELECT l.invoice_id,l.party_id,SUM(l.amount) settled,
        SUM(IF(l.mode IS NOT NULL,l.amount,0)) cashPaid,SUM(IF(l.mode IS NULL,l.amount,0)) credits,
        SUM(IF(l.category=${sale?"discountGiven":"discountReceived"},l.amount,0)) invoiceDiscount,
        GROUP_CONCAT(DISTINCT l.mode ORDER BY l.mode SEPARATOR 0x1F) paymentModes,
        GROUP_CONCAT(DISTINCT IF(l.mode IS NOT NULL,v.reference,NULL) ORDER BY v.reference SEPARATOR 0x1F) paymentReferences
      FROM finance_lines l
      JOIN finance_vouchers v ON v.id=l.voucher_id
      WHERE v.business_id=${business} AND ((v.direction=${direction} AND l.category NOT IN ('discountReceived','discountGiven'))
          OR l.category=${sale?"discountGiven":"discountReceived"}) AND v.cancelled_at IS NULL AND l.superseded_at IS NULL AND l.invoice_id IS NOT NULL
        ${exclude ? Prisma.sql`AND v.id<>${exclude}` : Prisma.empty}
        ${onlyInvoice?Prisma.sql`AND l.invoice_id=${onlyInvoice}`:Prisma.empty}
        ${partyIds?.length?Prisma.sql`AND l.party_id IN (${Prisma.join(partyIds)})`:Prisma.empty}
      GROUP BY l.invoice_id,l.party_id
    ) payments ON payments.invoice_id=bills.invoiceId AND payments.party_id=bills.partyId`;
}
export async function assertInvoiceUnsettled(tx:Prisma.TransactionClient,businessId:string,invoiceId:string) {
  if (await tx.financeLine.count({where:{invoiceId,supersededAt:null,voucher:{businessId,cancelledAt:null}}})) {
    throw new ConflictError("This invoice has active settlements. Correct or cancel the linked vouchers before changing its financial details.");
  }
}
const prefixes:Record<string,string> = {
  advanceReceived:"LIABILITY",advancePaid:"ASSET",capital:"EQUITY",loanReceived:"LIABILITY",
  loanRepayment:"LIABILITY",withdrawal:"EQUITY",otherReceipt:"SUSPENSE",otherPayment:"SUSPENSE",
  otherIncome:"INCOME",interestIncome:"INCOME",commissionIncome:"INCOME",
};
const detail = {lines:{where:{supersededAt:null},orderBy:{id:"asc" as const}},account:true,destination:true};

export async function postVoucher(actor:Actor,input:z.infer<typeof voucherInput>,id?:string) {
  return prisma.$transaction(tx => postVoucherInTransaction(tx,actor,input,id));
}

export async function postVoucherInTransaction(tx:Prisma.TransactionClient,actor:Actor,input:z.infer<typeof voucherInput>,id?:string) {
    const businessId=actor.businessId;
    await lockMasterBusiness(tx,businessId);
    const fingerprint=createHash("sha256").update(JSON.stringify({id,input})).digest("hex");
    const replay=await tx.financeRequest.findUnique({where:{businessId_requestId:{businessId,requestId:input.requestId}}});
    if(replay){
      if(replay.fingerprint!==fingerprint)throw new ConflictError("This request ID belongs to another voucher submission.");
      return tx.financeVoucher.findUniqueOrThrow({where:{id:replay.voucherId},include:detail});
    }
    const old=id ? await tx.financeVoucher.findFirst({where:{id,businessId},include:detail}) : null;
    if (id && (!old || old.cancelledAt || old.direction!==input.direction ||
      old.updatedAt.toISOString()!==input.expectedUpdatedAt)) throw new ConflictError("Reload the current voucher before making changes.");
    if (input.date>indiaDay()) throw new ValidationError("A voucher date cannot be in the future.",{reason:"date"});
    const transfer=input.direction==="TRANSFER";
    const opening=input.direction==="OPENING";
    const receiving=input.direction==="IN";
    let account=input.accountId ? await tx.financeAccount.findFirst({where:{id:input.accountId,businessId}}) : null;
    const destination=input.destinationId ? await tx.financeAccount.findFirst({where:{id:input.destinationId,businessId}}) : null;
    if ((input.accountId&&!account) || (transfer&&(!destination||!account||destination.id===account.id)) ||
       (!transfer&&input.destinationId)) throw new ValidationError("Choose valid accounts for this voucher.",{reason:"account"});

    if (receiving && !account) {
      const cashLines=input.lines.filter(line=>line.mode!==null&&line.mode!==undefined);
      if (cashLines.length && cashLines.every(line=>line.mode==="cash")) {
        // Resolve the cash account under the same business lock and transaction as the voucher.
        const accounts=await tx.financeAccount.findMany({where:{businessId}});
        const cash=accounts.filter(candidate=>candidate.kind==="CASH");
        if (cash.length>1) throw new ValidationError("Choose which cash account received the money.",{reason:"cashAccount"});
        account=cash[0]??null;
        if (!account) {
          const used=new Set(accounts.map(candidate=>candidate.name.toLowerCase()));
          let name="Cash";
          for (let suffix=2;used.has(name.toLowerCase());suffix++) name="Cash "+suffix;
          account=await tx.financeAccount.create({data:{businessId,name,kind:"CASH"}});
        }
      }
    }
    if (opening && (!account || input.lines.length!==1)) throw new ValidationError("Choose an account and enter one verified opening balance.");
    if (opening && await tx.financeVoucher.count({where:{businessId,accountId:account!.id,cancelledAt:null,id:{not:id},direction:"OPENING"}})) {
      throw new ConflictError("This account already has an active opening balance.");
    }
    const date = new Date(input.date+"T00:00:00Z");
    if (opening && await tx.financeVoucher.count({where:{businessId,cancelledAt:null,direction:{not:"OPENING"},postedOn:{lt:date},
      OR:[{accountId:account!.id},{destinationId:account!.id}]}})) {
      throw new ValidationError("An opening balance must be dated before or on the first existing account movement.");
    }
    if (!opening && (account||destination) && await tx.financeVoucher.count({
      where:{businessId,cancelledAt:null,direction:"OPENING",postedOn:{gt:date},
        accountId:{in:[account?.id,destination?.id].filter((id):id is string=>Boolean(id))}},
    })) throw new ValidationError("The account movement cannot predate the recorded opening balance.",{reason:"openingDate"});
    if (!id && (input.direction==="IN"||input.direction==="OUT") && !input.reference && input.lines.some(line=>["upi","bankTransfer","cheque"].includes(line.mode??""))) {
      throw new ValidationError("A reference number is required for a bank transfer, UPI payment or cheque.",{reason:"reference"});
    }
    const allocations = new Set<string>();
    const cumulative=new Map<string,{ amount:Prisma.Decimal; cash:Prisma.Decimal; due:Due; row:number }>();
    const lines=[];
    for (const [row,line] of input.lines.entries()) {
      if (!(categories[input.direction] as readonly string[]).includes(line.category)) throw new ValidationError("Choose a category for this voucher type.");
      const discount=line.category==="discountGiven" || line.category==="discountReceived";
      const applying=line.category==="applyCustomerAdvance" || line.category==="applySupplierAdvance";
      const nonCash=discount || applying;
      const settlement=nonCash || line.category==="customerPayment" || line.category==="supplierPayment";
      const advance=line.category==="advancePaid" || line.category==="advanceReceived";
      if (settlement!==Boolean(line.invoiceId) || ((advance||settlement)&&!line.partyId)) throw new ValidationError("Select the correct party and invoice for this settlement.",{reason:!line.partyId?"party":"invoice",row});
      if ((!nonCash&&!opening&&(!account||!line.mode)) || ((nonCash||opening)&&line.mode) ||
         (!nonCash&&((line.mode==="cash")!==(account?.kind==="CASH"))&&!transfer&&!opening)) throw new ValidationError("Select a compatible account and payment mode.",{reason:!line.mode?"mode":line.mode==="cash"?"cashAccount":"bankAccount",row});
      if ((transfer||opening)&&(input.lines.length!==1||line.partyId)) throw new ValidationError("Enter one amount for the transfer.");
      const party=line.partyId ? await tx.contact.findFirst({where:{id:line.partyId,businessId}}) : null;
      if (line.partyId&&!party) throw new ValidationError("Party not found.",{reason:"party",row});
      if (advance && party?.type!=="BOTH" && party?.type!==(receiving?"CUSTOMER":"SUPPLIER")) throw new ValidationError("Choose a party of the correct type.",{reason:"party",row});
      let due:Due|undefined;
      const amount=new D(line.amount);
      if (amount.isNegative() && (nonCash || transfer || opening)) throw new ValidationError("Only money received or paid can be negative.");
      if (settlement && party?.type !== "BOTH" && party?.type !== (["customerPayment","discountGiven","applyCustomerAdvance"].includes(line.category)?"CUSTOMER":"SUPPLIER")) {
        throw new ValidationError("Choose a party of the correct type.");
      }
      if (settlement) {
        const sale = line.category==="customerPayment" || line.category==="discountGiven" || line.category==="applyCustomerAdvance";
        if (transfer || !canFinance(actor,sale?"sales:view":"purchases:view")) throw new ValidationError("Invoice permission is required.");
        [due]=await tx.$queryRaw<Due[]>`
          SELECT * FROM (${duesSource(sale?"IN":"OUT",businessId,id,line.invoiceId ?? undefined)}) dues
          WHERE invoiceId=${line.invoiceId} AND partyId=${line.partyId}`;
        const key=line.invoiceId+":"+line.partyId;
        const allocationKey = key+":"+line.category;
        if (allocations.has(allocationKey)) throw new ValidationError("Combine duplicate allocations for the same invoice and category.");
        allocations.add(allocationKey);
        if (!due) {
          const where={id:line.invoiceId!,businessId,status:"COMPLETED"};
          const invoice=sale?await tx.salesInvoice.findFirst({where,select:{id:true}})
            :await tx.purchaseInvoice.findFirst({where,select:{id:true}});
          throw new ValidationError(invoice?"The invoice belongs to another party.":"Invoice not found or no longer active.",
            {reason:invoice?"invoiceParty":"invoiceMissing",row});
        }
        if (due.date.toISOString().slice(0,10)>input.date) {
          throw new ValidationError("Payment date cannot be before the invoice date.",{reason:"invoiceDate",row});
        }
        const previous=cumulative.get(key);
        cumulative.set(key,{amount:(previous?.amount ?? new D(0)).plus(amount),
          cash:(previous?.cash ?? new D(0)).plus(nonCash?0:amount),due,row});
      }
      const cash=account?"CASHBANK:"+account.id:null;
      const counterpart=settlement ? (receiving?"AR:":"AP:")+party!.id
        : (prefixes[line.category]??"EXPENSE")+":"+line.category+(advance?":"+party!.id:"");
      const debit=transfer ? "CASHBANK:"+destination!.id
        : discount ? (receiving?"CONTRA:discountGiven":counterpart)
          : receiving ? cash! : counterpart;
      const credit=transfer ? cash!
        : discount ? (receiving?counterpart:"CONTRA:discountReceived")
          : receiving ? counterpart : cash!;
      // Discount received settles a supplier payable, while discount given settles a customer receivable.
      const posting=applying ? (receiving
        ? {debit:"LIABILITY:advanceReceived:"+party!.id,credit:"AR:"+party!.id}
        : {debit:"AP:"+party!.id,credit:"ASSET:advancePaid:"+party!.id}) : opening ? (line.category==="openingDebit" ? {debit:cash!,credit:"EQUITY:opening"} : {debit:"EQUITY:opening",credit:cash!}) : discount ? (line.category==="discountReceived"
        ? {debit:"AP:"+party!.id,credit:"CONTRA:discountReceived"}
        : {debit:"CONTRA:discountGiven",credit:"AR:"+party!.id}) : {debit,credit};
      lines.push({ ...posting, amount, partyId:party?.id, partyName:party?.name ?? (line.partyName||null), invoiceId:due?.invoiceId,
        invoiceSerial:due?.serial, category:line.category, mode:line.mode, particulars:line.particulars,note:line.note });
    }
    for (const {amount,cash,due,row} of cumulative.values()) {
      if (amount.gt(due.outstanding)) {
        throw new ValidationError(due.outstanding.lte(0)?"This invoice is already fully paid.":"Payment exceeds the invoice outstanding.",
          {reason:due.outstanding.lte(0)?"fullyPaid":"outstanding",outstanding:due.outstanding.toFixed(2),row});
      }
      if (due.cashPaid.plus(cash).isNegative()) {
        throw new ValidationError("A reversal cannot exceed the cash already received or paid.",{reason:"reversal",row});
      }
    }
    const data={postedOn:date,
      accountId:opening||lines.some(l=>l.mode)?account?.id:null,destinationId:destination?.id ?? null,reference:input.reference||null,
      lines:{create:lines}};
    const current=old ? await tx.financeVoucher.update({where:{id:old.id},data:{...data,lines:{updateMany:{where:{supersededAt:null},data:{supersededAt:new Date()}},create:lines}},include:detail})
      : await tx.financeVoucher.create({data:{...data,requestId:input.requestId,businessId,direction:input.direction,createdById:actor.userId,
        number:1+((await tx.financeVoucher.aggregate({where:{businessId,direction:input.direction},_max:{number:true}}))._max.number ?? 0)},include:detail});
    if (old) await assertInvoiceCashBalances(tx,businessId,old.lines);
    await assertAdvanceBalances(tx,businessId,[...lines,...(old?.lines??[])].flatMap(line=>line.partyId?[line.partyId]:[]));
    await tx.financeRequest.create({data:{businessId,requestId:input.requestId,voucherId:current.id,fingerprint}});
    await auditVoucher(tx,actor,current.id,old?"correct_voucher":"post_voucher",old,current);
    return current;
}
export async function assertInvoiceCashBalances(
  tx: Prisma.TransactionClient,
  businessId: string,
  lines: {invoiceId:string|null;mode:string|null}[],
) {
  const invoiceIds = [...new Set(lines.flatMap(line => line.invoiceId && line.mode ? [line.invoiceId] : []))];
  if (!invoiceIds.length) return;
  const balances = await tx.financeLine.groupBy({
    by:["invoiceId","partyId","category"],
    where:{invoiceId:{in:invoiceIds},category:{in:["customerPayment","supplierPayment"]},mode:{not:null},
      supersededAt:null,voucher:{businessId,cancelledAt:null}},
    _sum:{amount:true},
  });
  if (balances.some(balance => balance._sum.amount?.isNegative())) {
    throw new ConflictError("This change would reverse more cash than was settled on an invoice.");
  }
}

export async function assertAdvanceBalances(tx:Prisma.TransactionClient,businessId:string,parties:string[]) {
  const ids=[...new Set(parties)];
  if (!ids.length) return;
  const [result]=await tx.$queryRaw<{violations:bigint}[]>`
    WITH entries AS (
      SELECT l.party_id,
        IF(l.category IN ('advanceReceived','applyCustomerAdvance'),'CUSTOMER','SUPPLIER') side,
        SUM(IF(l.category IN ('advanceReceived','advancePaid'),l.amount,-l.amount)) movement,v.posted_on day
      FROM finance_lines l JOIN finance_vouchers v ON v.id=l.voucher_id
      WHERE v.business_id=${businessId} AND v.cancelled_at IS NULL AND l.superseded_at IS NULL
        AND l.party_id IN (${Prisma.join(ids)}) AND l.category IN ('advanceReceived','advancePaid','applyCustomerAdvance','applySupplierAdvance')
      GROUP BY l.party_id,side,v.posted_on
    ), balances AS (
      SELECT SUM(movement) OVER (PARTITION BY party_id,side ORDER BY day ROWS UNBOUNDED PRECEDING) balance FROM entries
    ) SELECT COUNT(*) violations FROM balances WHERE balance<0`;
  if(Number(result.violations)>0) throw new ConflictError("This change exceeds the party's available recorded advance on that date.");
}

export async function auditVoucher(tx:Prisma.TransactionClient,actor:Actor,id:string,action:string,before:unknown,after:unknown) {
  await tx.auditLog.create({data:{businessId:actor.businessId,userId:actor.userId,actorName:actor.name,actorRole:actor.role,
    module:"accounting",action,entityType:"finance_voucher",entityId:id,description:"Accounting voucher",
    metadata:JSON.parse(JSON.stringify({before,after}))}});
}
