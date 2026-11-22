"use client";

import { SmartField,moveResults } from "@/shared/smart-field";
import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type MouseEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search } from "lucide-react";
import { useLanguage } from "@/components/language-selector";
import { apiRequest } from "@/lib/api-client";
import type { Message } from "@/lib/i18n";

type Result = { id: string; kind: string; name: string; detail?: string; date?: string };
type DateRange = { from: string; to: string };
type Scope = "all" | "goods" | "contacts" | "supplier" | "customer" | "purchases" | "sales" | "inventory" | "ledger" | "lot" | "activities" | "finance" | "aavak" | "javak";
const kinds: Partial<Record<string, Message>> = {
  receipt:"finIn", payment:"finOut",
  goods: "goodsName", contacts: "contactsMaster", "SUPPLIER": "SUPPLIER", "CUSTOMER": "CUSTOMER", "BOTH": "BOTH",
  purchase: "editPurchases", sale: "editSales", waste: "balanceItems", lot: "stockLot", activities: "searchAudit",
};

function useSuggestions(query: string, scope: Scope, enabled: boolean, range?: DateRange) {
  const [state, setState] = useState<{ key?: string; rows: Result[]; status: "idle" | "loading" | "ready" | "error" }>({ rows: [], status: "idle" });
  const term = query.trim().slice(0, 120);
  const from = range?.from;
  const to = range?.to;
  const key = JSON.stringify([term, scope, from, to]);
  useEffect(() => {
    if (!enabled || term.length < 2) return;
    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setState({ key, rows: [], status: "loading" });
      const params = new URLSearchParams({ q: term, scope, ...(from && { from }), ...(to && { to }) });
      apiRequest<Result[]>("/search/suggestions?" + params, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]) })
        .then(({ data }) => { if (active) setState({ key, rows: data ?? [], status: "ready" }); })
        .catch(() => { if (active) setState({ key, rows: [], status: "error" }); });
    }, 180);
    return () => { active = false; controller.abort(); clearTimeout(timer); };
  }, [term, scope, enabled, from, to, key]);
  return enabled && term.length >= 2 ? (state.key === key ? state : { rows: [], status: "loading" as const }) : { rows: [], status: "idle" as const };
}

export function SuggestionInput({ scope, onChange, onFocus, onBlur, ...props }: InputHTMLAttributes<HTMLInputElement> & { scope: Scope }) {
  const {t}=useLanguage();
  const [text,setText]=useState("");
  const [focused,setFocused]=useState(false);
  const {rows,status}=useSuggestions(typeof props.value==="string"?props.value:text,scope,focused);
  return <SmartField {...props} onChange={onChange} onFocus={onFocus} onBlur={onBlur} onText={setText} onActive={setFocused}
    labels={{title:t("search"),loading:t("masterLoading"),empty:t("masterEmpty"),error:t("masterFailure")}}
    options={rows.map(row=>({value:row.name,detail:t(kinds[row.kind]??"entries")}))} loading={status==="loading"} failed={status==="error"}/>;
}

export function LocalSearchInput({values,...props}:InputHTMLAttributes<HTMLInputElement>&{values:string[]}){
  const {t}=useLanguage();
  const [term,setTerm]=useState("");
  const q=term.trim().toLocaleLowerCase();
  return <SmartField {...props} onText={setTerm} onActive={()=>undefined}
    labels={{title:t("search"),loading:t("masterLoading"),empty:t("masterEmpty"),error:t("masterFailure")}}
    options={values.filter(value=>value.toLocaleLowerCase().includes(q)).map(value=>({value}))}/>;
}

export function monthRange(month: string): DateRange | undefined {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return;
  const [year, number] = month.split("-").map(Number);
  const next = new Date(month + "-01T00:00:00Z");
  if (!Number.isFinite(next.getTime()) || year < 1000) return;
  next.setUTCMonth(number);
  next.setUTCDate(0);
  return { from: month + "-01", to: next.toISOString().slice(0,10) };
}

