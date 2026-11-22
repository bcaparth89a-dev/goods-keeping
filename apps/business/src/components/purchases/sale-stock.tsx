"use client";

import { useEffect } from "react";
import { useLanguage } from "@/components/language-selector";
import type { PurchaseEntryRow } from "@/types/purchase";
import { calculateRowAmount, formatINR, safeParseDecimal } from "@/lib/purchase-calculations";
import type { StockCheck } from "./sale-stock-preview";

type UpdateRow = (id: string, field: keyof PurchaseEntryRow, value: PurchaseEntryRow[keyof PurchaseEntryRow]) => void;

export function SyncSalePrice({ row, stock, update }: { row: PurchaseEntryRow; stock?: StockCheck; update: UpdateRow }) {
  const defaultPer = stock?.candidate?.sellingPer;
  const defaultRate = stock?.candidate?.sellingRate;
  useEffect(() => {
    if (defaultPer && defaultPer !== row.per) update(row.id, "per", defaultPer);
    if (!row.overrideRate && defaultRate !== undefined && safeParseDecimal(row.rate) !== Number(defaultRate)) update(row.id, "rate", defaultRate);
  }, [defaultRate, defaultPer, row.id, row.overrideRate, row.per, row.rate, update]);
  return null;
}

export function SaleLotSelect({ row, stock, update, label }: { row: PurchaseEntryRow; stock: StockCheck; update: UpdateRow; label: string }) {
  const { t } = useLanguage();
  return <select className="entry-control" aria-label={label} value={row.lotId ?? ""} onChange={(event) => {
    const id = event.target.value;
    const lot = stock.lots.find((entry) => entry.id === id);
    update(row.id, "lotId", id || undefined);
    if (lot) update(row.id, "per", lot.sellingPer);
  }}>
    <option value="">{t("fifo")}</option>
    {row.lotId && stock.missingLot && <option value={row.lotId}>{row.lotId.slice(0, 8)} · {t("stockDepleted")}</option>}
    {stock.lots.map((lot) => <option key={lot.id} value={lot.id}>
      {lot.purchaseLine.customerName} · {lot.purchaseDate.slice(0, 10)} · {lot.id.slice(0, 8)} · {lot.remainingQuantity} Q / {lot.remainingWeight} W · {formatINR(lot.sellingRate)}/{lot.sellingPer}
    </option>)}
  </select>;
}

export function SaleAllocations({ id, allocations }: { id: string; allocations: StockCheck["allocations"] }) {
  const { t } = useLanguage();
  const target = id + "-allocations";
  return <>
    <button type="button" className="entry-button" popoverTarget={target}>{t("invoiceAllocations")} ({allocations.length})</button>
    <div id={target} popover="auto" className="invoice-lot-popover entry-panel">
      <div className="flex items-center justify-between gap-3">
        <strong>{t("invoiceAllocations")}</strong>
        <button type="button" className="entry-button" popoverTarget={target} popoverTargetAction="hide">{t("close")}</button>
      </div>
      <ul className="mt-2 space-y-2 text-sm tabular-nums">
        {allocations.map(({ lot, quantity, weight, rate }) => <li key={lot.id} className="border-t border-[#E2EAF2] pt-2">
          <strong>{lot.purchaseLine.customerName}</strong> · {lot.id.slice(0, 8)} · {quantity} Q / {weight} W · {formatINR(rate)}/{lot.sellingPer} · <strong>{formatINR(calculateRowAmount(weight, quantity, rate, lot.sellingPer))}</strong>
        </li>)}
      </ul>
    </div>
  </>;
}

