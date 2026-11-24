"use client";
import { BrandLogo } from "@/shared/brand-logo";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Download, Printer } from "lucide-react";
import { SearchMonth, SuggestionInput } from "@/components/search-suggestions";
import { HelpIcon } from "@/components/help-icon";
import type { HelpTopic } from "@/lib/help-content";
import { useLanguage } from "@/components/language-selector";
import { useOwnerContext } from "@/context/owner-context";
import { usePartnerContext } from "@/context/partner-context";
import { ApiError, apiRequest } from "@/lib/api-client";
import { indianStates } from "@/lib/master-data";
import { languageIndex, type Message } from "@/lib/i18n";

const partyHelp: Partial<Record<Message,HelpTopic>> = Object.fromEntries([
  "partyName","partyPurchaseTotal","partySalesTotal","partyPayable","partyReceivable","partyDebit","partyCredit","partyOpening","partyClosing","partyRunning","partyStatement",
  "wastageLoss","mobile","state","address","note",
].map(key=>[key,key]));

function PartyHelp({ label }: {label:Message}) {
  const topic = partyHelp[label];
  return topic && <HelpIcon topic={topic}/>;
}

const dash = "—";
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const money = (amount: string | null | undefined) => amount == null ? dash : currency.format(Number(amount));
const kinds = { purchase: "purchaseMovement", sale: "saleMovement", waste: "balanceItems" } as const;
type Kind = keyof typeof kinds;
type Party = { id: string; name: string; serialNumber: number; type?: "CUSTOMER" | "SUPPLIER" | "BOTH" | null;
  mobile?: string | null; state?: string | null; address?: string | null; note?: string | null; purchase?: string | null; sale?: string | null };
type Line = { id: string; itemName: string; quantity: string; weight: string; rate: string; per: string; amount: string;
  less: string; carateGiven: string; carateReceived: string };
type Event = { id: string; kind: Kind; date: string; serial: number; invoiceNumber?: string | null; status: string; goods?: string; gross: string; lessAmount: string; net: string;
  invoiceId?: string; lotId?: string; quantity?: string; weight?: string; rate?: string; basis?: string; reason?: string; lines: Line[] };
type Summary = Record<Kind, string | null>;
type Ledger = { finance?: { received?:string;paid?:string;receivable?:{outstanding:string};payable?:{outstanding:string} }; contact: Party; access: { purchases: boolean; sales: boolean; waste: boolean }; overall: Summary;
  period: Summary; events: Event[]; count: number; pageSize: number };
type Directory = { rows: Party[]; count: number; pageSize: number };
type Filters = Record<string, string>;
type Panel = "all" | Kind | "statement";
const active = (event: Event) => event.status === "COMPLETED";
const tableClass = "invoice-grid min-w-[1040px]";
const buttonLink = "font-medium text-[#1E60A3] underline";

function formFilters(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries([...new FormData(event.currentTarget)].flatMap(([key,value]) => String(value).trim() ? [[key, String(value).trim()]] : []));
}

function useLedgerContext(owner: boolean) {
  const ownerContext = useOwnerContext();
  const partner = usePartnerContext();
  const context = owner ? ownerContext : partner;
  return {
    allowed: owner || partner.permissions.includes("contacts:view"),
    canViewPurchases: owner || partner.permissions.includes("purchases:view"),
    business: context.business, user: context.user,
    base: owner ? "/owner" : "/partner",
  };
}

function Pagination({ page, size, count, change }: { page: number; size: number; count: number; change: (value: number) => void }) {
  const { t } = useLanguage();
  const pages = Math.max(1, Math.ceil(count / size));
  if (page === 1 && pages === 1) return null;
  return <div className="flex items-center justify-end gap-2 px-3 py-2 text-sm print:hidden">
    <button type="button" className="entry-button" disabled={page <= 1} onClick={() => change(page - 1)}>{t("previous")}</button>
    <span className="tabular-nums">{page} / {pages}</span>
    <button type="button" className="entry-button" disabled={page >= pages} onClick={() => change(page + 1)}>{t("next")}</button>
  </div>;
}

