import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { ConflictError, ValidationError } from "../utils/errors.js";
import { lockMasterBusiness } from "./master-lock.js";

type Row=Record<string,unknown>;
export type ArchiveRows=Map<string,Row[]>;
const order=["goods","contacts","master_serials","finance_accounts","purchase_invoices","purchase_invoice_lines",
  "sales_invoices","sales_invoice_lines","inventory_lots","inventory_allocations","balance_items","wastage_movements",
  "carate_transactions","finance_vouchers","finance_lines","finance_requests","business_setups","audit_logs"];
const references:Record<string,string>={
  good_id:"goods",supplier_id:"contacts",customer_id:"contacts",contact_id:"contacts",party_id:"contacts",
  purchase_invoice_id:"purchase_invoices",purchase_line_id:"purchase_invoice_lines",
  sales_invoice_id:"sales_invoices",sales_line_id:"sales_invoice_lines",line_id:"sales_invoice_lines",
  lot_id:"inventory_lots",balance_item_id:"balance_items",account_id:"finance_accounts",destination_id:"finance_accounts",
  voucher_id:"finance_vouchers",
};
const userFields=new Set(["created_by_id","created_by_user_id","override_by_id","actor_id","user_id"]);
const identifiers=/^[a-z][a-z0-9_]*$/;
function identifier(value:string){
  if(!identifiers.test(value))throw new ValidationError("Invalid backup schema.");
  return Prisma.raw("\u0060"+value+"\u0060");
}

export async function requireCleanRestoreTarget(tx:Prisma.TransactionClient,businessId:string){
  const counts=await Promise.all([
    tx.good.count({where:{businessId}}),tx.contact.count({where:{businessId}}),
    tx.purchaseInvoice.count({where:{businessId}}),tx.salesInvoice.count({where:{businessId}}),
    tx.auditLog.count({where:{businessId,action:"BUSINESS_BACKUP_RESTORED"}}),
    tx.financeAccount.count({where:{businessId}}),tx.financeVoucher.count({where:{businessId}}),
    tx.$queryRaw<{total:bigint}[]>`SELECT COUNT(*) AS total FROM business_setups WHERE business_id=${businessId} AND finalized_at IS NOT NULL`,
  ]);
  if(counts.some(count=>Array.isArray(count)?Number(count[0]?.total)>0:count>0))
    throw new ConflictError("Choose a new, empty business. This business already contains records.");
}

// Join tables have no tenant column. Always scope them through their parent.
function businessScope(table:string,businessId:string):Prisma.Sql{
  switch(table){
    case "finance_lines":
      return Prisma.sql`voucher_id IN (SELECT id FROM finance_vouchers WHERE business_id=${businessId})`;
    case "wastage_movements":
      return Prisma.sql`balance_item_id IN (SELECT id FROM balance_items WHERE business_id=${businessId})`;
    default:
      return Prisma.sql`business_id=${businessId}`;
  }
}

export async function clearRestoreTarget(tx:Prisma.TransactionClient,businessId:string){
  for(const table of ["purchase_invoices","sales_invoices"])
    await tx.$executeRaw`UPDATE ${identifier(table)} SET replaces_id=NULL WHERE business_id=${businessId}`;
  for(const table of [...order].reverse()){
    // Preserve the destination’s activity log and account/security records.
    if(table==="audit_logs")continue;
    await tx.$executeRaw`DELETE FROM ${identifier(table)} WHERE ${businessScope(table,businessId)}`;
  }
}

function total(rows:Row[],column:string){
  return rows.reduce((sum,row)=>sum.plus(String(row[column]??0)),new Prisma.Decimal(0));
}

async function verifyRestored(tx:Prisma.TransactionClient,businessId:string,rows:ArchiveRows,counts:Record<string,number>,expectedPostings:Map<string,Prisma.Decimal>){
  for(const table of order){
    if(table==="audit_logs")continue;
    const [check]=await tx.$queryRaw<{total:bigint}[]>`SELECT COUNT(*) AS total FROM ${identifier(table)} WHERE ${businessScope(table,businessId)}`;
    if(Number(check.total)!==counts[table])throw new ValidationError("Restored record count did not match "+table+".");
  }
  for(const [table,columns] of [
    ["inventory_lots",["remaining_quantity","remaining_weight","remaining_cost"]],
    ["finance_lines",["amount"]],
  ] as const){
    for(const column of columns){
      const [check]=await tx.$queryRaw<{total:Prisma.Decimal}[]>`SELECT COALESCE(SUM(${identifier(column)}),0) AS total
        FROM ${identifier(table)} WHERE ${businessScope(table,businessId)}`;
      if(!total(rows.get(table)??[],column).equals(check.total))
        throw new ValidationError("Restored totals did not match "+table+".");
    }
  }
  const actual=await tx.$queryRaw<{posting:string;balance:Prisma.Decimal}[]>`SELECT posting,SUM(movement) AS balance FROM (
    SELECT debit AS posting,amount AS movement FROM finance_lines WHERE ${businessScope("finance_lines",businessId)}
    UNION ALL
    SELECT credit AS posting,-amount AS movement FROM finance_lines WHERE ${businessScope("finance_lines",businessId)}
  ) movements GROUP BY posting`;
  if(actual.length!==expectedPostings.size||actual.some(row=>!expectedPostings.get(row.posting)?.equals(row.balance)))
    throw new ValidationError("Restored account balances did not match the archive.");
}

