"use client";

import { useEffect,useRef,useState,type FormEvent } from "react";
import Link from "next/link";
import { Download, History, Pencil } from "lucide-react";
import { apiRequest,getBaseUrl } from "@/lib/api-client";
import { number,time,todayIST } from "./admin-period";

type Cycle={id:string;businessId:string;businessName:string;code:string;owner:string|null;cycle:number;businessCreatedAt:string;dueDate:string;
  amount:string|null;currency:string;provided:number;paid:number;paymentDate:string|null;paymentMethod:string|null;paymentReference:string|null;notes:string;updatedAt:string};
type Summary={total:number;businesses:number;completed:number;pending:number;due:number;overdue:number;amountDue:string;received:string};
type Result={rows:Cycle[];size:number;today:string;summary:Summary};
type HistoryData={audit:{id:string;action:string;actorName:string;createdAt:string;metadata:unknown}[];reminders:{userId:string;name:string;role:string;date:string;dayNumber:number;acknowledgedAt:string|null}[]};
const defaults={q:"",cycle:"",year:"",payment:"",service:"",dueFrom:"",dueTo:"",paidFrom:"",paidTo:"",sort:"due"};
const currency=new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"});
const amount=(value:string|null)=>value===null?"Not configured":currency.format(Number(value));
function dateLabel(date:string){return date.split("-").reverse().join("-");}
function payment(row:Cycle,today:string){return row.paid?"Paid":row.dueDate<today?"Overdue":row.dueDate===today?"Due":"Pending";}
function message(error:unknown){return error instanceof Error?error.message:"The request could not be completed.";}

