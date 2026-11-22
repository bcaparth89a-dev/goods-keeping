import { requireEditVerification } from "./edit-verification.routes.js";
import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { requirePermission } from "../middleware/auth.middleware.js";
import { fifoOrder, stockAvailable } from "../services/inventory.service.js";
import { saveBalanceItem, saveBalanceItems } from "../services/balance-items.service.js";
import { sendError, sendSuccess } from "../utils/response.js";

const uuid = z.string().uuid();
const measure = z.string().regex(/^\d{1,10}(\.\d{1,2})?$/);
const date = z.string().date();
const input = z.object({
  quantity: measure, weight: measure, reason: z.string().trim().min(1).max(500), recordedDate: date,
});
const createInput = input.extend({ id: uuid, lotId: uuid });
const search = z.string().trim().max(160).optional();
const filters = z.object({
  search, supplier: search, goods: search, reason: search, invoice: search, lot: search,
  from: date.optional(), to: date.optional(),
  weekday: z.coerce.number().int().min(1).max(7).optional(), serial: z.coerce.number().int().positive().optional(),
  status: z.enum(["COMPLETED", "CANCELLED"]).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  sort: z.enum(["newest", "oldest", "loss"]).default("newest"),
});
const origins = {
  good: { select: { name: true } },
  purchaseLine: { select: { customerName: true, itemName: true, goodsUnit: true } },
  purchaseInvoice: { select: { id: true, serialNumber: true } },
} as const;
const view = requirePermission("inventory:view");
const at = (day?: string) => day ? new Date(day + "T00:00:00Z") : undefined;

