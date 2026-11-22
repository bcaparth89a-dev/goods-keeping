import { z } from "zod";

/**
 * Validation schema for individual line items in a purchase invoice.
 */
const carateMeasure = z.object({ type: z.enum(["CHINA","MARKA"]), quantity: z.number().int().positive().max(2147483647) });
const carateDetails = z.object({ given: carateMeasure.optional(), received: carateMeasure.optional() });
export type CarateDetails = z.infer<typeof carateDetails>;

export const purchaseLineItemSchema = z.object({
  lotId: z.string().uuid().optional(),
  sourceLineId: z.string().uuid().optional(),
  carateDetails: carateDetails.optional(),
  overrideRate: z.boolean().optional(),
  overrideReason: z.string().trim().min(1).max(500).optional(),
  sellingRate: z.coerce.number().positive().finite().optional(),
  sellingPer: z.enum(["Q", "W"]).optional(),
  goodId: z.string().uuid().optional(),
  contactId: z.string().uuid().optional(),
  rowNumber: z.coerce.number().int().min(1, "Row number must be at least 1"),
  customerName: z
    .string()
    .trim()
    .min(1, "Customer/Party name is required")
    .max(255, "Customer name cannot exceed 255 characters"),
  carateGiven: z.enum(["Y", "N"], {
    errorMap: () => ({ message: "Carate Given must be 'Y' or 'N'" }),
  }),
  itemName: z
    .string()
    .trim()
    .min(1, "Item name is required")
    .max(255, "Item name cannot exceed 255 characters"),
  note: z
    .string()
    .max(2000, "Note cannot exceed 2000 characters")
    .optional()
    .nullable()
    .transform((val) => (val?.trim() ? val.trim() : null)),
  quantity: z.coerce
    .number()
    .min(0, "Quantity cannot be negative")
    .default(0),
  carateReceived: z.enum(["Y", "N"], {
    errorMap: () => ({ message: "Carate Received must be 'Y' or 'N'" }),
  }),
  weight: z.coerce
    .number()
    .min(0, "Weight cannot be negative")
    .default(0),
  rate: z.coerce
    .number()
    .min(0, "Rate cannot be negative")
    .default(0),
  per: z.enum(["W", "Q"], {
    errorMap: () => ({ message: "Per must be 'W' (Weight) or 'Q' (Quantity)" }),
  }),
  less: z.coerce
    .number()
    .min(0, "Less deduction cannot be negative")
    .default(0),
});

/**
 * Validation schema for creating a purchase invoice.
 */
export const createPurchaseInvoiceSchema = z.object({
  requestId: z.string().uuid().optional(),
  correctionDate: z.string().date().optional(),
  invoiceDate: z.string().refine((value) => Number.isFinite(Date.parse(value)), "Invalid invoice date").optional(),
  dayName: z.string().max(20).optional(),
  serialNumber: z.coerce.number().int().min(1).max(366).optional(),
  items: z
    .array(purchaseLineItemSchema)
    .min(1, "At least one purchase entry row is required"),
  status: z.enum(["DRAFT", "COMPLETED", "CANCELLED"]).default("COMPLETED"),
});

/**
 * Query schema for listing purchase invoices with filters & pagination.
 */
export const listPurchaseInvoicesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
  startDate: z.string().date().optional(),
  endDate: z.string().date().optional(),
  weekday: z.enum(["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]).optional(),
  serial: z.coerce.number().int().min(1).max(366).optional(),
  party: z.string().trim().max(255).optional(),
  goods: z.string().trim().max(255).optional(),
  status: z.string().optional(),
});

const updateMeasure = z.coerce.number().finite().min(0).max(9999999999.99);
export const updatePurchaseInvoiceSchema = createPurchaseInvoiceSchema.extend({
  requestId: z.string().uuid(),
  expectedUpdatedAt: z.string().datetime({ offset: true }),
  items: z.array(purchaseLineItemSchema.extend({
    lineId: z.string().uuid().optional(), quantity: updateMeasure.optional(), weight: updateMeasure.optional(), rate: updateMeasure.optional(),
    less: updateMeasure.optional(), sellingRate: updateMeasure.positive().optional(),
    per: z.enum(["Q", "W"]).optional(), carateGiven: z.enum(["Y", "N"]).optional(), carateReceived: z.enum(["Y", "N"]).optional(),
    note: z.string().max(2000).nullable().optional().transform(value => value === undefined ? undefined : value?.trim() || null),
  })).min(1),
});
export type UpdatePurchaseInvoiceInput = z.infer<typeof updatePurchaseInvoiceSchema>;
export const createSalesInvoiceSchema = createPurchaseInvoiceSchema.superRefine(({ items }, context) => {
  for (const [index, line] of items.entries()) {
    for (const [flag, detail] of [["carateGiven","given"],["carateReceived","received"]] as const) {
      if ((line[flag] === "N" && line.carateDetails?.[detail]) || (line[flag] === "Y" && !line.carateDetails?.[detail] && !line.sourceLineId)) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ["items",index,"carateDetails",detail], message: "Select a Carate type and enter a positive whole number when Yes is selected." });
      }
    }
    const field = line.per === "W" ? "weight" : "quantity";
    for (const key of line.overrideRate ? [field, "rate"] as const : [field] as const) {
      if (line[key] < 0.005) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ["items", index, key], message: "Must round to a positive value at two decimal places" });
      }
    }
  }
});

export type PurchaseLineItemInput = z.infer<typeof purchaseLineItemSchema>;
export type CreatePurchaseInvoiceInput = z.infer<typeof createPurchaseInvoiceSchema>;
export type ListPurchaseInvoicesQuery = z.infer<typeof listPurchaseInvoicesQuerySchema>;
