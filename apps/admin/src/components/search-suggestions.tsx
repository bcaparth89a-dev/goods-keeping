"use client";

import { SmartField,moveResults } from "@help/smart-field";
import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { usePathname } from "next/navigation";
import { apiRequest } from "@/lib/api-client";

type Scope = "all" | "business" | "users" | "activities";
type Hit = { id: string; name: string; kind: string; detail?: string; date?: string };
const labels: Record<string, string> = {
  business: "Business", users: "User", goods: "Goods", SUPPLIER: "Supplier", CUSTOMER: "Customer", BOTH: "Supplier and customer",
  contacts: "Contact", purchase: "Purchase", sale: "Sale", waste: "Balance Item", lot: "Stock lot", activities: "Activity",
};

function dates(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(value + "T00:00:00Z");
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value) return { from: value, to: value };
  }
  const named = value.toLowerCase().match(/^([a-z]+)(?: (\d{4}))?$/);
  let month = value.trim();
  if (named) {
    const months = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat("en-IN", { month: "long", timeZone: "UTC" })
      .format(new Date(Date.UTC(2020, i, 1))).toLowerCase());
    const index = months.findIndex(name => name === named[1] || name.slice(0, 3) === named[1]);
    if (index >= 0) {
      const year = named[2] ?? new Intl.DateTimeFormat("en-IN", { year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date());
      month = year + "-" + String(index + 1).padStart(2, "0");
    }
  }
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return undefined;
  const first = new Date(month + "-01T00:00:00Z");
  first.setUTCMonth(first.getUTCMonth() + 1, 0);
  return { from: month + "-01", to: first.toISOString().slice(0, 10) };
}

