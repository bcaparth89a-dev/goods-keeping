"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowRight, Boxes, Workflow } from "lucide-react";
import { GuidedTour } from "@/components/guided-tour";
import { HelpIcon } from "@/components/help-icon";
import { SearchMonth, SuggestionInput } from "@/components/search-suggestions";
import { useLanguage } from "@/components/language-selector";
import { usePartnerContext } from "@/context/partner-context";
import { useOwnerContext } from "@/context/owner-context";
import { apiRequest } from "@/lib/api-client";
import type { Message } from "@/lib/i18n";

type Invoice = { id: string; serialNumber: number };
type Allocation = {
  id: string; customerId: string; quantity: string; weight: string; purchaseRate: string; saleRate: string;
  purchasePer?: string | null; intendedSellingRate?: string | null; intendedSellingPer?: string | null;
  purchaseCost: string; saleAmount: string; saleDate: string; reversedAt: string | null;
  invoice: Invoice; line: { customerName: string; per: string; less: string };
};
type Lot = {
  id: string; goodId: string; supplierId: string; purchaseDate: string; originalQuantity: string; originalWeight: string; purchaseRate: string; per: string;
  sellingRate?: string | null; sellingPer?: string | null; reconciledAt?: string | null;
  openingQuantity?: string | null; openingWeight?: string | null; openingCost?: string | null;
  purchaseAmount: string; remainingQuantity: string; remainingWeight: string; remainingCost: string; reversedAt: string | null;
  purchaseInvoice: Invoice; purchaseLine: { itemName: string; customerName: string; amount?: string; goodsUnit: "CRATE" | "BOX" | null };
  allocations: Allocation[];
  balanceItems?: Array<{ id: string; serialNumber: number; quantity: string; weight: string; loss: string; inventoryCost: string; reason: string; recordedDate: string; cancelledAt: string | null }>;
};
type Flow = { lots: Lot[]; pageSize: number; total: number; legacyPurchases: number; legacySales: number };
type Movement = {
  id: string; ref: Invoice; label: Message; date: string; goods: string; from: string; to: string;
  wasteId?: string; reason?: string;
  qty: string; weight: string; rate: string; saleRate?: string; amount: string; cost: string; isSale: boolean;
};

const fields = [
  ["search", "goodsName", "search"], ["supplier", "SUPPLIER", "search"], ["customer", "CUSTOMER", "search"],
  ["lot", "stockLot", "search"], ["purchaseFrom", "purchaseFrom", "date"], ["purchaseTo", "purchaseTo", "date"],
  ["saleFrom", "saleFrom", "date"], ["saleTo", "saleTo", "date"],
] as const;
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const rupees = (value: string | number) => money.format(Number(value));
const day = (value: string) => value.slice(0, 10);