export function MaintenanceAdmin({business}:{business?:string}){
  const [filters,setFilters]=useState(defaults);
  const [page,setPage]=useState(1);
  const [revision,setRevision]=useState(0);
  const [response,setResponse]=useState<{key:string;data?:Result;error?:string}>();
  const [edit,setEdit]=useState<{row:Cycle;history:boolean;provided?:boolean}>();
  const [busyExport,setBusyExport]=useState(false);
  const [exportError,setExportError]=useState("");
  const params=new URLSearchParams(Object.entries(filters).filter(([,value])=>Boolean(value)));
  if(business)params.set("business",business);
  const source="/admin/maintenance?"+params.toString();
  const request=source+"&page="+page;
  const key=request+"#"+revision;
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      apiRequest<Result>(request,{signal:controller.signal,timeoutMs:20000}).then(r=>{
        if(!controller.signal.aborted)setResponse({key,data:r.data});
      }).catch(error=>{if(!controller.signal.aborted)setResponse({key,error:message(error)});});
    },180);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[key,request]);
  const data=response?.key===key?response.data:undefined;
  const error=response?.key===key?response.error:undefined;
  const summary=data?.summary;
  const pages=Math.max(1,Math.ceil((summary?.total??0)/(data?.size??25)));
  const stats=[
    ["Registered businesses",summary?.businesses],["Service completed",summary?.completed],["Service pending",summary?.pending],
    ["Due today",summary?.due],["Overdue payments",summary?.overdue],["Amount due",summary&&amount(summary.amountDue)],["Amount received",summary&&amount(summary.received)],
  ] as const;
  function update(field:keyof typeof filters,value:string){setPage(1);setFilters(current=>({...current,[field]:value}));setExportError("");}
  async function download(format:"pdf"|"xlsx",print=false){
    if(busyExport)return;
    setBusyExport(true);setExportError("");
    const popup=print?window.open("about:blank","_blank"):null;
    try{
      const response=await fetch(getBaseUrl()+source+"&format="+format,{credentials:"include",headers:{"x-portal":"admin"},signal:AbortSignal.timeout(60000)});
      if(!response.ok){
        const body=response.status<500?await response.json().catch(()=>null):null;
        throw new Error(body?.error??"Could not generate the maintenance report.");
      }
      const url=URL.createObjectURL(await response.blob());
      if(popup)popup.location.replace(url);
      else {const link=document.createElement("a");link.href=url;link.download="annual-maintenance."+format;link.click();}
      setTimeout(()=>URL.revokeObjectURL(url),60000);
    }catch(error){popup?.close();setExportError(message(error));}
    finally{setBusyExport(false);}
  }
  return <div className="admin-page">
    <header className="admin-intro"><div><h1>Annual maintenance{business?" history":""}</h1>
      <p>{business?data?.rows[0]?.businessName??"Maintenance cycles for this business.":"Manage annual service and payments across registered businesses."}</p></div>
      {business?<Link className="gk-action" href="/admin/maintenance">All businesses</Link>:<Link className="gk-action" href="/admin/hierarchy">Business hierarchy</Link>}
    </header>
    <RateSettings business={business} onSaved={()=>setRevision(value=>value+1)}/>
    <section className="gk-admin-metrics" aria-label="Maintenance totals">
      {stats.map(([label,value])=><div className="admin-panel admin-stat" key={label}><span className="text-sm font-semibold">{label}</span><strong>{typeof value==="number"?number.format(value):value??"—"}</strong></div>)}
    </section>
    <section className="admin-panel admin-pad grid gap-3">
      <div className="admin-toolrow">
        <label>Business name, code or ID <input type="search" value={filters.q} maxLength={120} onChange={e=>update("q",e.target.value)}/></label>
        <label>Maintenance cycle <input type="number" min={1} className="w-28" value={filters.cycle} onChange={e=>update("cycle",e.target.value)}/></label>
        <label>Due year <input type="number" min={1900} max={2200} className="w-28" value={filters.year} onChange={e=>update("year",e.target.value)}/></label>
        <label>Payment status <select value={filters.payment} onChange={e=>update("payment",e.target.value)}>
          <option value="">All payments</option><option value="paid">Paid</option><option value="pending">Unpaid</option><option value="due">Due today</option><option value="overdue">Overdue</option>
        </select></label>
        <label>Service status <select value={filters.service} onChange={e=>update("service",e.target.value)}>
          <option value="">All services</option><option value="provided">Completed</option><option value="pending">Pending</option>
        </select></label>
        <label>Sort <select value={filters.sort} onChange={e=>update("sort",e.target.value)}>
          <option value="due">Oldest due date</option><option value="latest">Latest due date</option><option value="business">Business name</option>
        </select></label>
      </div>
      <details><summary className="cursor-pointer text-sm font-semibold">Date filters</summary><div className="admin-toolrow mt-2">
        {([["dueFrom","Due from"],["dueTo","Due to"],["paidFrom","Paid from"],["paidTo","Paid to"]] as const).map(([field,label])=>
          <label key={field}>{label} <input type="date" value={filters[field]} onChange={e=>update(field,e.target.value)}/></label>)}
      </div></details>
    </section>
    <section className="admin-panel min-w-0">
      <header className="admin-pad flex flex-wrap items-center justify-between gap-2">
        <div><h2>Maintenance records</h2>{summary&&<p className="admin-subtext">{summary.total} matching cycles</p>}</div>
        <div className="flex flex-wrap gap-2">
          <button className="gk-action" disabled={!summary?.total||busyExport} onClick={()=>void download("pdf")}><Download size={15}/>PDF</button>
          <button className="gk-action" disabled={!summary?.total||busyExport} onClick={()=>void download("xlsx")}><Download size={15}/>Excel</button>
          <button className="gk-action" disabled={!summary?.total||busyExport} onClick={()=>void download("pdf",true)}>Open printable PDF</button>
        </div>
      </header>
      {busyExport&&<p role="status" className="admin-pad">Generating report…</p>}
      {exportError&&<p role="alert" className="admin-pad text-red-700">{exportError}</p>}
      {error&&<p role="alert" className="admin-pad text-red-700">{error} <button className="underline" onClick={()=>setRevision(n=>n+1)}>Try again</button></p>}
      {!data&&!error&&<div role="status" aria-label="Loading maintenance records" className="admin-loading m-3"/>}
      {data&&<div className="gk-table-scroll" tabIndex={0} role="region" aria-label="Annual maintenance records">
        <table className="gk-data-table"><thead><tr>
          {["Business","Owner","Registered (IST)","Maintenance year","Due date (IST)","Amount","Service completed","Payment","Paid on","Actions"].map(label=><th key={label} scope="col">{label}</th>)}
        </tr></thead><tbody>
          {data.rows.map(row=>{
            const state=payment(row,data.today),year=row.dueDate.slice(0,4);
            return <tr key={row.id}>
              <td><Link className="font-semibold underline" href={"/admin/businesses/"+row.businessId}>{row.businessName}</Link>
                <small className="block" title={row.businessId}>{row.code}</small></td>
              <td>{row.owner??"—"}</td><td>{time.format(new Date(row.businessCreatedAt))}</td>
              <td>Cycle {row.cycle}<small className="block text-slate-600">Due in {year}</small></td>
              <td>{dateLabel(row.dueDate)}</td><td>{amount(row.amount)}</td>
              <td><label className="inline-flex items-center gap-2"><input type="checkbox" checked={Boolean(row.provided)}
                aria-label={"Service completed for "+row.businessName+", cycle "+row.cycle}
                onChange={event=>setEdit({row,history:false,provided:event.target.checked})}/>{row.provided?"Completed":"Pending"}</label></td>
              <td><span className={"rounded px-2 py-1 text-xs font-semibold "+(state==="Paid"?"bg-emerald-50 text-emerald-800":state==="Overdue"?"bg-red-50 text-red-800":"bg-amber-50 text-amber-900")}>{state}</span></td>
              <td>{row.paymentDate?dateLabel(row.paymentDate):"—"}</td>
              <td><div className="flex flex-wrap gap-1">
                <button className="gk-action" onClick={()=>setEdit({row,history:false})}><Pencil size={13}/>Update</button>
                <button className="gk-action" onClick={()=>setEdit({row,history:true})}><History size={13}/>Audit</button>
                {!business&&<Link className="gk-action" href={"/admin/maintenance?business="+row.businessId}>Annual history</Link>}
              </div></td>
            </tr>;
          })}
          {!data.rows.length&&<tr><td colSpan={10}>No maintenance records match these filters.</td></tr>}
        </tbody></table>
      </div>}
      {data&&<div className="admin-pad flex justify-end gap-3 text-sm"><button className="gk-action" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button>
        <span className="self-center">Page {page} of {pages}</span><button className="gk-action" disabled={page>=pages} onClick={()=>setPage(page+1)}>Next</button></div>}
    </section>
    {edit&&<CycleDialog key={edit.row.id} {...edit} close={()=>setEdit(undefined)} onSaved={()=>{setEdit(undefined);setRevision(n=>n+1);}}/>}
  </div>;
}

