/**
 * Goods Keeping - Purchase Calculations & Indian Financial Utilities
 * Developed by Pronix Digital
 */

import { PurchaseEntryRow, PurchaseTotals, PerChoice } from "@/types/purchase";

/**
 * Safely parses a string or number into a non-negative floating number.
 * Defaults to 0 on invalid or negative inputs.
 */
export function safeParseDecimal(value: string | number | undefined | null): number {
  if (value === undefined || value === null || value === "") return 0;
  const num = typeof value === "number" ? value : parseFloat(value);
  if (isNaN(num) || num < 0) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Calculates line amount based on Per unit choice:
 * If Per = W (Weight): Amount = Weight * Rate
 * If Per = Q (Quantity): Amount = Quantity * Rate
 */
export function calculateRowAmount(
  weight: string | number,
  quantity: string | number,
  rate: string | number,
  per: PerChoice
): number {
  const w = safeParseDecimal(weight);
  const q = safeParseDecimal(quantity);
  const r = safeParseDecimal(rate);

  let raw = 0;
  if (per === "W") {
    raw = w * r;
  } else {
    raw = q * r;
  }

  return Math.round((raw + Number.EPSILON) * 100) / 100;
}

/**
 * Centralized calculation of totals across all entry rows.
 */
export function calculateTotals(rows: PurchaseEntryRow[]): PurchaseTotals {
  let totalQuantity = 0;
  let totalWeight = 0;
  let totalCarateGivenY = 0;
  let totalCarateGivenN = 0;
  let totalCarateReceivedY = 0;
  let totalCarateReceivedN = 0;
  let totalAmount = 0;
  let totalLess = 0;

  for (const row of rows) {
    const q = safeParseDecimal(row.quantity);
    const w = safeParseDecimal(row.weight);
    const amt = calculateRowAmount(row.weight, row.quantity, row.rate, row.per);
    const less = safeParseDecimal(row.less);

    totalQuantity = Math.round((totalQuantity + q + Number.EPSILON) * 100) / 100;
    totalWeight = Math.round((totalWeight + w + Number.EPSILON) * 100) / 100;
    totalAmount = Math.round((totalAmount + amt + Number.EPSILON) * 100) / 100;
    totalLess = Math.round((totalLess + less + Number.EPSILON) * 100) / 100;

    if (row.carateGiven === "Y") totalCarateGivenY++;
    else totalCarateGivenN++;

    if (row.carateReceived === "Y") totalCarateReceivedY++;
    else totalCarateReceivedN++;
  }

  const netAmount = Math.round((totalAmount - totalLess + Number.EPSILON) * 100) / 100;

  return {
    totalQuantity,
    totalWeight,
    totalCarateGivenY,
    totalCarateGivenN,
    totalCarateReceivedY,
    totalCarateReceivedN,
    totalAmount,
    totalLess,
    netAmount,
  };
}

/**
 * Formats a number as Indian Currency (INR): e.g. ₹ 24,85,400.00
 */
export function formatINR(amount: number | string | undefined | null): string {
  const num = safeParseDecimal(amount);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

/**
 * Calculates day number of the year (1 - 366) in Asia/Kolkata timezone.
 * Example: January 1 = 1, January 2 = 2, December 31 = 365/366.
 */
export function getDayOfYear(date: Date = new Date()): number {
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
 * Formats date in DD/MM/YYYY using Asia/Kolkata timezone.
 */
export function formatDateIST(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  return formatter.format(date);
}

/**
 * Formats time in HH:MM:SS AM/PM using Asia/Kolkata timezone.
 */
export function formatTimeIST(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
  return formatter.format(date);
}

/**
 * Formats day of the week (e.g. Monday, Tuesday) using Asia/Kolkata timezone.
 */
export function getDayNameIST(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
  }).format(date);
}
