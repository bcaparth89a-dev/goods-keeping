import type { GoodsUnit } from "@/lib/master-data";

/**
 * Goods Keeping - Purchase Product Entry Types
 * Developed by Pronix Digital
 */

export type InvoiceModule = "purchases" | "sales";

export type CarateChoice = "Y" | "N";
export type PerChoice = "W" | "Q";

/**
 * Client-side editable row for the purchase entry spreadsheet table.
 */
export type CarateType = "CHINA" | "MARKA";
export type CarateDetails<Q = number> = Partial<Record<"given" | "received", { type: CarateType | ""; quantity: Q }>>;

export interface PurchaseEntryRow {
  carateDetails?: CarateDetails<string | number>;
  /** Stable client-side identifier (never index-based to preserve React reconciliation) */
  id: string;
  rowNumber: number;
  customerName: string;
  carateGiven: CarateChoice;
  itemName: string;
  lotId?: string;
  overrideRate?: boolean;
  overrideReason?: string;
  plannedRate?: string | number;
  plannedPer?: PerChoice;
  goodId?: string;
  contactId?: string;
  goodsUnit?: GoodsUnit | null;
  note: string;
  quantity: string | number;
  carateReceived: CarateChoice;
  weight: string | number;
  rate: string | number;
  per: PerChoice;
  amount: number;
  less: string | number;
}

/**
 * Calculated totals across all purchase entry rows.
 */
export interface PurchaseTotals {
  totalQuantity: number;
  totalWeight: number;
  totalCarateGivenY: number;
  totalCarateGivenN: number;
  totalCarateReceivedY: number;
  totalCarateReceivedN: number;
  totalAmount: number;
  totalLess: number;
  netAmount: number;
}

/**
 * Saved purchase invoice line item from the database.
 */
export interface PurchaseInvoiceLine {
  carateDetails?: CarateDetails | null;
  id: string;
  sellingRate?: string | number | null;
  sellingPer?: PerChoice | null;
  expectedSaleValue?: string | number | null;
  inventoryLot?: { sellingRate?: string | null; sellingPer?: PerChoice | null } | null;
  inventoryAllocations?: Array<{ overrideReason?: string | null; overrideAt?: string | null; intendedSellingRate?: string | number | null; intendedSellingPer?: PerChoice | null }>;
  purchaseInvoiceId?: string;
  salesInvoiceId?: string;
  businessId: string;
  rowNumber: number;
  customerName: string;
  carateGiven: CarateChoice;
  itemName: string;
  goodId?: string;
  contactId?: string;
  goodsUnit?: GoodsUnit | null;
  note?: string | null;
  quantity: number | string;
  carateReceived: CarateChoice;
  weight: number | string;
  rate: number | string;
  per: PerChoice;
  amount: number | string;
  less: number | string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Saved purchase invoice document from the database.
 */
export interface PurchaseInvoice {
  replacesId?: string | null;
  replacedBy?: { id: string } | null;
  costAdjustments?: Array<{ row: number; beforeRate: string; afterRate: string; inventoryDelta: string;
    saleCost: string; wastageCost: string; invoiceVariance: string; actorName: string; createdAt: string }>;
  _count?: { inventoryLots?: number; inventoryAllocations?: number };
  id: string;
  businessId: string;
  serialNumber: number;
  invoiceNumber?: string | null;
  received?: string;
  settlementCredits?: string;
  balanceDue?: string;
  invoiceDate: string;
  dayName: string;
  createdTimestamp: string;
  createdByUserId: string;
  totalEntries: number;
  totalQuantity: number | string;
  totalWeight: number | string;
  totalCarateGivenY: number;
  totalCarateGivenN: number;
  totalCarateReceivedY: number;
  totalCarateReceivedN: number;
  totalAmount: number | string;
  totalLess: number | string;
  netAmount: number | string;
  status: string;
  createdAt: string;
  updatedAt: string;
  lines: PurchaseInvoiceLine[];
  business?: {
    id: string;
    name: string;
    code: string;
    address?: string | null;
    phone?: string | null;
  };
  createdByUser?: {
    id: string;
    name: string;
    email?: string | null;
  };
}

/**
 * Payload sent to POST /api/purchases.
 */
export interface CreatePurchaseInvoicePayload {
  correctionDate?: string;
  expectedUpdatedAt?: string;
  requestId?: string;
  invoiceDate?: string;
  dayName?: string;
  serialNumber?: number;
  items: Array<{
    lineId?: string;
    rowNumber: number;
    customerName: string;
    carateGiven?: CarateChoice;
    sourceLineId?: string;
    carateDetails?: CarateDetails;
    itemName: string;
    sellingRate?: number;
    sellingPer?: PerChoice;
    overrideReason?: string;
    goodId?: string;
    contactId?: string;
    note?: string | null;
    quantity: number;
    carateReceived?: CarateChoice;
    weight: number;
    rate: number;
    per: PerChoice;
    amount?: number;
    less: number;
  }>;
  status?: "COMPLETED" | "DRAFT";
}
