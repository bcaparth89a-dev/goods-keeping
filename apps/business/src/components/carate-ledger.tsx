"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Boxes } from "lucide-react";
import { HelpIcon } from "@/components/help-icon";
import { useLanguage } from "@/components/language-selector";
import { SuggestionInput } from "@/components/search-suggestions";
import { useOwnerContext } from "@/context/owner-context";
import { usePartnerContext } from "@/context/partner-context";
import { apiRequest } from "@/lib/api-client";
import type { CarateType } from "@/types/purchase";
import type { Message } from "@/lib/i18n";

type Movement = {
  id:number; direction:"GIVEN"|"RECEIVED"; carateType:CarateType; quantity:number;
  originalDate:string; originalTime:string; createdAt:string; updatedAt:string; reversedAt?:string;
  lineId:string; rowNumber:number; customer:string; goods:string; customerId:string; goodId:string;
  invoiceId:string; invoiceNumber:number; invoiceDate:string; invoiceTime:string; runningBalance:string;
};
type Ledger = {
  rows:Movement[]; count:number; pageSize:number; links:{goods:boolean;party:boolean};
  customer?:{name:string;mobile?:string;address?:string};
  summary:{carateType:CarateType;given:string;received:string;outstanding:string}[];
};
const types = ["CHINA","MARKA"] as const;
const periods = {all:"carateAll",today:"carateToday",yesterday:"carateYesterday",week:"carateWeek",month:"carateMonth",custom:"carateCustom"} as const;
type Period = keyof typeof periods;
const ist = "Asia/Kolkata";
const link = "font-semibold text-[#1e60a3] underline underline-offset-2";
const shortDate = (date:Date) => date.toISOString().slice(0,10);