export function GoodsFlowPage({ owner, goodId }: { owner: boolean; goodId?: string }) {
  const { t } = useLanguage();
  const ownerContext = useOwnerContext();
  const partner = usePartnerContext();
  const context = owner ? ownerContext : partner;
  const enabled = Boolean(context.business?.id && (owner || partner.permissions.includes("inventory:view")));
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const good = params.get("good");
    const lot = params.get("lot");
    if (good && /^[a-f0-9-]{36}$/i.test(good)) setFilters({ good });
    if (lot && /^[a-f0-9-]{1,36}$/i.test(lot)) setFilters({ lot });
  }, []);
  const [visual, setVisual] = useState(true);
  const base = owner ? "/owner" : "/partner";
  const flow = useQuery({
    enabled,
    queryKey: ["goods-flow", context.business?.id, context.user?.id, goodId, filters, page],
    queryFn: async () => {
      const query = new URLSearchParams({ ...filters, ...(goodId && { good: goodId }), page: String(page) });
      const response = await apiRequest<Flow>("/inventory/flow?" + query);
      if (!response.data) throw Error("Missing goods flow");
      return response.data;
    },
  });

  const canView = (permission: string) => owner || partner.permissions.includes(permission);
  const partyLink = (id: string, name: string) => canView("contacts:view") ? <Link className="text-[#1E60A3] underline" href={base+"/party-ledger/"+id}>{name}</Link> : name;

  function invoiceLink(invoice: Invoice, sale: boolean) {
    const invoiceModule = sale ? "sales" : "purchases";
    if (!canView(invoiceModule + ":view")) return "#"+invoice.serialNumber;
    return <Link className="font-medium text-[#1E60A3] underline" href={base + "/" + invoiceModule + "/entries/" + invoice.id}>#{invoice.serialNumber}</Link>;
  }

  const lots = flow.data?.lots ?? [];
  const movements: Movement[] = [];
  for (const lot of lots) {
    const original = {
      id: lot.id, ref: lot.purchaseInvoice, label: lot.reconciledAt ? "stockVerified" as const : "purchaseMovement" as const,
      date: lot.reconciledAt ?? lot.purchaseDate, goods: lot.purchaseLine.itemName, from: lot.purchaseLine.customerName, to: t("remainingStock"),
      qty: lot.openingQuantity ?? lot.originalQuantity, weight: lot.openingWeight ?? lot.originalWeight, rate: lot.purchaseRate, amount: lot.openingCost ?? lot.purchaseLine.amount ?? lot.purchaseAmount, cost: lot.openingCost ?? lot.purchaseAmount, isSale: false,
    };
    movements.push(original);
    if (lot.reversedAt) movements.push({ ...original, id: lot.id + "-undo", label: "purchaseReversal", date: lot.reversedAt, from: original.to, to: original.from });
    for (const waste of lot.balanceItems ?? []) {
      movements.push({
        ...original, id: waste.id, ref: { id: waste.id, serialNumber: waste.serialNumber },
        wasteId: waste.id, label: "balanceItems", date: waste.recordedDate,
        to: t("wasteMeasure"), qty: waste.quantity, weight: waste.weight, amount: waste.loss, cost: waste.inventoryCost, reason: waste.reason,
      });
      if (waste.cancelledAt) movements.push({
        ...original, id: waste.id + "-cancel", ref: { id: waste.id, serialNumber: waste.serialNumber },
        wasteId: waste.id, label: "wasteReversal", date: waste.cancelledAt,
        from: t("wasteMeasure"), to: t("remainingStock"), qty: waste.quantity, weight: waste.weight,
        amount: waste.loss, cost: waste.inventoryCost, reason: waste.reason,
      });
    }
    for (const sale of lot.allocations) {
      const move = {
        id: sale.id, ref: sale.invoice, label: "saleMovement" as const, date: sale.saleDate, goods: original.goods,
        from: original.from, to: sale.line.customerName, qty: sale.quantity, weight: sale.weight,
        rate: sale.purchaseRate, saleRate: sale.saleRate, amount: sale.saleAmount, cost: sale.purchaseCost, isSale: true,
      };
      movements.push(move);
      if (sale.reversedAt) movements.push({ ...move, id: sale.id + "-undo", label: "saleReversal", date: sale.reversedAt, from: move.to, to: move.from });
    }
  }
  movements.sort((left, right) => (filters.sort === "oldest" ? 1 : -1) * left.date.localeCompare(right.date));

  if (!enabled) return <p role="alert" className="mx-auto max-w-5xl p-8">{t("masterDenied")}</p>;

  const Container = goodId ? "div" : "main";
  return <Container className="mx-auto max-w-[1536px] space-y-4 px-4 py-6 text-slate-700 sm:px-6">
    <header className="entry-panel entry-heading flex flex-wrap items-center gap-3 p-4">
      <Workflow aria-hidden className="size-5 text-[#2675C5]" />
      <h1 className="text-2xl font-semibold tracking-tight text-[#123D63]">{t("goodsFlow")}</h1>
      <div className="ms-auto flex flex-wrap gap-1 rounded-md bg-[#F5F9FD] p-1">
        {([["stockVisual", true], ["stockTable", false]] as const).map(([label, mode]) => <button key={label} type="button" aria-pressed={visual === mode}
          className={"rounded px-3 py-1.5 text-xs font-semibold " + (visual === mode ? "bg-white text-[#123D63] shadow-sm" : "text-slate-600 hover:bg-[#EAF4FC]")}
          onClick={() => setVisual(mode)}>{t(label)}</button>)}
      </div>
    </header>
    <GuidedTour preferenceKey="goods-keeping-flow-tour" customSteps={[{ target: "flow-filters", title: "goodsFlow", description: "flowHelp" }, { target: "flow-stock", title: "stockLot" }, { target: "flow-movements", title: "movement" }]} />
    <form id="flow-filters" className="entry-panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5" onSubmit={(event) => {
      event.preventDefault();
      const entries = [...new FormData(event.currentTarget)].filter(([, value]) => String(value).trim());
      setFilters(Object.fromEntries(entries.map(([key, value]) => [key, String(value).trim()])));
      setPage(1);
    }}>
      {fields.map(([name, title, type]) => <label key={name} className="min-w-0 space-y-1 text-xs font-medium">
        <span>{t(title)}</span>{type === "search"
          ? <SuggestionInput key={name === "lot" ? filters.lot ?? "" : name} defaultValue={name === "lot" ? filters.lot : undefined} scope={name === "lot" ? "lot" : name === "customer" ? "customer" : name === "supplier" ? "supplier" : "goods"} type="search" name={name} className="entry-control" />
          : <input type={type} name={name} className="entry-control" />}
      </label>)}
      <SearchMonth from="purchaseFrom" to="purchaseTo" />
      <label className="min-w-0 space-y-1 text-xs font-medium"><span>{t("stockStatus")}</span>
        <select name="stock" className="entry-control"><option value="">{t("allContacts")}</option><option value="available">{t("stockAvailable")}</option><option value="depleted">{t("stockDepleted")}</option><option value="reversed">{t("stockReversed")}</option></select>
      </label>
      <label className="min-w-0 space-y-1 text-xs font-medium"><span>{t("masterSort")}</span>
        <select name="sort" className="entry-control"><option value="newest">{t("stockNewest")}</option><option value="oldest">{t("stockOldest")}</option></select>
      </label>
      <div className="flex items-end"><button type="submit" className="entry-button entry-button-primary">{t("stockApply")}</button><HelpIcon topic="helpDateFilters"/></div>
    </form>
    {flow.isPending && <p role="status">{t("masterLoading")}</p>}
    {flow.isError && <p role="alert" className="text-red-700">{t("masterFailure")}</p>}
    {!!(flow.data && (flow.data.legacyPurchases || flow.data.legacySales)) && <p className="text-sm text-slate-600">
      {t("stockLegacy")} {t("purchaseMovement")} {flow.data.legacyPurchases} · {t("saleMovement")} {flow.data.legacySales}
    </p>}
    {!!flow.data && lots.length === 0 && <p className="entry-panel p-4 text-sm">{t("masterEmpty")}</p>}
    {visual && <div id="flow-stock" className="space-y-3">{lots.map((lot) => <article key={lot.id} className="entry-panel grid gap-3 p-4 text-sm lg:grid-cols-[1fr_auto_1.2fr_auto_1.5fr] lg:items-start">
      <details open className="rounded-md border border-[#E2EAF2] p-3">
        <summary className="cursor-pointer font-semibold text-[#123D63]">{lot.purchaseLine.customerName}</summary>
        <p className="mt-1 flex items-center gap-1">{partyLink(lot.supplierId,lot.purchaseLine.customerName)}<HelpIcon topic="purchaseSource"/></p>
        <p className="mt-2">{t("purchaseSource")} · {day(lot.purchaseDate)} · {invoiceLink(lot.purchaseInvoice, false)}</p>
        <p className="tabular-nums">{lot.originalQuantity} {t("quantity")} · {lot.originalWeight} {t("weight")}</p>
        <p>{t("purchaseRate")} {rupees(lot.purchaseRate)}/{lot.per} · {rupees(lot.purchaseLine.amount ?? lot.purchaseAmount)}</p>
      </details>
      <ArrowRight aria-hidden className="mt-3 hidden size-4 text-[#2675C5] lg:block" /><ArrowDown aria-hidden className="size-4 text-[#2675C5] lg:hidden" />
      <details open className="rounded-md bg-[#EAF4FC] p-3">
        <summary className="cursor-pointer break-words font-semibold text-[#123D63]"><Boxes aria-hidden className="me-1 inline size-4" />{lot.purchaseLine.itemName}</summary>
        <p className="mt-1 break-all font-mono text-xs">{t("stockLot")} · {lot.id} <HelpIcon topic="stockLot"/></p>
        {!goodId && <Link className="text-xs text-[#1E60A3] underline" href={base+"/goods-ledger/"+lot.goodId}>{t("goodsLedger")}</Link>}
        <div className="mt-2 flex flex-wrap items-center gap-1 font-medium">{t(lot.reversedAt ? "stockReversed" : "remainingStock")} · {rupees(lot.remainingCost)} <HelpIcon topic="remainingStock" /></div>
        <p className="text-xs">{t("plannedRate")} · {lot.sellingRate ? rupees(lot.sellingRate) + "/" + lot.sellingPer : t("stockUnpriced")}</p>
        <p className="tabular-nums">{lot.remainingQuantity} {lot.purchaseLine.goodsUnit ? t(lot.purchaseLine.goodsUnit) : t("quantity")} · {lot.remainingWeight} {t("weight")}</p>
      </details>
      <ArrowRight aria-hidden className="mt-3 hidden size-4 text-[#2675C5] lg:block" /><ArrowDown aria-hidden className="size-4 text-[#2675C5] lg:hidden" />
      <div className="space-y-1.5">
        <h2 className="flex items-center gap-1 text-xs font-semibold">{t("saleDestination")}<HelpIcon topic="saleDestination" /></h2>
        {lot.allocations.map((sale) => <details key={sale.id} className="rounded-md border border-[#E2EAF2] p-2.5">
          <summary className="cursor-pointer font-medium text-[#123D63]">{sale.line.customerName} · {sale.quantity} Q / {sale.weight} W · {rupees(sale.saleAmount)}</summary>
          <p className="mt-1">{partyLink(sale.customerId,sale.line.customerName)} <HelpIcon topic="fifo"/></p>
          <p className="mt-1">{day(sale.saleDate)} · {invoiceLink(sale.invoice, true)} {sale.reversedAt && "· " + t("stockReversed")}</p>
          <p>{t("purchaseRate")} {rupees(sale.purchaseRate)}/{sale.purchasePer ?? lot.per} · {t("saleRate")} {rupees(sale.saleRate)}/{sale.line.per}</p>
          {sale.intendedSellingRate && <p>{t("plannedRate")} {rupees(sale.intendedSellingRate)}/{sale.intendedSellingPer}</p>}
          <p>{t("purchaseCost")} {rupees(sale.purchaseCost)} · {t("grossProfit")} {rupees(Number(sale.saleAmount) - Number(sale.purchaseCost))}</p>
        </details>)}
        {lot.allocations.length === 0 && <p className="text-sm text-slate-500">—</p>}
        {!!lot.balanceItems?.length && <h2 className="pt-2 text-xs font-semibold">{t("balanceItems")} <HelpIcon topic="wastageLoss"/></h2>}
        {lot.balanceItems?.map(waste => <div key={waste.id} className="rounded-md border border-[#E2EAF2] p-2.5">
          <Link className="font-medium text-[#1E60A3] underline" href={base + "/balance-items?id=" + waste.id}>#{waste.serialNumber}</Link>
          {" · "}{day(waste.recordedDate)} · {waste.quantity} Q / {waste.weight} W · {t("wastageLoss")} {rupees(waste.loss)}
          {waste.cancelledAt && " · " + t("cancelled")}
          <p className="break-words text-xs">{waste.reason}</p>
        </div>)}
      </div>
    </article>)}</div>}
    {!visual && !!movements.length && <section className="entry-panel overflow-hidden">
      <h2 id="flow-movements" className="flex items-center gap-1 px-4 py-3 font-semibold text-[#123D63]">{t("movement")}<HelpIcon topic="movement" /></h2>
      <div className="overflow-x-auto">
        <table className="entry-data-table min-w-[1050px]">
          <thead className="bg-[#EAF4FC] text-xs text-[#123D63]"><tr>
            {(["date", "goodsName", "movement", "stockFrom", "stockTo", "quantity", "weight", "purchaseRate", "saleRate", "purchaseCost", "amount", "grossProfit"] as const).map(k => <th key={k} scope="col" className="px-3 py-2">{t(k)}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-[#E2EAF2]">
            {movements.map(move => <tr key={move.id}>
              {[day(move.date), move.goods, <span key="ref">{t(move.label)} · {move.wasteId ? <Link className="font-medium text-[#1E60A3] underline" href={base + "/balance-items?id=" + move.wasteId}>#{move.ref.serialNumber}</Link> : invoiceLink(move.ref, move.isSale)}{move.reason && <span className="block text-xs">{move.reason}</span>}</span>, move.from, move.to, move.qty, move.weight, rupees(move.rate), move.saleRate ? rupees(move.saleRate) : "—", rupees(move.cost), rupees(move.amount), move.isSale ? rupees((Number(move.amount) - Number(move.cost)) * (move.label === "saleReversal" ? -1 : 1)) : "—"].map((value, i) => <td key={i} className="px-3 py-2 tabular-nums">{value}</td>)}
            </tr>)}
          </tbody>
        </table>
      </div>
    </section>}
    {flow.data && flow.data.total > flow.data.pageSize && <div className="flex items-center justify-end gap-3 text-sm">
      <button type="button" className="entry-button" disabled={page === 1} onClick={() => setPage(page - 1)}>{t("previous")}</button>
      <span>{page} / {Math.ceil(flow.data.total / flow.data.pageSize)}</span>
      <button type="button" className="entry-button" disabled={page * flow.data.pageSize >= flow.data.total} onClick={() => setPage(page + 1)}>{t("next")}</button>
    </div>}
  </Container>;
}
