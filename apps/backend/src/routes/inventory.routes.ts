import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { approveInventoryPrice, reconcilePurchaseLine } from "../services/inventory-reconciliation.service.js";
import { requirePermission } from "../middleware/auth.middleware.js";
import { fifoOrder, sellableStock, stockAvailable } from "../services/inventory.service.js";
import { sendError, sendSuccess } from "../utils/response.js";

const date = z.string().date().transform((value) => new Date(value + "T00:00:00Z")).optional();
const filters = z.object({
  search: z.string().trim().max(160).optional(),
  supplier: z.string().trim().max(255).optional(),
  customer: z.string().trim().max(255).optional(),
  purchaseFrom: date, purchaseTo: date, saleFrom: date, saleTo: date,
  good: z.string().uuid().optional(),
  lot: z.string().trim().max(36).optional(),
  stock: z.enum(["available", "depleted", "reversed"]).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  sort: z.enum(["newest", "oldest"]).default("newest"),
});

const pricing = z.object({
  sellingRate: z.number().positive().max(9999999999.99),
  sellingPer: z.enum(["Q", "W"]),
});
const reconciliation = pricing.extend({
  goodId: z.string().uuid(), supplierId: z.string().uuid(),
  quantity: z.number().min(0).max(9999999999.99), weight: z.number().min(0).max(9999999999.99),
});
const reconcilePermissions = [requirePermission("inventory:edit"), requirePermission("purchases:view")];