function range(period:Period):Record<string,string> {
  const today = new Date(new Intl.DateTimeFormat("en-CA",{timeZone:ist}).format(new Date())+"T00:00:00Z");
  const start = new Date(today);
  if (period === "yesterday") start.setUTCDate(start.getUTCDate()-1);
  if (period === "week") start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
  if (period === "month") start.setUTCDate(1);
  return period === "all" || period === "custom" ? {} : {from:shortDate(start),to:shortDate(period==="yesterday" ? start : today)};
}
export function CarateLedger({ owner }: {owner:boolean}) {
  const scope = useSearchParams();
  const { t,language } = useLanguage();
  const left = useOwnerContext();
  const partner = usePartnerContext();
  const { business,user } = owner ? left : partner;
  const allowed = owner || partner.permissions.includes("sales:view");
  const base = owner ? "/owner" : "/partner";
  const customerId = scope.get("customerId");
  const goodId = scope.get("goodId");
  const invoiceId = scope.get("invoiceId");
  const [filters,setFilters] = useState<Record<string,string>>({});
  const [period,setPeriod] = useState<Period>("all");
  const [page,setPage] = useState(1);
  const locale=language+"-IN";
  const day = new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"});
  const clock = new Intl.DateTimeFormat(locale,{timeStyle:"medium",timeZone:ist});
  const stamp = new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"medium",timeZone:ist});
  const number = new Intl.NumberFormat(locale);
  const { data,isPending,isError } = useQuery({
    queryKey:["carates",business?.id,user?.id,customerId,goodId,invoiceId,filters,page],
    enabled:allowed && Boolean(business?.id), staleTime:0,
    queryFn:async()=>{
      const search = new URLSearchParams({...filters,page:String(page)});
      if (customerId) search.set("customerId",customerId);
      if (goodId) search.set("goodId",goodId);
      if (invoiceId) search.set("invoiceId",invoiceId);
      const { data } = await apiRequest<Ledger>("/carates?"+search);
      if (!data) throw Error("Missing Carate history");
      return data;
    },
  });
  function apply(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values=Object.fromEntries([...new FormData(event.currentTarget)].flatMap(([key,value])=>
      String(value).trim() ? [[key,String(value).trim()]] : []));
    setFilters({...values,...range(period)});
    setPage(1);
  }
  if (!allowed) return <p className="p-4">{t("masterDenied")}</p>;
  const headings:Message[] = ["serial","date","time","ledgerInvoice","CUSTOMER","goodsName","carateType","carateGiven","carateReceived",
    ...(customerId ? ["partyRunning" as const] : []),"ledgerStatus","actions"];
  const current = data?.rows[0];
  const last = Math.max(1,Math.ceil((data?.count ?? 0)/(data?.pageSize ?? 25)));
  return <main className="mx-auto w-full min-w-0 max-w-[1536px] space-y-3 p-3 sm:p-5">
    <header className="entry-panel flex flex-wrap items-center gap-2 p-3 text-[#123d63]">
      <Boxes className="size-5" aria-hidden/><h1 className="text-lg font-semibold">{t("carateManagement")}</h1><HelpIcon topic="carateManagement"/>
      {(customerId || goodId || invoiceId) && <Link className={link+" ms-auto text-xs"} href={base+"/carates"} onClick={()=>setPage(1)}>{t("carateResetScope")}</Link>}
    </header>
    {(data?.customer || (goodId && current) || (invoiceId && current)) && <section className="entry-panel flex flex-wrap items-center gap-3 p-3 text-sm">
      {data?.customer && <>
        <strong>{data.customer.name}</strong><span>{data.customer.mobile}</span><span className="break-words">{data.customer.address}</span>
        {data.links.party && <Link className={link} href={base+"/party-ledger/"+customerId}>{t("partyLedger")}</Link>}
      </>}
      {goodId && current && <strong>{current.goods}</strong>}
      {invoiceId && current && <strong>{t("ledgerInvoice")} #{current.invoiceNumber} · {day.format(new Date(current.invoiceDate))} · {clock.format(new Date(current.invoiceTime))}</strong>}
    </section>}
    <form className="entry-panel grid grid-cols-2 items-end gap-2 p-3 text-xs sm:grid-cols-4 lg:grid-cols-6" onSubmit={apply}>
      <label className="min-w-0">{t("carateSearch")}<SuggestionInput className="entry-control" name="search" scope="all" maxLength={160}/></label>
      <label className="min-w-0">{t("CUSTOMER")}<SuggestionInput className="entry-control" name="customer" scope="customer" maxLength={160}/></label>
      <label className="min-w-0">{t("goodsName")}<SuggestionInput className="entry-control" name="goods" scope="goods" maxLength={160}/></label>
      <label className="min-w-0">{t("carateType")}<select className="entry-control" name="type"><option value="">{t("allContacts")}</option>
        {types.map(type=><option key={type} value={type}>{t(`carate${type}`)}</option>)}</select></label>
      <label className="min-w-0">{t("caratePeriod")}<select className="entry-control" value={period} onChange={e=>setPeriod(e.target.value as Period)}>
        {(Object.keys(periods) as Period[]).map(key=><option key={key} value={key}>{t(periods[key])}</option>)}</select></label>
      {period==="custom" && <><label className="min-w-0">{t("ledgerFrom")}<input className="entry-control" type="date" name="from"/></label>
        <label className="min-w-0">{t("ledgerTo")}<input className="entry-control" type="date" name="to"/></label></>}
      <label className="min-w-0">{t("carateFromTime")}<input className="entry-control" name="fromTime" type="time"/></label>
      <label className="min-w-0">{t("carateToTime")}<input className="entry-control" name="toTime" type="time"/></label>
      <label className="min-w-0">{t("ledgerSort")}<select className="entry-control" name="sort">
        <option value="newest">{t("ledgerNewest")}</option><option value="oldest">{t("ledgerOldest")}</option>
        <option value="latestTime">{t("carateLatestTime")}</option><option value="earliestTime">{t("carateEarliestTime")}</option>
      </select></label>
      <div className="flex items-center gap-2"><button className="entry-button entry-button-primary">{t("ledgerApply")}</button><HelpIcon topic="helpDateFilters"/></div>
    </form>
    {data && <section className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {types.map(type=>{
        const totals=data.summary.find(item=>item.carateType===type);
        const outstanding=Number(totals?.outstanding ?? 0);
        return <dl className="entry-panel p-3 text-xs" key={type}>
          <div className="mb-2 flex items-center gap-1 font-semibold text-[#123d63]">{t(`carate${type}`)} <HelpIcon topic="carateBalancesHelp"/></div>
          <div className="grid grid-cols-3 gap-2">
            <div><dt>{t("carateGivenTotal")}</dt><dd className="font-semibold">{number.format(Number(totals?.given ?? 0))}</dd></div>
            <div><dt>{t("carateReceivedTotal")}</dt><dd className="font-semibold">{number.format(Number(totals?.received ?? 0))}</dd></div>
            <div><dt>{t(outstanding<0 ? "carateExcess" : "carateOutstanding")}</dt><dd className="font-semibold">{number.format(Math.abs(outstanding))}</dd></div>
          </div>
        </dl>;
      })}
    </section>}
    <div className="invoice-scroll entry-panel min-w-0" tabIndex={0} role="region" aria-label={t("carateManagement")}>
      <table className="invoice-grid goods-ledger-grid whitespace-nowrap">
        <thead><tr>{headings.map(label=><th key={label} scope="col">{t(label)}</th>)}</tr></thead>
        <tbody>{data?.rows.map(row=>{
          const invoice=base+"/sales/entries/"+row.invoiceId;
          return <tr className="invoice-item" key={row.id}>
            <td>{row.id}</td><td>{day.format(new Date(row.originalDate))}</td>
            <td className="tabular-nums">{clock.format(new Date(row.originalTime))}</td>
            <td><Link className={link} href={invoice}>#{row.invoiceNumber}</Link></td>
            <td><Link className={link} href={base+"/carates?customerId="+row.customerId} onClick={()=>setPage(1)}>{row.customer}</Link></td>
            <td><Link className={link} href={base+"/carates?goodId="+row.goodId} onClick={()=>setPage(1)}>{row.goods}</Link>
              {data.links.goods && <Link className="ms-2 text-xs text-[#1e60a3]" href={base+"/goods-ledger/"+row.goodId}>{t("goodsLedger")}</Link>}</td>
            <td><span className={"rounded px-2 py-0.5 text-xs "+(row.carateType==="CHINA"?"bg-blue-100 text-blue-900":"bg-indigo-100 text-indigo-900")}>{t(`carate${row.carateType}`)}</span></td>
            <td className="text-end tabular-nums">{row.direction==="GIVEN"?number.format(row.quantity):"—"}</td>
            <td className="text-end tabular-nums">{row.direction==="RECEIVED"?number.format(row.quantity):"—"}</td>
            {customerId && <td className="text-end tabular-nums">{number.format(Number(row.runningBalance))}</td>}
            <td>{t(row.reversedAt?"ledgerReversed":"completed")}</td>
            <td><Link className={link} href={invoice+"#sale-line-"+row.lineId}>{t("ledgerOpen")} · {row.rowNumber}</Link>
              <details className="mt-1 text-xs"><summary className="cursor-pointer">{t("carateRowHistory")}</summary>
                <p>{t("carateInvoiceDate")} · {day.format(new Date(row.invoiceDate))}</p>
                <p>{t("carateInvoiceTime")} · {clock.format(new Date(row.invoiceTime))}</p>
                <p>{t("carateCreated")} · {stamp.format(new Date(row.createdAt))}</p>
                <p>{t("carateUpdated")} · {stamp.format(new Date(row.updatedAt))}</p>
              </details></td>
          </tr>;
        })}
        {!data?.rows.length && <tr><td className="p-4 text-center" colSpan={headings.length}>{t(isPending?"ledgerLoading":isError?"ledgerLoadError":"ledgerEmpty")}</td></tr>}</tbody>
      </table>
    </div>
    {data && <div className="flex items-center gap-2 text-xs">
      <span className="me-auto">{t("ledgerRecordCount")} · {data.count}</span>
      <button className="entry-button" disabled={page===1} onClick={()=>setPage(page-1)}>{t("previous")}</button>
      <span>{page} / {last}</span>
      <button className="entry-button" disabled={page>=last} onClick={()=>setPage(page+1)}>{t("next")}</button>
    </div>}
  </main>;
}
