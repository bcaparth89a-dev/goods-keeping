import { Prisma } from "@prisma/client";
import type { CarateDetails } from "../validators/purchase.validator.js";
import { ValidationError } from "../utils/errors.js";

type Actor = { businessId: string; userId: string; actorName: string; actorRole: string };
type LineMapping = { sourceLineId?: string; lineId: string; details?: CarateDetails; given: string; received: string; goodId: string; contactId: string };
type Invoice = { id: string; invoiceDate: Date; createdTimestamp: Date };

export async function syncSaleCarates(
  tx: Prisma.TransactionClient, actor: Actor, invoice: Invoice, lines: LineMapping[], original?: Invoice,
) {
  const originalLines = original ? await tx.salesInvoiceLine.findMany({
    where: { businessId: actor.businessId, salesInvoiceId: original.id },
    select: { id: true, goodId: true, contactId: true, carateGiven:true, carateReceived:true, carateDetails:true, carateTransactions: true },
  }) : [];
  const byLine = new Map(originalLines.map(line => [line.id, line]));
  const seen = new Set<string>();
  const retained = new Set<number>();
  const now = new Date();
  const changes: Prisma.InputJsonValue[] = [];
  for (const mapping of lines) {
    const previous = mapping.sourceLineId ? byLine.get(mapping.sourceLineId) : undefined;
    if (mapping.sourceLineId && (!previous || seen.has(mapping.sourceLineId))) {
      throw new ValidationError("Invalid original Carate row reference.");
    }
    if (mapping.sourceLineId) seen.add(mapping.sourceLineId);
    for (const direction of ["GIVEN", "RECEIVED"] as const) {
      const detail = mapping.details?.[direction === "GIVEN" ? "given" : "received"];
      if (!detail) {
        const field = direction === "GIVEN" ? "given" : "received";
        const previousFlag = direction === "GIVEN" ? previous?.carateGiven : previous?.carateReceived;
        const previousDetails = previous?.carateDetails as CarateDetails | null | undefined;
        if (mapping[field] === "Y" && (previousFlag !== "Y" || previousDetails?.[field] ||
           previous?.goodId !== mapping.goodId || previous.contactId !== mapping.contactId)) {
          throw new ValidationError("Select a Carate type and enter a positive whole number when Yes is selected.");
        }
        continue;
      }
      const existing = previous?.carateTransactions.find(entry => entry.direction === direction && !entry.reversedAt);
      const entry = {
        lineId: mapping.lineId, carateType: detail.type, quantity: detail.quantity,
      };
      if (existing) {
        retained.add(existing.id);
        await tx.carateTransaction.update({ where: { id: existing.id }, data: entry });
        changes.push({ id: existing.id, direction, old: {
          lineId: existing.lineId, type: existing.carateType, quantity: existing.quantity,
          goodId: previous?.goodId ?? null, contactId: previous?.contactId ?? null,
        }, next: { ...entry, goodId: mapping.goodId, contactId: mapping.contactId } });
      } else {
        const created = await tx.carateTransaction.create({ data: {
          ...entry, businessId: actor.businessId, direction,
          originalDate: (original ?? invoice).invoiceDate, originalTime: (original ?? invoice).createdTimestamp,
        } });
        changes.push({ id: created.id, direction, old: null, next: { ...entry, goodId: mapping.goodId, contactId: mapping.contactId } });
      }
    }
  }
  for (const line of originalLines) {
    for (const record of line.carateTransactions) {
      if (record.reversedAt || retained.has(record.id)) continue;
      await tx.carateTransaction.update({ where: { id: record.id }, data: { reversedAt: now } });
      changes.push({ id: record.id, direction: record.direction, old: {
        lineId: line.id, type: record.carateType, quantity: record.quantity, goodId: line.goodId, contactId: line.contactId,
      }, next: null });
    }
  }
  if (!changes.length) return;
  await tx.auditLog.create({ data: {
    businessId: actor.businessId, userId: actor.userId, actorName: actor.actorName, actorRole: actor.actorRole, module: "sales", action: original ? "change_carates" : "CREATE_CARATES", entityType: "sales_invoice", entityId: invoice.id,
    description: "Updated Carate transactions",
    metadata: { originalInvoiceId: original?.id ?? null, saleInvoiceId: invoice.id, recordedAt: now.toISOString(), changes },
  } });
}