export function SearchMonth({ from, to }: { from: string; to: string }) {
  const { t } = useLanguage();
  return <><label className="min-w-0 space-y-1 text-xs font-medium">
    <span>{t("searchMonth")}</span>
    <input type="month" className="entry-control" onChange={event => {
      const range = monthRange(event.currentTarget.value);
      const form = event.currentTarget.form;
      const start = form?.elements.namedItem(from);
      const end = form?.elements.namedItem(to);
      if (start instanceof HTMLInputElement) start.value = range?.from ?? "";
      if (end instanceof HTMLInputElement) end.value = range?.to ?? "";
    }} />
  </label><DatePresets from={from} to={to}/></>;
}

export function DatePresets({from,to}:{from:string;to:string}){
  const {t}=useLanguage();
  const options={today:"carateToday",yesterday:"carateYesterday",week:"carateWeek",month:"carateMonth",previous:"finPreviousMonth"} as const;
  return <label className="min-w-0 text-xs">{t("caratePeriod")}<select className="entry-control" defaultValue="" onChange={event=>{
    const chosen=event.currentTarget.value;
    const start=new Date(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date())+"T00:00:00Z");
    const end=new Date(start);
    if(chosen==="yesterday"){start.setUTCDate(start.getUTCDate()-1);end.setUTCDate(end.getUTCDate()-1);}
    if(chosen==="week")start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
    if(chosen==="month")start.setUTCDate(1);
    if(chosen==="previous"){start.setUTCDate(1);start.setUTCMonth(start.getUTCMonth()-1);end.setUTCDate(0);}
    const form=event.currentTarget.form;
    for(const [name,date] of [[from,start],[to,end]] as const){
      const field=form?.elements.namedItem(name);
      if(field instanceof HTMLInputElement){
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")?.set?.call(field,chosen?date.toISOString().slice(0,10):"");
        field.dispatchEvent(new Event("input",{bubbles:true}));
        field.dispatchEvent(new Event("change",{bubbles:true}));
      }
    }
    event.currentTarget.value="";
  }}><option value="">—</option>{Object.entries(options).map(([key,label])=><option key={key} value={key}>{t(label)}</option>)}</select></label>;
}

function textRange(query: string, locale: string): DateRange | undefined {
  if (/^\d{4}-\d{2}-\d{2}$/.test(query)) {
    const date = new Date(query + "T00:00:00Z");
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === query) return { from: query, to: query };
  }
  const raw = monthRange(query);
  if (raw) return raw;
  const year = new Intl.DateTimeFormat("en-IN", { year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date());
  const term = query.trim().toLocaleLowerCase();
  for (let month = 1; month <= 12; month++) {
    const day = new Date(Date.UTC(2020, month - 1, 1));
    const names = [locale + "-IN", "en-IN"].flatMap(language => (["long", "short"] as const).map(length =>
      new Intl.DateTimeFormat(language, { month: length, timeZone: "UTC" }).format(day).toLocaleLowerCase()));
    for (const name of names) {
      if (term === name || term.startsWith(name + " ") && /^\d{4}$/.test(term.slice(name.length + 1))) {
        return monthRange((term === name ? year : term.slice(name.length + 1)) + "-" + String(month).padStart(2,"0"));
      }
    }
  }
}

