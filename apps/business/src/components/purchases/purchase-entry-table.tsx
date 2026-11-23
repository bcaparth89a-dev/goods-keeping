"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import { MasterCombobox } from "@/components/masters/master-combobox";
import { HelpIcon } from "@/components/help-icon";
import type { HelpTopic } from "@/lib/help-content";
import { useLanguage } from "@/components/language-selector";
import type { Message } from "@/lib/i18n";
import type { MasterOption } from "@/lib/master-data";
import { calculateRowAmount, calculateTotals, formatINR, safeParseDecimal } from "@/lib/purchase-calculations";
import type { CarateChoice, CarateType, InvoiceModule, PerChoice, PurchaseEntryRow } from "@/types/purchase";
import { SaleAllocations, SaleLotSelect, SyncSalePrice } from "./sale-stock";
import type { StockCheck } from "./sale-stock-preview";

interface PurchaseEntryTableProps {
  draftKey: string;
  canOverrideSaleRate: boolean;
  onSelectMaster: (id: string, field: "itemName" | "customerName", option: MasterOption) => void;
  module: InvoiceModule;
  rows: PurchaseEntryRow[];
  stock: Map<string, StockCheck>;
  replacing: boolean;
  onUpdateRow: (id: string, field: keyof PurchaseEntryRow, value: PurchaseEntryRow[keyof PurchaseEntryRow]) => void;
  onDeleteRow: (id: string) => void;
  savedLineIds: string[];
  onAddRow: () => void;
}

function advance(input: HTMLElement) {
  const row = input.closest("tr");
  const fields = Array.from(row?.querySelectorAll<HTMLElement>("input:not([readonly]):not([disabled]), select:not([disabled])") ?? []);
  const next = fields[fields.indexOf(input) + 1] ??
    row?.nextElementSibling?.querySelector<HTMLElement>('input[role="combobox"]') ??
    row?.closest("section")?.querySelector<HTMLElement>("[data-add-item]");
  next?.focus();
}

function handleTableKey(event: KeyboardEvent<HTMLTableSectionElement>) {
  if (event.key !== "Enter" || event.defaultPrevented || event.nativeEvent.isComposing ||
    !(event.target instanceof HTMLInputElement) || event.target.type === "checkbox") return;
  event.preventDefault();
  advance(event.target);
}