export async function restoreArchive(tx:Prisma.TransactionClient,businessId:string,actorId:string,sourceId:string,rows:ArchiveRows,replacing=false){
  await lockMasterBusiness(tx,businessId);
  if(!replacing)await requireCleanRestoreTarget(tx,businessId);
  const existingActors=sourceId===businessId?new Set((await tx.user.findMany({where:{businessId},select:{id:true}})).map(user=>user.id)):new Set<string>();
  const ids=new Map<string,Map<string,string>>();
  for(const table of order){
    const entries=new Map<string,string>();
    for(const row of rows.get(table)??[]){
      if("business_id" in row && row.business_id!==sourceId)throw new ValidationError("Archive contains an out-of-scope record.");
      if("id" in row && table!=="carate_transactions"){
        const key=row.id;
        if(typeof key!=="string"||entries.has(key))throw new ValidationError("Archive contains an invalid or duplicate ID.");
        entries.set(key,randomUUID());
      }
    }
    ids.set(table,entries);
  }
  function mapId(table:string,value:unknown){
    if(value==null)return null;
    const id=typeof value==="string"?ids.get(table)?.get(value):undefined;
    if(!id)throw new ValidationError("Archive is missing a related record in "+table+".");
    return id;
  }
  function posting(value:unknown){
    if(typeof value!=="string")throw new ValidationError("Invalid financial posting.");
    const match=/^(CASHBANK|AR|AP|ASSET:advancePaid|LIABILITY:advanceReceived):(.+)$/.exec(value);
    return match?match[1]+":"+mapId(match[1]==="CASHBANK"?"finance_accounts":"contacts",match[2]):value;
  }
  const catalog=await tx.$queryRaw<{name:string;columnName:string;kind:string}[]>`SELECT TABLE_NAME AS name,COLUMN_NAME AS columnName,DATA_TYPE AS kind
    FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (${Prisma.join(order)})`;
  const schema=new Map(order.map(table=>[table,new Map(catalog.filter(entry=>entry.name===table).map(entry=>[entry.columnName,entry.kind]))]));
  const fixups:{table:string;id:string;parent:string}[]=[];
  const counts:Record<string,number>={};
  const expectedPostings=new Map<string,Prisma.Decimal>();
  await tx.$executeRaw`DELETE FROM business_setups WHERE business_id=${businessId} AND finalized_at IS NULL`;
  for(const table of order){
    counts[table]=0;
    const fields=schema.get(table)!;
    for(const entry of rows.get(table)??[]){
      const row={...entry};
      if(table==="carate_transactions")delete row.id;
      else if("id" in row)row.id=mapId(table,row.id);
      if("business_id" in row)row.business_id=businessId;
      if(row.replaces_id!=null){
        fixups.push({table,id:String(row.id),parent:mapId(table,row.replaces_id)!});
        row.replaces_id=null;
      }
      for(const [column,value] of Object.entries(row)){
        if(!fields.has(column))throw new ValidationError("The backup schema is incompatible with "+table+".");
        if(value==null)continue;
        if(userFields.has(column))row[column]=typeof value==="string"&&existingActors.has(value)?value:actorId;
        else if(references[column])row[column]=mapId(references[column],value);
        else if(table==="finance_lines" && column==="invoice_id"){
          const matches=["purchase_invoices","sales_invoices"].filter(target=>ids.get(target)?.has(String(value)));
          if(matches.length!==1)throw new ValidationError("An accounting allocation has an invalid invoice reference.");
          row[column]=mapId(matches[0],value);
        }else if(table==="finance_lines" && (column==="credit"||column==="debit"))row[column]=posting(value);
        else if(fields.get(column)==="json")row[column]=JSON.stringify(value);
        else if(typeof value==="string"&&["date","datetime","timestamp"].includes(fields.get(column)!)){
          const iso=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value);
          if(iso)row[column]=fields.get(column)==="date"?value.slice(0,10):value.replace("T"," ").slice(0,-1);
        }
      }
      if(table==="business_setups"&&row.draft){
        const draft=JSON.parse(String(row.draft));
        for(const balance of draft.balances??[])if(ids.get("finance_accounts")?.has(balance.accountId))balance.accountId=mapId("finance_accounts",balance.accountId);
        row.draft=JSON.stringify(draft);
      }
      if(table==="audit_logs"){
        if(row.module==="backup")continue;
        const targets=[...ids.values()].filter(map=>map.has(String(row.entity_id)));
        if(targets.length===1)row.entity_id=targets[0].get(String(row.entity_id));
      }
      if(table==="finance_lines"){
        const amount=new Prisma.Decimal(String(row.amount));
        for(const [account,change] of [[String(row.debit),amount],[String(row.credit),amount.neg()]] as const)
          expectedPostings.set(account,(expectedPostings.get(account)??new Prisma.Decimal(0)).plus(change));
      }
      const keys=Object.keys(row);
      await tx.$executeRaw`INSERT INTO ${identifier(table)} (${Prisma.join(keys.map(identifier))}) VALUES (${Prisma.join(keys.map(key=>row[key]))})`;
      counts[table]++;
    }
  }
  for(const {table,id,parent} of fixups)
    await tx.$executeRaw`UPDATE ${identifier(table)} SET replaces_id=${parent} WHERE id=${id} AND business_id=${businessId}`;
  await verifyRestored(tx,businessId,rows,counts,expectedPostings);
  return counts;
}
