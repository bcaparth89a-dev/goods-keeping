import { createHash } from "node:crypto";
import { assertInvoiceUnsettled } from "./finance.service.js";
import { Prisma, type PurchaseInvoiceLine } from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../utils/errors.js";
import type { UpdatePurchaseInvoiceInput } from "../validators/purchase.validator.js";
import { lockMasterBusiness } from "./master-lock.js";
import { calculateDayName, type PurchaseInvoiceContext } from "./purchase.service.js";

const D = Prisma.Decimal;
const zero = new D(0);
const decimal = (value: number) => new D(value).toDecimalPlaces(2);
const sum = (values: Prisma.Decimal[]) => values.reduce((total, value) => total.plus(value), zero);
const linkedInvoice = {
  lines: { orderBy: { rowNumber: "asc" } },
  business: { select: { id: true, name: true, code: true } },
} satisfies Prisma.PurchaseInvoiceInclude;

function reject(code: string, message: string, row?: number, amount?: string, status = 422): never {
  throw new AppError(row ? "Purchase line " + row + ": " + message : message, status, code, { row, amount });
}

function auditJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function lineTotals(lines: PurchaseInvoiceLine[]) {
  const totalAmount = sum(lines.map(row => row.amount));
  const totalLess = sum(lines.map(row => row.less));
  const given = lines.filter(row => row.carateGiven === "Y").length;
  const received = lines.filter(row => row.carateReceived === "Y").length;
  const contacts = new Set(lines.map(row => row.contactId));
  return {
    contactId: contacts.size === 1 ? lines[0].contactId : null,
    totalEntries: lines.length, totalQuantity: sum(lines.map(row => row.quantity)), totalWeight: sum(lines.map(row => row.weight)),
    totalAmount, totalLess, netAmount: totalAmount.minus(totalLess),
    totalCarateGivenY: given, totalCarateGivenN: lines.length - given,
    totalCarateReceivedY: received, totalCarateReceivedN: lines.length - received,
  };
}

