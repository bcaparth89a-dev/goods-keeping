import { Prisma } from "@prisma/client";
import { duesSource, indiaDay } from "./finance.service.js";

const sql = Prisma.sql;
const empty = Prisma.empty;
export const analyticsDatasets = [
  "sales", "purchases", "customers", "suppliers", "stock", "received", "paid",
  "cash", "bank", "profit", "discounts", "wastage", "china", "marka",
  "receivables", "payables", "activity", "saleStatus", "purchaseStatus", "stockMovement", "repeatSales", "expenses", "catalog",
] as const;
export type Dataset = typeof analyticsDatasets[number];
export type Scope = { business: string; from: string; to: string; hideSalesCost?: boolean };

const defaults = {
  hour: sql`NULL`, party: sql`NULL`, partyId: sql`NULL`, goods: sql`NULL`, goodsId: sql`NULL`,
  actor: sql`NULL`, actorId: sql`NULL`, mode: sql`NULL`, category: sql`NULL`, detail: sql`NULL`,
  entityId: sql`NULL`, entityType: sql`NULL`, document: sql`NULL`, reference: sql`NULL`,
  amount: sql`0`, quantity: sql`0`, weight: sql`0`, discount: sql`0`, cost: sql`NULL`,
  rate: sql`NULL`, unit: sql`NULL`,
};
type Columns = Partial<typeof defaults> & { id: Prisma.Sql; day: Prisma.Sql };

function source(columns: Columns, from: Prisma.Sql, where: Prisma.Sql) {
  const entries = Object.entries({ ...defaults, ...columns });
  return sql`SELECT ${Prisma.join(entries.map(([key, value]) => sql`${value} AS ${Prisma.raw(key)}`))}
    FROM ${from} WHERE ${where}`;
}

function invoices(scope: Scope, sale: boolean, discounts = false, status = false) {
  const table = sale ? sql`sales_invoices` : sql`purchase_invoices`;
  const lines = sale ? sql`sales_invoice_lines` : sql`purchase_invoice_lines`;
  const link = sale ? sql`l.sales_invoice_id` : sql`l.purchase_invoice_id`;
  const { business, from, to } = scope;
  if (status) return source({
    id: sql`i.id`, day: sql`i.invoice_date`, entityId: sql`i.id`, entityType: sql`${sale ? "sales" : "purchases"}`,
    document: sql`COALESCE(i.invoice_number,CONCAT('#',i.serial_number))`, category: sql`i.status`,
    actor: sql`u.name`, actorId: sql`i.created_by_user_id`, amount: sql`i.net_amount`,
  }, sql`${table} i LEFT JOIN users u ON u.id=i.created_by_user_id`,
  sql`i.business_id=${business} AND i.invoice_date BETWEEN ${from} AND ${to}`);
  return source({
    id: sql`l.id`, day: sql`i.invoice_date`, hour: sql`HOUR(DATE_ADD(i.created_timestamp, INTERVAL 330 MINUTE))`,
    party: sql`l.customer_name`, partyId: sql`COALESCE(l.contact_id,i.contact_id)`,
    goods: sql`l.item_name`, goodsId: sql`l.good_id`, actor: sql`u.name`, actorId: sql`i.created_by_user_id`,
    entityId: sql`i.id`, entityType: sql`${sale ? "sales" : "purchases"}`,
    document: sql`COALESCE(i.invoice_number,CONCAT('#',i.serial_number))`,
    category: sql`${discounts ? "Invoice line discount" : sale ? "Sales" : "Purchases"}`,
    amount: discounts ? sql`l.less` : sql`l.amount-l.less`, quantity: sql`l.quantity`, weight: sql`l.weight`,
    discount: sql`l.less`, rate: sql`l.rate`, unit: sql`l.per`,
    cost: sale && !scope.hideSalesCost ? sql`(SELECT IF(SUM(a.quantity)=l.quantity AND SUM(a.weight)=l.weight,SUM(a.purchase_cost),NULL)
      FROM inventory_allocations a WHERE a.business_id=i.business_id AND a.sales_line_id=l.id AND a.reversed_at IS NULL)` : sql`NULL`,
  }, sql`${table} i JOIN ${lines} l ON ${link}=i.id AND l.business_id=i.business_id
    LEFT JOIN users u ON u.id=i.created_by_user_id`,
  sql`i.business_id=${business} AND i.status='COMPLETED' AND i.invoice_date BETWEEN ${from} AND ${to}
    ${discounts ? sql`AND l.less<>0` : empty}`);
}

