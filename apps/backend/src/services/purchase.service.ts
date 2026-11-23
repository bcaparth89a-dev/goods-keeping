import { lockMasterBusiness } from "./master-lock.js";
import { allocateStock, reverseInventoryInvoice } from "./inventory.service.js";
import { prisma } from "../config/database.js";
import { syncSaleCarates } from "./carate.service.js";
import { Prisma } from "@prisma/client";
import { NotFoundError, ValidationError, ForbiddenTenantError } from "../utils/errors.js";
import { duesSource } from "./finance.service.js";
import { recordActivity } from "./activity.service.js";
import type {
  CreatePurchaseInvoiceInput,
  ListPurchaseInvoicesQuery,
} from "../validators/purchase.validator.js";

/**
 * Calculates day of year (1-366) in Asia/Kolkata timezone.
 */
export function calculateDayOfYear(date: Date = new Date()): number {
  // Format to IST parts
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  });
  const parts = formatter.formatToParts(date);
  const year = parseInt(parts.find((p) => p.type === "year")!.value, 10);
  const month = parseInt(parts.find((p) => p.type === "month")!.value, 10) - 1;
  const day = parseInt(parts.find((p) => p.type === "day")!.value, 10);

  const istMidnight = new Date(Date.UTC(year, month, day));
  const startOfYear = new Date(Date.UTC(year, 0, 1));
  const diffMs = istMidnight.getTime() - startOfYear.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1;
}

/**
 * Gets day of week name in Asia/Kolkata timezone.
 */
export function calculateDayName(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
  }).format(date);
}

export interface PurchaseInvoiceContext {
  businessId: string;
  userId: string;
  actorName: string;
  actorRole: string;
  canOverrideSaleRate?: boolean;
  saleSessionAt?: Date;
  ipAddress?: string;
  userAgent?: string;
}

export class PurchaseService {
  constructor(private readonly module: "purchases" | "sales" = "purchases") {}