export async function updatePurchaseInvoice(ctx: PurchaseInvoiceContext, id: string, input: UpdatePurchaseInvoiceInput) {
  const { businessId, userId, actorName, actorRole } = ctx;
  const fingerprint = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  return prisma.$transaction(async tx => {
    await lockMasterBusiness(tx, businessId);
    const where = { id, businessId };
    const original = await tx.purchaseInvoice.findUnique({ where, include: linkedInvoice });
    if (!original) reject("PURCHASE_NOT_FOUND", "Purchase invoice not found.", undefined, undefined, 404);

    const replay = await tx.auditLog.findUnique({ where: { id: input.requestId } });
    if (replay) {
      if (replay.businessId === businessId && replay.userId === userId && replay.entityId === id &&
        ["update_purchase_invoice", "adjust_purchase_carrying_cost"].includes(replay.action) && (replay.metadata as { fingerprint?: string } | null)?.fingerprint === fingerprint) return original;
      reject("PURCHASE_SAVE_CONFLICT", "This save ID was already used. Reload the invoice before trying again.", undefined, undefined, 409);
    }
    if (original.status !== "COMPLETED") reject("PURCHASE_NOT_COMPLETED", "Only a completed purchase can be edited.", undefined, undefined, 409);
    if (original.updatedAt.getTime() !== new Date(input.expectedUpdatedAt).getTime()) {
      reject("PURCHASE_STALE", "This purchase has changed since you opened it. Reload it before saving.", undefined, undefined, 409);
    }
    const date = input.correctionDate ? new Date(input.correctionDate + "T00:00:00Z") : original.invoiceDate;
    const dateChanged = date.getTime() !== original.invoiceDate.getTime();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    if (dateChanged && date.toISOString().slice(0, 10) > today) reject("PURCHASE_FUTURE_DATE", "Purchase date cannot be in the future.");

    const previousLines = new Map(original.lines.map(line => [line.id, line]));
    const inputIds = input.items.flatMap(item => item.lineId ? [item.lineId] : []);
    if (new Set(inputIds).size !== inputIds.length || inputIds.some(lineId => !previousLines.has(lineId))) {
      reject("PURCHASE_BAD_LINES", "Each saved purchase line must appear once and belong to this invoice.");
    }
    if (inputIds.length !== original.lines.length) {
      reject("PURCHASE_KEEP_LINES", "Keep the saved purchase lines and correct their quantities.", undefined, undefined, 409);
    }
    const lots = await tx.inventoryLot.findMany({
      where: { businessId, purchaseInvoiceId: id },
      include: {
        allocations: { select: { quantity: true, weight: true, purchaseCost: true, saleDate: true, reversedAt: true } },
        balanceItems: { select: { quantity: true, weight: true, inventoryCost: true, recordedDate: true, cancelledAt: true,
          movements: { select: { recordedDate: true }, orderBy: { recordedDate: "asc" }, take: 1 } } },
      },
    });
    if (!lots.length || lots.some(lot => lot.reversedAt)) reject("PURCHASE_RECONCILE_LOT", "This purchase requires inventory reconciliation before it can be edited.", undefined, undefined, 409);
    const lotByLine = new Map(lots.map(lot => [lot.purchaseLineId, lot]));
    const savedLines: PurchaseInvoiceLine[] = [];
    const costAdjustments: Array<Record<string, string | number>> = [];
    const stockChanges: Array<{ before: unknown; after: unknown }> = [];

    for (const [index, item] of input.items.entries()) {
      const previous = item.lineId ? previousLines.get(item.lineId)! : undefined;
      const lot = previous && lotByLine.get(previous.id);
      const fail = (code: string, message: string, amount?: string): never => reject(code, message, index + 1, amount);
      const quantity = item.quantity === undefined ? previous?.quantity ?? zero : decimal(item.quantity);
      const weight = item.weight === undefined ? previous?.weight ?? zero : decimal(item.weight);
      const rate = item.rate === undefined ? previous?.rate ?? zero : decimal(item.rate);
      const less = item.less === undefined ? previous?.less ?? zero : decimal(item.less);
      const per = item.per ?? previous?.per;
      if (per !== "Q" && per !== "W") reject("PURCHASE_INVALID_COST", "Choose a purchase pricing basis.", index + 1);
      const measure = per === "W" ? weight : quantity;
      const amount = measure.mul(rate).toDecimalPlaces(2);
      const oldSellingRate = lot?.sellingRate ?? previous?.sellingRate ?? null;
      const oldSellingPer = lot?.sellingPer ?? previous?.sellingPer ?? null;
      const sellingRate = item.sellingRate === undefined ? oldSellingRate : decimal(item.sellingRate);
      const sellingPer = item.sellingPer ?? oldSellingPer;
      const priceChanged = (sellingRate?.toString() ?? null) !== (oldSellingRate?.toString() ?? null);
      // Older clients may send Q as a default even when no selling rate exists.
      const sellingBasisChanged = Boolean(sellingRate) && sellingPer !== oldSellingPer;
      const pricingChanged = priceChanged || sellingBasisChanged;
      const rateChanged = !!previous && !rate.eq(previous.rate);
      const basisChanged = !!previous && per !== previous.per;
      const amountsChanged = !previous || !quantity.eq(previous.quantity) || !weight.eq(previous.weight) || rateChanged || basisChanged;
      const goodChanged = !previous || (item.goodId !== undefined && item.goodId !== previous.goodId && item.goodId !== lot?.goodId);
      const supplierChanged = !previous || (item.contactId !== undefined && item.contactId !== previous.contactId && item.contactId !== lot?.supplierId);
      const historical = !!lot && (lot.allocations.length > 0 || lot.balanceItems.length > 0);

      if (lot?.reconciledAt && (goodChanged || supplierChanged || amountsChanged || dateChanged)) {
        fail("PURCHASE_OPENING_BALANCE", "Stock, purchase cost, supplier, goods and date require reconciliation for a verified opening lot.");
      }
      if (previous && !lot && (goodChanged || supplierChanged || amountsChanged || pricingChanged || dateChanged)) {
        fail("PURCHASE_UNVERIFIED_LINE", "Reconcile this line before changing stock, pricing, supplier, goods or date.");
      }
      if (previous && historical) {
        if (goodChanged) fail("PURCHASE_LINKED_GOODS", "Goods cannot be changed because sales or wastage already reference this lot.");
        if (supplierChanged) fail("PURCHASE_LINKED_SUPPLIER", "Supplier cannot be changed because sales or wastage already reference the original supplier.");
        if (basisChanged) fail("PURCHASE_LINKED_BASIS", "Purchase Rate Per cannot change because linked sales or wastage retain their original cost basis.");
      }
      if (sellingBasisChanged && lot?.allocations.length) fail("PURCHASE_LINKED_SELLING_BASIS", "Selling Rate Per cannot change on a lot with historical sales allocations.");
      if (lot && dateChanged && (lot.allocations.some(allocation => allocation.saleDate < date) ||
        lot.balanceItems.some(waste => (waste.movements[0]?.recordedDate ?? waste.recordedDate) < date))) {
        fail("PURCHASE_LINKED_DATE", "Purchase date cannot be later than a linked sale or wastage movement.");
      }

      const pricedMeasure = sellingPer === "W" ? weight : quantity;
      if (amountsChanged && (!measure.gt(0) || !rate.gt(0))) fail("PURCHASE_INVALID_COST", "Enter a positive purchase rate and a positive measure for its basis.");
      if ((!previous || pricingChanged) && (!sellingRate?.gt(0) || !sellingPer || !pricedMeasure.gt(0))) {
        fail("PURCHASE_INVALID_SELLING", "Enter a positive selling rate and a positive measure for its basis.");
      }

      const good = goodChanged && item.goodId ? await tx.good.findFirst({
        where: { id: item.goodId, businessId, archivedAt: null },
      }) : null;
      const supplier = supplierChanged && item.contactId ? await tx.contact.findFirst({
        where: { id: item.contactId, businessId, archivedAt: null, type: { in: ["SUPPLIER", "BOTH"] } },
      }) : null;
      if ((goodChanged && !good) || (supplierChanged && !supplier)) fail("PURCHASE_BAD_RELATION", "Choose a saved good and an eligible supplier.");

      const expectedSaleValue = sellingRate && sellingPer ? pricedMeasure.mul(sellingRate).toDecimalPlaces(2) : null;
      const invoiceAmount = amountsChanged ? amount : previous!.amount;
      const data = {
        rowNumber: index + 1, customerName: supplier?.name ?? previous!.customerName, itemName: good?.name ?? previous!.itemName,
        contactId: supplier?.id ?? previous?.contactId, goodId: good?.id ?? previous?.goodId,
        goodsUnit: good ? good.unit : previous?.goodsUnit,
        quantity, weight, rate, per, amount: invoiceAmount, less,
        note: item.note === undefined ? previous?.note : item.note,
        carateGiven: item.carateGiven ?? previous?.carateGiven ?? "N", carateReceived: item.carateReceived ?? previous?.carateReceived ?? "N",
        sellingRate: pricingChanged || !previous ? sellingRate : previous.sellingRate,
        sellingPer: pricingChanged || !previous ? sellingPer : previous.sellingPer,
        expectedSaleValue: pricingChanged || amountsChanged ? expectedSaleValue : previous!.expectedSaleValue,
      };

      const changesStock = !previous || goodChanged || supplierChanged || amountsChanged || pricingChanged || dateChanged;
      let stockUpdate: Prisma.InventoryLotUncheckedUpdateInput | undefined;
      if (lot && changesStock) {
        const sales = lot.allocations.filter(allocation => !allocation.reversedAt);
        const waste = lot.balanceItems.filter(entry => !entry.cancelledAt);
        const usedQty = sum([...sales.map(entry => entry.quantity), ...waste.map(entry => entry.quantity)]);
        const usedWeight = sum([...sales.map(entry => entry.weight), ...waste.map(entry => entry.weight)]);
        const remainingQuantity = amountsChanged ? quantity.minus(usedQty) : lot.remainingQuantity;
        const remainingWeight = amountsChanged ? weight.minus(usedWeight) : lot.remainingWeight;
        const remainingMeasure = per === "W" ? remainingWeight : remainingQuantity;
        const oldRemainingMeasure = lot.per === "W" ? lot.remainingWeight : lot.remainingQuantity;
        if (remainingQuantity.lt(0)) fail("PURCHASE_COMMITTED_QUANTITY", "Quantity cannot be less than " + usedQty + " already sold or wasted.", usedQty.toString());
        if (remainingWeight.lt(0)) fail("PURCHASE_COMMITTED_WEIGHT", "Weight cannot be less than " + usedWeight + " already sold or wasted.", usedWeight.toString());
        if (amountsChanged && (!lot.originalQuantity.minus(usedQty).eq(lot.remainingQuantity) ||
          !lot.originalWeight.minus(usedWeight).eq(lot.remainingWeight))) {
          fail("PURCHASE_RECONCILE_STOCK", "The lot balance does not match its linked movements. Reconcile inventory before changing it.");
        }
        if (pricingChanged && !(sellingPer === "W" ? remainingWeight : remainingQuantity).gt(0)) {
          fail("PURCHASE_NO_SELLABLE_STOCK", "There is no remaining stock for the selected selling basis.");
        }
        const soldCost = sum(sales.map(entry => entry.purchaseCost));
        const wastageCost = sum(waste.map(entry => entry.inventoryCost));
        const committedCost = soldCost.plus(wastageCost);
        const carryingChanged = rateChanged || basisChanged || !remainingMeasure.eq(oldRemainingMeasure);
        if (carryingChanged && !lot.purchaseAmount.minus(committedCost).eq(lot.remainingCost)) {
          fail("PURCHASE_RECONCILE_COST", "The carrying value does not match linked movements. An inventory cost adjustment is required.");
        }
        if (rateChanged && historical && (!oldRemainingMeasure.gt(0) || !remainingMeasure.gt(0))) {
          fail("PURCHASE_NO_COST_BALANCE", "No remaining stock can be repriced. Completed sales and wastage retain their original purchase costs.");
        }
        let remainingCost = lot.remainingCost;
        if (rateChanged || basisChanged) remainingCost = remainingMeasure.mul(rate).toDecimalPlaces(2);
        else if (remainingMeasure.gt(oldRemainingMeasure)) remainingCost = remainingCost.plus(remainingMeasure.minus(oldRemainingMeasure).mul(rate)).toDecimalPlaces(2);
        else if (remainingMeasure.lt(oldRemainingMeasure)) remainingCost = remainingCost.mul(remainingMeasure).div(oldRemainingMeasure).toDecimalPlaces(2);

        // Keep the inventory cost basis balanced with posted outflows. The edited invoice
        // may have a different total, recorded as a variance without rewriting history.
        const carryingTotal = carryingChanged ? committedCost.plus(remainingCost) : lot.purchaseAmount;
        const variance = invoiceAmount.minus(carryingTotal);
        const priorVariance = previous!.amount.minus(lot.purchaseAmount);
        if (rateChanged || (carryingChanged && !variance.eq(priorVariance))) {
          costAdjustments.push({ row: index + 1, beforeRate: lot.purchaseRate.toString(), afterRate: rate.toString(),
            inventoryDelta: remainingCost.minus(lot.remainingCost).toString(), saleCost: soldCost.toString(),
            wastageCost: wastageCost.toString(), invoiceVariance: variance.toString() });
        }
        stockUpdate = {
          ...(amountsChanged ? {
            originalQuantity: quantity, originalWeight: weight, remainingQuantity, remainingWeight, purchaseRate: rate, per,
            purchaseAmount: carryingTotal, remainingCost,
          } : {}),
          ...(goodChanged ? { goodId: good!.id } : {}),
          ...(supplierChanged ? { supplierId: supplier!.id } : {}),
          ...(dateChanged ? { purchaseDate: date } : {}),
          ...(pricingChanged ? { sellingRate, sellingPer } : {}),
          ...(pricingChanged || amountsChanged ? { expectedSaleValue } : {}),
        };
      }

      const saved = previous
        ? await tx.purchaseInvoiceLine.update({ where: { id: previous.id }, data })
        : await tx.purchaseInvoiceLine.create({ data: { ...data, businessId, purchaseInvoiceId: id } });
      savedLines.push(saved);
      if (lot && stockUpdate) {
        const { allocations: _sales, balanceItems: _waste, ...before } = lot;
        const after = await tx.inventoryLot.update({ where: { id: lot.id }, data: stockUpdate });
        stockChanges.push({ before, after });
      } else if (!previous) {
        const after = await tx.inventoryLot.create({ data: {
          businessId, goodId: good!.id, supplierId: supplier!.id, purchaseInvoiceId: id, purchaseLineId: saved.id, purchaseDate: date,
          originalQuantity: quantity, originalWeight: weight, remainingQuantity: quantity, remainingWeight: weight,
          purchaseRate: rate, per, purchaseAmount: amount, remainingCost: amount, sellingRate, sellingPer, expectedSaleValue,
        } });
        stockChanges.push({ before: null, after });
      }
    }

    const grouped = (lines: typeof savedLines) => {
      const byParty = new Map<string,Prisma.Decimal>();
      for (const line of lines) {
        const key = line.contactId ?? original.contactId ?? "";
        byParty.set(key,(byParty.get(key) ?? new Prisma.Decimal(0)).plus(line.amount).minus(line.less));
      }
      return JSON.stringify([...byParty].sort(([a],[b])=>a.localeCompare(b)));
    };
    if (date.getTime()!==original.invoiceDate.getTime() || grouped(savedLines)!==grouped(original.lines)) {
      await assertInvoiceUnsettled(tx,businessId,id);
    }
    const saved = await tx.purchaseInvoice.update({
      where, data: { ...lineTotals(savedLines), invoiceDate: date, dayName: calculateDayName(date),
        updatedAt: new Date(Math.max(Date.now(), original.updatedAt.getTime() + 1)) }, include: linkedInvoice,
    });
    await tx.auditLog.create({ data: {
      id: input.requestId, businessId, userId, actorName, actorRole, action: costAdjustments.length ? "adjust_purchase_carrying_cost" : "update_purchase_invoice",
      module: "purchases", entityType: "purchase_invoice", entityId: id,
      description: "Updated purchase #" + saved.serialNumber,
      metadata: auditJson({ fingerprint, before: original, after: saved, stockChanges, costAdjustments }),
    } });
    return saved;
  }, { timeout: 15_000 });
}