function finance(scope: Scope, variant: "received" | "paid" | "profit" | "discounts" | "expenses") {
  const direction = variant === "received" ? "IN" : "OUT";
  const inPeriod = sql`v.posted_on BETWEEN ${scope.from} AND ${scope.to}`;
  const filter = variant === "profit"
    ? sql`(l.credit LIKE 'INCOME:%' OR l.debit LIKE 'EXPENSE:%' OR l.category='discountGiven')`
    : variant === "discounts" ? sql`l.category='discountGiven'` : variant === "expenses"
      ? sql`v.direction='OUT' AND l.debit LIKE 'EXPENSE:%'` : sql`v.direction=${direction} AND l.mode IS NOT NULL`;
  return source({
    id: sql`l.id`, day: sql`v.posted_on`, hour: sql`HOUR(DATE_ADD(v.posted_at, INTERVAL 330 MINUTE))`,
    party: sql`l.party_name`, partyId: sql`l.party_id`, actor: sql`u.name`, actorId: sql`v.created_by_id`,
    document: sql`CONCAT(IF(v.direction='IN','R-','P-'),LPAD(v.number,GREATEST(3,LENGTH(v.number)), '0'))`,
    entityId: sql`v.id`, entityType: sql`IF(v.direction='IN','received','paid')`, mode: sql`l.mode`,
    category: variant === "profit" ? sql`CASE WHEN l.debit LIKE 'EXPENSE:%' THEN 'Operating expenses'
      WHEN l.category='discountGiven' THEN 'Settlement discounts' ELSE 'Other recorded income' END`
      : variant === "discounts" ? sql`'Settlement discount'` : sql`l.category`,
    amount: variant === "profit" ? sql`IF(l.debit LIKE 'EXPENSE:%' OR l.category='discountGiven',-l.amount,l.amount)` : sql`l.amount`,
    discount: variant === "discounts" ? sql`l.amount` : sql`0`,
    reference: sql`v.reference`, detail: sql`COALESCE(NULLIF(l.particulars,''),l.note)`,
  }, sql`finance_vouchers v JOIN finance_lines l ON l.voucher_id=v.id
    LEFT JOIN users u ON u.id=v.created_by_id`,
  sql`v.business_id=${scope.business} AND v.cancelled_at IS NULL AND l.superseded_at IS NULL AND ${inPeriod} AND ${filter}`);
}

function ledger(scope: Scope, kind: "CASH" | "BANK") {
  function side(debit: boolean) {
    const posting = debit ? sql`l.debit` : sql`l.credit`;
    return source({
      id: sql`CONCAT(l.id,${debit ? ":d" : ":c"})`, day: sql`v.posted_on`, party: sql`a.name`,
      partyId: sql`a.id`, actor: sql`u.name`, actorId: sql`v.created_by_id`, mode: sql`l.mode`,
      category: sql`CASE WHEN v.direction='TRANSFER' THEN 'Transfers' WHEN v.direction='OPENING' THEN 'Opening balance'
        ELSE ${debit ? "Inflow" : "Outflow"} END`,
      document: sql`CONCAT(CASE v.direction WHEN 'IN' THEN 'R' WHEN 'OUT' THEN 'P' WHEN 'TRANSFER' THEN 'T' ELSE 'O' END,
        '-',LPAD(v.number,GREATEST(3,LENGTH(v.number)),'0'))`, entityId: sql`v.id`,
      entityType: sql`CASE v.direction WHEN 'IN' THEN 'received' WHEN 'OUT' THEN 'paid' ELSE LOWER(v.direction) END`,
      amount: debit ? sql`l.amount` : sql`-l.amount`, reference: sql`v.reference`, detail: sql`l.particulars`,
    }, sql`finance_vouchers v JOIN finance_lines l ON l.voucher_id=v.id
      JOIN finance_accounts a ON a.id=SUBSTRING(${posting},10) AND a.business_id=v.business_id
      LEFT JOIN users u ON u.id=v.created_by_id`,
    sql`v.business_id=${scope.business} AND v.cancelled_at IS NULL AND l.superseded_at IS NULL
      AND v.posted_on BETWEEN ${scope.from} AND ${scope.to} AND a.kind=${kind} AND ${posting} LIKE 'CASHBANK:%'`);
  }
  return sql`${side(true)} UNION ALL ${side(false)}`;
}

