"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Boxes, ChevronDown } from "lucide-react";
import { LegacyStock, LotPriceApproval } from "./stock-reconciliation";
import type { HelpTopic } from "@/lib/help-content";
import { HelpIcon } from "@/components/help-icon";
import { SuggestionInput } from "@/components/search-suggestions";
import { useLanguage } from "@/components/language-selector";
import { useOwnerContext } from "@/context/owner-context";
import { usePartnerContext } from "@/context/partner-context";
import { apiRequest } from "@/lib/api-client";
import type { Message } from "@/lib/i18n";
import type { GoodsUnit } from "@/lib/master-data";

type Lot = {
  id: string; purchaseDate: string; originalQuantity: string; originalWeight: string;
  remainingQuantity: string; remainingWeight: string; remainingCost: string; purchaseAmount: string;
  allocations: Array<{ quantity: string; weight: string; purchaseCost: string }>;
  balanceItems: Array<{ quantity: string; weight: string; loss: string; inventoryCost: string }>;
  purchaseRate: string; per: "Q" | "W"; sellingRate: string | null; sellingPer: "Q" | "W" | null;
  purchaseInvoice: { id: string; serialNumber: number };
  purchaseLine: { customerName: string; amount?: string; goodsUnit: GoodsUnit | null };
};
type Good = { id: string; serialNumber: number; name: string; unit: GoodsUnit | null; inventoryLots: Lot[] };
type Sort = "serial" | "name" | "quantity" | "weight" | "value" | "status";
const format = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const pageSize = 12;

function sumLots(lots: Lot[]) {
  const quantities: Partial<Record<GoodsUnit | "stockUnitsUnspecified", number>> = {};
  let weight = 0, value = 0, quantity = 0;
  for (const lot of lots) {
    const unit = lot.purchaseLine.goodsUnit ?? "stockUnitsUnspecified";
    const qty = Math.round(Number(lot.remainingQuantity) * 100);
    quantities[unit] = (quantities[unit] ?? 0) + qty;
    quantity += qty;
    weight += Math.round(Number(lot.remainingWeight) * 100);
    value += Math.round(Number(lot.remainingCost) * 100);
  }
  return { quantities, quantity: quantity / 100, weight: weight / 100, value: value / 100 };
}

