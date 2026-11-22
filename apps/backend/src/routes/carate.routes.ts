import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { requirePermission } from "../middleware/auth.middleware.js";
import { sendError, sendSuccess } from "../utils/response.js";

const date = z.string().date().optional();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional();
const text = z.string().trim().max(160).optional();
const filters = z.object({
  from: date, to: date, fromTime: time, toTime: time,
  customer: text, goods: text, invoice: text, search: text,
  customerId: z.string().uuid().optional(), goodId: z.string().uuid().optional(), invoiceId: z.string().uuid().optional(),
  type: z.enum(["CHINA","MARKA"]).optional(),
  sort: z.enum(["newest","oldest","latestTime","earliestTime"]).default("newest"),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});

export async function carateRoutes(app: FastifyInstance) {
  app.get("/carates", { preHandler: requirePermission("sales:view") }, async (request, reply) => {
    const parsed = filters.safeParse(request.query);
    if (!parsed.success) return sendError(reply,"Invalid Carate filters.",400);
    const f = parsed.data;
    if ((f.from && f.to && f.from > f.to) || (f.fromTime && f.toTime && f.fromTime > f.toTime)) {
      return sendError(reply,"Check the start and end of the Carate filter.",400);
    }
    const session = request.userSession!;
    const businessId = session.businessId!;
    const can = (code:string) => session.role === "OWNER" || session.permissions.has(code);
    const chron = Prisma.sql`originalDate, originalTime, id`;
    const source = Prisma.sql`
      SELECT c.id,c.direction,c.carate_type carateType,c.quantity,c.original_date originalDate,
        c.original_time originalTime,TIME(DATE_ADD(c.original_time,INTERVAL 330 MINUTE)) localClock,
        c.created_at createdAt,c.updated_at updatedAt,c.reversed_at reversedAt,
        l.id lineId,l.row_number rowNumber,l.customer_name customer,l.item_name goods,l.contact_id customerId,l.good_id goodId,
        i.id invoiceId,i.serial_number invoiceNumber,i.invoice_date invoiceDate,i.created_timestamp invoiceTime,
        IF(c.reversed_at IS NULL,IF(c.direction='GIVEN',c.quantity,-c.quantity),0) movement
      FROM carate_transactions c
      JOIN sales_invoice_lines l ON l.id=c.line_id AND l.business_id=c.business_id
      JOIN sales_invoices i ON i.id=l.sales_invoice_id AND i.business_id=c.business_id
      WHERE c.business_id=${businessId}`;
    const where = Prisma.sql`TRUE
      ${f.customerId ? Prisma.sql`AND customerId=${f.customerId}` : Prisma.empty}
      ${f.goodId ? Prisma.sql`AND goodId=${f.goodId}` : Prisma.empty}
      ${f.invoiceId ? Prisma.sql`AND invoiceId=${f.invoiceId}` : Prisma.empty}
      ${f.customer ? Prisma.sql`AND customer LIKE ${"%" + f.customer + "%"}` : Prisma.empty}
      ${f.goods ? Prisma.sql`AND goods LIKE ${"%" + f.goods + "%"}` : Prisma.empty}
      ${f.invoice ? Prisma.sql`AND CAST(invoiceNumber AS CHAR)=${f.invoice.replace(/^#/,"")}` : Prisma.empty}
      ${f.search ? Prisma.sql`AND (customer LIKE ${"%" + f.search + "%"} OR goods LIKE ${"%" + f.search + "%"} OR CAST(invoiceNumber AS CHAR)=${f.search.replace(/^#/,"")})` : Prisma.empty}
      ${f.from ? Prisma.sql`AND originalDate>=${f.from}` : Prisma.empty}
      ${f.to ? Prisma.sql`AND originalDate<=${f.to}` : Prisma.empty}
      ${f.fromTime ? Prisma.sql`AND localClock>=${f.fromTime + ":00"}` : Prisma.empty}
      ${f.toTime ? Prisma.sql`AND localClock<=${f.toTime + ":59"}` : Prisma.empty}
      ${f.type ? Prisma.sql`AND carateType=${f.type}` : Prisma.empty}`;
    const order = {
      newest: Prisma.sql`originalDate DESC,originalTime DESC,id DESC`,
      oldest: chron,
      latestTime: Prisma.sql`localClock DESC,originalDate DESC,id DESC`,
      earliestTime: Prisma.sql`localClock,originalDate,id`,
    }[f.sort];
    const [rows, counts, summary, customer] = await prisma.$transaction([
      prisma.$queryRaw`WITH movements AS (${source}), balances AS (
        SELECT *,SUM(movement) OVER (PARTITION BY customerId,carateType ORDER BY ${chron} ROWS UNBOUNDED PRECEDING) runningBalance
        FROM movements
      ) SELECT id,direction,carateType,quantity,originalDate,originalTime,createdAt,updatedAt,reversedAt,lineId,rowNumber,
        customer,goods,customerId,goodId,invoiceId,invoiceNumber,invoiceDate,invoiceTime,runningBalance
      FROM balances WHERE ${where} ORDER BY ${order} LIMIT 25 OFFSET ${(f.page-1)*25}`,
      prisma.$queryRaw<Array<{total:bigint}>>`WITH movements AS (${source}) SELECT COUNT(*) total FROM movements WHERE ${where}`,
      prisma.$queryRaw`WITH movements AS (${source})
        SELECT carateType, SUM(IF(direction='GIVEN',quantity,0)) given,
          SUM(IF(direction='RECEIVED',quantity,0)) received,SUM(movement) outstanding
        FROM movements WHERE ${where} AND reversedAt IS NULL GROUP BY carateType ORDER BY carateType`,
      prisma.contact.findFirst({where:{businessId,id:f.customerId ?? "",type:{in:["BOTH","CUSTOMER"]}},
        select:{name:true,mobile:can("contacts:view"),address:can("contacts:view")}}),
    ]);
    return sendSuccess(reply,JSON.parse(JSON.stringify({ rows, summary, customer,
      count:Number(counts[0].total), pageSize:25, links:{goods:can("inventory:view"),party:can("contacts:view")},
    },(_,value)=>typeof value==="bigint" ? value.toString() : value)));
  });
}
