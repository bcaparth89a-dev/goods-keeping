
import type { FastifyInstance } from "fastify";
import { duesSource } from "../services/finance.service.js";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { requirePermission } from "../middleware/auth.middleware.js";
import { sendError, sendSuccess } from "../utils/response.js";

const page = z.coerce.number().int().min(1).max(100000).default(1);
const term = z.string().trim().max(160).optional();
const day = z.string().date().optional();
const directory = z.object({ search: term, page, type: z.enum(["all", "supplier", "customer"]).default("all"),
  sort: z.enum(["name", "recent"]).default("name") });
const history = z.object({ page, search: term, from: day, to: day, kind: z.enum(["all", "purchase", "sale", "waste"]).default("all"),
  sort: z.enum(["newest", "oldest"]).default("newest"), limit: z.coerce.number().int().min(1).max(1000).default(20), lines: z.enum(["yes", "no"]).default("yes") });
const view = requirePermission("contacts:view");
type Access = { purchases: boolean; sales: boolean; waste: boolean };
type Movement = { id: string; kind: "purchase" | "sale" | "waste"; date: Date; serial: number; invoiceNumber: string | null;
  status: string; goods: string | null; gross: Prisma.Decimal; lessAmount: Prisma.Decimal; net: Prisma.Decimal; invoiceId: string | null;
  quantity: Prisma.Decimal | null; weight: Prisma.Decimal | null; rate: Prisma.Decimal | null; basis: string | null; reason: string | null; lotId: string | null };
type Summary = { purchase: string | null; sale: string | null; waste: string | null };
const money = (value?: Prisma.Decimal | null) => value?.toString() ?? "0";
const empty = Prisma.sql`SELECT NULL id, NULL kind, NULL date, NULL createdAt, NULL matchedGoods, NULL serial, NULL invoiceNumber, NULL status, NULL goods, NULL gross, NULL lessAmount, NULL net,
  NULL invoiceId, NULL quantity, NULL weight, NULL rate, NULL basis, NULL reason, NULL lotId WHERE FALSE`;

function invoiceRows(kind: "purchase" | "sale", business: string, contact: string, goodsPattern: string) {
  const invoices = kind === "purchase" ? Prisma.sql`purchase_invoices` : Prisma.sql`sales_invoices`;
  const lines = kind === "purchase" ? Prisma.sql`purchase_invoice_lines` : Prisma.sql`sales_invoice_lines`;
  const relation = kind === "purchase" ? Prisma.sql`l.purchase_invoice_id` : Prisma.sql`l.sales_invoice_id`;
  return Prisma.sql`
    SELECT i.id, ${kind} kind, i.invoice_date date, i.created_at createdAt, MAX(l.item_name LIKE ${goodsPattern}) matchedGoods, i.serial_number serial, i.invoice_number invoiceNumber, i.status,
      GROUP_CONCAT(DISTINCT l.item_name ORDER BY l.item_name SEPARATOR ', ') goods,
      COALESCE(SUM(l.amount), i.total_amount) gross, COALESCE(SUM(l.less), i.total_less) lessAmount,
      COALESCE(SUM(l.amount - l.less), i.net_amount) net, i.id invoiceId, NULL quantity, NULL weight, NULL rate, NULL basis, NULL reason, NULL lotId
    FROM ${invoices} i LEFT JOIN ${lines} l ON ${relation} = i.id AND l.business_id = i.business_id
    WHERE i.business_id = ${business} AND COALESCE(l.contact_id, i.contact_id) = ${contact}
    GROUP BY i.id, i.invoice_date, i.created_at, i.serial_number, i.invoice_number, i.status, i.total_amount, i.total_less, i.net_amount`;
}