export function GlobalSearch({ base, canViewHistory, canViewGoodsLedger, pages }: { base: string; canViewHistory: boolean; canViewGoodsLedger: boolean; pages?:{href:string;label:string}[] }) {
  const { t, language } = useLanguage();
  const pathname = usePathname();
  const modal = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const id = useId();
  const range = textRange(query.trim(), language);
  const { rows, status } = useSuggestions(query, "all", open, range);
  useEffect(() => {
    modal.current?.close();
  }, [pathname]);
  function href(row: Result) {
    if (row.kind === "receipt" || row.kind === "payment") {
      const report = base + (row.kind === "receipt" ? "/aavak-report" : "/javak-report");
      const destination = pages?.some(page => page.href === report) ? report : base + "/reports";
      return destination + "?q=" + encodeURIComponent(row.name);
    }
    if (row.kind === "purchase" || row.kind === "sale") return base + "/" + (row.kind === "purchase" ? "purchases" : "sales") + "/entries/" + row.id;
    if (row.kind === "waste") return base + "/balance-items?id=" + row.id;
    if (row.kind === "lot") return base + "/goods-flow?lot=" + row.id;
    if (row.kind === "goods") return base + (canViewGoodsLedger ? "/goods-ledger/" + row.id : "/goods?q=" + encodeURIComponent(row.name));
    return base + "/party-ledger/" + row.id;
  }
  const closeFor = (event: MouseEvent<HTMLAnchorElement>, target: string) => {
    modal.current?.close();
    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && target.startsWith(pathname + "?")) {
      event.preventDefault();
      window.location.assign(target);
    }
  };
  const date = new Intl.DateTimeFormat(language + "-IN", { dateStyle: "medium", timeZone: "UTC" });
  return <>
    <button data-global-search type="button" className="entry-button max-sm:!px-2" aria-label={t("globalSearch")} title={t("globalSearch")} onClick={() => {
      setQuery(""); setOpen(true); modal.current?.showModal();
      modal.current?.querySelector("input")?.focus();
    }}><Search className="size-4" aria-hidden /></button>
    <dialog ref={modal} aria-labelledby={id} onClose={() => setOpen(false)} onKeyDown={event=>moveResults(event,modal.current)}
      className="fixed inset-0 m-auto max-h-[min(40rem,calc(100dvh-2rem))] w-[min(34rem,calc(100vw-2rem))] overflow-auto rounded-xl border border-blue-100 bg-white p-4 text-[#123D63] shadow-xl backdrop:bg-slate-900/45">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id={id} className="font-semibold">{t("globalSearch")}</h2>
        <button type="button" className="entry-button" onClick={() => modal.current?.close()}>{t("close")}</button>
      </div>
      <input type="search" className="entry-control" aria-label={t("globalSearch")} placeholder={t("globalSearchHint")}
        autoComplete="off" maxLength={120} value={query} onChange={event => setQuery(event.target.value)} />
      {status === "loading" && <p role="status" className="mt-2 text-sm">{t("masterLoading")}</p>}
      {status === "error" && <p role="alert" className="mt-2 text-sm text-red-700">{t("masterFailure")}</p>}
      {status === "ready" && !rows.length && !(pages??[]).some(page=>page.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) && <p className="mt-2 text-sm">{t("masterEmpty")}</p>}
      {range && canViewHistory && <Link data-search-result className="entry-button mt-2" onClick={event => closeFor(event, base + "/edit-entries?" + new URLSearchParams(range))} href={base + "/edit-entries?" + new URLSearchParams(range)}>{t("searchDateHistory")}</Link>}
      <ul className="mt-2 divide-y divide-blue-100">
        {(pages??[]).filter(page=>!query.trim()||page.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map(page=><li key={page.href}><Link data-search-result className="block rounded px-2 py-1.5 text-sm hover:bg-blue-50 focus:bg-blue-100" href={page.href} onClick={event=>closeFor(event,page.href)}>{page.label}</Link></li>)}
        {rows.map(row => <li key={row.kind + row.id}>
          <Link data-search-result href={href(row)} onClick={event => closeFor(event, href(row))} className="block rounded px-2 py-1.5 text-sm hover:bg-[#EAF4FC]">
            <span className="font-semibold">{row.name}</span>
            <span className="ms-2 text-xs text-slate-600">{t(kinds[row.kind] ?? "entries")}{row.date && " · " + date.format(new Date(row.date))}</span>
          </Link>
        </li>)}
      </ul>
    </dialog>
  </>;
}

