
import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { requirePermission } from "../middleware/auth.middleware.js";
import { sendError, sendSuccess } from "../utils/response.js";

const date = z.string().date().optional();
const page = z.coerce.number().int().min(1).max(100000).default(1);
const text = z.string().trim().max(160).optional();
const queries = z.object({
  page, from: date, to: date, supplier: text, customer: text, invoice: text,
  section: z.enum(["overview","purchase","sale","waste","lots","suppliers","customers"]).default("overview"),
  kind: z.enum(["purchase","sale","waste","opening","reversals"]).optional(),
  sort: z.enum(["newest","oldest"]).default("newest"),
  limit: z.coerce.number().int().min(1).max(1000).default(20),
});
const inventoryView = requirePermission("inventory:view");
const ist = (column: Prisma.Sql) => Prisma.sql`DATE(DATE_ADD(${column}, INTERVAL 330 MINUTE))`;

function eventSource(business: string, good: string) {
  return Prisma.sql`
    SELECT CONCAT('P',l.id) eventId, 'purchase' kind, i.invoice_date day, l.created_at happened, 0 priority,
      i.id invoiceId, i.serial_number serial, COALESCE(lot.supplier_id,l.contact_id,i.contact_id) partyId, l.customer_name party,
      COALESCE(lot.supplier_id,l.contact_id) supplierId, l.customer_name supplier, NULL customer,
      lot.id lotId, NULL relatedId, l.quantity qty, l.weight kg, l.rate rate, l.per basis, l.goods_unit unit,
      l.amount amount, NULL cost, l.note note, l.carate_given given, l.carate_received received, i.status status,
      IF(lot.id IS NOT NULL AND lot.reconciled_at IS NULL, l.quantity, 0) deltaQ,
      IF(lot.id IS NOT NULL AND lot.reconciled_at IS NULL, l.weight, 0) deltaW,
      i.invoice_date lotDay, l.created_at lotOrder
    FROM purchase_invoice_lines l JOIN purchase_invoices i ON i.id=l.purchase_invoice_id AND i.business_id=l.business_id
    LEFT JOIN inventory_lots lot ON lot.purchase_line_id=l.id AND lot.business_id=l.business_id
    WHERE l.business_id=${business} AND COALESCE(lot.good_id,l.good_id)=${good}
    UNION ALL
    SELECT CONCAT('O',lot.id),'opening',${ist(Prisma.sql`lot.reconciled_at`)},lot.reconciled_at,0,
      i.id,i.serial_number,lot.supplier_id,l.customer_name,lot.supplier_id,l.customer_name,NULL,lot.id,NULL,
      lot.opening_quantity,lot.opening_weight,lot.purchase_rate,lot.per,l.goods_unit,lot.opening_cost,NULL,l.note,NULL,NULL,'COMPLETED',
      lot.opening_quantity,lot.opening_weight,lot.purchase_date,lot.created_at
    FROM inventory_lots lot JOIN purchase_invoice_lines l ON l.id=lot.purchase_line_id JOIN purchase_invoices i ON i.id=lot.purchase_invoice_id
    WHERE lot.business_id=${business} AND lot.good_id=${good} AND lot.reconciled_at IS NOT NULL
    UNION ALL
    SELECT CONCAT('PR',lot.id),'purchaseReversal',${ist(Prisma.sql`lot.reversed_at`)},lot.reversed_at,1,
      i.id,i.serial_number,lot.supplier_id,l.customer_name,lot.supplier_id,l.customer_name,NULL,lot.id,NULL,
      lot.original_quantity,lot.original_weight,lot.purchase_rate,lot.per,l.goods_unit,l.amount,NULL,NULL,NULL,NULL,'COMPLETED',
      -lot.original_quantity,-lot.original_weight,lot.purchase_date,lot.created_at
    FROM inventory_lots lot JOIN purchase_invoice_lines l ON l.id=lot.purchase_line_id JOIN purchase_invoices i ON i.id=lot.purchase_invoice_id
    WHERE lot.business_id=${business} AND lot.good_id=${good} AND lot.reversed_at IS NOT NULL AND lot.reconciled_at IS NULL
    UNION ALL
    SELECT CONCAT(IF(r.is_reversal,'SR','S'),a.id),IF(r.is_reversal,'saleReversal','sale'),
      IF(r.is_reversal,${ist(Prisma.sql`a.reversed_at`)},a.sale_date),IF(r.is_reversal,a.reversed_at,a.created_at),1,
      i.id,i.serial_number,a.customer_id,l.customer_name,lot.supplier_id,p.customer_name,l.customer_name,lot.id,a.id,
      a.quantity,a.weight,a.sale_rate,COALESCE(a.intended_selling_per,l.per),p.goods_unit,a.sale_amount,a.purchase_cost,l.note,NULL,NULL,
      IF(r.is_reversal,'COMPLETED',i.status),IF(r.is_reversal,a.quantity,-a.quantity),IF(r.is_reversal,a.weight,-a.weight),lot.purchase_date,lot.created_at
    FROM inventory_allocations a JOIN inventory_lots lot ON lot.id=a.lot_id AND lot.business_id=a.business_id
    JOIN purchase_invoice_lines p ON p.id=lot.purchase_line_id JOIN sales_invoice_lines l ON l.id=a.sales_line_id
    JOIN sales_invoices i ON i.id=a.sales_invoice_id CROSS JOIN (SELECT 0 AS is_reversal UNION ALL SELECT 1) r
    WHERE a.business_id=${business} AND lot.good_id=${good} AND (r.is_reversal=0 OR a.reversed_at IS NOT NULL)
    UNION ALL
    SELECT CONCAT('LS',l.id),'legacySale',i.invoice_date,l.created_at,1,i.id,i.serial_number,COALESCE(l.contact_id,i.contact_id),l.customer_name,NULL,NULL,l.customer_name,NULL,NULL,
      l.quantity,l.weight,l.rate,l.per,l.goods_unit,l.amount,NULL,l.note,NULL,NULL,i.status,0,0,i.invoice_date,l.created_at
    FROM sales_invoice_lines l JOIN sales_invoices i ON i.id=l.sales_invoice_id AND i.business_id=l.business_id
    WHERE l.business_id=${business} AND l.good_id=${good} AND NOT EXISTS(SELECT 1 FROM inventory_allocations a WHERE a.sales_line_id=l.id)
    UNION ALL
    SELECT CONCAT('W',w.id),IF(w.kind='REVERSAL','wasteReversal','waste'),
      IF(w.kind='REVERSAL',${ist(Prisma.sql`w.created_at`)},w.recorded_date),w.created_at,1,
      i.id,i.serial_number,b.supplier_id,l.customer_name,b.supplier_id,l.customer_name,NULL,b.lot_id,b.id,
      w.quantity,w.weight,b.rate,b.per,l.goods_unit,w.loss,w.inventory_cost,w.reason,NULL,NULL,'COMPLETED',
      IF(w.kind='REVERSAL',w.quantity,-w.quantity),IF(w.kind='REVERSAL',w.weight,-w.weight),w.recorded_date,w.created_at
    FROM wastage_movements w JOIN balance_items b ON b.id=w.balance_item_id
    JOIN purchase_invoice_lines l ON l.id=b.purchase_line_id JOIN purchase_invoices i ON i.id=b.purchase_invoice_id
    WHERE b.business_id=${business} AND b.good_id=${good}`;
}