export async function inventoryRoutes(app: FastifyInstance) {
  app.get("/inventory/unreconciled", { preHandler: reconcilePermissions }, async (request, reply) => {
    const parsed = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1) }).safeParse(request.query);
    if (!parsed.success) return sendError(reply, "Invalid page.", 400);
    const where = { businessId: request.userSession!.businessId!, inventoryLot: null, purchaseInvoice: { status: "COMPLETED" } };
    const [lines, total] = await Promise.all([
      prisma.purchaseInvoiceLine.findMany({
        where, take: 20, skip: (parsed.data.page - 1) * 20,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true, itemName: true, customerName: true, goodId: true, contactId: true, quantity: true, weight: true,
          purchaseInvoice: { select: { serialNumber: true, invoiceDate: true } } },
      }),
      prisma.purchaseInvoiceLine.count({ where }),
    ]);
    return sendSuccess(reply, { lines, total, pageSize: 20 });
  });

  app.post<{ Params: { id: string } }>("/inventory/lots/:id/approve-price", { preHandler: requirePermission("inventory:edit") }, async (request, reply) => {
    const input = pricing.safeParse(request.body);
    if (!input.success) return sendError(reply, "Enter a selling rate and basis.", 400);
    const session = request.userSession!;
    return sendSuccess(reply, await approveInventoryPrice({ ...session, businessId: session.businessId! }, request.params.id, input.data));
  });

  app.post<{ Params: { id: string } }>("/inventory/unreconciled/:id/reconcile", { preHandler: reconcilePermissions }, async (request, reply) => {
    const input = reconciliation.safeParse(request.body);
    if (!input.success) return sendError(reply, "Enter verified balances, goods, supplier and a selling price.", 400);
    const session = request.userSession!;
    return sendSuccess(reply, await reconcilePurchaseLine({ ...session, businessId: session.businessId! }, request.params.id, input.data));
  });

  app.get("/inventory/overview", { preHandler: requirePermission("inventory:view") }, async (request, reply) => {
    const businessId = request.userSession!.businessId!;
    const goods = await prisma.good.findMany({
      where: { businessId, archivedAt: null },
      orderBy: { serialNumber: "asc" },
      select: {
        id: true, serialNumber: true, name: true, unit: true,
        inventoryLots: {
          where: { businessId, reversedAt: null },
          orderBy: fifoOrder,
          select: {
            id: true, purchaseDate: true, originalQuantity: true, originalWeight: true,
            remainingQuantity: true, remainingWeight: true, remainingCost: true, purchaseRate: true, per: true, sellingRate: true, sellingPer: true, expectedSaleValue: true,
            purchaseAmount: true,
            allocations: { where: { reversedAt: null }, select: { quantity: true, weight: true, purchaseCost: true } },
            balanceItems: { where: { cancelledAt: null }, select: { quantity: true, weight: true, loss: true, inventoryCost: true } },
            purchaseInvoice: { select: { id: true, serialNumber: true } },
            purchaseLine: { select: { customerName: true, goodsUnit: true, amount: true } },
          },
        },
      },
    });
    return sendSuccess(reply, goods);
  });

  app.get<{ Params: { goodId: string } }>("/sales/stock/:goodId", {
    preHandler: requirePermission("sales:create"),
  }, async (request, reply) => {
    const id = z.string().uuid().safeParse(request.params.goodId);
    if (!id.success) return sendError(reply, "Invalid goods ID.", 400);
    const lots = await prisma.inventoryLot.findMany({
      where: { businessId: request.userSession!.businessId!, goodId: id.data, ...sellableStock },
      orderBy: fifoOrder,
      select: {
        id: true, remainingQuantity: true, remainingWeight: true, remainingCost: true, purchaseRate: true, per: true, sellingRate: true, sellingPer: true, purchaseDate: true,
        purchaseLine: { select: { customerName: true, goodsUnit: true } },
      },
    });
    return sendSuccess(reply, lots);
  });

  app.get("/inventory/flow", { preHandler: requirePermission("inventory:view") }, async (request, reply) => {
    const parsed = filters.safeParse(request.query);
    if (!parsed.success) return sendError(reply, "Invalid goods flow filters.", 400);
    const f = parsed.data;
    const businessId = request.userSession!.businessId!;
    const sales: Prisma.InventoryAllocationWhereInput = {
      saleDate: f.saleFrom || f.saleTo ? { gte: f.saleFrom, lte: f.saleTo } : undefined,
      line: f.customer ? { customerName: { contains: f.customer } } : undefined,
    };
    const where: Prisma.InventoryLotWhereInput = {
      businessId,
      goodId: f.good,
      id: f.lot ? { startsWith: f.lot } : undefined,
      purchaseDate: f.purchaseFrom || f.purchaseTo ? { gte: f.purchaseFrom, lte: f.purchaseTo } : undefined,
      purchaseLine: {
        itemName: f.search ? { contains: f.search } : undefined,
        customerName: f.supplier ? { contains: f.supplier } : undefined,
      },
      allocations: f.customer || f.saleFrom || f.saleTo ? { some: sales } : undefined,
      ...(f.stock === "available" ? stockAvailable
        : f.stock === "depleted" ? { reversedAt: null, remainingQuantity: 0, remainingWeight: 0 }
          : f.stock === "reversed" ? { reversedAt: { not: null } } : {}),
    };
    const direction = f.sort === "newest" ? "desc" : "asc";
    const [lots, total, legacyPurchases, legacySales] = await Promise.all([
      prisma.inventoryLot.findMany({
        where, skip: (f.page - 1) * 10, take: 10,
        orderBy: [{ purchaseDate: direction }, { createdAt: direction }, { id: direction }],
        include: {
          purchaseInvoice: { select: { id: true, serialNumber: true } },
          purchaseLine: { select: { itemName: true, customerName: true, goodsUnit: true, amount: true } },
          balanceItems: {
            orderBy: [{ recordedDate: direction }, { id: direction }],
            select: { id: true, serialNumber: true, quantity: true, weight: true, loss: true, inventoryCost: true, reason: true, recordedDate: true, cancelledAt: true },
          },
          allocations: {
            where: sales, orderBy: [{ createdAt: direction }, { id: direction }],
            include: {
              invoice: { select: { id: true, serialNumber: true } },
              line: { select: { customerName: true, per: true, less: true } },
            },
          },
        },
      }),
      prisma.inventoryLot.count({ where }),
      prisma.purchaseInvoice.count({ where: { businessId, OR: [{ lines: { none: {} } }, { lines: { some: { inventoryLot: null } } }] } }),
      prisma.salesInvoice.count({ where: { businessId, inventoryAllocations: { none: {} } } }),
    ]);
    return sendSuccess(reply, { lots, total, page: f.page, pageSize: 10, legacyPurchases, legacySales });
  });
}
