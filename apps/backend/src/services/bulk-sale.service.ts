import { createHash, randomUUID } from "node:crypto";
import type { BulkSaleJob, Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";
import { resolveEffectivePermissions } from "./session.service.js";
import { AppError, ConflictError, NotFoundError, ValidationError } from "../utils/errors.js";
import { salesService, type PurchaseInvoiceContext } from "./purchase.service.js";
import type { CreatePurchaseInvoiceInput } from "../validators/purchase.validator.js";

type Group = { contactId: string; customer: string; items: CreatePurchaseInvoiceInput["items"] };
type Payload = { hash: string; actor: PurchaseInvoiceContext; groups: Group[]; rowCount: number };
type Result = { contactId: string; customer: string; id?: string; invoiceNumber?: string | null; error?: string };
const json = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value));
const key = (businessId: string, requestId: string) => ({ businessId_requestId: { businessId, requestId } });
const payloadOf = (job: BulkSaleJob) => job.payload as unknown as Payload;
const resultsOf = (job: BulkSaleJob) => job.results as unknown as Result[];

function groupRequestId(job: BulkSaleJob, group: Group) {
  const hash = createHash("sha256").update([job.businessId, job.requestId, group.contactId].join(":")).digest("hex");
  return [hash.slice(0, 8), hash.slice(8, 12), "5" + hash.slice(13, 16), "8" + hash.slice(17, 20), hash.slice(20, 32)].join("-");
}

export async function getBulkSale(businessId: string, requestId: string) {
  const job = await prisma.bulkSaleJob.findUnique({ where: key(businessId, requestId) });
  if (!job) throw new NotFoundError("Bulk sale");
  return job;
}

export function bulkSaleSummary(job: BulkSaleJob) {
  const payload = payloadOf(job);
  const results = resultsOf(job);
  return {
    id: job.requestId, status: job.status, rows: payload.rowCount, customers: payload.groups.length,
    processed: job.cursor, successful: results.filter(row => row.id).length, failed: results.filter(row => row.error).length,
    results: job.status === "COMPLETE" ? results : [],
  };
}

export async function queueBulkSale(actor: PurchaseInvoiceContext, input: CreatePurchaseInvoiceInput & { requestId: string }) {
  const { businessId } = actor;
  const where = key(businessId, input.requestId);
  const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  const existing = await prisma.bulkSaleJob.findUnique({ where });
  if (existing) {
    if (payloadOf(existing).hash !== hash) throw new ConflictError("This session already has different entries.");
    return existing;
  }
  const contactIds = [...new Set(input.items.flatMap(row => row.contactId ?? []))];
  const goodIds = [...new Set(input.items.flatMap(row => row.goodId ?? []))];
  const [contacts, goods] = await Promise.all([
    prisma.contact.findMany({ where: { id: { in: contactIds }, businessId, archivedAt: null, type: { in: ["CUSTOMER", "BOTH"] } }, select: { id: true, name: true } }),
    prisma.good.findMany({ where: { id: { in: goodIds }, businessId, archivedAt: null }, select: { id: true } }),
  ]);
  const names = new Map(contacts.map(row => [row.id, row.name]));
  const goodsSet = new Set(goods.map(row => row.id));
  const groups = new Map<string, Group>();
  for (const [index, row] of input.items.entries()) {
    const customer = row.contactId && names.get(row.contactId);
    if (!row.contactId || !customer) throw new ValidationError("Row " + (index + 1) + ": select a valid saved customer.");
    if (!row.goodId || !goodsSet.has(row.goodId)) throw new ValidationError("Row " + (index + 1) + ": select valid saved goods.");
    if (row.overrideRate && !actor.canOverrideSaleRate) throw new ValidationError("Row " + (index + 1) + ": you cannot override the sale rate.");
    if (row.sourceLineId) throw new ValidationError("Row " + (index + 1) + ": an existing sale line cannot be submitted as a new sale.");
    const group = groups.get(row.contactId) ?? { contactId: row.contactId, customer, items: [] };
    group.items.push(row);
    groups.set(row.contactId, group);
  }
  const payload: Payload = { hash, actor, groups: [...groups.values()], rowCount: input.items.length };
  await prisma.bulkSaleJob.createMany({ data: [{
    businessId, requestId: input.requestId, actorId: actor.userId, payload: json(payload), results: [],
  }], skipDuplicates: true });
  const job = await getBulkSale(businessId, input.requestId);
  if (payloadOf(job).hash !== hash) throw new ConflictError("This session already has different entries.");
  return job;
}