function outstanding(scope: Scope, sale: boolean) {
  const kind = sale ? "sales" : "purchases";
  const table = sale ? sql`sales_invoices` : sql`purchase_invoices`;
  return source({
    id: sql`CONCAT(d.invoiceId,':',d.partyId)`, day: sql`d.date`, party: sql`d.partyName`, partyId: sql`d.partyId`,
    document: sql`COALESCE(i.invoice_number,CONCAT('#',d.serial))`, entityId: sql`d.invoiceId`, entityType: sql`${kind}`,
    category: sql`CASE WHEN d.outstanding<=0 THEN 'Paid' WHEN d.settled>0 THEN 'Partially paid' ELSE 'Unpaid' END`,
    detail: sql`CASE WHEN DATEDIFF(${indiaDay()},d.date)<=30 THEN '0–30 days' WHEN DATEDIFF(${indiaDay()},d.date)<=60 THEN '31–60 days'
      WHEN DATEDIFF(${indiaDay()},d.date)<=90 THEN '61–90 days' ELSE '91+ days' END`,
    amount: sql`d.outstanding`, cost: sql`d.net`, discount: sql`d.credits`,
  }, sql`(${duesSource(sale ? "IN" : "OUT", scope.business)}) d JOIN ${table} i ON i.id=d.invoiceId AND i.business_id=${scope.business}`,
  sql`d.date BETWEEN ${scope.from} AND ${scope.to}`);
}