const serializable = (value: unknown) => JSON.parse(JSON.stringify(value, (_, v) => typeof v === "bigint" ? v.toString() : v)) as unknown;

export async function goodsLedgerRoutes(app: FastifyInstance) {
  app.get("/goods-ledger", { preHandler: inventoryView }, async (request, reply) => {
    const query = z.object({ page, search: text, stock: z.enum(["all","available","depleted"]).default("all"),
      kind: z.enum(["purchase","sale","waste","opening","reversals"]).optional(),
  sort: z.enum(["name","serial"]).default("name") }).safeParse(request.query);
    if (!query.success) return sendError(reply,"Invalid goods filters.",400);
    const f = query.data;
    const business = request.userSession!.businessId!;
    const pattern = "%" + f.search + "%";
    const where = Prisma.sql`g.business_id=${business}
      ${f.search ? Prisma.sql`AND (g.name LIKE ${pattern} OR CAST(g.serial_number AS CHAR)=${f.search.replace(/^#/,"")})` : Prisma.empty}
      ${f.stock === "all" ? Prisma.empty : Prisma.sql`AND ${f.stock === "available" ? Prisma.empty : Prisma.sql`NOT`}
        EXISTS(SELECT 1 FROM inventory_lots a WHERE a.good_id=g.id AND a.business_id=g.business_id AND a.reversed_at IS NULL AND (a.remaining_quantity>0 OR a.remaining_weight>0))`}`;
    const order = f.sort === "serial" ? Prisma.sql`g.serial_number,g.id` : Prisma.sql`g.name,g.id`;
    const [rows, count] = await prisma.$transaction([
      prisma.$queryRaw`
        WITH selected AS (SELECT g.id,g.name,g.serial_number serial,g.unit FROM goods g WHERE ${where}
          ORDER BY ${order} LIMIT 20 OFFSET ${(f.page - 1) * 20})
        SELECT g.*,
          COALESCE((SELECT SUM(l.quantity) FROM purchase_invoice_lines l JOIN purchase_invoices i ON i.id=l.purchase_invoice_id
            LEFT JOIN inventory_lots lot ON lot.purchase_line_id=l.id
            WHERE l.business_id=${business} AND COALESCE(lot.good_id,l.good_id)=g.id AND i.status='COMPLETED'),0) purchased,
          COALESCE((SELECT SUM(a.quantity) FROM inventory_allocations a JOIN inventory_lots l ON l.id=a.lot_id
            WHERE a.business_id=${business} AND l.good_id=g.id AND a.reversed_at IS NULL),0) sold,
          COALESCE((SELECT SUM(b.quantity) FROM balance_items b WHERE b.business_id=${business} AND b.good_id=g.id AND b.cancelled_at IS NULL),0) wasted,
          COALESCE((SELECT SUM(l.remaining_quantity) FROM inventory_lots l WHERE l.business_id=${business} AND l.good_id=g.id AND l.reversed_at IS NULL),0) available,
          COALESCE((SELECT SUM(l.remaining_weight) FROM inventory_lots l WHERE l.business_id=${business} AND l.good_id=g.id AND l.reversed_at IS NULL),0) availableWeight
        FROM selected g ORDER BY ${f.sort === "serial" ? Prisma.sql`g.serial,g.id` : Prisma.sql`g.name,g.id`}`,
      prisma.$queryRaw<Array<{ count: bigint }>>`SELECT COUNT(*) count FROM goods g WHERE ${where}`,
    ]);
    return sendSuccess(reply,{ rows:serializable(rows), count:Number(count[0].count), pageSize:20 });
  });

  app.get<{ Params:{id:string} }>("/goods-ledger/:id", { preHandler: inventoryView }, async (request, reply) => {
    const id = z.string().uuid().safeParse(request.params.id);
    const query = queries.safeParse(request.query);
    if (!id.success || !query.success) return sendError(reply,"Invalid goods ledger filters.",400);
    const f=query.data;
    if(f.from && f.to && f.from>f.to) return sendError(reply,"Start date must be on or before end date.",400,"LEDGER_BAD_DATES");
    const session=request.userSession!;
    const business=session.businessId!;
    const good=await prisma.good.findUnique({where:{id:id.data,businessId:business},select:{id:true,name:true,serialNumber:true,unit:true,note:true}});
    if(!good) return sendError(reply,"Goods not found.",404);
    const can=(permission:string)=>session.role==="OWNER" || session.permissions.has(permission);
    const source=eventSource(business, good.id);
    const kindFilter = !f.kind ? Prisma.empty : f.kind==="reversals" ? Prisma.sql`AND kind IN ('purchaseReversal','saleReversal','wasteReversal')`
      : f.kind==="sale" ? Prisma.sql`AND kind IN ('sale','legacySale')`
        : f.kind==="waste" ? Prisma.sql`AND kind IN ('waste','wasteReversal')` : Prisma.sql`AND kind=${f.kind}`;
    const base=Prisma.sql`TRUE
      ${f.section==="overview" ? kindFilter : Prisma.empty}
      ${f.from ? Prisma.sql`AND day >= ${f.from}` : Prisma.empty}
      ${f.to ? Prisma.sql`AND day <= ${f.to}` : Prisma.empty}
      ${f.supplier ? Prisma.sql`AND supplier LIKE ${"%"+f.supplier+"%"}` : Prisma.empty}
      ${f.customer ? Prisma.sql`AND customer LIKE ${"%"+f.customer+"%"}` : Prisma.empty}
      ${f.invoice ? Prisma.sql`AND (CAST(serial AS CHAR)=${f.invoice.replace(/^#/,"")} OR invoiceId=${f.invoice})` : Prisma.empty}`;
    const section=f.section==="purchase" || f.section==="suppliers" ? Prisma.sql`AND kind='purchase'`
      : f.section==="sale" || f.section==="customers" ? Prisma.sql`AND kind IN ('sale','legacySale')`
        : f.section==="waste" ? Prisma.sql`AND kind IN ('waste','wasteReversal')` : Prisma.empty;
    const order=f.sort==="oldest" ? Prisma.sql`day ASC,priority ASC,happened ASC,lotDay ASC,lotOrder ASC,lotId ASC,eventId ASC`
      : Prisma.sql`day DESC,priority DESC,happened DESC,lotDay DESC,lotOrder DESC,lotId DESC,eventId DESC`;
    const offset=(f.page-1)*f.limit;
    const hasPartyId = Prisma.sql`COALESCE(partyId,CONCAT('name:',party))`;
    const lotsWhere = { businessId:business,goodId:good.id,
      purchaseDate:f.from || f.to ? {gte:f.from ? new Date(f.from+"T00:00:00Z") : undefined,lte:f.to ? new Date(f.to+"T00:00:00Z") : undefined} : undefined,
      purchaseLine:f.supplier ? {customerName:{contains:f.supplier}} : undefined,
      purchaseInvoice:f.invoice ? {OR:[{id:f.invoice},...(/^#?\d{1,3}$/.test(f.invoice) ? [{serialNumber:Number(f.invoice.replace(/^#/,""))}] : [])]} : undefined,
      allocations:f.customer ? {some:{line:{customerName:{contains:f.customer}}}} : undefined,
    };
    const summary=prisma.$queryRaw`
      WITH events AS (${source})
      SELECT COALESCE(SUM(IF(kind='purchase' AND status='COMPLETED',qty,0)),0) purchased,
        COALESCE(SUM(IF(kind='purchase' AND status='COMPLETED',kg,0)),0) purchasedWeight,
        COALESCE(SUM(IF(kind='purchase' AND status='COMPLETED',amount,0)),0) purchaseCost,
        COALESCE(SUM(IF(kind='sale',qty,IF(kind='saleReversal',-qty,0))),0) sold,
        COALESCE(SUM(IF(kind='sale',kg,IF(kind='saleReversal',-kg,0))),0) soldWeight,
        COALESCE(SUM(IF(kind='sale',cost,IF(kind='saleReversal',-cost,0))),0) soldCost,
        COALESCE(SUM(IF((kind='sale' OR kind='legacySale') AND status='COMPLETED',amount,0)),0) revenue,
        COALESCE(SUM(IF(kind='sale' AND status='COMPLETED',amount-cost,0)),0) grossProfit,
        COUNT(IF(kind='legacySale' AND status='COMPLETED',1,NULL)) legacySales,
        COALESCE(SUM(IF(kind='waste',qty,IF(kind='wasteReversal',-qty,0))),0) wasted,
        COALESCE(SUM(IF(kind='waste',kg,IF(kind='wasteReversal',-kg,0))),0) wastedWeight,
        COALESCE(SUM(IF(kind='waste',amount,IF(kind='wasteReversal',-amount,0))),0) wasteLoss,
        MIN(IF(kind='purchase' AND status='COMPLETED',day,NULL)) firstPurchase,
        MAX(IF(kind='purchase' AND status='COMPLETED',day,NULL)) lastPurchase,
        MAX(IF(kind IN ('sale','legacySale') AND status='COMPLETED',day,NULL)) lastSale
      FROM events`;
    const balances=prisma.$queryRaw`
      WITH events AS (${source})
      SELECT COALESCE(SUM(IF(${f.from ? Prisma.sql`day < ${f.from}` : Prisma.sql`FALSE`},deltaQ,0)),0) openingQty,
        COALESCE(SUM(IF(${f.from ? Prisma.sql`day < ${f.from}` : Prisma.sql`FALSE`},deltaW,0)),0) openingWeight,
        COALESCE(SUM(IF(${f.to ? Prisma.sql`day <= ${f.to}` : Prisma.sql`TRUE`},deltaQ,0)),0) closingQty,
        COALESCE(SUM(IF(${f.to ? Prisma.sql`day <= ${f.to}` : Prisma.sql`TRUE`},deltaW,0)),0) closingWeight
      FROM events`;
    const available=prisma.inventoryLot.aggregate({where:{businessId:business,goodId:good.id,reversedAt:null},
      _sum:{remainingQuantity:true,remainingWeight:true,remainingCost:true}});
    const party=f.section==="suppliers"||f.section==="customers";
    const history=f.section==="lots" ? prisma.inventoryLot.findMany({where:lotsWhere,skip:offset,take:f.limit,
      orderBy:[{purchaseDate:f.sort==="oldest"?"asc":"desc"},{id:"asc"}],include:{
        purchaseInvoice:{select:{serialNumber:true}}, purchaseLine:{select:{customerName:true,goodsUnit:true}},
        allocations:{where:{reversedAt:null},select:{quantity:true,weight:true}}, balanceItems:{where:{cancelledAt:null},select:{quantity:true,weight:true}},
      }}) : party ? prisma.$queryRaw`
        WITH events AS (${source})
        SELECT MIN(partyId) partyId, MIN(party) party,SUM(qty) qty,SUM(kg) kg,SUM(amount) amount,
          CASE WHEN COUNT(DISTINCT CONCAT(basis,':',COALESCE(unit,'')))=1 THEN
            ROUND(SUM(amount)/NULLIF(SUM(IF(basis='W',kg,qty)),0),2) ELSE NULL END rate,
          IF(COUNT(DISTINCT CONCAT(basis,':',COALESCE(unit,'')))=1,MIN(basis),NULL) basis
        FROM events WHERE ${base} ${section} AND status='COMPLETED'
        GROUP BY ${hasPartyId} ORDER BY amount DESC,party,partyId LIMIT ${f.limit} OFFSET ${offset}`
      : prisma.$queryRaw`
        WITH events AS (${source}), running AS (
          SELECT *,SUM(deltaQ) OVER (ORDER BY day,priority,happened,lotDay,lotOrder,lotId,eventId) balanceQty,
            SUM(deltaW) OVER (ORDER BY day,priority,happened,lotDay,lotOrder,lotId,eventId) balanceWeight
          FROM events
        ) SELECT running.*, IF(${can("contacts:view")},(SELECT mobile FROM contacts c WHERE c.id=running.partyId AND c.business_id=${business}),NULL) mobile FROM running WHERE ${base} ${section} ORDER BY ${order} LIMIT ${f.limit} OFFSET ${offset}`;
    const count=f.section==="lots" ? prisma.inventoryLot.count({where:lotsWhere}) : party ? prisma.$queryRaw<Array<{total:bigint}>>`
      WITH events AS (${source}) SELECT COUNT(*) total FROM (
        SELECT ${hasPartyId} partyKey FROM events WHERE ${base} ${section} AND status='COMPLETED' GROUP BY ${hasPartyId}
      ) parties` : prisma.$queryRaw<Array<{total:bigint}>>`
      WITH events AS (${source}) SELECT COUNT(*) total FROM events WHERE ${base} ${section}`;
    const [summaryRows, balanceRows, stock, rows, total] = await prisma.$transaction([summary, balances, available, history, count]);
    return sendSuccess(reply,serializable({
      good, summary:(summaryRows as unknown[])[0], balances:(balanceRows as unknown[])[0], stock:stock._sum, rows,
      count:typeof total==="number"?total:Number(total[0].total),pageSize:f.limit,
      links:{purchase:can("purchases:view"),sale:can("sales:view"),party:can("contacts:view"),waste:can("inventory:view")},
    }));
  });
}

