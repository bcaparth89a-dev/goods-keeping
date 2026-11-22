"use client";

import { useQueries } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { calculateRowAmount, safeParseDecimal } from "@/lib/purchase-calculations";
import type { GoodsUnit } from "@/lib/master-data";
import type { PurchaseEntryRow } from "@/types/purchase";

export interface SaleLot {
  id: string;
  remainingQuantity: string;
  remainingWeight: string;
  remainingCost: string;
  purchaseRate: string;
  sellingRate: string;
  sellingPer: "W" | "Q";
  per: "W" | "Q";
  purchaseDate: string;
  purchaseLine: { customerName: string; goodsUnit: GoodsUnit | null };
}

export interface StockCheck {
  lots: SaleLot[];
  candidate?: SaleLot;
  loading: boolean;
  failed: boolean;
  quantity: number;
  weight: number;
  enteredQuantity: number;
  enteredWeight: number;
  leftQuantity: number;
  leftWeight: number;
  excessQuantity: number;
  excessWeight: number;
  missingLot: boolean;
  needsMeasure: boolean;
  amount: number;
  purchaseCost?: number;
  allocations: Array<{ lot: SaleLot; quantity: number; weight: number; rate: string | number }>;
}

const cents = (value: string | number) => Math.round(safeParseDecimal(value) * 100);

export function planSaleStock(rows: PurchaseEntryRow[], stocks: Map<string, { lots: SaleLot[]; loading: boolean; failed: boolean }>) {
  const result = new Map<string, StockCheck>();
  const balances = new Map<string, { quantity: number; weight: number; cost?: number }>();
  for (const row of rows) {
    if (!row.goodId) continue;
    const stock = stocks.get(row.goodId);
    if (!stock) continue;
    const { lots, loading, failed } = stock;
    const selected = lots.find((lot) => lot.id === row.lotId);
    const candidate = row.lotId ? selected : lots.find((lot) => lot.sellingPer === row.per) ?? lots[0];
    const eligible = candidate ? (selected ? [selected] : lots.filter((lot) => lot.sellingPer === candidate.sellingPer && lot.purchaseLine.goodsUnit === candidate.purchaseLine.goodsUnit)) : [];
    const enteredQuantity = cents(row.quantity);
    const enteredWeight = cents(row.weight);
    let qty = enteredQuantity, weight = enteredWeight, totalQuantity = 0, totalWeight = 0, amount = 0;
    let needsMeasure = false;
    let purchaseCost = 0;
    let costKnown = true;
    const allocations: StockCheck["allocations"] = [];
    for (const lot of eligible) {
      const available = balances.get(lot.id) ?? {
        quantity: cents(lot.remainingQuantity),
        weight: cents(lot.remainingWeight),
        cost: lot.remainingCost == null ? undefined : cents(lot.remainingCost),
      };
      const allocatedQty = Math.min(qty, available.quantity);
      const allocatedWeight = Math.min(weight, available.weight);
      qty -= allocatedQty;
      weight -= allocatedWeight;
      totalQuantity += available.quantity;
      totalWeight += available.weight;
      const measure = lot.per === "W" ? allocatedWeight : allocatedQty;
      const balance = lot.per === "W" ? available.weight : available.quantity;
      let cost = 0;
      if (measure > 0) {
        if (available.cost === undefined) costKnown = false;
        else {
          // Match the server's per-lot rounding using integer cents.
          const divisor = BigInt(balance);
          const numerator = BigInt(available.cost) * BigInt(measure);
          cost = Number((numerator + divisor / BigInt(2)) / divisor);
          purchaseCost += cost;
        }
      }
      balances.set(lot.id, {
        quantity: available.quantity - allocatedQty,
        weight: available.weight - allocatedWeight,
        cost: available.cost === undefined ? undefined : available.cost - cost,
      });
      if (allocatedQty || allocatedWeight) {
        if (lot.per !== lot.sellingPer) {
          const purchasedMeasure = lot.per === "W" ? allocatedWeight : allocatedQty;
          const purchasedBalance = lot.per === "W" ? available.weight : available.quantity;
          const soldMeasure = lot.sellingPer === "W" ? allocatedWeight : allocatedQty;
          if (soldMeasure && purchasedBalance && !purchasedMeasure) needsMeasure = true;
        }
        const rate = row.overrideRate ? row.rate : lot.sellingRate;
        amount += Math.round(calculateRowAmount(allocatedWeight / 100, allocatedQty / 100, rate, lot.sellingPer) * 100);
        allocations.push({ lot, quantity: allocatedQty / 100, weight: allocatedWeight / 100, rate });
      }
    }
    result.set(row.id, {
      lots, candidate, loading, failed, allocations, amount: amount / 100,
      quantity: totalQuantity / 100, weight: totalWeight / 100,
      enteredQuantity: enteredQuantity / 100, enteredWeight: enteredWeight / 100,
      leftQuantity: Math.max(0, totalQuantity - enteredQuantity) / 100,
      leftWeight: Math.max(0, totalWeight - enteredWeight) / 100,
      excessQuantity: qty / 100, excessWeight: weight / 100, missingLot: !candidate, needsMeasure,
      purchaseCost: candidate && costKnown && !needsMeasure && qty === 0 && weight === 0 ? purchaseCost / 100 : undefined,
    });
  }
  return result;
}

export function useSaleStock(rows: PurchaseEntryRow[], scope: string, enabled: boolean) {
  const ids = enabled ? [...new Set(rows.flatMap((row) => row.goodId ? [row.goodId] : []))] : [];
  const queries = useQueries({ queries: ids.map((id) => ({
    queryKey: ["sale-stock", scope, id],
    queryFn: async () => {
      const response = await apiRequest<SaleLot[]>("/sales/stock/" + id);
      if (!response.data) throw Error("Missing stock");
      return response.data;
    },
    staleTime: 0,
  })) });
  return planSaleStock(rows, new Map(ids.map((id, index) => [id, {
    lots: queries[index].data ?? [], loading: queries[index].isPending, failed: queries[index].isError,
  }])));
}
