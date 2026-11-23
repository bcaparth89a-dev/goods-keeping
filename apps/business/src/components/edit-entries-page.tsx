"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { FilePenLine } from "lucide-react";
import { SearchMonth, SuggestionInput } from "@/components/search-suggestions";
import { HelpIcon } from "@/components/help-icon";
import { useLanguage } from "@/components/language-selector";
import { useEditVerification } from "@/components/edit-verification";
import { useOwnerContext } from "@/context/owner-context";
import { usePartnerContext } from "@/context/partner-context";
import { apiRequest } from "@/lib/api-client";

const modules = { purchases: "editPurchases", sales: "editSales", inventory: "balanceItems" } as const;
type Module = keyof typeof modules;
const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const dayAt = (i: number) => new Date(Date.UTC(2024, 0, 7 + i));
type Invoice = { id: string; invoiceNumber?: string | null; serialNumber: number; invoiceDate: string; status: string; totalEntries: number; totalQuantity: string;
  totalWeight: string; netAmount: string; lines: { customerName: string }[] };
type Waste = { id: string; serialNumber: number; recordedDate: string; cancelledAt?: string; quantity: string; weight: string;
  rate: string; per: string; loss: string; reason: string; purchaseLine: { customerName: string; itemName: string } };

export function EditEntriesPage({ owner }: { owner: boolean }) {
  const { t, language } = useLanguage();
  const ownerContext = useOwnerContext();
  const partner = usePartnerContext();
  const context = owner ? ownerContext : partner;
  const allowed = (Object.keys(modules) as Module[]).filter(section => owner || partner.permissions.includes(section + ":view"));
  const [selected, select] = useState<Module | null>(null);
  const section = selected ?? allowed[0];
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<Record<string, string>>({});
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const from = params.get("from");
    const to = params.get("to");
    if (from && to) setFilters({ startDate: from, endDate: to });
  }, []);
  const { verify, prompt } = useEditVerification();
  const router = useRouter();
  const isWaste = section === "inventory";
  const isSale = section === "sales";
  const canEdit = owner || (partner.permissions.includes(section + ":edit") && (isWaste || partner.permissions.includes(section + ":create")));
  const base = owner ? "/owner" : "/partner";
  const query = useQuery({
    enabled: !!context.business?.id && allowed.includes(section),
    queryKey: ["entry-history", context.business?.id, context.user?.id, section, page, filters],
    queryFn: async () => {
      const query = new URLSearchParams({ ...filters, page: String(page) });
      if (isWaste) {
        if (filters.startDate) query.set("from", filters.startDate);
        if (filters.endDate) query.set("to", filters.endDate);
        const { data } = await apiRequest<{ records: Waste[]; count: number; pageSize: number }>("/balance-items?" + query);
        if (!data) throw Error("Missing entries");
        return { waste: data.records, invoices: [], count: data.count, pageSize: data.pageSize };
      }
      const { data } = await apiRequest<{ items: Invoice[]; pagination: { total: number; limit: number } }>("/" + section + "?" + query);
      if (!data) throw Error("Missing entries");
      return { waste: [], invoices: data.items, count: data.pagination.total, pageSize: data.pagination.limit };
    },
  });
  if (!allowed.includes(section)) return <p role="alert" className="p-5">{t("masterDenied")}</p>;
  const weekday = new Intl.DateTimeFormat(language + "-IN", { weekday: "long", timeZone: "UTC" });
  const date = new Intl.DateTimeFormat(language + "-IN", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
  const invoiceUrl = (id: string) => base + "/" + section + "/entries/" + id;
  const wasteUrl = (id: string) => base + "/balance-items?id=" + encodeURIComponent(id);
  const status = (value: string) => t(value === "CANCELLED" ? "cancelled" : value === "DRAFT" ? "draft" : "completed");
  const columns = isWaste
    ? (["invoiceRowNumber", "invoiceSupplierName", "wasteFruitName", "wasteBalanceProduct", "rate", "amount", "wasteReason", "date", "actions"] as const)
    : (["invoiceRowNumber", "invoiceNumber", "date", "day", isSale ? "CUSTOMER" : "invoiceSupplierName", "totalEntries", "invoiceQty", "weight", "net", "actions"] as const);

  function actions(url: string, editUrl?: string) {
    return <div className="flex gap-1">
      <Link className="entry-button" href={url}>{t("viewMaster")}</Link>
      {editUrl && canEdit && <button className="entry-button" type="button" onClick={() => void verify(() => router.push(editUrl))}>{t("editMaster")}</button>}
    </div>;
  }

  return <main className="invoice-page mx-auto max-w-[1536px] space-y-3 px-3 py-4 text-slate-700 sm:px-5">
    <header className="entry-panel entry-heading flex items-center gap-2 px-4 py-3">
      <FilePenLine className="size-5 text-[#2675C5]" aria-hidden /><h1 className="text-xl font-semibold text-[#123D63]">{t("editEntries")}</h1><HelpIcon topic="helpDateFilters"/>
    </header>
    {prompt}
    <section className="entry-panel min-w-0">
      <div className="flex flex-wrap gap-1 border-b border-blue-100 p-2">
        {allowed.map(key => <button key={key} type="button" aria-pressed={section === key}
          className={"entry-button " + (section === key ? "bg-[#EAF4FC]" : "border-transparent")} onClick={() => { select(key); setPage(1); setFilters(current => Object.fromEntries(Object.entries(current).filter(([key]) => key === "startDate" || key === "endDate"))); }}>{t(modules[key])}</button>)}
      </div>
      <form key={section} className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={event => {
        event.preventDefault();
        setFilters(Object.fromEntries(Array.from(new FormData(event.currentTarget), ([key, value]) => [key, String(value).trim()]).filter(([,value]) => value)));
        setPage(1);
      }}>
        <label className="text-xs">{t("wasteFrom")}<input className="entry-control" type="date" key={filters.startDate ?? ""} name="startDate" defaultValue={filters.startDate} /></label>
        <label className="text-xs">{t("wasteTo")}<input className="entry-control" type="date" key={filters.endDate ?? ""} name="endDate" defaultValue={filters.endDate} /></label>
        <SearchMonth from="startDate" to="endDate" />
        <label className="text-xs">{t("day")}<select name="weekday" className="entry-control">
          <option value="">{t("allContacts")}</option>{days.map((day, i) => <option value={isWaste ? i + 1 : day} key={day}>{weekday.format(dayAt(i))}</option>)}
        </select></label>
        <label className="text-xs">{t(isWaste ? "invoiceSerialNumber" : "invoiceNumber")}<input name="serial" className="entry-control" type="number" min={1} max={isWaste ? undefined : 366} /></label>
        <label className="text-xs">{t(isSale ? "CUSTOMER" : "invoiceSupplierName")}<SuggestionInput scope={isSale ? "customer" : "supplier"} name={isWaste ? "supplier" : "party"} className="entry-control" maxLength={160} /></label>
        <label className="text-xs">{t(isWaste ? "wasteFruitName" : "goodsName")}<SuggestionInput scope="goods" name="goods" className="entry-control" maxLength={160} /></label>
        <label className="text-xs">{t("stockStatus")}<select name="status" className="entry-control">
          <option value="">{t("allContacts")}</option><option value="COMPLETED">{t("completed")}</option>
          {!isWaste && <option value="DRAFT">{t("draft")}</option>}<option value="CANCELLED">{t("cancelled")}</option>
        </select></label>
        <div className="flex items-end"><button type="submit" className="entry-button entry-button-primary">{t("search")}</button></div>
      </form>
      {query.isPending && <p className="p-3" role="status">{t("masterLoading")}</p>}
      {query.isError && <p className="p-3 text-red-700" role="alert">{query.error.message}</p>}
      {query.data && <div className="invoice-scroll" role="region" aria-label={t(modules[section])} tabIndex={0}>
        <table className="invoice-grid min-w-[1050px]">
          <thead><tr>{columns.map(column => <th scope="col" className={["invoiceQty", "weight", "net", "amount", "rate"].includes(column) ? "text-end" : "text-start"} key={column}>{t(column)} {column === "day" && <HelpIcon topic="day"/>}{column === "invoiceNumber" && <HelpIcon topic="serial"/>}</th>)}</tr></thead>
          <tbody>
            {query.data.invoices.map((invoice, index) => <tr className="invoice-item tabular-nums" key={invoice.id}>
              <td>{(page - 1) * query.data.pageSize + index + 1}</td><th scope="row">{invoice.invoiceNumber ?? "#" + invoice.serialNumber}<span className="block text-xs text-slate-500">{status(invoice.status)}</span></th>
              <td>{date.format(new Date(invoice.invoiceDate))}</td><td>{weekday.format(new Date(invoice.invoiceDate))}</td>
              <td>{[...new Set(invoice.lines?.map(line => line.customerName) ?? [])].join(", ") || "—"}</td><td>{invoice.totalEntries}</td>
              <td className="text-end">{invoice.totalQuantity}</td><td className="text-end">{invoice.totalWeight}</td>
              <td className="invoice-money">{money.format(Number(invoice.netAmount))}</td>
              <td>{actions(invoiceUrl(invoice.id), invoice.status === "COMPLETED" ? base + "/" + section + "/entries/new?replace=" + invoice.id : undefined)}</td>
            </tr>)}
            {query.data.waste.map(entry => <tr className="invoice-item tabular-nums" key={entry.id}>
              <th scope="row">#{entry.serialNumber}</th><td>{entry.purchaseLine.customerName}</td><td>{entry.purchaseLine.itemName}</td><td>{entry.quantity} Q / {entry.weight} W</td>
              <td className="text-end">{money.format(Number(entry.rate))}/{entry.per}</td><td className="invoice-money">{money.format(Number(entry.loss))}</td>
              <td className="break-words">{entry.reason}</td><td>{date.format(new Date(entry.recordedDate))}<span className="block text-xs">{weekday.format(new Date(entry.recordedDate))}</span></td>
              <td>{actions(wasteUrl(entry.id), entry.cancelledAt ? undefined : wasteUrl(entry.id) + "&edit=1")}</td>
            </tr>)}
            {!query.data.count && <tr><td colSpan={columns.length} className="text-slate-600">{t("masterEmpty")}</td></tr>}
          </tbody>
        </table>
      </div>}
      {query.data && (page > 1 || query.data.count > query.data.pageSize) && <div className="flex justify-end gap-2 p-3">
        <button type="button" className="entry-button" disabled={page === 1} onClick={() => setPage(page - 1)}>{t("previous")}</button><span className="self-center text-sm">{page} / {Math.max(1, Math.ceil(query.data.count / query.data.pageSize))}</span>
        <button type="button" className="entry-button" disabled={page * query.data.pageSize >= query.data.count} onClick={() => setPage(page + 1)}>{t("next")}</button>
      </div>}
    </section>
  </main>;
}

