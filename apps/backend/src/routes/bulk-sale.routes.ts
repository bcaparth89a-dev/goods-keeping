import type { FastifyInstance } from "fastify";
import { Readable } from "node:stream";
import { z } from "zod";
import { requirePermission } from "../middleware/auth.middleware.js";
import { bulkSaleSummary, getBulkSale, processBulkSale, queueBulkSale, retryBulkSale } from "../services/bulk-sale.service.js";
import { salesService } from "../services/purchase.service.js";
import { generateSaleInvoicePdf, renderSaleInvoice } from "../services/sale-invoice-document.service.js";
import { invoiceZip } from "../services/invoice-zip.js";
import { sendError, sendSuccess } from "../utils/response.js";
import { createSalesInvoiceSchema } from "../validators/purchase.validator.js";
import { ValidationError } from "../utils/errors.js";

const base = "/sales/bulk";
const requestIdSchema = z.string().uuid();
export async function bulkSaleRoutes(app: FastifyInstance) {
  let active: Promise<void> | undefined;
  let timer: ReturnType<typeof setInterval>;
  const wake = () => {
    if (!active) active = processBulkSale().catch(error => app.log.error(error, "Bulk sale worker failed"))
      .finally(() => { active = undefined; });
  };
  app.addHook("onReady", async () => { timer = setInterval(wake, 2000); timer.unref(); wake(); });
  app.addHook("onClose", async () => { clearInterval(timer); await active; });

  app.post(base, { preHandler: requirePermission("sales:create"), bodyLimit: 16 * 1024 * 1024 }, async (request, reply) => {
    const parsed = createSalesInvoiceSchema.safeParse(request.body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map(issue => {
        const index = issue.path[0] === "items" ? issue.path[1] : undefined;
        return typeof index === "number" ? "Row " + (index + 1) + " · " + issue.message : issue.message;
      });
      return sendError(reply, issues.slice(0, 5).join(" · "), 400, "VALIDATION_ERROR", parsed.error.format());
    }
    const requestId = requestIdSchema.safeParse(parsed.data.requestId);
    if (!requestId.success || parsed.data.status !== "COMPLETED" || parsed.data.items.length > 10000) {
      throw new ValidationError("A bulk sale needs a valid session ID and no more than 10,000 rows.");
    }
    const user = request.userSession!;
    const job = await queueBulkSale({
      businessId: user.businessId!, userId: user.userId, actorName: user.name, actorRole: user.role,
      canOverrideSaleRate: user.role === "OWNER" || user.permissions.has("sales:price_override"),
    }, { ...parsed.data, requestId: requestId.data });
    wake();
    return sendSuccess(reply, bulkSaleSummary(job), "Bulk sale accepted.", 202);
  });

  app.get<{ Params: { id: string } }>(base + "/:id", { preHandler: requirePermission("sales:create") }, async (request, reply) => {
    const user = request.userSession!;
    const job = await getBulkSale(user.businessId!, request.params.id);
    return sendSuccess(reply, bulkSaleSummary(job));
  });
  app.post<{ Params: { id: string } }>(base + "/:id/retry", { preHandler: requirePermission("sales:create") }, async (request, reply) => {
    const job = await retryBulkSale(request.userSession!.businessId!, request.params.id);
    wake();
    return sendSuccess(reply, bulkSaleSummary(job), "Failed invoices queued for retry.", 202);
  });

  for (const format of ["zip", "print"] as const) {
    app.get<{ Params: { id: string } }>(base + "/:id/" + format, { preHandler: requirePermission("sales:view") }, async (request, reply) => {
      const businessId = request.userSession!.businessId!;
      const job = bulkSaleSummary(await getBulkSale(businessId, request.params.id));
      const ids = job.results.flatMap(row => row.id ?? []);
      if (!ids.length) throw new ValidationError("No saved invoices are available for this bulk sale.");
      const load = (id: string) => salesService.getPurchaseInvoiceById(businessId, id);
      reply.header("Cache-Control", "private, no-store");
      if (format === "zip") {
        async function* files() {
          for (const id of ids) {
            const invoice = await load(id);
            const name = (invoice.invoiceNumber ?? invoice.id).replace(/[^a-zA-Z0-9_-]/g, "-") + ".pdf";
            yield { name, data: await generateSaleInvoicePdf(renderSaleInvoice(invoice), true) };
          }
        }
        return reply.type("application/zip").header("Content-Disposition", 'attachment; filename="sale-' + job.id + '.zip"')
          .send(Readable.from(invoiceZip(files())));
      }
      async function* pages() {
        for (const [index, id] of ids.entries()) {
          const invoice = renderSaleInvoice(await load(id));
          const main = invoice.indexOf("<main>");
          if (index === 0) yield invoice.slice(0, main) + "<style>@media print{main+main{break-before:page}}</style>";
          yield invoice.slice(main, invoice.lastIndexOf("</html>"));
        }
        yield "</html>";
      }
      return reply.type("text/html; charset=utf-8").send(Readable.from(pages()));
    });
  }
}