function RateSettings({business,onSaved}:{business?:string;onSaved:()=>void}){
  const [rate,setRate]=useState("");
  const [loaded,setLoaded]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState<{error:boolean;text:string}>();
  const endpoint="/admin/maintenance/rate"+(business?"?business="+encodeURIComponent(business):"");
  useEffect(()=>{
    const controller=new AbortController();
    apiRequest<{amount:string|null}>(endpoint,{signal:controller.signal}).then(result=>{
      if(!controller.signal.aborted){setRate(result.data?.amount??"");setLoaded(true);}
    }).catch(error=>{if(!controller.signal.aborted)setNotice({error:true,text:message(error)});});
    return ()=>controller.abort();
  },[endpoint]);
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy)return;
    setBusy(true);setNotice(undefined);
    try{
      const data=await apiRequest<{amount:string|null}>("/admin/maintenance/rate",{method:"PUT",body:JSON.stringify({business,amount:rate||null})});
      setRate(data.data?.amount??"");setNotice({error:false,text:"Maintenance rate saved."});onSaved();
    }catch(error){setNotice({error:true,text:message(error)});}
    finally{setBusy(false);}
  }
  return <form className="admin-panel admin-pad" onSubmit={save}>
    <h2>{business?"Business-specific maintenance rate":"Default maintenance rate"}</h2>
    <p className="admin-subtext">{business?"Leave blank to use the platform default.":"The default applies when a business has no override."} Existing cycle amounts can be corrected in the update dialog.</p>
    <div className="admin-toolrow mt-2">
      <label>Amount (INR) <input inputMode="decimal" required={!business} pattern="[0-9]{1,12}([.][0-9]{1,2})?" value={rate} onChange={e=>{setRate(e.target.value);setNotice(undefined);}} disabled={!loaded||busy}/></label>
      <button className="gk-action" disabled={!loaded||busy}>{busy?"Saving…":"Save rate"}</button>
    </div>
    {notice&&<p role={notice.error?"alert":"status"} className={"mt-2 text-sm "+(notice.error?"text-red-700":"text-emerald-700")}>{notice.text}</p>}
  </form>;
}

