import { Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError, ConflictError, NotFoundError, ValidationError } from "../utils/errors.js";
import { lockMasterBusiness } from "./master-lock.js";

import type { FastifyRequest } from "fastify";
import { auditMutation } from "./activity.service.js";
type Actor = { businessId: string; userId: string; request?:FastifyRequest };
export type WastageInput = { quantity: string; weight: string; reason: string; recordedDate: string };
const D = Prisma.Decimal;

type CreateCommand = { id: string; lotId: string; input: WastageInput };
type Command = CreateCommand | { id: string; revision: number; input?: WastageInput };

export async function saveBalanceItem(actor: Actor, command: Command) {
  return prisma.$transaction(async tx => {
    await lockMasterBusiness(tx, actor.businessId);
    return applyBalanceItem(tx, actor, command);
  });
}

export async function saveBalanceItems(actor: Actor, commands: CreateCommand[]) {
  return prisma.$transaction(async tx => {
    await lockMasterBusiness(tx, actor.businessId);
    const saved = [];
    for (const command of commands) {
      saved.push(await applyBalanceItem(tx, actor, command));
    }
    return saved;
  }, { timeout: 15_000 });
}

async function applyBalanceItem(tx: Prisma.TransactionClient, { businessId, userId, request }: Actor, command: Command) {
  const current = await tx.balanceItem.findUnique({ where: { id: command.id, businessId } });
  if ("lotId" in command && current) {
    const first = await tx.wastageMovement.findFirst({
      where: { balanceItemId: current.id, revision: 1, kind: "WASTAGE", actorId: userId },
    });
    if (first && current.lotId === command.lotId && first.quantity.eq(command.input.quantity) &&
      first.weight.eq(command.input.weight) && first.reason === command.input.reason &&
      first.recordedDate.toISOString().slice(0, 10) === command.input.recordedDate) return current;
    throw new ConflictError("This request ID was already used for a different wastage entry.");
  }
  if ("revision" in command) {
    if (!current) throw new NotFoundError("Balance item");
    if (current.revision !== command.revision || current.cancelledAt) {
      throw new ConflictError("This entry has changed. Refresh its details before trying again.");
    }
  }

  const lotId = "lotId" in command ? command.lotId : current!.lotId;
  const lot = await tx.inventoryLot.findFirst({
    where: { id: lotId, businessId, reversedAt: null, purchaseInvoice: { businessId, status: "COMPLETED" } },
    include: { good: { select: { name: true } } },
  });
  if (!lot) throw new NotFoundError("Active inventory lot");
  const revision = current ? current.revision + 1 : 1;
  const balances = {
    quantity: lot.remainingQuantity.plus(current?.quantity ?? 0),
    weight: lot.remainingWeight.plus(current?.weight ?? 0),
    cost: lot.remainingCost.plus(current?.inventoryCost ?? 0),
  };
  const recordMovement = (kind: "WASTAGE" | "REVERSAL", data: {
    quantity: Prisma.Decimal; weight: Prisma.Decimal; loss: Prisma.Decimal; inventoryCost: Prisma.Decimal; reason: string; recordedDate: Date;
  }) => tx.wastageMovement.create({ data: {
    balanceItemId: command.id, actorId: userId, revision, kind,
    quantity: data.quantity, weight: data.weight, loss: data.loss, inventoryCost: data.inventoryCost,
    reason: data.reason, recordedDate: data.recordedDate,
  } });

  if (current) await recordMovement("REVERSAL", current);
  if (!command.input) {
    await tx.inventoryLot.update({ where: { id: lot.id }, data: {
      remainingQuantity: balances.quantity, remainingWeight: balances.weight, remainingCost: balances.cost,
    } });
    const after=await tx.balanceItem.update({ where: { id: command.id }, data: { cancelledAt: new Date(), revision } });
    if(request)await auditMutation(tx,request,"inventory","WASTE_CANCELLED","balance_item",after.id,{before:current,after});
    return after;
  }

  const { input } = command;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const purchased = lot.purchaseDate.toISOString().slice(0, 10);
  const opened = lot.reconciledAt && new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(lot.reconciledAt);
  if (input.recordedDate < purchased || (opened && input.recordedDate < opened) || input.recordedDate > today) {
    throw new ValidationError("Choose a recording date between the lot's purchase or stock opening date and today.");
  }
  const quantity = new D(input.quantity);
  const weight = new D(input.weight);
  if (quantity.gt(balances.quantity) || weight.gt(balances.weight)) {
    throw new AppError("Insufficient stock. Only " + balances.quantity + " " + lot.good.name + " (weight " +
      balances.weight + ") available in this lot.", 409, "INSUFFICIENT_STOCK", {
      quantity: balances.quantity.toString(), weight: balances.weight.toString(), goods: lot.good.name,
    });
  }
  const measure = lot.per === "W" ? weight : quantity;
  const basisBalance = lot.per === "W" ? balances.weight : balances.quantity;
  if (!measure.gt(0)) throw new ValidationError("Enter a positive discarded measure matching the original purchase basis.");
  const loss = measure.mul(lot.purchaseRate).toDecimalPlaces(2);
  // The expense uses the original rate. Carrying cost follows the same proportional
  // inventory valuation as sales and can differ by rounding on partially used lots.
  const inventoryCost = balances.cost.mul(measure).div(basisBalance).toDecimalPlaces(2);
  const data = { quantity, weight, loss, inventoryCost, reason: input.reason, recordedDate: new Date(input.recordedDate + "T00:00:00Z"), revision };
  const sequence = current ? null : await tx.balanceItem.aggregate({ where: { businessId }, _max: { serialNumber: true } });
  const saved = current
    ? await tx.balanceItem.update({ where: { id: command.id }, data })
    : await tx.balanceItem.create({ data: {
      ...data, id: command.id, serialNumber: (sequence?._max.serialNumber ?? 0) + 1, businessId, lotId, supplierId: lot.supplierId, goodId: lot.goodId,
      purchaseInvoiceId: lot.purchaseInvoiceId, purchaseLineId: lot.purchaseLineId, createdById: userId,
      originalQuantity: lot.originalQuantity, originalWeight: lot.originalWeight, rate: lot.purchaseRate, per: lot.per,
    } });
  await recordMovement("WASTAGE", data);
  await tx.inventoryLot.update({ where: { id: lot.id }, data: {
    remainingQuantity: balances.quantity.minus(quantity), remainingWeight: balances.weight.minus(weight),
    remainingCost: balances.cost.minus(inventoryCost),
  } });
  if(request)await auditMutation(tx,request,"inventory",current?"WASTE_UPDATED":"WASTE_CREATED","balance_item",saved.id,{before:current,after:saved});
  return saved;
}