function movements(access: Access, business: string, contact: string, goodsPattern: string) {
  const queries = [];
  if (access.purchases) queries.push(invoiceRows("purchase", business, contact, goodsPattern));
  if (access.sales) queries.push(invoiceRows("sale", business, contact, goodsPattern));
  if (access.waste) queries.push(Prisma.sql`
    SELECT b.id, 'waste' kind, b.recorded_date date, b.created_at createdAt, l.item_name LIKE ${goodsPattern} matchedGoods, b.serial_number serial, NULL invoiceNumber, IF(b.cancelled_at IS NULL, 'COMPLETED', 'CANCELLED') status, l.item_name goods,
      b.loss gross, 0 lessAmount, b.loss net, b.purchase_invoice_id invoiceId, b.quantity, b.weight, b.rate, b.per basis, b.reason, b.lot_id lotId
    FROM balance_items b JOIN purchase_invoice_lines l ON l.id = b.purchase_line_id AND l.business_id = b.business_id
    WHERE b.business_id = ${business} AND b.supplier_id = ${contact}`);
  return queries.length ? Prisma.join(queries, " UNION ALL ") : empty;
}

function directoryTotals(kind: "purchase" | "sale", business: string, enabled: boolean) {
  if (!enabled) return Prisma.sql`SELECT NULL contactId, NULL amount, NULL lastDate WHERE FALSE`;
  const invoices = kind === "purchase" ? Prisma.sql`purchase_invoices` : Prisma.sql`sales_invoices`;
  const lines = kind === "purchase" ? Prisma.sql`purchase_invoice_lines` : Prisma.sql`sales_invoice_lines`;
  const relation = kind === "purchase" ? Prisma.sql`l.purchase_invoice_id` : Prisma.sql`l.sales_invoice_id`;
  return Prisma.sql`SELECT COALESCE(l.contact_id,i.contact_id) contactId,
     SUM(CASE WHEN i.status='COMPLETED' THEN COALESCE(l.amount-l.less,i.net_amount) ELSE 0 END) amount, MAX(i.invoice_date) lastDate
     FROM ${invoices} i LEFT JOIN ${lines} l ON ${relation}=i.id AND l.business_id=i.business_id
     WHERE i.business_id=${business} AND COALESCE(l.contact_id,i.contact_id) IS NOT NULL
     GROUP BY COALESCE(l.contact_id,i.contact_id)`;
}

function ledgerAccess(session: {role: string; permissions: Set<string>}): Access {
  const has = (permission: string) => session.role === "OWNER" || session.permissions.has(permission);
  return { purchases: has("purchases:view"), sales: has("sales:view"), waste: has("inventory:view") };
}