export function InventoryPage({ owner }: { owner: boolean }) {
  const { t, language } = useLanguage();
  const ownerContext = useOwnerContext();
  const partner = usePartnerContext();
  const context = owner ? ownerContext : partner;
  const enabled = Boolean(context.business?.id && (owner || partner.permissions.includes("inventory:view")));
  const canPrice = owner || partner.permissions.includes("inventory:edit");
  const canReconcile = owner || (canPrice && partner.permissions.includes("purchases:view") && partner.permissions.includes("purchases:create"));
  const [search, setSearch] = useState("");
  const [supplier, setSupplier] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState<{ key: Sort; reverse: boolean }>({ key: "serial", reverse: false });
  const [expanded, setExpanded] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const query = useQuery({
    enabled, queryKey: ["inventory-overview", context.business?.id, context.user?.id],
    queryFn: async () => {
      const result = await apiRequest<Good[]>("/inventory/overview");
      if (!result.data) throw Error("Missing inventory");
      return result.data;
    },
    staleTime: 0,
  });
  const goods = query.data ?? [];
  const allLots = goods.flatMap(good => good.inventoryLots);
  const sales = allLots.flatMap(lot => lot.allocations ?? []);
  const wastage = allLots.flatMap(lot => lot.balanceItems ?? []);
  const sum = (values: Array<string | undefined>) => values.reduce((total, value) => total + Math.round(Number(value ?? 0) * 100), 0) / 100;
  const loss = sum(wastage.map(row => row.loss));
  const carryingCost = sum(wastage.map(row => row.inventoryCost));
  const total = sumLots(allLots);
  const inStock = goods.filter(good => good.inventoryLots.some(lot => Number(lot.remainingQuantity) > 0 || Number(lot.remainingWeight) > 0)).length;
  const suppliers = [...new Set(allLots.map(lot => lot.purchaseLine.customerName))].sort((a, b) => a.localeCompare(b, language));
  const rows = goods.filter(good => good.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    .flatMap(good => {
      const lots = supplier ? good.inventoryLots.filter(lot => lot.purchaseLine.customerName === supplier) : good.inventoryLots;
      if (supplier && !lots.length) return [];
      const totals = sumLots(lots);
      const available = totals.quantity > 0 || totals.weight > 0;
      const low = available && (totals.quantity > 0 ? totals.quantity <= 1 : totals.weight <= 1);
      const state: "inventoryLow" | "stockAvailable" | "stockDepleted" = available ? low ? "inventoryLow" : "stockAvailable" : "stockDepleted";
      if (status && status !== state) return [];
      return [{ good, lots, totals, state }];
    }).sort((a, b) => {
      const sortValues: Record<Sort, number> = {
        serial: a.good.serialNumber - b.good.serialNumber,
        name: a.good.name.localeCompare(b.good.name, language),
        quantity: a.totals.quantity - b.totals.quantity,
        weight: a.totals.weight - b.totals.weight,
        value: a.totals.value - b.totals.value,
        status: t(a.state).localeCompare(t(b.state), language),
      };
      return (sort.reverse ? -1 : 1) * sortValues[sort.key];
    });

  const quantityLabel = (quantities: ReturnType<typeof sumLots>["quantities"]) =>
    (Object.keys(quantities) as Array<keyof typeof quantities>).filter(unit => quantities[unit]).map(unit => format.format(quantities[unit]! / 100) + " " + t(unit)).join(" · ") || "0";
  const columns = [
    ["serial", "serial"], ["name", "goodsName"], ["quantity", "totalQuantity"], ["weight", "totalWeight"],
    ["value", "inventoryValue"], ["status", "stockStatus"],
  ] as const;
  const maxPage = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, maxPage);

  const stockHelp: Partial<Record<Message,HelpTopic>> = {
    inventoryAvailable:"ledgerAvailable", totalQuantity:"remainingStock",totalWeight:"weight",inventoryValue:"inventoryValue",
    stockOriginalQuantity:"ledgerPurchased",stockOriginalWeight:"weight",purchaseRate:"purchaseRate",inventoryDefaultRate:"plannedRate",
    inventorySoldQty:"ledgerSold",wasteMeasure:"ledgerWasted",wastageLoss:"wastageLoss",stockReference:"stockLot",
  };
  const headerHelp = (label:Message) => { const topic = stockHelp[label]; return topic && <HelpIcon topic={topic}/>; };

  if (!enabled) return <p className="p-6">{t("masterDenied")}</p>;

  return <main className="mx-auto max-w-[1536px] space-y-4 px-4 py-6 text-slate-700 sm:px-6">
    <header className="entry-panel entry-heading flex items-center gap-3 p-4">
      <span className="rounded-lg bg-[#EAF4FC] p-2 text-[#2675C5]"><Boxes aria-hidden className="size-5" /></span>
      <h1 className="text-2xl font-semibold tracking-tight text-[#123D63]">{t("inventoryDashboard")}</h1>
    </header>
    {query.isPending && <div role="status" className="entry-panel p-4 text-sm">{t("masterLoading")}</div>}
    {query.isError && <div role="alert" className="entry-panel flex flex-wrap items-center gap-2 p-4 text-sm text-red-700">
      {t("masterFailure")} <button type="button" className="entry-button" onClick={() => void query.refetch()}>{t("masterRetry")}</button>
    </div>}
    {query.data && <>
      <dl className="entry-panel grid grid-cols-2 gap-2 p-3 md:grid-cols-5">
        {([
          ["inventoryGoods", String(goods.length)], ["inventoryAvailable", String(inStock)], ["stockMixedUnits", quantityLabel(total.quantities)],
          ["totalWeight", format.format(total.weight)], ["inventoryValue", inr.format(total.value)],
        ] as const).map(([label, value]) => <div key={label} className={"min-w-0 rounded-md px-3 py-2 " + (label === "inventoryValue" ? "bg-[#D9EEFF]" : "bg-[#F5F9FD]")}>
          <dt className="flex min-h-6 items-center gap-1 text-xs font-medium text-slate-600">{t(label)}{headerHelp(label)}</dt>
          <dd className="break-words text-sm font-semibold tabular-nums text-[#123D63]">{value}</dd>
        </div>)}
      </dl>
      <dl className="entry-panel grid grid-cols-2 gap-2 p-3 md:grid-cols-3 xl:grid-cols-6">
        {([
          ["stockOriginalQuantity", format.format(sum(allLots.map(lot => lot.originalQuantity)))],
          ["inventorySoldQty", format.format(sum(sales.map(row => row.quantity)))],
          ["wasteQuantity", format.format(sum(wastage.map(row => row.quantity)))],
          ["inventoryOriginalValue", inr.format(sum(allLots.map(lot => lot.purchaseLine.amount ?? lot.purchaseAmount)))],
          ["inventorySoldCost", inr.format(sum(sales.map(row => row.purchaseCost)))],
          ["wastageLoss", inr.format(loss)],
          ...(loss !== carryingCost ? [["inventoryWastageCost", inr.format(carryingCost)] as const] : []),
        ] as const).map(([label, value]) => <div key={label} className="rounded-md bg-[#F5F9FD] px-3 py-2">
          <dt className="text-xs text-slate-600">{t(label)}</dt><dd className="text-sm font-semibold tabular-nums text-[#123D63]">{value}</dd>
        </div>)}
      </dl>
      {canReconcile && <LegacyStock scope={context.business?.id + ":" + context.user?.id} />}
      <section className="entry-panel overflow-hidden">
        <div className="grid gap-2 border-b border-[#E2EAF2] p-3 sm:grid-cols-3">
          <SuggestionInput scope="goods" type="search" className="entry-control" aria-label={t("lookupGoods")} placeholder={t("lookupGoods")} value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} />
          <select className="entry-control" aria-label={t("SUPPLIER")} value={supplier} onChange={event => { setSupplier(event.target.value); setPage(1); }}>
            <option value="">{t("SUPPLIER")} · {t("allContacts")}</option>{suppliers.map(name => <option key={name}>{name}</option>)}
          </select>
          <select className="entry-control" aria-label={t("stockStatus")} value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
            <option value="">{t("stockStatus")} · {t("allContacts")}</option>
            {(["stockAvailable", "inventoryLow", "stockDepleted"] as const).map(key => <option key={key} value={key}>{t(key)}</option>)}
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="entry-data-table min-w-[730px]">
            <thead><tr>
              {columns.map(([key, label]) => <th key={key} scope="col" aria-sort={sort.key === key ? (sort.reverse ? "descending" : "ascending") : undefined}>
                <button type="button" className="inline-flex items-center gap-1" onClick={() => { setSort({ key, reverse: sort.key === key && !sort.reverse }); setPage(1); }}>
                  {t(label)}{sort.key === key && <span aria-hidden>{sort.reverse ? "↓" : "↑"}</span>}
                </button>
              </th>)}
              <th scope="col">{t("actions")}</th>
            </tr></thead>
            <tbody className="tabular-nums">
              {!rows.length && <tr><td colSpan={7}>{t("masterEmpty")}</td></tr>}
              {rows.slice((currentPage - 1) * pageSize, currentPage * pageSize).map(({ good, lots, totals, state }) => <Fragment key={good.id}>
                <tr>
                  <td>{good.serialNumber}</td><th scope="row" className="text-[#123D63]"><Link className="underline underline-offset-2" href={(owner?"/owner":"/partner")+"/goods-ledger/"+good.id}>{good.name}</Link></th>
                  <td>{quantityLabel(totals.quantities)}</td><td>{format.format(totals.weight)}</td><td className="font-semibold">{inr.format(totals.value)}</td>
                  <td><span className={"rounded-full px-2 py-1 text-xs font-medium " + (state === "stockAvailable" ? "bg-green-50 text-green-800" : state === "inventoryLow" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600")}>{t(state)}</span></td>
                  <td><button type="button" className="entry-button" aria-expanded={expanded === good.id} aria-controls={"lots-" + good.id} disabled={!lots.length} onClick={() => setExpanded(expanded === good.id ? null : good.id)}>
                    {t("inventoryLotDetails")} <ChevronDown aria-hidden className={"size-4 " + (expanded === good.id ? "rotate-180" : "")} />
                  </button></td>
                </tr>
                {expanded === good.id && <tr id={"lots-" + good.id}><td colSpan={7} className="bg-[#F5F9FD]">
                  <table className="entry-data-table">
                    <thead><tr>{(["SUPPLIER", "date", "stockOriginalQuantity", "totalQuantity", "stockOriginalWeight", "totalWeight", "purchaseRate", "inventoryDefaultRate", "inventorySoldQty", "wasteMeasure", "wastageLoss", "inventoryValue", "stockReference"] as const).map(key => <th scope="col" key={key}>{t(key)} {headerHelp(key)}</th>)}</tr></thead>
                    <tbody>{lots.map(lot => <tr key={lot.id}>
                      <td>{lot.purchaseLine.customerName}</td><td>{lot.purchaseDate.slice(0, 10)}</td>
                      <td>{format.format(Number(lot.originalQuantity))}</td><td>{format.format(Number(lot.remainingQuantity))}</td>
                      <td>{format.format(Number(lot.originalWeight))}</td><td>{format.format(Number(lot.remainingWeight))}</td>
                      <td>{inr.format(Number(lot.purchaseRate))}/{lot.per}</td>
                      <td>{lot.sellingRate ? inr.format(Number(lot.sellingRate)) + "/" + lot.sellingPer
                        : canPrice ? <LotPriceApproval id={lot.id} /> : t("stockUnpriced")}</td>
                      <td>{format.format(sum(lot.allocations?.map(row => row.quantity) ?? []))} Q / {format.format(sum(lot.allocations?.map(row => row.weight) ?? []))} W</td>
                      <td>{format.format(sum(lot.balanceItems?.map(row => row.quantity) ?? []))} Q / {format.format(sum(lot.balanceItems?.map(row => row.weight) ?? []))} W</td>
                      <td>{inr.format(sum(lot.balanceItems?.map(row => row.loss) ?? []))}</td>
                      <td>{inr.format(Number(lot.remainingCost))}</td><td><Link className="text-[#1E60A3] underline" href={(owner ? "/owner" : "/partner") + "/purchases/entries/" + lot.purchaseInvoice.id}>#{lot.purchaseInvoice.serialNumber}</Link></td>
                    </tr>)}</tbody>
                  </table>
                </td></tr>}
              </Fragment>)}
            </tbody>
          </table>
        </div>
        {maxPage > 1 && <div className="flex items-center justify-end gap-3 p-3 text-sm">
          <button type="button" className="entry-button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>{t("previous")}</button>
          <span>{currentPage} / {maxPage}</span>
          <button type="button" className="entry-button" disabled={currentPage === maxPage} onClick={() => setPage(currentPage + 1)}>{t("next")}</button>
        </div>}
      </section>
    </>}
  </main>;
}