  /**
   * Creates a new Purchase Invoice with line items in a secure atomic transaction.
   * Recalculates all line amounts and invoice totals on the server.
   */
  async createPurchaseInvoice(
    ctx: PurchaseInvoiceContext,
    input: CreatePurchaseInvoiceInput,
    replacesId?: string,
  ) {
    const { businessId, userId, actorName, actorRole, ipAddress, userAgent } = ctx;

    if (!businessId) {
      throw new ForbiddenTenantError("Active business context is required to record purchases.");
    }

    if (!input.items || input.items.length === 0) {
      throw new ValidationError("At least one purchase entry row is required.");
    }

    const now = new Date();
    const invoiceDate = this.module === "sales" ? ctx.saleSessionAt ?? now : !input.invoiceDate ? now : new Date(input.invoiceDate);
    let serialNumber = this.module === "sales" ? calculateDayOfYear(invoiceDate) : input.serialNumber || calculateDayOfYear(invoiceDate);
    let dayName = this.module === "sales" ? calculateDayName(invoiceDate) : input.dayName || calculateDayName(invoiceDate);
    const indiaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(invoiceDate);
    const datePart = (type: Intl.DateTimeFormatPartTypes) => Number(indiaDate.find((part) => part.type === type)?.value);
    let storedDate = new Date(Date.UTC(datePart("year"), datePart("month") - 1, datePart("day")));

    const D = Prisma.Decimal;
    const zero = new D(0);
    const money = (value: number) => new D(value).toDecimalPlaces(2);
    const processedLines = input.items.map((item, index) => {
      const quantity = money(item.quantity);
      const weight = money(item.weight);
      const rate = money(item.rate);
      const less = money(item.less);
      return {
        rowNumber: index + 1, customerName: item.customerName, itemName: item.itemName, note: item.note,
        carateGiven: item.carateGiven, carateReceived: item.carateReceived, quantity, weight,
        rate, per: item.per, amount: (item.per === "W" ? weight : quantity).mul(rate).toDecimalPlaces(2), less, businessId,
      };
    });
    const totalQuantity = processedLines.reduce((sum, line) => sum.plus(line.quantity), zero);
    const totalWeight = processedLines.reduce((sum, line) => sum.plus(line.weight), zero);
    const totalLess = processedLines.reduce((sum, line) => sum.plus(line.less), zero);
    const totalCarateGivenY = processedLines.filter(line => line.carateGiven === "Y").length;
    const totalCarateGivenN = processedLines.length - totalCarateGivenY;
    const totalCarateReceivedY = processedLines.filter(line => line.carateReceived === "Y").length;
    const totalCarateReceivedN = processedLines.length - totalCarateReceivedY;

    // Execute atomic transaction to persist invoice and line items
    let replayed = false;
    const savedInvoice = await prisma.$transaction(async (tx) => {
      await lockMasterBusiness(tx, businessId);
      if (input.requestId) {
        const existingWhere = { businessId_requestId: { businessId, requestId: input.requestId } };
        const include = { lines: { orderBy: { rowNumber: "asc" as const } } };
        const existing = this.module === "sales" ? await tx.salesInvoice.findUnique({ where: existingWhere, include })
          : await tx.purchaseInvoice.findUnique({ where: existingWhere, include });
        if (existing) {
          if (existing.replacesId !== (replacesId ?? null)) throw new ValidationError("This save request belongs to another invoice operation.");
          replayed = true;
          return existing;
        }
      }
      if (input.status !== "COMPLETED" || input.items.some((item) => !item.goodId || !item.contactId)) {
        throw new ValidationError("Select saved goods and a saved supplier or customer for every completed invoice line.");
      }
      if (replacesId && this.module !== "sales") throw new ValidationError("Use the purchase update endpoint to edit an existing purchase.");
      let originalSale: { id: string; invoiceDate: Date; createdTimestamp: Date; invoiceNumber: string | null } | undefined;
      if (replacesId) {
        const where = { id: replacesId, businessId, status: "COMPLETED" };
        const original = this.module === "sales" ? await tx.salesInvoice.findUnique({ where }) : await tx.purchaseInvoice.findUnique({ where });
        if (!original) throw new ValidationError("Only a completed tracked invoice can be replaced.");
        originalSale = original;
        await reverseInventoryInvoice(tx, businessId, this.module, replacesId);
        storedDate = input.correctionDate ? new Date(input.correctionDate + "T00:00:00Z") : original.invoiceDate;
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
        if (storedDate.toISOString().slice(0, 10) > today) throw new ValidationError("The correction date cannot be in the future.");
        serialNumber = original.serialNumber;
        dayName = calculateDayName(storedDate);
      }
      const goodIds = [...new Set(input.items.flatMap((item) => item.goodId ? [item.goodId] : []))];
      const contactIds = [...new Set(input.items.flatMap((item) => item.contactId ? [item.contactId] : []))];
      const [goods, contacts] = await Promise.all([
        goodIds.length ? tx.good.findMany({ where: { id: { in: goodIds }, businessId, archivedAt: null } }) : [],
        contactIds.length ? tx.contact.findMany({ where: {
          id: { in: contactIds }, businessId, archivedAt: null,
          type: { in: ["BOTH", this.module === "sales" ? "CUSTOMER" : "SUPPLIER"] },
        } }) : [],
      ]);
      const goodById = new Map(goods.map((good) => [good.id, good]));
      const contactById = new Map(contacts.map((contact) => [contact.id, contact]));
      if (goodById.size !== goodIds.length || contactById.size !== contactIds.length) {
        throw new ValidationError("A selected item or contact is no longer available. Please select it again.");
      }
      const contactId = contactIds.length === 1 && input.items.every((item) => item.contactId === contactIds[0]) ? contactIds[0] : undefined;
      if (this.module === "sales" && (!originalSale || originalSale.invoiceNumber) && contactIds.length !== 1) {
        throw new ValidationError("A sale invoice must contain entries for one customer. Start a new billing session for another customer.");
      }
      let invoiceNumber = originalSale?.invoiceNumber ?? null;
      if (!originalSale) {
        const isSale = this.module === "sales";
        const field = isSale ? "saleInvoiceCounter" : "purchaseInvoiceCounter";
        do {
          const business = await tx.business.update({
            where: { id: businessId },
            data: { [field]: { increment: 1 } },
            select: { code: true, saleInvoiceCounter: true, purchaseInvoiceCounter: true },
          });
          const code = business.code.trim().replace(/[^a-zA-Z0-9-]+/g, "-").toUpperCase() || businessId;
          invoiceNumber = [code, isSale ? "SALE" : "PURCHASE", storedDate.getUTCFullYear(), business[field]].join("-");
          const where = { businessId_invoiceNumber_invoiceRevision: { businessId, invoiceNumber, invoiceRevision: "" } };
          const matched = isSale ? await tx.salesInvoice.findUnique({ where, select: { id: true } })
            : await tx.purchaseInvoice.findUnique({ where, select: { id: true } });
          if (!matched) break;
        } while (true);
      }
      const lines = processedLines.map((line, index) => {
        const item = input.items[index];
        const good = goodById.get(item.goodId!)!;
        const contact = contactById.get(item.contactId!)!;
        return { ...line, goodId: good.id, contactId: contact.id, goodsUnit: good.unit,
          itemName: good.name, customerName: contact.name };
      });

      const allocationRows: Array<{
        lotId: string; customerId: string; quantity: Prisma.Decimal; weight: Prisma.Decimal;
        purchaseCost: Prisma.Decimal; saleAmount: Prisma.Decimal; purchaseRate: Prisma.Decimal; saleRate: Prisma.Decimal;
        purchasePer: string; intendedSellingRate: Prisma.Decimal; intendedSellingPer: string;
        overrideById?: string; overrideAt?: Date; overrideReason?: string;
      }> = [];
      const invoiceLines = [];
      const carateRows: Array<{ index: number; input: typeof input.items[number] }> = [];
      const pricing = new Map<number, { sellingRate: Prisma.Decimal; sellingPer: "W" | "Q"; expectedSaleValue: Prisma.Decimal }>();
      for (const [index, line] of lines.entries()) {
        const basis = line.per === "W" ? line.weight : line.quantity;
        if (basis.lte(0)) throw new ValidationError("Enter a positive amount for the selected quantity or weight basis.");
        if (this.module === "purchases") {
          if (line.rate.lte(0)) throw new ValidationError("Purchase rate must be positive.");
          const item = input.items[index];
          const sellingRate = item.sellingRate === undefined ? zero : money(item.sellingRate);
          const sellingPer = item.sellingPer;
          if (!sellingPer || sellingRate.lte(0)) throw new ValidationError("Enter a positive selling rate and its quantity or weight basis.");
          const sellingMeasure = sellingPer === "W" ? line.weight : line.quantity;
          if (sellingMeasure.lte(0)) throw new ValidationError("Enter a positive quantity or weight for the chosen selling basis.");
          pricing.set(line.rowNumber, { sellingRate, sellingPer, expectedSaleValue: sellingMeasure.mul(sellingRate).toDecimalPlaces(2) });
          invoiceLines.push(line);
          continue;
        }
        const item = input.items[index];
        if (item.overrideRate && !ctx.canOverrideSaleRate) throw new ForbiddenTenantError("You cannot override the sale rate.");
        if (item.overrideRate && (!item.overrideReason || line.rate.lte(0))) throw new ValidationError("Enter a positive override rate and explain the price change.");
        const allocations = await allocateStock(tx, businessId, line.goodId, item.lotId, line.per, storedDate, line.quantity, line.weight);
        const firstLine: number = invoiceLines.length;
        carateRows.push({ index: firstLine, input: item });
        let assignedDeduction = new Prisma.Decimal(0);
        let pricedMeasure = new Prisma.Decimal(0);
        for (const allocation of allocations) {
          const measure = line.per === "W" ? allocation.weight : allocation.quantity;
          pricedMeasure = pricedMeasure.plus(measure);
          const runningDeduction = line.less.mul(pricedMeasure).div(basis).toDecimalPlaces(2);
          const less = runningDeduction.minus(assignedDeduction);
          assignedDeduction = runningDeduction;
          const intendedSellingRate = allocation.lot.sellingRate;
          const intendedSellingPer = allocation.lot.sellingPer;
          if (!intendedSellingRate || !intendedSellingPer) throw new ValidationError("The selected lot needs an approved selling price.");
          const rate = item.overrideRate ? line.rate : intendedSellingRate;
          const amount = measure.mul(rate).toDecimalPlaces(2);
          invoiceLines.push({ ...line, ...(invoiceLines.length > firstLine && { carateGiven: "N", carateReceived: "N" }), goodsUnit: allocation.lot.purchaseLine.goodsUnit, rowNumber: invoiceLines.length + 1, quantity: allocation.quantity, weight: allocation.weight, rate, amount, less });
          allocationRows.push({
            lotId: allocation.lot.id, customerId: line.contactId, quantity: allocation.quantity, weight: allocation.weight,
            purchaseCost: allocation.purchaseCost, saleAmount: amount, purchaseRate: allocation.lot.purchaseRate, saleRate: rate,
            purchasePer: allocation.lot.per, intendedSellingRate, intendedSellingPer,
            ...(item.overrideRate ? { overrideById: userId, overrideAt: now, overrideReason: item.overrideReason } : {}),
          });
        }
      }
      const totalAmount = invoiceLines.reduce((sum, line) => sum.plus(line.amount), zero);
      const netAmount = totalAmount.minus(totalLess);
      const args = {
        data: {
          businessId,
          contactId,
          serialNumber,
          invoiceNumber,
          invoiceRevision: replacesId ?? "",
          invoiceDate: storedDate,
          dayName,
          createdByUserId: userId,
          totalEntries: invoiceLines.length,
          totalQuantity: new Prisma.Decimal(totalQuantity),
          totalWeight: new Prisma.Decimal(totalWeight),
          totalCarateGivenY,
          totalCarateGivenN,
          totalCarateReceivedY,
          totalCarateReceivedN,
          totalAmount: new Prisma.Decimal(totalAmount),
          totalLess: new Prisma.Decimal(totalLess),
          netAmount: new Prisma.Decimal(netAmount),
          status: input.status || "COMPLETED",
          requestId: input.requestId,
          replacesId,
          createdTimestamp: originalSale?.createdTimestamp ?? ctx.saleSessionAt,
          lines: { create: invoiceLines },
        },
        include: {
          lines: {
            orderBy: { rowNumber: "asc" },
          },
          business: {
            select: { id: true, name: true, code: true },
          },
          createdByUser: {
            select: { id: true, name: true, email: true },
          },
        },
      } satisfies Prisma.PurchaseInvoiceCreateArgs;
      const auditCorrection = async (invoiceId: string) => {
        if (!replacesId) return;
        await tx.auditLog.create({ data: {
          businessId, userId, actorName, actorRole, module: this.module, action: "correct_invoice",
          entityType: this.module === "sales" ? "sales_invoice" : "purchase_invoice", entityId: invoiceId,
          description: "Corrected invoice #" + serialNumber,
          metadata: { originalInvoiceId: replacesId, correctedInvoiceId: invoiceId },
        } });
      };
      if (this.module === "sales") {
        if (!originalSale && carateRows.some(row => row.input.sourceLineId)) throw new ValidationError("Original Carate rows require a sale correction.");
        const details = new Map(carateRows.map(row => [row.index, row.input.carateDetails]));
        const invoice = await tx.salesInvoice.create({
          ...args, data: { ...args.data, lines: { create: invoiceLines.map((line, index) => ({ ...line, carateDetails: details.get(index) })) } },
        });
        await tx.inventoryAllocation.createMany({ data: allocationRows.map((allocation, index) => ({
          ...allocation, businessId, salesInvoiceId: invoice.id, salesLineId: invoice.lines[index].id, saleDate: storedDate,
        })) });
        await syncSaleCarates(tx, ctx, invoice, carateRows.map(({ index, input: item }) => ({
          sourceLineId: item.sourceLineId, lineId: invoice.lines[index].id, details: item.carateDetails,
          given: item.carateGiven, received: item.carateReceived,
          goodId: invoice.lines[index].goodId!, contactId: invoice.lines[index].contactId!,
        })), originalSale);
        await auditCorrection(invoice.id);
        return invoice;
      }
      const invoice = await tx.purchaseInvoice.create({
        ...args, data: { ...args.data, lines: { create: invoiceLines.map(line => ({ ...line, ...pricing.get(line.rowNumber) })) } },
      });
      await tx.inventoryLot.createMany({ data: invoice.lines.map((line) => ({
        businessId, goodId: line.goodId!, supplierId: line.contactId!,
        purchaseInvoiceId: invoice.id, purchaseLineId: line.id, purchaseDate: storedDate,
        originalQuantity: line.quantity, remainingQuantity: line.quantity,
        originalWeight: line.weight, remainingWeight: line.weight,
        purchaseRate: line.rate, per: line.per, purchaseAmount: line.amount, remainingCost: line.amount,
        ...pricing.get(line.rowNumber),
      })) });
      await auditCorrection(invoice.id);
      return invoice;
    });

    if (replayed || replacesId) return savedInvoice;

    // Record immutable audit log
    await recordActivity({
      businessId,
      userId,
      actorName,
      actorRole,
      action: this.module === "sales" ? "create_sales_invoice" : "create_purchase_invoice",
      module: this.module,
      description: `Created ${this.module === "sales" ? "sales" : "purchase"} invoice #${serialNumber} with ${savedInvoice.totalEntries} entries for ₹${savedInvoice.netAmount.toFixed(2)}`,
      entityType: this.module === "sales" ? "sales_invoice" : "purchase_invoice",
      entityId: savedInvoice.id,
      metadata: {
        serialNumber,
        totalEntries: savedInvoice.totalEntries,
        totalQuantity: savedInvoice.totalQuantity.toString(),
        totalWeight: savedInvoice.totalWeight.toString(),
        netAmount: savedInvoice.netAmount.toString(),
      },
      ipAddress,
      userAgent,
    });

    return savedInvoice;
  }

