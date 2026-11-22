"use client";
import { useQuery } from "@tanstack/react-query";
import { useState,type FormEvent } from "react";
import Link from "next/link";
import { SuggestionInput } from "@/components/search-suggestions";
import { apiRequest } from "@/lib/api-client";
import { useLanguage } from "@/components/language-selector";
import type { Message } from "@/lib/i18n";

type Event={id:string;actorName:string;actorRole:string;module:string;action:string;createdAt:string;reference:number|null;entityType?:string;entityId?:string;
  metadata?:{before?:unknown;after?:unknown};ipAddress?:string;userAgent?:string};
type Events={items:Event[];pagination:{total:number;totalPages:number}};
type Summary={total:number;owner:number;partner:number;today:number;modules:string[];actions:string[]};
const input="entry-control";
const button="entry-button";
const periods={all:"carateAll",today:"carateToday",yesterday:"carateYesterday",week:"carateWeek",month:"carateMonth",previous:"finPreviousMonth",custom:"carateCustom"} as const;
const modules:Record<string,Message>={sales:"sale",purchases:"purchaseProduct",inventory:"inventoryDashboard",contacts:"contactsMaster",users:"teamPartners",
  accounting:"finReports",permissions:"teamTabs",auth:"teamSecurity"};
const fieldLabels:Record<string,Message>={name:"teamName",email:"teamEmail",phone:"mobile",quantity:"quantity",weight:"weight",rate:"rate",
  status:"teamStatus",serialNumber:"serial",invoiceDate:"date",postedOn:"date",note:"note",amount:"amount",tabs:"teamTabs",permissions:"permissions",
  isActive:"teamActive",accountId:"finAccount",reference:"finReference",lines:"lines"};