function StateName({ value }: { value?: string | null }) {
  const { language } = useLanguage();
  return value && Object.hasOwn(indianStates, value) ? indianStates[value as keyof typeof indianStates][languageIndex[language]] : (value || dash);
}

function Heading({ title }: { title: string }) {
  return <header className="entry-panel entry-heading flex items-center gap-2 px-4 py-3">
    <BookOpen className="size-5 text-[#2675C5]" aria-hidden /><h1 className="text-xl font-semibold text-[#123D63]">{title}</h1>
  </header>;
}

export function PartyDirectory({ owner }: { owner: boolean }) {
  const { t } = useLanguage();
  const { allowed, business, user, base } = useLedgerContext(owner);
  const [type, setType] = useState("all");
  const [filters, setFilters] = useState<Filters>({});
  const [page, setPage] = useState(1);
  const list = useQuery({
    enabled: allowed && Boolean(business?.id),
    queryKey: ["party-ledger-directory", business?.id, user?.id, type, filters, page],
    queryFn: async () => {
      const { data } = await apiRequest<Directory>("/party-ledger?" + new URLSearchParams({ ...filters, type, page: String(page) }));
      if (!data) throw Error("Missing party directory");
      return data;
    },
  });
  if (!allowed) return <p className="p-5">{t("masterDenied")}</p>;
  const headings = ["invoiceRowNumber", "partyName", "contactType", "mobile", "state", "partyPurchaseTotal", "partySalesTotal", "partyPayable", "partyReceivable", "actions"] as const;
  return <main className="invoice-page mx-auto max-w-[1536px] space-y-3 px-3 py-4 text-slate-700 sm:px-5">
    <Heading title={t("partyLedger")} />
    <section className="entry-panel min-w-0">
      <div className="flex flex-wrap gap-1 p-3">
        {([["all","partyAll"],["supplier","suppliers"],["customer","customers"]] as const).map(([key,label]) =>
          <button key={key} type="button" aria-pressed={type === key} className={"entry-button " + (key === type ? "bg-[#EAF4FC]" : "border-transparent")}
            onClick={() => { setType(key); setPage(1); }}>{t(label)}</button>
        )}
      </div>
      <form className="flex flex-wrap gap-2 px-3 pb-3" onSubmit={event => { setFilters(formFilters(event)); setPage(1); }}>
        <SuggestionInput scope="contacts" type="search" name="search" maxLength={160} aria-label={t("masterSearch")} placeholder={t("masterSearch")} className="entry-control max-w-xs" />
        <select name="sort" aria-label={t("masterSort")} className="entry-control max-w-44">
          <option value="name">{t("partyName")}</option><option value="recent">{t("partyRecent")}</option>
        </select>
        <button type="submit" className="entry-button entry-button-primary">{t("search")}</button>
      </form>
      {list.isPending && <p role="status" className="p-3">{t("masterLoading")}</p>}
      {list.isError && <p role="alert" className="p-3 text-red-700">{t("masterFailure")}</p>}
      {list.data && <div className="invoice-scroll" role="region" aria-label={t("partyLedger")} tabIndex={0}>
        <table className={tableClass}>
          <thead><tr>{headings.map((label,index) => <th scope="col" className={index >= 5 && index <= 8 ? "text-end" : "text-start"} key={label}>{t(label)} <PartyHelp label={label}/></th>)}</tr></thead>
          <tbody>{list.data.rows.map(party => <tr key={party.id} className="invoice-item tabular-nums">
            <td>{party.serialNumber}</td><th scope="row" className="break-words text-start">{party.name}</th>
            <td>{party.type ? <span className="rounded-md bg-[#EAF4FC] px-2 py-1 text-xs">{t(party.type)}</span> : dash}</td>
            <td>{party.mobile ?? dash}</td><td><StateName value={party.state} /></td>
            <td className="invoice-money">{money(party.purchase)}</td><td className="invoice-money">{money(party.sale)}</td>
            <td className="text-end">{dash}</td><td className="text-end">{dash}</td>
            <td><Link className="entry-button" href={base + "/party-ledger/" + party.id}>{t("partyViewLedger")}</Link></td>
          </tr>)}
            {!list.data.count && <tr><td colSpan={headings.length}>{t("masterEmpty")}</td></tr>}
          </tbody>
        </table>
      </div>}
      {list.data && <Pagination page={page} size={list.data.pageSize} count={list.data.count} change={setPage} />}
      <p className="px-3 py-2 text-xs text-slate-600">{t("partyBalanceUnavailable")}</p>
    </section>
  </main>;
}