  /**
   * Retrieves purchase invoices for a business with pagination, filtering, and search.
   */
  async getPurchaseInvoices(
    businessId: string,
    query: ListPurchaseInvoicesQuery
  ) {
    if (!businessId) {
      throw new ForbiddenTenantError("Business context is required.");
    }

    const { page, limit, search, startDate, endDate, status, weekday, serial, party, goods } = query;
    const skip = (page - 1) * limit;

    const where = {
      businessId,
      status,
      dayName: weekday, serialNumber: serial,
      lines: party || goods ? { some: { customerName: party ? { contains: party } : undefined, itemName: goods ? { contains: goods } : undefined } } : undefined,
      invoiceDate: startDate || endDate ? {
        gte: startDate ? new Date(startDate) : undefined,
        lte: endDate ? new Date(endDate) : undefined,
      } : undefined,
      OR: search ? [
        { dayName: { contains: search } },
        { invoiceNumber: { contains: search.trim() } },
        ...(/^#?\d{1,3}$/.test(search.trim()) ? [{ serialNumber: Number(search.trim().replace("#", "")) }] : []),
        { lines: { some: { OR: [
          { customerName: { contains: search } },
          { itemName: { contains: search } },
          { note: { contains: search } },
        ] } } },
      ] : undefined,
    };

    const args = {
        where,
        skip,
        take: limit,
        orderBy: [{ invoiceDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
        include: {
          lines: { select: { customerName: true } },
          createdByUser: {
            select: { id: true, name: true },
          },
          _count: {
            select: { lines: true },
          },
        },
    } satisfies Prisma.PurchaseInvoiceFindManyArgs;
    const [items, total] = this.module === "sales"
      ? await Promise.all([prisma.salesInvoice.findMany(args), prisma.salesInvoice.count({ where })])
      : await Promise.all([prisma.purchaseInvoice.findMany(args), prisma.purchaseInvoice.count({ where })]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Retrieves a single purchase invoice and all its lines, enforcing tenant isolation.
   */
  async getPurchaseInvoiceById(businessId: string, invoiceId: string) {
    if (!businessId) {
      throw new ForbiddenTenantError("Business context is required.");
    }

    const args = {
      where: { id: invoiceId },
      include: {
        lines: {
          orderBy: { rowNumber: "asc" },
        },
        replacedBy: { select: { id: true } },
        contact: { select: { name: true, address: true, mobile: true, state: true } },
        business: {
          select: { id: true, name: true, code: true, address: true, phone: true, email: true },
        },
        createdByUser: {
          select: { id: true, name: true, email: true },
        },
      },
    } satisfies Prisma.PurchaseInvoiceFindUniqueArgs;
    const invoice = this.module === "sales"
      ? await prisma.salesInvoice.findUnique({ ...args, where: { id: invoiceId, businessId }, include: { ...args.include, lines: { orderBy: { rowNumber: "asc" }, include: { inventoryAllocations: { select: { overrideReason: true, overrideAt: true, intendedSellingRate: true, intendedSellingPer: true } } } }, _count: { select: { inventoryAllocations: true } } } })
      : await prisma.purchaseInvoice.findUnique({ ...args, include: { ...args.include, lines: { orderBy: { rowNumber: "asc" }, include: { inventoryLot: { select: { sellingRate: true, sellingPer: true } } } }, _count: { select: { inventoryLots: true } } } });

    if (!invoice) {
      throw new NotFoundError(this.module === "sales" ? "Sales Invoice" : "Purchase Invoice");
    }

    // Tenant boundary check: user can only view invoices of their own business
    if (invoice.businessId !== businessId) {
      throw new ForbiddenTenantError("Access denied: You cannot view invoices from another business.");
    }

    if (this.module === "purchases") {
      const records = await prisma.auditLog.findMany({
        where: { businessId, entityId: invoice.id, module: "purchases", action: "adjust_purchase_carrying_cost" },
        select: { actorName: true, createdAt: true, metadata: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20,
      });
      const costAdjustments = records.flatMap(({ actorName, createdAt, metadata }) => {
        const adjustments = (metadata as { costAdjustments?: Array<Record<string, string | number>> } | null)?.costAdjustments ?? [];
        return adjustments.map(adjustment => ({ ...adjustment, actorName, createdAt }));
      });
      return { ...invoice, costAdjustments };
    }
    const settlements = await prisma.$queryRaw<Array<{ cashPaid: Prisma.Decimal; credits: Prisma.Decimal; invoiceDiscount: Prisma.Decimal; paymentModes: string | null; paymentReferences: string | null }>>(
      duesSource("IN", businessId, undefined, invoiceId),
    );
    const received = settlements.reduce((sum, row) => sum.plus(row.cashPaid), new Prisma.Decimal(0));
    const settlementCredits = settlements.reduce((sum, row) => sum.plus(row.credits), new Prisma.Decimal(0));
    const invoiceDiscount = settlements.reduce((sum, row) => sum.plus(row.invoiceDiscount), new Prisma.Decimal(0));
    const paymentValues = (field: "paymentModes" | "paymentReferences") =>
      [...new Set(settlements.flatMap(row => row[field]?.split("\u001f") ?? []))];
    return { ...invoice, received, settlementCredits, invoiceDiscount,
      paymentModes: paymentValues("paymentModes"), paymentReferences: paymentValues("paymentReferences"), balanceDue: invoice.netAmount.minus(received).minus(settlementCredits) };
  }
}

export const purchaseService = new PurchaseService();

export const salesService = new PurchaseService("sales");