function eventLabel(action:string):Message{
  const code=action.toLowerCase();
  if(/failed|denied|rejected/.test(code))return "teamEventDenied";
  if(/login/.test(code))return "teamEventLogin";
  if(/logout/.test(code))return "teamEventLogout";
  if(/password/.test(code))return "teamEventPassword";
  if(/permissions|tab_access/.test(code))return "teamEventPermissions";
  if(/status/.test(code))return "teamEventStatus";
  if(/cancel|archive|delete|removed|reverse/.test(code))return "teamEventCancel";
  if(/create|post/.test(code))return "teamEventCreate";
  if(/edit|update|correct|change|approve|reconcil/.test(code))return "teamEventEdit";
  return "teamEventOther";
}
function range(preset:string){
  const local=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date());
  const start=new Date(local+"T00:00:00Z"),end=new Date(start);
  if(preset==="yesterday"){start.setUTCDate(start.getUTCDate()-1);end.setUTCDate(end.getUTCDate()-1);}
  if(preset==="week")start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
  if(preset==="month")start.setUTCDate(1);
  if(preset==="previous"){start.setUTCDate(1);start.setUTCMonth(start.getUTCMonth()-1);end.setUTCDate(0);}
  return ["today","yesterday","week","month","previous"].includes(preset)?{startDate:start.toISOString().slice(0,10),endDate:end.toISOString().slice(0,10)}:{};
}
async function load<T>(path:string){
  const response=await apiRequest<T>(path);
  if(!response.data)throw Error("Missing audit data");
  return response.data;
}
function compare(before:unknown,after:unknown,path:string[]):{path:string[];before:unknown;after:unknown}[]{
  if(JSON.stringify(before)===JSON.stringify(after))return [];
  const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object";
  if((record(before)||record(after))&&path.length<4){
    const a=record(before)?before:{},b=record(after)?after:{};
    return [...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>!["updatedAt","requestId","businessId"].includes(k))
      .flatMap(k=>compare(a[k],b[k],[...path,k]));
  }
  return [{path,before,after}];
}
export default function ActivitiesPage(){
  const {t,language}=useLanguage();
  const [page,setPage]=useState(1);
  const [preset,setPreset]=useState("all");
  const [filters,setFilters]=useState<Record<string,string>>({});
  const [formKey,setFormKey]=useState(0);
  const [open,setOpen]=useState<string>();
  const [error,setError]=useState<Message>();
  const [exporting,setExporting]=useState(false);
  const summary=useQuery({queryKey:["team-activity-summary"],queryFn:()=>load<Summary>("/business/activities/summary")});
  const partners=useQuery({queryKey:["business-team"],queryFn:()=>load<{id:string;name:string}[]>("/business/partners")});
  const result=useQuery({queryKey:["team-activity",page,filters],queryFn:()=>load<Events>("/business/activities?"+new URLSearchParams({...filters,page:String(page)}))});
  const detail=useQuery({queryKey:["team-activity-detail",open],enabled:!!open,queryFn:()=>load<Event>("/business/activities/"+open)});
  const dates=new Intl.DateTimeFormat(language,{dateStyle:"medium",timeZone:"Asia/Kolkata"});
  const times=new Intl.DateTimeFormat(language,{timeStyle:"medium",timeZone:"Asia/Kolkata"});
  const role=(r:string)=>r==="OWNER"?t("owner"):r==="ACCOUNTING_PARTNER"?t("partner"):r;
  const moduleLabel=(m:string)=>t(modules[m]??"teamModule");
  const description=(e:Event)=>moduleLabel(e.module)+" · "+t(eventLabel(e.action));
  const value=(v:unknown)=>v==null?"—":typeof v==="boolean"?t(v?"yes":"no"):typeof v==="string"?v:JSON.stringify(v);
  function apply(form:FormEvent<HTMLFormElement>){
    form.preventDefault();
    const fields=Object.fromEntries([...new FormData(form.currentTarget)].filter(([,v])=>String(v).trim()).map(([k,v])=>[k,String(v)]));
    if(preset==="custom"&&fields.startDate&&fields.endDate&&fields.startDate>fields.endDate||
       fields.fromTime&&fields.toTime&&fields.fromTime>fields.toTime){setError("partyBadDates");return;}
    setFilters({...fields,...range(preset)} as Record<string,string>);setPage(1);setError(undefined);
  }
  async function exportRows(){
    setExporting(true);setError(undefined);
    try{
      const url=(n:number)=>"/business/activities?"+new URLSearchParams({...filters,page:String(n),limit:"100"});
      const first=await load<Events>(url(1));
      if(first.pagination.total>1000){setError("partyExportLimit");return;}
      const all=[...first.items];
      for(let p=2;p<=first.pagination.totalPages;p++)all.push(...(await load<Events>(url(p))).items);
      const table=[
        (["date","time","teamName","teamRole","teamAction","teamModule","teamReference","teamDescription"] as Message[]).map(t),
        ...all.map(x=>[dates.format(new Date(x.createdAt)),times.format(new Date(x.createdAt)),x.actorName,role(x.actorRole),t(eventLabel(x.action)),moduleLabel(x.module),String(x.reference??x.entityId??""),description(x)]),
      ];
      const quote=(v:string)=>'"'+(/^[\s]*[=+\-@]/.test(v)?"'"+v:v).replaceAll('"','""')+'"';
      const object=URL.createObjectURL(new Blob(["\uFEFF",table.map(row=>row.map(quote).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
      const link=document.createElement("a");link.href=object;link.download="activity-logs.csv";link.click();setTimeout(()=>URL.revokeObjectURL(object),1000);
    }catch{setError("ledgerLoadError");}finally{setExporting(false);}
  }
  const record=detail.data;
  const changes=record?compare(record.metadata?.before,record.metadata?.after,[]):[];
  const related=record?.entityId&&(record.entityType==="sales_invoice"?"/owner/sales/entries/":record.entityType==="purchase_invoice"?"/owner/purchases/entries/":null);
  return <main className="mx-auto w-full max-w-[1536px] space-y-3 p-3 text-sm sm:p-5">
    <h1 className="entry-panel p-3 text-xl font-semibold">{t("teamActivity")}</h1>
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">{([["teamTotalEvents","total"],["teamOwnerEvents","owner"],["teamPartnerEvents","partner"],["teamTodayEvents","today"]] as const).map(([key,field])=>
      <div key={key} className="entry-panel p-3"><dt className="text-xs">{t(key)}</dt><dd className="font-semibold">{summary.data?.[field]??"—"}</dd></div>)}</dl>
    <form key={formKey} onSubmit={apply} className="entry-panel grid grid-cols-2 items-end gap-2 p-3 text-xs sm:grid-cols-4 xl:grid-cols-6">
      <label>{t("search")}<SuggestionInput scope="activities" className={input} name="search" type="search" maxLength={160}/></label>
      <label>{t("teamRole")}<select className={input} name="role"><option value="">{t("allContacts")}</option><option value="OWNER">{t("owner")}</option><option value="ACCOUNTING_PARTNER">{t("partner")}</option></select></label>
      <label>{t("teamPartners")}<select className={input} name="userId"><option value="">{t("allContacts")}</option>{partners.data?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>{t("teamModule")}<select className={input} name="module"><option value="">{t("allContacts")}</option>{summary.data?.modules.map(m=><option key={m} value={m}>{moduleLabel(m)}</option>)}</select></label>
      <label>{t("teamAction")}<select className={input} name="action"><option value="">{t("allContacts")}</option>{summary.data?.actions.map(a=><option key={a} value={a}>{t(eventLabel(a))} · {a}</option>)}</select></label>
      <label>{t("caratePeriod")}<select className={input} value={preset} onChange={e=>setPreset(e.target.value)}>{Object.entries(periods).map(([id,key])=><option key={id} value={id}>{t(key)}</option>)}</select></label>
      {preset==="custom"&&<><label>{t("ledgerFrom")}<input name="startDate" type="date" className={input}/></label><label>{t("ledgerTo")}<input name="endDate" type="date" className={input}/></label></>}
      <label>{t("carateFromTime")}<input name="fromTime" type="time" className={input}/></label>
      <label>{t("carateToTime")}<input name="toTime" type="time" className={input}/></label>
      <div className="flex flex-wrap gap-1"><button className={button+" entry-button-primary"}>{t("ledgerApply")}</button>
        <button type="button" className={button} onClick={()=>{setFilters({});setPreset("all");setPage(1);setFormKey(formKey+1);setError(undefined);}}>{t("teamResetFilters")}</button></div>
      <button type="button" disabled={exporting} className={button} onClick={()=>void exportRows()}>{t("partyExport")}</button>
    </form>
    {error&&<p role="alert" className="text-red-700">{t(error)}</p>}
    <div className="invoice-scroll entry-panel"><table className="invoice-grid goods-ledger-grid whitespace-nowrap">
      <thead><tr>{(["serial","date","time","teamName","teamRole","teamAction","teamModule","teamReference","teamDescription","actions"] as Message[]).map(key=><th key={key}>{t(key)}</th>)}</tr></thead>
      <tbody>{result.data?.items.map((e,i)=>{
        const a=eventLabel(e.action);
        return <tr key={e.id} className="invoice-item"><td>{(page-1)*25+i+1}</td><td>{dates.format(new Date(e.createdAt))}</td><td>{times.format(new Date(e.createdAt))}</td>
          <td>{e.actorName}</td><td>{role(e.actorRole)}</td><td className={a==="teamEventCreate"?"text-emerald-700":a==="teamEventEdit"?"text-blue-700":a==="teamEventCancel"||a==="teamEventDenied"?"text-red-700":""}>{t(a)}</td>
          <td>{moduleLabel(e.module)}</td><td>{e.reference!=null?"#"+e.reference:e.entityId?.slice(0,8)??"—"}</td><td>{description(e)}</td><td><button className={button} onClick={()=>setOpen(e.id)}>{t("ledgerOpen")}</button></td></tr>;
      })}{!result.data?.items.length&&<tr><td colSpan={10} className="text-center">{t(result.isError?"ledgerLoadError":result.isPending?"ledgerLoading":"ledgerEmpty")}</td></tr>}</tbody>
    </table></div>
    <div className="flex flex-wrap items-center gap-2">
      <span className="me-auto">{t("ledgerRecordCount")} · {result.data?.pagination.total??0}</span>
      <button className={button} disabled={page<=1} onClick={()=>setPage(page-1)}>{t("previous")}</button>
      <button className={button} disabled={!result.data||page>=result.data.pagination.totalPages} onClick={()=>setPage(page+1)}>{t("next")}</button>
    </div>
    {open&&<aside className="entry-panel space-y-3 p-3" aria-label={t("ledgerOpen")}>
      <div className="flex justify-between gap-2"><h2 className="font-semibold">{record?description(record):t(detail.isError?"ledgerLoadError":"ledgerLoading")}</h2><button className={button} onClick={()=>setOpen(undefined)}>{t("close")}</button></div>
      {record&&<><p>{record.actorName} · {role(record.actorRole)} · {dates.format(new Date(record.createdAt))} · {times.format(new Date(record.createdAt))} · IST</p>
        <p>{t("teamReference")} · {related?<Link className="underline" href={related+record.entityId}>{record.reference!=null?"#"+record.reference:record.entityId}</Link>:record.entityId??"—"}</p>
        {changes.length>0&&<div className="invoice-scroll"><table className="invoice-grid goods-ledger-grid"><thead><tr>{(["teamField","teamBefore","teamAfter"] as const).map(key=><th key={key}>{t(key)}</th>)}</tr></thead><tbody>
          {changes.map(({path,before,after})=><tr key={path.join(".")}><th>{path.map(part=>fieldLabels[part]?t(fieldLabels[part]):part).join(" · ")}</th><td className="break-words">{value(before)}</td><td className="break-words">{value(after)}</td></tr>)}
        </tbody></table></div>}
        <details><summary className="cursor-pointer">{t("teamDevice")}</summary><p className="break-all">{record.ipAddress??"—"} · {record.userAgent??"—"}</p></details>
      </>}
    </aside>}
  </main>;
}