function CycleDialog({row,provided,history,close,onSaved}:{row:Cycle;provided?:boolean;history:boolean;close:()=>void;onSaved:()=>void}){
  const modal=useRef<HTMLDialogElement>(null);
  const inFlight=useRef(false);
  const [busy,setBusy]=useState(false);
  const [audit,setAudit]=useState<HistoryData>();
  const [error,setError]=useState("");
  const [form,setForm]=useState({amount:row.amount??"",dueDate:row.dueDate,provided:provided??Boolean(row.provided),paid:Boolean(row.paid),
    paymentDate:row.paymentDate??"",paymentMethod:row.paymentMethod??"",paymentReference:row.paymentReference??"",notes:row.notes});
  useEffect(()=>{modal.current?.showModal();},[]);
  useEffect(()=>{
    if(!history)return;
    const controller=new AbortController();
    apiRequest<HistoryData>("/admin/maintenance/"+row.id+"/history",{signal:controller.signal}).then(result=>{
      if(!controller.signal.aborted)setAudit(result.data);
    }).catch(error=>{if(!controller.signal.aborted)setError(message(error));});
    return ()=>controller.abort();
  },[history,row.id]);
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(inFlight.current)return;
    if(form.provided!==Boolean(row.provided)&&!window.confirm(form.provided?"Mark maintenance service as completed?":"Mark maintenance service as pending?"))return;
    if(form.paid!==Boolean(row.paid)&&!window.confirm(form.paid?"Confirm that maintenance payment was received?":"Clear this payment confirmation?"))return;
    inFlight.current=true;setBusy(true);setError("");
    try{
      await apiRequest("/admin/maintenance/"+row.id,{method:"PUT",body:JSON.stringify({...form,amount:form.amount||undefined,
        paymentDate:form.paymentDate||null,revision:row.updatedAt})});
      onSaved();
    }catch(error){setError(message(error));}
    finally{inFlight.current=false;setBusy(false);}
  }
  return <dialog ref={modal} onClose={close} onCancel={event=>{if(busy)event.preventDefault();}} aria-labelledby="maintenance-dialog"
    className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[min(42rem,calc(100%-2rem))] overflow-auto rounded-xl border border-blue-100 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50">
    <h2 id="maintenance-dialog" className="text-lg font-bold">{history?"Maintenance audit":"Update maintenance"} · Cycle {row.cycle}</h2>
    <p className="admin-subtext">{row.businessName} · {row.code}</p>
    {error&&<p role="alert" className="my-2 text-sm text-red-700">{error}</p>}
    {history?<div className="mt-4 space-y-4 text-sm">
      {!audit&&!error&&<p role="status">Loading maintenance history…</p>}
      {audit&&<>
        <div><h3 className="font-semibold">Status and payment changes</h3>
          <ul className="divide-y divide-slate-100">{audit.audit.map(item=><li className="py-2" key={item.id}>
            <p>{item.action.replaceAll("_"," ")} · {item.actorName}</p><p className="admin-subtext">{time.format(new Date(item.createdAt))} IST</p>
            <details className="mt-1"><summary className="cursor-pointer">Change details</summary><pre className="max-h-52 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-50 p-2">{JSON.stringify(item.metadata,null,2)}</pre></details>
          </li>)}</ul>{!audit.audit.length&&<p>No recorded changes.</p>}
        </div>
        <div><h3 className="font-semibold">Reminder history</h3><ul className="divide-y divide-slate-100">{audit.reminders.map(item=><li className="py-2" key={item.userId+item.date}>
          {item.name} · Day {item.dayNumber} · {dateLabel(item.date)} · {item.acknowledgedAt?"Acknowledged":"Shown"}
        </li>)}</ul>{!audit.reminders.length&&<p>No reminders shown.</p>}</div>
      </>}
      <button className="gk-action" onClick={close}>Close</button>
    </div>:<form className="mt-4 grid gap-3" onSubmit={save}>
      <fieldset disabled={busy} className="admin-toolrow">
        <label>Amount (INR) <input inputMode="decimal" pattern="[0-9]{1,12}([.][0-9]{1,2})?" required={form.paid} value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></label>
        <label>Due date (IST) <input type="date" required value={form.dueDate} onChange={e=>setForm({...form,dueDate:e.target.value})}/></label>
      </fieldset>
      <fieldset disabled={busy} className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={form.provided} onChange={e=>setForm({...form,provided:e.target.checked})}/>Maintenance provided</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={form.paid} onChange={e=>setForm({...form,paid:e.target.checked})}/>Payment received</label>
      </fieldset>
      {form.paid&&<fieldset disabled={busy} className="admin-toolrow">
        <label>Payment date <input type="date" required max={todayIST()} value={form.paymentDate} onChange={e=>setForm({...form,paymentDate:e.target.value})}/></label>
        <label>Payment method <input required maxLength={60} value={form.paymentMethod} onChange={e=>setForm({...form,paymentMethod:e.target.value})}/></label>
        <label>Payment reference <input required maxLength={120} value={form.paymentReference} onChange={e=>setForm({...form,paymentReference:e.target.value})}/></label>
      </fieldset>}
      <label className="grid gap-1 text-sm">Notes <textarea className="rounded border border-blue-100 p-2" rows={3} maxLength={2000} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></label>
      <div className="flex flex-wrap justify-end gap-2"><button className="gk-action" type="button" onClick={close} disabled={busy}>Cancel</button>
        <button className="gk-action gk-action-primary" disabled={busy}>{busy?"Saving…":"Save changes"}</button></div>
    </form>}
  </dialog>;
}
