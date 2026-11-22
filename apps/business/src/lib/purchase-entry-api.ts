/**
 * Goods Keeping - Purchase Entry API Client
 * Developed by Pronix Digital
 */

import { apiRequest, ApiResponse } from "@/lib/api-client";
import {
  CreatePurchaseInvoicePayload,
  InvoiceModule,
  PurchaseInvoice,
} from "@/types/purchase";

export interface ListPurchasesParams {
  page?: number;
  limit?: number;
  search?: string;
  startDate?: string;
  endDate?: string;
  status?: string;
}

export interface ListPurchasesResponse {
  items: PurchaseInvoice[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

/**
 * Creates a new purchase invoice with line items.
 */
export async function createPurchaseInvoice(
  payload: CreatePurchaseInvoicePayload,
  module: InvoiceModule = "purchases",
  replacesId?: string,
): Promise<ApiResponse<PurchaseInvoice>> {
  const inPlace = module === "purchases" && Boolean(replacesId);
  const path = "/" + module + (replacesId ? "/" + encodeURIComponent(replacesId) + (inPlace ? "" : "/replace") : "");
  return apiRequest<PurchaseInvoice>(path, {
    method: inPlace ? "PATCH" : "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Retrieves a paginated list of purchase invoices for the current business.
 */
export async function getPurchaseInvoices(
  params: ListPurchasesParams = {},
  module: InvoiceModule = "purchases",
): Promise<ApiResponse<ListPurchasesResponse>> {
  const query = new URLSearchParams();
  if (params.page) query.set("page", params.page.toString());
  if (params.limit) query.set("limit", params.limit.toString());
  if (params.search) query.set("search", params.search);
  if (params.startDate) query.set("startDate", params.startDate);
  if (params.endDate) query.set("endDate", params.endDate);
  if (params.status) query.set("status", params.status);

  const qs = query.toString();
  return apiRequest<ListPurchasesResponse>(`/${module}${qs ? `?${qs}` : ""}`, {
    method: "GET",
  });
}

/**
 * Retrieves a single purchase invoice by ID with all line items.
 */
export async function getPurchaseInvoiceById(
  id: string,
  module: InvoiceModule = "purchases",
): Promise<ApiResponse<PurchaseInvoice>> {
  return apiRequest<PurchaseInvoice>(`/${module}/${id}`, {
    method: "GET",
  });
}
