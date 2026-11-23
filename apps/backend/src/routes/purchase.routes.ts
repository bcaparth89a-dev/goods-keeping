import { generateSaleInvoicePdf, renderSaleInvoice } from "../services/sale-invoice-document.service.js";
import { updatePurchaseInvoice } from "../services/purchase-update.service.js";
import { requireEditVerification } from "./edit-verification.routes.js";
import { FastifyInstance } from "fastify";
import { purchaseService, salesService } from "../services/purchase.service.js";
import {
  createPurchaseInvoiceSchema,
  updatePurchaseInvoiceSchema,
  createSalesInvoiceSchema,
  listPurchaseInvoicesQuerySchema,
} from "../validators/purchase.validator.js";
import { requireBusinessUser, requirePermission } from "../middleware/auth.middleware.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { cancelInventoryInvoice } from "../services/inventory.service.js";
import { ValidationError } from "../utils/errors.js";

async function registerInvoiceRoutes(fastify: FastifyInstance, module: "purchases" | "sales", service: typeof purchaseService) {
  const path = "/" + module;
  const invoiceName = module === "sales" ? "Sales invoice" : "Purchase invoice";
  // All purchase endpoints require an active business user session
  fastify.addHook("preHandler", requireBusinessUser);

  // ==========================================
  // POST /api/purchases
  // Create a new purchase invoice with line items
  // ==========================================
  for (const replacing of module === "sales" ? [false, true] : [false]) {
    fastify.post<{ Params: { id?: string } }>(
      replacing ? path + "/:id/replace" : path,
      { preHandler: replacing
        ? [requirePermission(module + ":create"), requirePermission(module + ":edit"), requirePermission(module + ":view"), requireEditVerification]
        : requirePermission(module + ":create") },
      async (request, reply) => {
        const session = request.userSession!;
        const parsed = (module === "sales" ? createSalesInvoiceSchema : createPurchaseInvoiceSchema).safeParse(request.body);
        if (!parsed.success) return sendError(reply, "Invalid invoice data.", 400, "VALIDATION_ERROR", parsed.error.format());
        const invoice = await service.createPurchaseInvoice({
          businessId: session.businessId!, userId: session.userId,
          actorName: session.name, actorRole: session.role, ipAddress: request.ip,
          userAgent: request.headers["user-agent"],
          canOverrideSaleRate: session.role === "OWNER" || session.permissions.has("sales:price_override"),
        }, parsed.data, replacing ? request.params.id : undefined);
        return sendSuccess(reply, invoice, invoiceName + " created successfully.", 201);
      },
    );
  }

  if (module === "sales") {
    for (const format of ["pdf", "print"] as const) {
      fastify.get<{ Params: { id: string } }>(path + "/:id/" + format, {
        preHandler: requirePermission("sales:view"),
      }, async (request, reply) => {
        const invoice = await salesService.getPurchaseInvoiceById(request.userSession!.businessId!, request.params.id);
        const html = renderSaleInvoice(invoice);
        reply.header("Cache-Control", "private, no-store");
        if (format === "print") return reply.type("text/html; charset=utf-8").send(html);
        const filename = (invoice.invoiceNumber ?? "sale-" + invoice.serialNumber + "-" + invoice.id).replace(/[^a-zA-Z0-9_-]/g, "-");
        return reply.type("application/pdf")
          .header("Content-Disposition", 'attachment; filename="' + filename + '.pdf"')
          .send(await generateSaleInvoicePdf(html));
      });
    }
  }

  if (module === "purchases") {
    fastify.patch<{ Params: { id: string } }>("/purchases/:id", {
      preHandler: [requirePermission("purchases:create"), requirePermission("purchases:edit"), requirePermission("purchases:view"), requireEditVerification],
    }, async (request, reply) => {
      const session = request.userSession!;
      const parsed = updatePurchaseInvoiceSchema.safeParse(request.body);
      if (!parsed.success) return sendError(reply, "Invalid purchase update. Check the line values and reload if the invoice version is missing.", 400, "PURCHASE_INVALID_UPDATE", parsed.error.format());
      return sendSuccess(reply, await updatePurchaseInvoice({
        businessId: session.businessId!, userId: session.userId, actorName: session.name, actorRole: session.role,
      }, request.params.id, parsed.data), "Purchase updated successfully.");
    });
  }

  fastify.post<{ Params: { id: string } }>(path + "/:id/cancel", {
    preHandler: [requirePermission(module + ":delete"), requireEditVerification],
  }, async (request, reply) => {
    const session = request.userSession!;
    return sendSuccess(reply, await cancelInventoryInvoice(session.businessId!, module, request.params.id, {
      userId: session.userId, actorName: session.name, actorRole: session.role,
    }));
  });

  // ==========================================
  // GET /api/purchases
  // List purchase invoices with pagination
  // ==========================================
  fastify.get(
    path,
    {
      preHandler: [requirePermission(module + ":view")],
    },
    async (request, reply) => {
      const session = request.userSession!;
      const parseResult = listPurchaseInvoicesQuerySchema.safeParse(request.query);

      if (!parseResult.success) {
        return sendError(
          reply,
          "Invalid query parameters.",
          400,
          "BAD_REQUEST",
          parseResult.error.format()
        );
      }

      const result = await service.getPurchaseInvoices(
        session.businessId!,
        parseResult.data
      );

      return sendSuccess(reply, result, invoiceName + "s retrieved successfully.");
    }
  );

  // ==========================================
  // GET /api/purchases/:id
  // Get a single purchase invoice and its lines
  // ==========================================
  fastify.get<{ Params: { id: string } }>(
    path + "/:id",
    {
      preHandler: [requirePermission(module + ":view")],
    },
    async (request, reply) => {
      const session = request.userSession!;
      const { id } = request.params;

      if (!id) {
        throw new ValidationError(invoiceName + " ID is required.");
      }

      const invoice = await service.getPurchaseInvoiceById(
        session.businessId!,
        id
      );

      return sendSuccess(reply, invoice, invoiceName + " retrieved successfully.");
    }
  );
}

export async function purchaseRoutes(fastify: FastifyInstance) {
  await registerInvoiceRoutes(fastify, "purchases", purchaseService);
}

export async function salesRoutes(fastify: FastifyInstance) {
  await registerInvoiceRoutes(fastify, "sales", salesService);
}