export function PurchaseEntryTable({ draftKey, canOverrideSaleRate, onSelectMaster, module, rows, stock, replacing, onUpdateRow, onDeleteRow, savedLineIds, onAddRow }: PurchaseEntryTableProps) {
  const { t } = useLanguage();
  const isSale = module === "sales";
  const scrollRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const [moreColumns, setMoreColumns] = useState(false);
  const party = isSale ? "invoiceBuyerName" : "invoiceSupplierName";

  useEffect(() => {
    const scroll = scrollRef.current;
    const table = tableRef.current;
    if (!scroll || !table) return;
    function update() {
      if (scroll) setMoreColumns(scroll.scrollWidth - scroll.clientWidth - scroll.scrollLeft > 2);
    }
    const observer = new ResizeObserver(update);
    observer.observe(scroll);
    observer.observe(table);
    scroll.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      scroll.removeEventListener("scroll", update);
    };
  }, []);

  const netLabel = isSale ? "stockNetSale" : "stockNetPurchase";
  const totals = calculateTotals(rows);
  const stockPreview = (row: PurchaseEntryRow) => {
    const check = stock.get(row.id);
    return isSale && !replacing && check && !check.loading && !check.failed ? check : undefined;
  };
  const amounts = rows.map(row => stockPreview(row)?.amount ?? calculateRowAmount(row.weight, row.quantity, row.rate, row.per));
  const sumMoney = (values: number[]) => values.reduce((sum, value) => sum + Math.round(value * 100), 0) / 100;
  const gross = sumMoney(amounts);
  const expected = sumMoney(rows.map(row => calculateRowAmount(row.weight, row.quantity, row.plannedRate ?? 0, row.plannedPer ?? "Q")));
  const costs = rows.map(row => stockPreview(row)?.purchaseCost);
  const hasUnknownCost = rows.some((row, index) =>
    (safeParseDecimal(row.quantity) > 0 || safeParseDecimal(row.weight) > 0) && costs[index] === undefined
  );
  const currency = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value);
  const decimal = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
  const dash = "—";
  const columns: Array<{ label: Message; width: number; total?: string; align?: "end" | "center" }> = [
    { label: "invoiceSerialNumber", width: 92, total: t("invoiceTotal"), align: "center" },
    { label: party, width: 178 },
    ...(isSale ? [
    { label: "carateGiven" as const, width: 176, total: t("yes") + " " + totals.totalCarateGivenY + " / " + t("no") + " " + totals.totalCarateGivenN, align: "center" as const },
    { label: "carateReceived" as const, width: 176, total: t("yes") + " " + totals.totalCarateReceivedY + " / " + t("no") + " " + totals.totalCarateReceivedN, align: "center" as const },
    ] : []),
    { label: "itemName", width: 178 },
    { label: "note", width: 160 },
    { label: "invoiceQty", width: 95, total: decimal.format(totals.totalQuantity), align: "end" },
    { label: "weight", width: 95, total: decimal.format(totals.totalWeight), align: "end" },
    { label: "invoicePer", width: 72, align: "center" },
    { label: "rate", width: 134, align: "end" },
    { label: "amount", width: 132, total: currency(gross), align: "end" },
  ];
  if (isSale) {
    columns.push(
      { label: "invoiceAvailableQty", width: 110, align: "end" },
      { label: "invoiceAvailableWeight", width: 116, align: "end" },
      { label: "purchaseRate", width: 134, align: "end" },
      { label: "purchaseCost", width: 136, total: hasUnknownCost ? dash : currency(sumMoney(costs.map(cost => cost ?? 0))), align: "end" },
    );
  } else {
    columns.push(
      { label: "invoiceSellingRate", width: 132, align: "end" },
      { label: "invoicePer", width: 72, align: "center" },
      { label: "expectedSale", width: 142, total: currency(expected), align: "end" },
    );
  }
  columns.push(
    { label: "less", width: 100, total: currency(totals.totalLess), align: "end" },
    { label: netLabel, width: 132, total: currency(gross - totals.totalLess), align: "end" },
  );
  if (isSale) {
    columns.push({ label: "stockLot", width: 216 }, { label: "invoiceAllocations", width: 156 });
    if (canOverrideSaleRate) {
      columns.push({ label: "stockOverride", width: 135, align: "center" }, { label: "priceOverrideReason", width: 192 });
    }
  }
  columns.push({ label: "invoiceAction", width: 84, align: "center" });

  const topics: Partial<Record<Message,HelpTopic>> = {
    invoiceSerialNumber:"serial", invoiceSupplierName:"customerName", invoiceBuyerName:"customerName",
    carateGiven:"carateGiven", carateReceived:"carateReceived", itemName:"itemName", note:"note",
    invoiceQty:"quantity", weight:"weight", rate:isSale ? "saleRate" : "purchaseRate", amount:"amount",
    invoiceAvailableQty:"ledgerAvailable", invoiceAvailableWeight:"ledgerAvailable", purchaseRate:"purchaseRate",
    purchaseCost:"purchaseCost", invoiceSellingRate:"plannedRate", expectedSale:"plannedRate",
    less:"less", [netLabel]:"net", stockLot:"stockLot", invoiceAllocations:"fifo",
  };

  return <section id="invoice-items" aria-labelledby="purchase-lines">
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
      <h2 id="purchase-lines" className="text-sm font-semibold text-[#123D63]">{t(isSale ? "salesLines" : "lines")}</h2>
      <div className="ms-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
        <span className={"inline-flex items-center gap-1 text-xs text-slate-600 " + (moreColumns ? "" : "invisible")}>
          {t("invoiceScrollColumns")} <ArrowRight aria-hidden className="size-3.5" />
        </span>
        <button type="button" data-add-item className="entry-button bg-white" onClick={onAddRow}><Plus aria-hidden className="size-4" />{t("invoiceAddItem")}</button><HelpIcon module={module} topic="invoiceAddItem"/>
      </div>
    </div>
    <div ref={scrollRef} className="invoice-scroll" tabIndex={0} role="region" aria-labelledby="purchase-lines">
      <table ref={tableRef} id="invoice-grid" className="invoice-grid" style={{ minWidth: columns.reduce((width, column) => width + column.width, 0) }}>
        <colgroup>{columns.map((column, index) => <col key={index} style={{ width: column.width }} />)}</colgroup>
        <thead><tr>
          {columns.map((column, index) => {
            const topic = column.label === "invoicePer" ? (isSale || index !== 6 ? "sellingBasis" : "purchaseBasis") : topics[column.label];
            return <th scope="col" key={index} style={{ textAlign: column.align ?? "start" }}
            aria-label={!isSale && column.label === "invoicePer" ? t(index === 6 ? "purchaseBasis" : "sellingBasis") : undefined}><span className="inline-flex items-center gap-0.5">{t(column.label)}{topic && <HelpIcon module={module} topic={topic}/>}</span></th>;
          })}
        </tr></thead>
        <tbody onKeyDown={handleTableKey}>
        {rows.map((row, index) => {
          const check = stock.get(row.id);
          const ready = check && !check.loading && !check.failed;
          const candidate = ready ? check.candidate : undefined;
          const showStock = ready && !replacing && candidate;
          const rowLabel = t("row") + " " + (index + 1);
          const rate = (field: "quantity" | "weight" | "rate" | "less" | "plannedRate", label: Message) => {
            const excess = showStock && (field === "quantity" ? check.excessQuantity : field === "weight" ? check.excessWeight : 0);
            return <>
              <input type="number" min="0" step="any" inputMode="decimal" placeholder="0"
                aria-label={t(label) + " · " + rowLabel} aria-invalid={excess ? true : undefined}
                aria-describedby={excess ? row.id + "-" + field + "-error" : undefined}
                className="entry-control invoice-number" value={row[field] ?? ""}
                onChange={event => onUpdateRow(row.id, field, event.target.value)} />
              {!!excess && <span id={row.id + "-" + field + "-error"} className="block pt-1 text-end text-xs font-medium text-red-700">{t("stockExcess")} {excess}</span>}
            </>;
          };
          const basis = (field: "per" | "plannedPer", label: Message) => <select
            aria-label={t(label) + " · " + rowLabel} className="entry-control"
            value={row[field] ?? "Q"} onChange={event => onUpdateRow(row.id, field, event.target.value as PerChoice)}>
            <option value="Q" title={t("quantity")}>Q</option><option value="W" title={t("weight")}>W</option>
          </select>;
          const amount = amounts[index];
          const errors = check?.loading ? "stockValidating" : check?.failed ? "masterFailure" :
            !replacing && check?.missingLot ? "stockDepleted" : !replacing && check?.needsMeasure ? "stockBothMeasures" : null;
          const lots = ready ? check.allocations : [];
          const purchasePrices = new Set(lots.map(({ lot }) => formatINR(lot.purchaseRate) + "/" + lot.per));
          const sellingPrices = new Set(lots.map(({ rate }) => formatINR(rate)));

          return <tr key={row.id} data-entry-row={index + 1} className="invoice-item">
            <th scope="row" className="text-center font-medium text-slate-500">{index + 1}</th>
            <td data-party-cell><MasterCombobox label={t(party) + " · " + rowLabel} value={row.customerName}
              kind="contacts" module={module} scope={draftKey} onChange={value => onUpdateRow(row.id, "customerName", value)}
              onSelect={option => onSelectMaster(row.id, "customerName", option)} onCommit={advance} /></td>
            {isSale && (["carateGiven", "carateReceived"] as const).map(field => {
              const key = field === "carateGiven" ? "given" : "received";
              const entry = row.carateDetails?.[key];
              const update = (value: {type:CarateType | ""; quantity:string | number}) => onUpdateRow(row.id,"carateDetails",{...row.carateDetails,[key]:value});
              return <td key={field}>
              <select aria-label={t(field) + " · " + rowLabel} className="entry-control" value={row[field]} onChange={event => onUpdateRow(row.id, field, event.target.value as CarateChoice)}>
                <option value="N">N · {t("no")}</option><option value="Y">Y · {t("yes")}</option>
              </select>
              {row[field] === "Y" && <div className="mt-1 flex gap-1">
                <select className="entry-control min-w-0 flex-1" aria-label={t(field)+" · "+t("carateType")+" · "+rowLabel}
                  value={entry?.type ?? ""} onChange={event=>update({type:event.target.value as CarateType | "",quantity:entry?.quantity ?? ""})}>
                  <option value="">—</option><option value="CHINA">{t("carateCHINA")}</option><option value="MARKA">{t("carateMARKA")}</option>
                </select>
                <input className="entry-control max-w-16 text-end" type="number" min={1} max={2147483647} step={1}
                  aria-label={t(field)+" · "+t("carateNumber")+" · "+rowLabel}
                  value={entry?.quantity ?? ""} onChange={event=>update({type:entry?.type ?? "",quantity:event.target.value})}/>
              </div>}
            </td>;
            })}
            <td data-goods-cell>
              <MasterCombobox label={t("itemName") + " · " + rowLabel} value={row.itemName} kind="goods" module={module} scope={draftKey}
                onChange={value => onUpdateRow(row.id, "itemName", value)} onSelect={option => onSelectMaster(row.id, "itemName", option)} onCommit={advance} />
              {errors && <p role="status" className="pt-1 text-xs font-medium text-red-700">{t(errors)}</p>}
            </td>
            <td><input className="entry-control" aria-label={t("note") + " · " + rowLabel} maxLength={2000}
              value={row.note} onChange={event => onUpdateRow(row.id, "note", event.target.value)} /></td>
            <td>{rate("quantity", isSale ? "invoiceSaleQty" : "quantity")}</td>
            <td>{rate("weight", isSale ? "invoiceSaleWeight" : "weight")}</td>
            <td>{basis("per", isSale ? "sellingBasis" : "purchaseBasis")}</td>
            <td>{isSale ? <>
              <SyncSalePrice row={row} stock={check} update={onUpdateRow} />
              {row.overrideRate ? rate("rate", "saleRate") : <span className="invoice-money">{sellingPrices.size > 1 ? t("invoiceMultipleRates") : candidate ? [...sellingPrices][0] ?? formatINR(candidate.sellingRate) : replacing ? formatINR(row.rate) : dash}</span>}
            </> : rate("rate", "purchaseRate")}</td>
            <td className="invoice-money">{formatINR(amount)}</td>
            {isSale ? <>
              <td className="invoice-available">{showStock ? check.quantity : dash}</td>
              <td className="invoice-available">{showStock ? check.weight : dash}</td>
              <td className="invoice-available">{purchasePrices.size > 1 ? t("invoiceMultipleRates") : candidate ? [...purchasePrices][0] ?? formatINR(candidate.purchaseRate) + "/" + candidate.per : dash}</td>
              <td className="invoice-money">{costs[index] === undefined ? dash : currency(costs[index])}</td>
            </> : <>
              <td>{rate("plannedRate", "invoiceSellingRate")}</td>
              <td>{basis("plannedPer", "sellingBasis")}</td>
              <td className="invoice-money">{formatINR(calculateRowAmount(row.weight, row.quantity, row.plannedRate ?? 0, row.plannedPer ?? "Q"))}</td>
            </>}
            <td>{rate("less", "less")}</td>
            <td className="invoice-money">{currency(amount - safeParseDecimal(row.less))}</td>
            {isSale && <>
              <td>{ready ? <SaleLotSelect row={row} stock={check} update={onUpdateRow} label={t("stockLot") + " · " + rowLabel} /> : dash}</td>
              <td>{lots.length > 0 ? <SaleAllocations id={row.id} allocations={lots} /> : dash}</td>
              {canOverrideSaleRate && <>
                <td className="text-center"><input type="checkbox" aria-label={t("stockOverride") + " · " + rowLabel} checked={Boolean(row.overrideRate)}
                  onChange={event => onUpdateRow(row.id, "overrideRate", event.target.checked)} /></td>
                <td><input className="entry-control" aria-label={t("priceOverrideReason") + " · " + rowLabel}
                  disabled={!row.overrideRate} maxLength={500} value={row.overrideReason ?? ""}
                  onChange={event => onUpdateRow(row.id, "overrideReason", event.target.value)} /></td>
              </>}
            </>}
            <td>
              <button type="button" className="invoice-icon invoice-delete mx-auto" title={t(savedLineIds.includes(row.id) ? "purchaseSavedLine" : "remove")} aria-label={t(savedLineIds.includes(row.id) ? "purchaseSavedLine" : "remove") + " · " + rowLabel} disabled={savedLineIds.includes(row.id)}
                onClick={() => onDeleteRow(row.id)}><Trash2 aria-hidden className="size-4" /></button>
            </td>
          </tr>;
        })}
        </tbody>
        <tfoot id="purchase-totals">
          <tr>
            <th scope="row">{columns[0].total}</th>
            {columns.slice(1).map((column, index) => <td key={index} style={{ textAlign: column.align ?? "start" }}>{column.total ?? dash}</td>)}
          </tr>
        </tfoot>
      </table>
    </div>
    {isSale && <p className="px-3 py-2 text-xs text-slate-600 sm:px-5">{t(replacing ? "stockAdjustments" : "stockEstimate")}</p>}
  </section>;
}


