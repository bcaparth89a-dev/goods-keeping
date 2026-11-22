import { syncSaleCarates } from "./carate.service.js";
import { assertInvoiceUnsettled } from "./finance.service.js";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";
import { ConflictError, NotFoundError, ValidationError } from "../utils/errors.js";
import { lockMasterBusiness } from "./master-lock.js";

const D = Prisma.Decimal;
const zero = new D(0);
export const stockAvailable = { reversedAt: null, OR: [{ remainingQuantity: { gt: 0 } }, { remainingWeight: { gt: 0 } }] } satisfies Prisma.InventoryLotWhereInput;
export const sellableStock = {
  ...stockAvailable, sellingRate: { gt: 0 }, sellingPer: { in: ["Q", "W"] },
} satisfies Prisma.InventoryLotWhereInput;
export const fifoOrder = [{ purchaseDate: "asc" }, { createdAt: "asc" }, { id: "asc" }] satisfies Prisma.InventoryLotOrderByWithRelationInput[];

export async function allocateStock(
  tx: Prisma.TransactionClient,
  businessId: string,
  goodId: string,
  lotId: string | undefined,
  per: string,
  saleDate: Date,
  quantity: Prisma.Decimal,
  weight: Prisma.Decimal,
) {
  const lots = await tx.inventoryLot.findMany({
    where: { businessId, goodId, id: lotId, ...sellableStock, sellingPer: per, purchaseDate: { lte: saleDate },
      AND: [{ OR: [{ reconciledAt: null }, { reconciledAt: { lt: new Date(saleDate.getTime() + 86400000 - 19800000) } }] }],
    },
    orderBy: fifoOrder,
    include: { purchaseLine: { select: { goodsUnit: true } } },
  });
  const allocated = [];
  const unit = lots[0]?.purchaseLine.goodsUnit;
  let qty = quantity;
  let kg = weight;
  for (const lot of lots) {
    if (qty.isZero() && kg.isZero()) break;
    if (lot.purchaseLine.goodsUnit !== unit) continue;
    const usedQuantity = D.min(qty, lot.remainingQuantity);
    const usedWeight = D.min(kg, lot.remainingWeight);
    if (usedQuantity.isZero() && usedWeight.isZero()) continue;
    const measure = lot.per === "W" ? usedWeight : usedQuantity;
    const balance = lot.per === "W" ? lot.remainingWeight : lot.remainingQuantity;
    const soldMeasure = per === "W" ? usedWeight : usedQuantity;
    if (lot.per !== per && soldMeasure.gt(0) && balance.gt(0) && measure.isZero()) {
      throw new ValidationError("Enter the actual quantity and weight when purchase and selling bases differ.");
    }
    const purchaseCost = measure.isZero()
      ? zero
      : lot.remainingCost.mul(measure).div(balance).toDecimalPlaces(2);
    await tx.inventoryLot.update({
      where: { id: lot.id },
      data: {
        remainingQuantity: { decrement: usedQuantity },
        remainingWeight: { decrement: usedWeight },
        remainingCost: { decrement: purchaseCost },
      },
    });
    allocated.push({ lot, quantity: usedQuantity, weight: usedWeight, purchaseCost });
    qty = qty.minus(usedQuantity);
    kg = kg.minus(usedWeight);
  }
  if (qty.gt(0) || kg.gt(0)) {
    const problems = [
      qty.gt(0) ? "Quantity: entered " + quantity + ", available " + quantity.minus(qty) : "",
      kg.gt(0) ? "Weight: entered " + weight + ", available " + weight.minus(kg) : "",
    ].filter(Boolean);
    throw new ValidationError("Insufficient priced stock. " + problems.join(". ") + ".");
  }
  return allocated;
}

export async function cancelInventoryInvoice(businessId: string, module: "sales" | "purchases", id: string, actor: { userId: string; actorName: string; actorRole: string }) {
  return prisma.$transaction(async (tx) => {
    await lockMasterBusiness(tx, businessId);
    const previous = module==="sales" ? await tx.salesInvoice.findFirst({where:{id,businessId}}) : await tx.purchaseInvoice.findFirst({where:{id,businessId}});
    const invoice = await reverseInventoryInvoice(tx, businessId, module, id);
    if (module === "sales") await syncSaleCarates(tx, { businessId, ...actor }, invoice, [], invoice);
    if(previous?.status==="COMPLETED")await tx.auditLog.create({data:{...actor,businessId,module,action:"INVOICE_CANCELLED",description:"Invoice cancelled",
      entityType:module==="sales"?"sales_invoice":"purchase_invoice",entityId:id,metadata:{serialNumber:invoice.serialNumber,before:{status:previous.status},after:{status:invoice.status}}}});
    return invoice;
  });
}

export async function reverseInventoryInvoice(tx: Prisma.TransactionClient, businessId: string, module: "sales" | "purchases", id: string) {
  const where = { id, businessId };
  const invoice = module === "sales" ? await tx.salesInvoice.findUnique({ where }) : await tx.purchaseInvoice.findUnique({ where });
  if (!invoice) throw new NotFoundError("Invoice");
  if (invoice.status === "CANCELLED") return invoice;
  if (invoice.status !== "COMPLETED") throw new ConflictError("Only completed invoices can be reversed.");
  await assertInvoiceUnsettled(tx,businessId,id);
  const reversedAt = new Date();
  if (module === "sales") {
    const allocations = await tx.inventoryAllocation.findMany({ where: { businessId, salesInvoiceId: id, reversedAt: null } });
    if (!allocations.length) throw new ConflictError("Legacy invoices require reconciliation before reversal.");
    for (const allocation of allocations) {
      await tx.inventoryLot.update({
        where: { id: allocation.lotId },
        data: {
          remainingQuantity: { increment: allocation.quantity },
          remainingWeight: { increment: allocation.weight },
          remainingCost: { increment: allocation.purchaseCost },
        },
      });
    }
    await tx.inventoryAllocation.updateMany({ where: { businessId, salesInvoiceId: id, reversedAt: null }, data: { reversedAt } });
    return tx.salesInvoice.update({ where, data: { status: "CANCELLED" } });
  }
  const lots = await tx.inventoryLot.findMany({ where: { businessId, purchaseInvoiceId: id, reversedAt: null } });
  if (!lots.length || lots.some(lot => lot.reconciledAt)) throw new ConflictError("A legacy or reconciled purchase cannot be reversed as a new purchase.");
  if (await tx.inventoryAllocation.count({ where: { businessId, lot: { purchaseInvoiceId: id }, reversedAt: null } })) {
    throw new ConflictError("Reverse the linked sales before cancelling this purchase.");
  }
  if (await tx.balanceItem.count({ where: { businessId, purchaseInvoiceId: id, cancelledAt: null } })) {
    throw new ConflictError("Cancel the linked Balance Items before cancelling this purchase.");
  }
  await tx.inventoryLot.updateMany({ where: { businessId, purchaseInvoiceId: id }, data: { reversedAt, remainingQuantity: 0, remainingWeight: 0, remainingCost: 0 } });
  return tx.purchaseInvoice.update({ where, data: { status: "CANCELLED" } });
}
