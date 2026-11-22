import { Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";
import { ConflictError, NotFoundError, ValidationError } from "../utils/errors.js";
import { lockMasterBusiness } from "./master-lock.js";

type Actor = { businessId: string; userId: string; name: string; role: string };
type Price = { sellingRate: number; sellingPer: "Q" | "W" };
type Opening = Price & { goodId: string; supplierId: string; quantity: number; weight: number };

function getPrice(input: Price, quantity: Prisma.Decimal, weight: Prisma.Decimal) {
  const sellingRate = new Prisma.Decimal(input.sellingRate).toDecimalPlaces(2);
  if (sellingRate.lte(0)) throw new ValidationError("Selling rate must be positive.");
  return { sellingRate, sellingPer: input.sellingPer, expectedSaleValue: (input.sellingPer === "W" ? weight : quantity).mul(sellingRate).toDecimalPlaces(2) };
}

async function audit(tx: Prisma.TransactionClient, actor: Actor, action: string, entityId: string, description: string) {
  await tx.auditLog.create({
    data: { businessId: actor.businessId, userId: actor.userId, actorName: actor.name, actorRole: actor.role,
      module: "inventory", action, entityType: "inventory_lot", entityId, description },
  });
}

export async function approveInventoryPrice(actor: Actor, id: string, input: Price) {
  return prisma.$transaction(async tx => {
    await lockMasterBusiness(tx, actor.businessId);
    const where = { id, businessId: actor.businessId, reversedAt: null };
    const lot = await tx.inventoryLot.findFirst({ where });
    if (!lot) throw new NotFoundError("Inventory lot");
    if (lot.sellingRate || lot.sellingPer) throw new ConflictError("The lot already has an approved selling price.");
    if ((lot.remainingQuantity.gt(0) || lot.remainingWeight.gt(0)) &&
      (input.sellingPer === "W" ? lot.remainingWeight : lot.remainingQuantity).lte(0)) {
      throw new ValidationError("Choose a selling basis with a positive remaining balance.");
    }
    const updated = await tx.inventoryLot.update({
      where, data: getPrice(input, lot.originalQuantity, lot.originalWeight),
    });
    await audit(tx, actor, "approve_legacy_selling_price", id, "Approved selling price for an existing lot");
    return updated;
  });
}

export async function reconcilePurchaseLine(actor: Actor, id: string, input: Opening) {
  return prisma.$transaction(async tx => {
    const businessId = actor.businessId;
    await lockMasterBusiness(tx, businessId);
    const line = await tx.purchaseInvoiceLine.findFirst({
      where: { id, businessId, purchaseInvoice: { businessId, status: "COMPLETED" } },
      include: { inventoryLot: true, purchaseInvoice: true },
    });
    if (!line) throw new NotFoundError("Purchase line");
    if (line.inventoryLot) throw new ConflictError("The purchase line already has a stock lot.");
    if ((line.goodId && line.goodId !== input.goodId) || (line.contactId && line.contactId !== input.supplierId)) {
      throw new ValidationError("Use the goods and supplier already linked to this purchase line.");
    }
    const [good, supplier] = await Promise.all([
      tx.good.findFirst({ where: { id: input.goodId, businessId, archivedAt: null } }),
      tx.contact.findFirst({ where: { id: input.supplierId, businessId, archivedAt: null, type: { in: ["SUPPLIER", "BOTH"] } } }),
    ]);
    if (!good || !supplier) throw new ValidationError("Select saved goods and an eligible supplier.");
    const quantity = new Prisma.Decimal(input.quantity).toDecimalPlaces(2);
    const weight = new Prisma.Decimal(input.weight).toDecimalPlaces(2);
    if (quantity.gt(line.quantity) || weight.gt(line.weight)) throw new ValidationError("Verified stock cannot exceed the original purchase quantity or weight.");
    if ((quantity.gt(0) || weight.gt(0)) && (input.sellingPer === "W" ? weight : quantity).lte(0)) {
      throw new ValidationError("The selling basis must have a positive verified balance.");
    }
    const originalMeasure = line.per === "W" ? line.weight : line.quantity;
    const remainingMeasure = line.per === "W" ? weight : quantity;
    if (originalMeasure.lte(0) || line.rate.lte(0)) throw new ValidationError("The historical purchase lacks a valid cost basis.");
    const openingCost = line.amount.mul(remainingMeasure).div(originalMeasure).toDecimalPlaces(2);
    const lot = await tx.inventoryLot.create({ data: {
      businessId, goodId: good.id, supplierId: supplier.id, purchaseInvoiceId: line.purchaseInvoiceId, purchaseLineId: id,
      purchaseDate: line.purchaseInvoice.invoiceDate, originalQuantity: line.quantity, originalWeight: line.weight,
      remainingQuantity: quantity, remainingWeight: weight, purchaseRate: line.rate, per: line.per,
      purchaseAmount: line.amount, remainingCost: openingCost, reconciledAt: new Date(),
      openingQuantity: quantity, openingWeight: weight, openingCost,
      ...getPrice(input, quantity, weight),
    } });
    await audit(tx, actor, "reconcile_legacy_purchase", lot.id, "Recorded verified opening stock against purchase line " + id);
    return lot;
  });
}