function useAdminSuggestions(value: string, scope: Scope, open: boolean, business?: string) {
  const q = value.trim().slice(0, 120);
  const range = business ? dates(q) : undefined;
  const from = range?.from;
  const to = range?.to;
  const key = JSON.stringify([q, scope, business]);
  const [result, setResult] = useState<{ key: string; rows: Hit[]; failed?: boolean }>();
  useEffect(() => {
    if (!open || q.length < 2) return;
    let active = true;
    const timer = window.setTimeout(() => {
      const args = new URLSearchParams({ q, scope, ...(business && { business }), ...(from && { from }), ...(to && { to }) });
      apiRequest<Hit[]>("/admin/search/suggestions?" + args)
        .then(({ data }) => { if (active) setResult({ key, rows: data ?? [] }); })
        .catch(() => { if (active) setResult({ key, rows: [], failed: true }); });
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [key, q, open, scope, business, from, to]);
  return {
    rows: open && result?.key === key ? result.rows : [],
    failed: open && result?.key === key && result.failed,
    loading: open && q.length >= 2 && result?.key !== key,
  };
}

export function AdminSuggestionInput({ scope, onChange, onFocus, onBlur, ...props }: InputHTMLAttributes<HTMLInputElement> & { scope: Scope }) {
  const [query,setQuery]=useState("");
  const [open,setOpen]=useState(false);
  const {rows,loading,failed}=useAdminSuggestions(typeof props.value==="string"?props.value:query,scope,open);
  return <SmartField {...props} onChange={onChange} onFocus={onFocus} onBlur={onBlur} onText={setQuery} onActive={setOpen}
    labels={{title:"Search",loading:"Searching…",empty:"No matching records.",error:"Search unavailable."}}
    options={rows.map(row=>({value:row.name,detail:labels[row.kind]}))} loading={loading} failed={failed}/>;
}

export function AdminLocalSearchInput({query,onQuery,values,label}:{query:string;onQuery:(query:string)=>void;values:string[];label:string}) {
  const options=[...new Set(values)].filter(value=>value.toLowerCase().includes(query.trim().toLowerCase())).slice(0,8);
  return <SmartField type="search" value={query} onText={onQuery} aria-label={label} placeholder={label}
    className="w-full rounded-lg border border-blue-100 px-3 py-2 text-sm sm:max-w-sm"
    labels={{title:label,loading:"Searching…",empty:"No matching records.",error:"Search unavailable."}}
    options={options.map(value=>({value}))}/>;
}

export function AdminGlobalSearch() {
  const modal = useRef<HTMLDialogElement>(null);
  const title = useId();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [business, setBusiness] = useState<{ id: string; name: string }>();
  const { rows, loading, failed } = useAdminSuggestions(query, "all", open, business?.id);
  useEffect(() => { modal.current?.close(); }, [path]);
  return <>
    <button data-global-search type="button" aria-label="Search Admin Portal" title="Search Admin Portal"
      className="rounded-md border border-blue-100 p-2 text-[#123D63] hover:bg-blue-50"
      onClick={() => { setQuery(""); setBusiness(undefined); setOpen(true); modal.current?.showModal(); modal.current?.querySelector("input")?.focus(); }}><Search className="size-4" aria-hidden /></button>
    <dialog ref={modal} aria-labelledby={title} onClose={() => setOpen(false)} onKeyDown={event=>moveResults(event,modal.current)}
      className="fixed inset-0 m-auto max-h-[min(40rem,calc(100dvh-2rem))] w-[min(34rem,calc(100vw-2rem))] overflow-auto rounded-xl border border-blue-100 bg-white p-4 text-[#123D63] shadow-xl backdrop:bg-slate-900/45">
      <div className="mb-2 flex items-center justify-between gap-2"><h2 id={title} className="font-semibold">Search Admin Portal</h2>
        <button type="button" className="rounded border border-blue-100 px-2 py-1 text-sm" onClick={() => modal.current?.close()}>Close</button>
      </div>
      <input type="search" aria-label="Search Admin Portal" placeholder={business ? "Supplier, customer, goods, invoice no., or month" : "Search businesses or users"}
        autoComplete="off" maxLength={120} className="w-full rounded-md border border-blue-200 px-3 py-2 text-sm"
        value={query} onChange={event => setQuery(event.target.value)} />
      {business ? <div className="mt-2 flex items-center gap-2 text-xs"><strong>{business.name}</strong>
        <button type="button" className="underline" onClick={() => { setBusiness(undefined); setQuery(""); }}>Change business</button></div>
        : <p className="mt-2 text-xs text-slate-600">Choose a business result to search its contacts, goods, invoices, or months.</p>}
      {loading && <p role="status" className="mt-2 text-sm">Searching…</p>}
      {failed && <p role="alert" className="mt-2 text-sm text-red-700">Search unavailable. Try again.</p>}
      {!loading && !failed && query.trim().length >= 2 && !rows.length && <p className="mt-2 text-sm">No matching records.</p>}
      <ul className="mt-2 divide-y divide-blue-100">
        {!business&&[["Dashboard","dashboard"],["Businesses","businesses"],["Register business","businesses/new"],["User management","users"],["Accounting partners","partners"],["Business analytics","analytics"],["Business hierarchy","hierarchy"],["Annual maintenance","maintenance"],["Reports","reports"],["Activity logs","activities"],["Business setup and migration","setup"],["Backup and restore","backup"],["Tab permissions","permissions"],["Notifications","notifications"],["My profile","profile"]].filter(([label])=>label.toLowerCase().includes(query.trim().toLowerCase())).map(([label,route])=><li key={route}><Link data-search-result href={"/admin/"+route} className="block rounded px-2 py-1.5 text-sm hover:bg-blue-50 focus:bg-blue-100" onClick={()=>modal.current?.close()}>{label}</Link></li>)}
        {rows.map(row => <li className="flex items-center justify-between gap-2 px-2 py-2 text-sm" key={row.kind + row.id}>
          <div className="min-w-0 break-words"><strong>{row.name}</strong>
            <p className="text-xs text-slate-600">{labels[row.kind] ?? row.kind}{row.detail ? " · " + row.detail : ""}{row.date ? " · " + row.date.slice(0, 10) : ""}</p></div>
          {row.kind === "business" && <>
            <button data-search-result type="button" className="shrink-0 rounded border border-blue-100 px-2 py-1 text-xs" onClick={() => { setBusiness(row); setQuery(""); modal.current?.querySelector("input")?.focus(); }}>Search this business</button>
            <Link data-search-result className="shrink-0 text-xs underline" href={"/admin/businesses/" + row.id} onClick={() => modal.current?.close()}>View</Link>
          </>}
          {row.kind === "users" && <Link data-search-result className="shrink-0 text-xs underline" href={"/admin/users?q=" + encodeURIComponent(row.name)} onClick={() => modal.current?.close()}>View</Link>}
        </li>)}
      </ul>
    </dialog>
  </>;
}