export function analyticsSource(dataset: Dataset, scope: Scope): Prisma.Sql {
  const { business, from, to } = scope;
  switch (dataset) {
    case "sales": return invoices(scope, true);
    case "purchases": return invoices(scope, false);
    case "saleStatus": return invoices(scope, true, false, true);
    case "purchaseStatus": return invoices(scope, false, false, true);
    case "received":
    case "paid":
    case "expenses": return finance(scope, dataset);
    case "cash":
    case "bank": return ledger(scope, dataset === "cash" ? "CASH" : "BANK");
    case "profit": return sql`${invoices(scope, true)} UNION ALL ${finance(scope, "profit")}`;
    case "discounts": return sql`${invoices(scope, true, true)} UNION ALL ${finance(scope, "discounts")}`;
    case "repeatSales": {
      const sales=invoices(scope,true);
      return sql`WITH sales_rows AS (${sales}), repeat_parties AS (
        SELECT partyId FROM sales_rows WHERE partyId IS NOT NULL GROUP BY partyId HAVING COUNT(DISTINCT entityId)>1
      ) SELECT sales_rows.* FROM sales_rows JOIN repeat_parties USING (partyId)`;
    }
    case "catalog": return source({
      id:sql`g.id`,day:sql`DATE(DATE_ADD(g.created_at,INTERVAL 330 MINUTE))`,goods:sql`g.name`,goodsId:sql`g.id`,
      entityId:sql`g.id`,entityType:sql`'goods'`,category:sql`IF(balance.good_id IS NULL,'No available stock','In stock')`,
      quantity:sql`COALESCE(balance.quantity,0)`,weight:sql`COALESCE(balance.weight,0)`,amount:sql`COALESCE(balance.amount,0)`,
    }, sql`goods g LEFT JOIN (
      SELECT good_id,SUM(remaining_quantity) quantity,SUM(remaining_weight) weight,SUM(remaining_cost) amount
      FROM inventory_lots WHERE business_id=${business} AND reversed_at IS NULL AND (remaining_quantity>0 OR remaining_weight>0)
      GROUP BY good_id
    ) balance ON balance.good_id=g.id`, sql`g.business_id=${business} AND g.archived_at IS NULL`);
    case "receivables":
    case "payables": return outstanding(scope, dataset === "receivables");
    case "stockMovement": {
      const inbound=source({
        id:sql`lot.id`, day:sql`lot.purchase_date`, category:sql`'Stock in'`,
        goods:sql`g.name`, goodsId:sql`lot.good_id`, party:sql`c.name`, partyId:sql`lot.supplier_id`,
        quantity:sql`lot.original_quantity`, weight:sql`lot.original_weight`, amount:sql`lot.purchase_amount`,
        entityId:sql`i.id`, entityType:sql`'purchases'`, document:sql`COALESCE(i.invoice_number,CONCAT('#',i.serial_number))`,
      }, sql`inventory_lots lot JOIN goods g ON g.id=lot.good_id AND g.business_id=lot.business_id
        JOIN purchase_invoices i ON i.id=lot.purchase_invoice_id AND i.business_id=lot.business_id
        LEFT JOIN contacts c ON c.id=lot.supplier_id AND c.business_id=lot.business_id`,
      sql`lot.business_id=${business} AND lot.reversed_at IS NULL AND lot.purchase_date BETWEEN ${from} AND ${to}`);
      const outbound=source({
        id:sql`a.id`, day:sql`a.sale_date`, category:sql`'Stock sold'`,
        goods:sql`g.name`, goodsId:sql`lot.good_id`, party:sql`c.name`, partyId:sql`a.customer_id`,
        quantity:sql`-a.quantity`, weight:sql`-a.weight`, amount:sql`-a.purchase_cost`,
        entityId:sql`i.id`, entityType:sql`'sales'`, document:sql`COALESCE(i.invoice_number,CONCAT('#',i.serial_number))`,
      }, sql`inventory_allocations a JOIN inventory_lots lot ON lot.id=a.lot_id AND lot.business_id=a.business_id
        JOIN goods g ON g.id=lot.good_id AND g.business_id=lot.business_id
        JOIN sales_invoices i ON i.id=a.sales_invoice_id AND i.business_id=a.business_id
        LEFT JOIN contacts c ON c.id=a.customer_id AND c.business_id=a.business_id`,
      sql`a.business_id=${business} AND a.reversed_at IS NULL AND a.sale_date BETWEEN ${from} AND ${to}`);
      const losses=source({
        id:sql`w.id`, day:sql`w.recorded_date`, category:sql`'Wastage'`,
        goods:sql`g.name`, goodsId:sql`w.good_id`, party:sql`c.name`, partyId:sql`w.supplier_id`,
        quantity:sql`-w.quantity`, weight:sql`-w.weight`, amount:sql`-w.inventory_cost`,
        entityId:sql`w.id`, entityType:sql`'wastage'`, document:sql`CONCAT('#',w.serial_number)`, reference:sql`w.lot_id`,
      }, sql`balance_items w JOIN goods g ON g.id=w.good_id AND g.business_id=w.business_id
        LEFT JOIN contacts c ON c.id=w.supplier_id AND c.business_id=w.business_id`,
      sql`w.business_id=${business} AND w.cancelled_at IS NULL AND w.recorded_date BETWEEN ${from} AND ${to}`);
      return sql`${inbound} UNION ALL ${outbound} UNION ALL ${losses}`;
    }
    case "customers":
    case "suppliers": {
      const sale = dataset === "customers";
      const invoice = sale ? sql`sales_invoices` : sql`purchase_invoices`;
      const line = sale ? sql`sales_invoice_lines` : sql`purchase_invoice_lines`;
      const link = sale ? sql`l.sales_invoice_id` : sql`l.purchase_invoice_id`;
      const localDay = sql`DATE(DATE_ADD(c.created_at, INTERVAL 330 MINUTE))`;
      return source({
        id: sql`c.id`, day: localDay, party: sql`c.name`, partyId: sql`c.id`,
        entityId: sql`c.id`, entityType: sql`'party'`, amount: sql`1`,
        category: sql`IF(EXISTS(SELECT 1 FROM ${line} l JOIN ${invoice} i ON i.id=${link} AND i.business_id=l.business_id
          WHERE l.business_id=c.business_id AND COALESCE(l.contact_id,i.contact_id)=c.id AND i.status='COMPLETED'
            AND i.invoice_date BETWEEN ${from} AND ${to}), 'Active in period','No invoices in period')`,
      }, sql`contacts c`,
      sql`c.business_id=${business} AND c.archived_at IS NULL AND c.type IN (${sale ? "CUSTOMER" : "SUPPLIER"},'BOTH')`);
    }
    case "stock": return source({
      id: sql`lot.id`, day: sql`lot.purchase_date`, party: sql`c.name`, partyId: sql`lot.supplier_id`,
      goods: sql`g.name`, goodsId: sql`lot.good_id`, document: sql`COALESCE(i.invoice_number,CONCAT('#',i.serial_number))`,
      entityId: sql`i.id`, entityType: sql`'purchases'`, quantity: sql`lot.remaining_quantity`, weight: sql`lot.remaining_weight`,
      amount: sql`lot.remaining_cost`, rate: sql`lot.purchase_rate`, unit: sql`lot.per`,
      category: sql`CASE WHEN DATEDIFF(${indiaDay()},lot.purchase_date)<=30 THEN '0–30 days'
        WHEN DATEDIFF(${indiaDay()},lot.purchase_date)<=60 THEN '31–60 days' WHEN DATEDIFF(${indiaDay()},lot.purchase_date)<=90 THEN '61–90 days' ELSE '91+ days' END`,
    }, sql`inventory_lots lot JOIN goods g ON g.id=lot.good_id AND g.business_id=lot.business_id
      JOIN purchase_invoices i ON i.id=lot.purchase_invoice_id AND i.business_id=lot.business_id
      LEFT JOIN contacts c ON c.id=lot.supplier_id AND c.business_id=lot.business_id`,
    sql`lot.business_id=${business} AND lot.reversed_at IS NULL AND (lot.remaining_quantity>0 OR lot.remaining_weight>0)`);
    case "wastage": return source({
      id: sql`w.id`, day: sql`w.recorded_date`, party: sql`c.name`, partyId: sql`w.supplier_id`,
      goods: sql`g.name`, goodsId: sql`w.good_id`, entityId: sql`w.id`, entityType: sql`'wastage'`,
      document: sql`CONCAT('#',w.serial_number)`, actor: sql`u.name`, actorId: sql`w.created_by_id`,
      amount: sql`w.loss`, cost: sql`w.inventory_cost`, quantity: sql`w.quantity`, weight: sql`w.weight`,
      reference: sql`w.lot_id`, detail: sql`w.reason`, rate: sql`w.rate`, unit: sql`w.per`,
    }, sql`balance_items w JOIN goods g ON g.id=w.good_id AND g.business_id=w.business_id
      LEFT JOIN contacts c ON c.id=w.supplier_id AND c.business_id=w.business_id LEFT JOIN users u ON u.id=w.created_by_id`,
    sql`w.business_id=${business} AND w.cancelled_at IS NULL AND w.recorded_date BETWEEN ${from} AND ${to}`);
    case "china":
    case "marka": return source({
      id: sql`CAST(t.id AS CHAR)`, day: sql`t.original_date`, party: sql`l.customer_name`,
      partyId: sql`COALESCE(l.contact_id,i.contact_id)`, goods: sql`l.item_name`, goodsId: sql`l.good_id`,
      category: sql`t.direction`, detail: sql`t.carate_type`, quantity: sql`t.quantity`,
      amount: sql`IF(UPPER(t.direction)='GIVEN',t.quantity,-t.quantity)`,
      entityId: sql`i.id`, entityType: sql`'sales'`, document: sql`COALESCE(i.invoice_number,CONCAT('#',i.serial_number))`,
    }, sql`carate_transactions t JOIN sales_invoice_lines l ON l.id=t.line_id AND l.business_id=t.business_id
      JOIN sales_invoices i ON i.id=l.sales_invoice_id AND i.business_id=t.business_id`,
    sql`t.business_id=${business} AND t.reversed_at IS NULL AND i.status='COMPLETED'
      AND t.carate_type=${dataset.toUpperCase()} AND t.original_date BETWEEN ${from} AND ${to}`);
    case "activity": {
      const day = sql`DATE(DATE_ADD(a.created_at,INTERVAL 330 MINUTE))`;
      return source({
        id: sql`a.id`, day, actor: sql`a.actor_name`, actorId: sql`a.user_id`,
        category: sql`a.module`, reference: sql`a.action`, detail: sql`a.description`, amount: sql`1`,
      }, sql`audit_logs a`, sql`a.business_id=${business}
        AND a.created_at>=DATE_SUB(${from}, INTERVAL 330 MINUTE)
        AND a.created_at<DATE_SUB(DATE_ADD(${to}, INTERVAL 1 DAY), INTERVAL 330 MINUTE)`);
    }
  }
}