export async function balanceItemRoutes(app: FastifyInstance) {
  app.get("/balance-items/lots", { preHandler: view }, async (request, reply) => {
    const query = z.object({ goods: search, supplier: search }).safeParse(request.query);
    if (!query.success) return sendError(reply, "Invalid search.", 400);
    const { goods, supplier } = query.data;
    if (!goods) return sendSuccess(reply, []);
    return sendSuccess(reply, await prisma.inventoryLot.findMany({
      where: { businessId: request.userSession!.businessId!, ...stockAvailable,
        purchaseLine: { itemName: { contains: goods }, customerName: supplier ? { contains: supplier } : undefined },
        OR: [{ per: "Q", remainingQuantity: { gt: 0 } }, { per: "W", remainingWeight: { gt: 0 } }],
      },
      select: { id: true, purchaseDate: true, reconciledAt: true, remainingQuantity: true, remainingWeight: true,
        purchaseRate: true, per: true, ...origins },
      orderBy: fifoOrder, take: 40,
    }));
  });

  app.get("/balance-items/options", { preHandler: view }, async (request, reply) => {
    const query = z.object({ search, kind: z.enum(["goods", "supplier"]) }).safeParse(request.query);
    if (!query.success) return sendError(reply, "Invalid search.", 400);
    const field = query.data.kind === "goods" ? "itemName" : "customerName";
    const rows = await prisma.purchaseInvoiceLine.findMany({
      where: { businessId: request.userSession!.businessId!, [field]: { contains: query.data.search ?? "" }, inventoryLot: { isNot: null } },
      distinct: [field], select: { [field]: true }, orderBy: { [field]: "asc" }, take: 15,
    });
    return sendSuccess(reply, rows.map(row => row[field]));
  });

  app.get("/balance-items", { preHandler: view }, async (request, reply) => {
    const query = filters.safeParse(request.query);
    if (!query.success) return sendError(reply, "Invalid filters.", 400);
    const f = query.data;
    if (f.from && f.to && f.from > f.to) return sendError(reply, "Start date must be on or before end date.", 400);
    const invoiceNumber = f.invoice && /^#?\d{1,9}$/.test(f.invoice) ? Number(f.invoice.replace("#", "")) : undefined;
    const businessId = request.userSession!.businessId!;
    const dates = f.weekday === undefined ? undefined : await prisma.$queryRaw<Array<{ recorded_date: Date }>>`
      SELECT DISTINCT recorded_date FROM balance_items WHERE business_id = ${businessId} AND DAYOFWEEK(recorded_date) = ${f.weekday}`;
    const where: Prisma.BalanceItemWhereInput = {
      businessId, serialNumber: f.serial,
      cancelledAt: f.status === "COMPLETED" ? null : f.status === "CANCELLED" ? { not: null } : undefined,
      lotId: f.lot ? { startsWith: f.lot } : undefined,
      recordedDate: f.from || f.to || dates ? { gte: at(f.from), lte: at(f.to), in: dates?.map(row => row.recorded_date) } : undefined,
      reason: f.reason ? { contains: f.reason } : undefined,
      purchaseInvoiceId: f.invoice && invoiceNumber === undefined ? { startsWith: f.invoice } : undefined,
      purchaseInvoice: invoiceNumber === undefined ? undefined : { serialNumber: invoiceNumber },
      purchaseLine: {
        itemName: f.goods ? { contains: f.goods } : undefined,
        customerName: f.supplier ? { contains: f.supplier } : undefined,
      },
      OR: f.search ? [
        { id: { startsWith: f.search } }, { lotId: { startsWith: f.search } }, { reason: { contains: f.search } },
        { purchaseLine: { itemName: { contains: f.search } } }, { purchaseLine: { customerName: { contains: f.search } } },
      ] : undefined,
    };
    const direction = f.sort === "oldest" ? "asc" : "desc";
    const [records, count, active] = await prisma.$transaction([
      prisma.balanceItem.findMany({
        where, include: origins, take: 15, skip: (f.page - 1) * 15,
        orderBy: [...(f.sort === "loss" ? [{ loss: "desc" as const }] : []), { recordedDate: direction }, { id: direction }],
      }),
      prisma.balanceItem.count({ where }),
      prisma.balanceItem.aggregate({ where: { ...where, cancelledAt: null }, _count: true, _sum: { quantity: true, weight: true, loss: true } }),
    ]);
    return sendSuccess(reply, { records, count, pageSize: 15, active });
  });

  app.get<{ Params: { id: string } }>("/balance-items/:id", { preHandler: view }, async (request, reply) => {
    const id = uuid.safeParse(request.params.id);
    if (!id.success) return sendError(reply, "Invalid record ID.", 400);
    const record = await prisma.balanceItem.findUnique({
      where: { id: id.data, businessId: request.userSession!.businessId! },
      include: { ...origins, lot: { select: { remainingQuantity: true, remainingWeight: true, purchaseDate: true } },
        createdBy: { select: { name: true } },
        movements: { orderBy: [{ revision: "asc" }, { kind: "asc" }], include: { actor: { select: { name: true } } } },
      },
    });
    if (!record) return sendError(reply, "Balance item not found.", 404);
    return sendSuccess(reply, record);
  });

  app.post("/balance-items", { preHandler: [view, requirePermission("inventory:create")] }, async (request, reply) => {
    const parsed = createInput.safeParse(request.body);
    if (!parsed.success) return sendError(reply, "Enter a valid lot, date, reason, quantity and weight.", 400);
    const { id, lotId, ...data } = parsed.data;
    const { businessId, userId } = request.userSession!;
    return sendSuccess(reply, await saveBalanceItem({ businessId: businessId!, userId, request }, { id, lotId, input: data }));
  });

  app.post("/balance-items/batch", { preHandler: [view, requirePermission("inventory:create")] }, async (request, reply) => {
    const parsed = z.array(createInput).min(1).max(30).safeParse(request.body);
    if (!parsed.success || new Set(parsed.data.map(item => item.id)).size !== parsed.data.length) {
      return sendError(reply, "Enter 1 to 30 unique items with valid lots, quantities, weights and reasons.", 400);
    }
    const { businessId, userId } = request.userSession!;
    const commands = parsed.data.map(({ id, lotId, ...data }) => ({ id, lotId, input: data }));
    return sendSuccess(reply, await saveBalanceItems({ businessId: businessId!, userId, request }, commands));
  });

  app.patch<{ Params: { id: string } }>("/balance-items/:id", { preHandler: [view, requirePermission("inventory:edit"), requireEditVerification] }, async (request, reply) => {
    const id = uuid.safeParse(request.params.id);
    const parsed = input.extend({ revision: z.number().int().positive() }).safeParse(request.body);
    if (!id.success || !parsed.success) return sendError(reply, "Enter a valid date, reason, quantity and weight.", 400);
    const { revision, ...data } = parsed.data;
    const { businessId, userId } = request.userSession!;
    return sendSuccess(reply, await saveBalanceItem({ businessId: businessId!, userId, request }, { id: id.data, revision, input: data }));
  });

  app.post<{ Params: { id: string } }>("/balance-items/:id/cancel", { preHandler: [view, requirePermission("inventory:delete"), requireEditVerification] }, async (request, reply) => {
    const id = uuid.safeParse(request.params.id);
    const parsed = z.object({ revision: z.number().int().positive() }).safeParse(request.body);
    if (!id.success || !parsed.success) return sendError(reply, "Invalid record or revision.", 400);
    const { businessId, userId } = request.userSession!;
    return sendSuccess(reply, await saveBalanceItem({ businessId: businessId!, userId, request }, { id: id.data, revision: parsed.data.revision }));
  });
}