export async function partyLedgerRoutes(app: FastifyInstance) {
  app.get("/party-ledger", { preHandler: view }, async (request, reply) => {
    const parsed = directory.safeParse(request.query);
    if (!parsed.success) return sendError(reply, "Invalid party filters.", 400);
    const f = parsed.data;
    const session = request.userSession!;
    const business = session.businessId!;
    const access = ledgerAccess(session);
    const type = f.type === "supplier" ? Prisma.sql`AND c.type IN ('SUPPLIER','BOTH')` : f.type === "customer" ? Prisma.sql`AND c.type IN ('CUSTOMER','BOTH')` : Prisma.empty;
    const pattern = "%" + f.search + "%";
    const where = Prisma.sql`c.business_id = ${business} ${type} ${f.search ? Prisma.sql`AND (c.name LIKE ${pattern} OR c.mobile LIKE ${pattern})` : Prisma.empty}`;
    const order = f.sort === "recent"
      ? Prisma.sql`GREATEST(COALESCE(p.lastDate,'1000-01-01'), COALESCE(s.lastDate,'1000-01-01'), COALESCE(w.lastDate,'1000-01-01')) DESC, c.name, c.id`
      : Prisma.sql`c.name, c.id`;
    const wasteDates = access.waste
      ? Prisma.sql`SELECT supplier_id, MAX(recorded_date) lastDate FROM balance_items WHERE business_id=${business} GROUP BY supplier_id`
      : Prisma.sql`SELECT NULL supplier_id, NULL lastDate WHERE FALSE`;
    const [rows, count] = await prisma.$transaction([
      prisma.$queryRaw<Array<{ id: string; name: string; serialNumber: number; type: string | null; mobile: string | null; state: string | null; purchase: Prisma.Decimal | null; sale: Prisma.Decimal | null }>>`
        SELECT c.id,c.name,c.serial_number serialNumber,c.type,c.mobile,c.state,p.amount purchase,s.amount sale
        FROM contacts c LEFT JOIN (${directoryTotals("purchase",business,access.purchases)}) p ON p.contactId=c.id
        LEFT JOIN (${directoryTotals("sale",business,access.sales)}) s ON s.contactId=c.id
        LEFT JOIN (${wasteDates}) w ON w.supplier_id=c.id
        WHERE ${where} ORDER BY ${order} LIMIT 20 OFFSET ${(f.page - 1) * 20}`,
      prisma.$queryRaw<Array<{ total: bigint }>>`SELECT COUNT(*) total FROM contacts c WHERE ${where}`,
    ]);
    return sendSuccess(reply, { rows: rows.map(row => ({ ...row, purchase: access.purchases ? money(row.purchase) : null,
      sale: access.sales ? money(row.sale) : null })), count: Number(count[0].total), pageSize: 20 });
  });

  app.get<{ Params: { id: string } }>("/party-ledger/:id", { preHandler: view }, async (request, reply) => {
    const id = z.string().uuid().safeParse(request.params.id);
    const query = history.safeParse(request.query);
    if (!id.success || !query.success) return sendError(reply, "Invalid ledger filters.", 400);
    const session = request.userSession!;
    const business = session.businessId!;
    const contact = await prisma.contact.findUnique({ where: { id: id.data, businessId: business },
      select: { id: true, serialNumber: true, name: true, type: true, mobile: true, state: true, address: true, note: true } });
    if (!contact) return sendError(reply, "Party not found.", 404);
    const access = ledgerAccess(session);
    const f = query.data;
    if (f.from && f.to && f.from > f.to) return sendError(reply, "Start date must be on or before end date.", 400, "PARTY_BAD_DATES");

    const pattern = "%" + f.search + "%";
    const source = movements(access, business, contact.id, pattern);
    const voucher = f.search?.replace(/^#/, "");
    const where = Prisma.sql`TRUE
      ${f.kind !== "all" ? Prisma.sql`AND kind = ${f.kind}` : Prisma.empty}
      ${f.from ? Prisma.sql`AND date >= ${f.from}` : Prisma.empty}
      ${f.to ? Prisma.sql`AND date <= ${f.to}` : Prisma.empty}
      ${f.search ? Prisma.sql`AND (matchedGoods OR invoiceNumber LIKE ${pattern} OR reason LIKE ${pattern} OR CAST(serial AS CHAR) = ${voucher!} OR id = ${f.search})` : Prisma.empty}`;
    const summarize = (filter: Prisma.Sql) => prisma.$queryRaw<Array<{ kind: string; amount: Prisma.Decimal }>>`
      SELECT kind, SUM(net) amount FROM (${source}) events WHERE status = 'COMPLETED' AND (${filter}) GROUP BY kind`;
    const order = f.sort === "oldest" ? Prisma.sql`date ASC, createdAt ASC, kind ASC, id ASC` : Prisma.sql`date DESC, createdAt DESC, kind ASC, id DESC`;
    const [events, count, overall, period] = await prisma.$transaction([
      prisma.$queryRaw<Movement[]>`SELECT * FROM (${source}) events WHERE ${where} ORDER BY ${order} LIMIT ${f.limit} OFFSET ${(f.page - 1) * f.limit}`,
      prisma.$queryRaw<Array<{ total: bigint }>>`SELECT COUNT(*) total FROM (${source}) events WHERE ${where}`,
      summarize(Prisma.sql`TRUE`), summarize(where),
    ]);
    const summary = (rows: typeof overall): Summary => ({
      purchase: access.purchases ? money(rows.find(row => row.kind === "purchase")?.amount) : null,
      sale: access.sales ? money(rows.find(row => row.kind === "sale")?.amount) : null,
      waste: access.waste ? money(rows.find(row => row.kind === "waste")?.amount) : null,
    });
    const invoiceIds = (kind: Movement["kind"]) => events.filter(item => item.kind === kind).map(item => item.id);
    const shared = { id: true, rowNumber: true, itemName: true, quantity: true, weight: true, rate: true, per: true,
      amount: true, less: true, carateGiven: true, carateReceived: true } as const;
    const [purchases, sales] = await Promise.all([
      f.lines === "yes" && f.kind === "purchase" && access.purchases ? prisma.purchaseInvoiceLine.findMany({ where: { businessId: business,
        purchaseInvoiceId: { in: invoiceIds("purchase") }, OR: [{ contactId: contact.id }, { contactId: null, purchaseInvoice: { contactId: contact.id } }] },
        orderBy: [{ rowNumber: "asc" }, { id: "asc" }], select: { ...shared, purchaseInvoiceId: true } }) : [],
      f.lines === "yes" && f.kind === "sale" && access.sales ? prisma.salesInvoiceLine.findMany({ where: { businessId: business,
        salesInvoiceId: { in: invoiceIds("sale") }, OR: [{ contactId: contact.id }, { contactId: null, salesInvoice: { contactId: contact.id } }] },
        orderBy: [{ rowNumber: "asc" }, { id: "asc" }], select: { ...shared, salesInvoiceId: true } }) : [],
    ]);
    const lines = new Map<string, Array<(typeof purchases)[number] | (typeof sales)[number]>>();
    for (const line of [...purchases, ...sales]) {
      const invoice = "purchaseInvoiceId" in line ? line.purchaseInvoiceId : line.salesInvoiceId;
      const previous = lines.get(invoice) ?? [];
      previous.push(line);
      lines.set(invoice, previous);
    }
    const accounting = session.role==="OWNER" || session.permissions.has("accounting:view");
    const dues = async (direction:"IN"|"OUT",allowed:boolean) => {
      if (!allowed || !accounting) return null;
      const [row] = await prisma.$queryRaw<{settled:Prisma.Decimal;outstanding:Prisma.Decimal}[]>`
        SELECT COALESCE(SUM(settled),0) settled,COALESCE(SUM(outstanding),0) outstanding
        FROM (${duesSource(direction,business)}) d WHERE partyId=${contact.id}`;
      return {settled:row.settled.toFixed(2),outstanding:row.outstanding.toFixed(2)};
    };
    const cash = async (direction:"IN"|"OUT") => {
      if (!accounting) return null;
      const row=await prisma.financeLine.aggregate({
        where:{partyId:contact.id,supersededAt:null,mode:{not:null},voucher:{businessId:business,direction,cancelledAt:null}},_sum:{amount:true},
      });
      return (row._sum.amount ?? new Prisma.Decimal(0)).toFixed(2);
    };
    const [receivable,payable,received,paid]=await Promise.all([dues("IN",access.sales),dues("OUT",access.purchases),cash("IN"),cash("OUT")]);
    return sendSuccess(reply, { contact, access, finance:accounting ? {receivable,payable,received,paid} : null, overall: summary(overall), period: summary(period),
      events: events.map(item => ({
        id: item.id, kind: item.kind, date: item.date, serial: Number(item.serial), invoiceNumber: item.invoiceNumber, status: item.status, goods: item.goods,
        gross: money(item.gross), lessAmount: money(item.lessAmount), net: money(item.net), invoiceId: item.invoiceId,
        quantity: item.quantity?.toString() ?? null, weight: item.weight?.toString() ?? null, rate: item.rate?.toString() ?? null,
        basis: item.basis, reason: item.reason, lotId: item.lotId, lines: lines.get(item.id) ?? [],
      })), pageSize: f.limit, count: Number(count[0].total) });
  });
}