function EventTable({ events, base, purchaseLinks, statement = false }: {
  events: Event[]; base: string; purchaseLinks: boolean; statement?: boolean;
}) {
  const { t, language } = useLanguage();
  const date = new Intl.DateTimeFormat(language + "-IN", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });
  const weekday = new Intl.DateTimeFormat(language + "-IN", { timeZone: "UTC", weekday: "long" });
  const headings = ["date","day","partyVoucherType","partyVoucherNo","partyParticulars","partyDebit","partyCredit","partyRunning","actions"] as const;
  const statusLabel = (status: string) => status === "CANCELLED" ? t("cancelled") : status === "DRAFT" ? t("draft") : t("completed");
  const link = (event: Event) => base + "/" + (event.kind === "waste" ? "balance-items?id=" + event.id
    : (event.kind === "purchase" ? "purchases" : "sales") + "/entries/" + event.id);
  return <table className={tableClass + " party-print-table"}>
    <thead><tr>{headings.filter(label => !statement || label !== "actions").map((label,index) =>
      <th key={label} scope="col" className={index >= 5 && index <= 7 ? "text-end" : "text-start"}>{t(label)} <PartyHelp label={label}/></th>
    )}</tr></thead>
    <tbody>{events.map(event => <tr key={event.kind + event.id} className="invoice-item tabular-nums">
      <td>{date.format(new Date(event.date))}</td><td>{weekday.format(new Date(event.date))}</td>
      <td>{t(kinds[event.kind])}<span className="block text-xs text-slate-500">{statusLabel(event.status)}</span></td>
      <th scope="row" className="text-start">{event.invoiceNumber ?? "#" + event.serial}</th>
      <td className="break-words">{event.goods || dash}
        {!active(event) && event.kind !== "waste" && <p className="text-xs text-slate-600">{t("partyNet")} {money(event.net)}</p>}
        {event.kind === "waste" && <div className="mt-1 text-xs">
          {event.quantity} Q · {event.weight} W · {money(event.rate)}/{event.basis} · {t("wastageLoss")} {money(event.net)} · {event.reason}
          {purchaseLinks && event.invoiceId && !statement && <div className="flex gap-2">
            <Link className={buttonLink} href={base + "/purchases/entries/" + event.invoiceId}>{t("purchaseSource")}</Link>
            {event.lotId && <Link className={buttonLink} href={base + "/goods-flow?lot=" + event.lotId}>{t("goodsFlow")}</Link>}
          </div>}
        </div>}
        {!!event.lines.length && <details className="mt-1 text-xs">
          <summary className="cursor-pointer font-medium text-[#1E60A3]">{t("partyInvoiceLines")} ({event.lines.length})</summary>
          <ul className="mt-1 divide-y divide-blue-100">
            {event.lines.map(line => <li key={line.id} className="py-1">
              <strong>{line.itemName}</strong> · {line.quantity} Q / {line.weight} W · {money(line.rate)}/{line.per} · {t("amount")} {money(line.amount)}
              {" · "}{t("less")} {money(line.less)} · {t("partyNet")} {money((Number(line.amount) - Number(line.less)).toFixed(2))}
              {event.kind === "purchase" && <> · {t("carateGiven")} {t(line.carateGiven === "Y" ? "yes" : "no")} · {t("carateReceived")} {t(line.carateReceived === "Y" ? "yes" : "no")}</>}
            </li>)}
          </ul>
        </details>}
      </td>
      <td className="invoice-money">{active(event) && event.kind === "sale" ? money(event.net) : dash}</td>
      <td className="invoice-money">{active(event) && event.kind === "purchase" ? money(event.net) : dash}</td>
      <td className="text-end">{dash}</td>
      {!statement && <td><Link className="entry-button" href={link(event)}>{t("viewMaster")}</Link></td>}
    </tr>)}
      {!events.length && <tr><td colSpan={statement ? 8 : 9}>{t("masterEmpty")}</td></tr>}
    </tbody>
  </table>;
}