export async function retryBulkSale(businessId: string, requestId: string) {
  const job = await getBulkSale(businessId, requestId);
  const results = resultsOf(job);
  if (job.status !== "COMPLETE" || !results.some(row => row.error)) return job;
  await prisma.bulkSaleJob.updateMany({
    where: { businessId, requestId, status: "COMPLETE" },
    data: { status: "PENDING", cursor: 0, results: json(results.filter(row => row.id)), leaseId: null, leaseUntil: null },
  });
  return getBulkSale(businessId, requestId);
}

const leaseDuration = 120000;
export async function processBulkSale() {
  const now = new Date();
  const available = { OR: [{ status: "PENDING" }, { status: "RUNNING", leaseUntil: { lt: now } }] };
  const candidate = await prisma.bulkSaleJob.findFirst({ where: available, orderBy: { createdAt: "asc" }, select: { businessId: true, requestId: true } });
  if (!candidate) return;
  const { businessId, requestId } = candidate;
  const identity = { businessId, requestId };
  const leaseId = randomUUID();
  const renew = () => new Date(Date.now() + leaseDuration);
  const claimed = await prisma.bulkSaleJob.updateMany({
    where: { ...identity, ...available }, data: { status: "RUNNING", leaseId, leaseUntil: renew() },
  });
  if (!claimed.count) return;
  const job = await getBulkSale(businessId, requestId);
  const { actor, groups } = payloadOf(job);
  const user = await prisma.user.findFirst({
    where: { id: job.actorId, businessId, isActive: true, isDeleted: false,
      business: { isActive: true, status: "ACTIVE", isDeleted: false } },
    include: { userRoles: { include: { role: true } } },
  });
  const role = user?.userRoles[0]?.role.name;
  const permissions = role && user ? await resolveEffectivePermissions(user.id, role, businessId) : new Set<string>();
  const canCreate = role === "OWNER" || (role === "ACCOUNTING_PARTNER" && permissions.has("sales:create"));
  const results = resultsOf(job);
  const saved = new Set(results.filter(row => row.id).map(row => row.contactId));
  for (let index = job.cursor; index < groups.length; index++) {
    const group = groups[index];
    let result: Result | undefined;
    if (!saved.has(group.contactId)) {
      result = { contactId: group.contactId, customer: group.customer };
      try {
        if (!canCreate) throw new ValidationError("The account that submitted this sale no longer has permission to save sales.");
        const invoice = await salesService.createPurchaseInvoice({ ...actor, actorRole: role!, canOverrideSaleRate: actor.canOverrideSaleRate && (role === "OWNER" || permissions.has("sales:price_override")), saleSessionAt: job.createdAt }, {
          status: "COMPLETED", items: group.items, requestId: groupRequestId(job, group),
        });
        result.id = invoice.id;
        result.invoiceNumber = invoice.invoiceNumber;
      } catch (error) {
        result.error = error instanceof AppError && error.statusCode < 500 ? error.message : "Could not save this customer's invoice. Retry this group.";
      }
    }
    const updated = result
      ? await prisma.$executeRaw`UPDATE bulk_sale_jobs
          SET \`cursor\` = ${index + 1}, results = JSON_ARRAY_APPEND(results, '$', CAST(${JSON.stringify(result)} AS JSON)),
              lease_until = ${renew()}, updated_at = CURRENT_TIMESTAMP(3)
          WHERE business_id = ${businessId} AND request_id = ${requestId} AND lease_id = ${leaseId}`
      : (await prisma.bulkSaleJob.updateMany({ where: { ...identity, leaseId }, data: { cursor: index + 1, leaseUntil: renew() } })).count;
    if (!updated) return;
  }
  await prisma.bulkSaleJob.updateMany({
    where: { ...identity, leaseId }, data: { status: "COMPLETE", leaseId: null, leaseUntil: null },
  });
}