function csvCell(value: string | number | null | undefined) {
  const text = String(value ?? "");
  return '"' + (typeof value !== "number" && /^[\s]*[=+\-@]/.test(text) ? "'" : "") + text.replaceAll('"','""') + '"';
}

export function PartyProfile({ owner }: { owner: boolean }) {
  const { t, language } = useLanguage();
  const { id } = useParams<{ id: string }>();
  const { allowed, canViewPurchases, business, user, base } = useLedgerContext(owner);
  const [panel, setPanel] = useState<Panel>("all");
  const [filters, setFilters] = useState<Filters>({});
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<Message | null>(null);
  const [printRows, setPrintRows] = useState<Ledger | null>(null);
  const queryParams = { ...filters, kind: panel === "statement" ? filters.kind ?? "all" : panel };
  async function load(pageNumber: number, limit = 20) {
    const { data } = await apiRequest<Ledger>("/party-ledger/" + encodeURIComponent(id) + "?" + new URLSearchParams({
      ...queryParams, page: String(pageNumber), limit: String(limit), lines: panel === "statement" ? "no" : "yes",
    }));
    if (!data) throw Error("Missing party ledger");
    return data;
  }
  const ledger = useQuery({
    enabled: allowed && Boolean(business?.id && id),
    queryKey: ["party-ledger", business?.id, user?.id, id, page, queryParams],
    queryFn: () => load(page),
  });
  if (!allowed) return <p className="p-5">{t("masterDenied")}</p>;
  const data = ledger.data;
  const shortDate = (value: string) => new Intl.DateTimeFormat(language + "-IN", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value));
  const periodLabel = (filters.from ? shortDate(filters.from) : dash) + " – " + (filters.to ? shortDate(filters.to) : dash);

  async function exportStatement(print: boolean) {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const first = await load(1, 1000);
      if (first.count > 1000) { setExportError("partyExportLimit"); return; }
      const events = first.events;
      if (print) {
        setPrintRows({ ...first, events });
        requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
      } else {
        const labels = ["date","partyVoucherType","partyVoucherNo","partyParticulars","partyDebit","partyCredit","partyRunning"] as const;
        const rows = [
          [business?.name ?? "", first.contact.name, first.contact.mobile, first.contact.address], [t("partyStatement"), periodLabel],
          [t("partyOpening"), dash, t("partyClosing"), dash], [t("partyDebit"), first.period.sale === null ? null : Number(first.period.sale), t("partyCredit"), first.period.purchase === null ? null : Number(first.period.purchase)],
          labels.map(t),
          ...events.map(event => [shortDate(event.date), t(kinds[event.kind]), event.serial,
            [event.goods, event.reason, event.kind === "waste" && t("wastageLoss") + " " + money(event.net), event.status !== "COMPLETED" && t(event.status === "CANCELLED" ? "cancelled" : "draft")].filter(Boolean).join(" · "),
            active(event) && event.kind === "sale" ? Number(event.net) : null, active(event) && event.kind === "purchase" ? Number(event.net) : null, dash]),
        ];
        const url = URL.createObjectURL(new Blob(["\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "statement-" + first.contact.serialNumber + ".csv";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch { setExportError("masterFailure"); }
    finally { setExporting(false); }
  }

  function statementSummary(source: Ledger) {
    return <dl className="grid grid-cols-2 gap-2 p-3 md:grid-cols-4">
      {([["partyOpening", dash], ["partyDebit", money(source.period.sale)], ["partyCredit", money(source.period.purchase)], ["partyClosing", dash]] as const)
        .map(([label,value]) => <div key={label} className="rounded-md bg-[#EAF4FC] p-2"><dt className="text-xs">{t(label)} <PartyHelp label={label}/></dt><dd className="font-semibold tabular-nums">{value}</dd></div>)}
    </dl>;
  }
  const error = ledger.error instanceof ApiError ? ledger.error.statusCode : null;
  return <>
    <main className="invoice-page mx-auto max-w-[1536px] space-y-3 px-3 py-4 text-slate-700 print:hidden sm:px-5">
      <Link className="entry-button" href={base + "/party-ledger"}>{t("partyAll")}</Link>
      {ledger.isPending && <p role="status">{t("masterLoading")}</p>}
      {ledger.isError && <p role="alert" className="text-red-700">{t(error === 404 ? "partyNotFound" : error === 400 ? "partyBadDates" : "masterFailure")}</p>}
      {data && <header className="entry-panel entry-heading space-y-2 p-3">
        <div className="flex flex-wrap items-center gap-2"><h1 className="break-words text-xl font-semibold text-[#123D63]">{data.contact.name} <HelpIcon topic="partyName"/></h1>
          {data.access.sales && <Link className="entry-button" href={base+"/carates?customerId="+data.contact.id}>{t("carateManagement")}</Link>}
          <span className="rounded-md bg-[#EAF4FC] px-2 py-1 text-xs">#{data.contact.serialNumber} · {data.contact.type ? t(data.contact.type) : t("masterUnclassified")}</span></div>
        <dl className="grid gap-x-3 gap-y-2 text-sm sm:grid-cols-2 xl:grid-cols-4">
          {([["mobile", data.contact.mobile], ["state", <StateName key="state" value={data.contact.state} />],
            ["address", data.contact.address], ["note", data.contact.note]] as const).map(([label,value]) =>
            <div className="min-w-0" key={label}><dt className="text-xs text-slate-500">{t(label)} <PartyHelp label={label}/></dt><dd className="break-words">{value || dash}</dd></div>)}
        </dl>
      </header>}
      {data && <dl className="entry-panel grid grid-cols-2 gap-2 p-2 md:grid-cols-4 xl:grid-cols-7">
        {([["partyPurchaseTotal",money(data.overall.purchase)], ["partySalesTotal",money(data.overall.sale)],
          ["partyPaymentsMade",money(data.finance?.paid)], ["partyPaymentsReceived",money(data.finance?.received)], ["partyPayable",money(data.finance?.payable?.outstanding)], ["partyReceivable",money(data.finance?.receivable?.outstanding)], ["wastageLoss",money(data.overall.waste)]] as const)
          .map(([label,value]) => <div className="rounded-md bg-[#EAF4FC] px-2.5 py-2" key={label}><dt className="text-xs">{t(label)} <PartyHelp label={label}/></dt><dd className="font-semibold tabular-nums text-[#123D63]">{value}</dd></div>)}
      </dl>}
      {data?.finance ? <div className="flex flex-wrap gap-2"><Link className="entry-button" href={base+"/aavak-report?partyId="+data.contact.id}>{t("finInReport")}</Link><Link className="entry-button" href={base+"/javak-report?partyId="+data.contact.id}>{t("finOutReport")}</Link></div> : <p className="text-xs text-slate-600">{t("partyBalanceUnavailable")}</p>}
      <section className="entry-panel min-w-0">
        <div className="flex flex-wrap gap-1 border-b border-blue-100 p-2">
          {([["all","partyTransactions",true],["purchase","editPurchases",data?.access.purchases],["sale","editSales",data?.access.sales],
            ["waste","balanceItems",data?.access.waste],["statement","partyStatement",true]] as const).filter(item => item[2])
            .map(([key,label]) => <button key={key} type="button" disabled={exporting} aria-pressed={panel===key}
              className={"entry-button " + (panel===key ? "bg-[#EAF4FC]" : "border-transparent")} onClick={() => { setPanel(key); setFilters({}); setPage(1); setExportError(null); }}>{t(label)}</button>)}
        </div>
        <form key={panel} className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-6" onSubmit={event => {
          const form = formFilters(event);
          if (form.from && form.to && form.from > form.to) { setExportError("partyBadDates"); return; }
          setExportError(null);setFilters(form);setPage(1);
        }}>
          <label className="text-xs">{t("wasteFrom")}<input name="from" type="date" className="entry-control" /></label>
          <label className="text-xs">{t("wasteTo")}<input name="to" type="date" className="entry-control" /></label>
          <SearchMonth from="from" to="to" />
          <label className="text-xs">{t("search")}<SuggestionInput scope="ledger" name="search" type="search" maxLength={160} className="entry-control" placeholder={t("partySearchVoucher")} /></label>
          <label className="text-xs">{t("masterSort")}<select name="sort" className="entry-control"><option value="newest">{t("stockNewest")}</option><option value="oldest">{t("stockOldest")}</option></select></label>
          {panel === "statement" && <label className="text-xs">{t("partyVoucherType")}<select name="kind" className="entry-control">
            <option value="all">{t("allContacts")}</option>{([["purchase", data?.access.purchases],["sale", data?.access.sales],["waste", data?.access.waste]] as const)
              .filter(([,value]) => value).map(([key]) => <option key={key} value={key}>{t(kinds[key])}</option>)}
          </select></label>}
          <div className="flex items-end"><button type="submit" disabled={exporting} className="entry-button entry-button-primary">{t("stockApply")}</button><HelpIcon topic="helpDateFilters"/></div>
        </form>
        {exportError && <p role="alert" className="px-3 pb-2 text-sm text-red-700">{t(exportError)}</p>}
        {panel === "statement" && data && <>
          <div className="flex flex-wrap items-center justify-between gap-2 px-3">
            <p className="text-xs">{t("partyStatement")} · {periodLabel} <HelpIcon topic="partyStatement"/></p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="entry-button" disabled={exporting} onClick={() => void exportStatement(true)}><Printer aria-hidden className="size-4" />{t("partyPrint")}</button>
              <button type="button" className="entry-button" disabled={exporting} onClick={() => void exportStatement(false)}><Download aria-hidden className="size-4" />{t("partyExport")}</button>
            </div>
          </div>
          {statementSummary(data)}
        </>}
        {data && <>
          <div className="invoice-scroll" role="region" aria-label={t("partyTransactions")} tabIndex={0}>
            <EventTable events={data.events} base={base} purchaseLinks={canViewPurchases} />
          </div>
          <Pagination page={page} size={data.pageSize} count={data.count} change={setPage} />
        </>}
      </section>
    </main>
    {printRows && <main className="party-statement-print hidden space-y-2 text-sm print:block">
      <BrandLogo variant="icon" className="h-9 w-9"/>
      <h1 className="text-lg font-semibold">{business?.name} · {t("partyStatement")}</h1>
      <p>{printRows.contact.name} · {printRows.contact.mobile ?? dash} · {printRows.contact.address ?? dash} · <StateName value={printRows.contact.state} /></p>
      <p>{periodLabel} · {t("partyBalanceUnavailable")}</p>
      {statementSummary(printRows)}
      <EventTable events={printRows.events} base={base} purchaseLinks={false} statement />
    </main>}
  </>;
}

