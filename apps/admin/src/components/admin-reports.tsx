"use client";

import { useEffect,useState } from "react";
import Link from "next/link";
import { Download, RefreshCw } from "lucide-react";
import { apiRequest,getBaseUrl } from "@/lib/api-client";
import { AdminSuggestionInput } from "@/components/search-suggestions";
import { defaultPeriod,number,PeriodControls,time } from "./admin-period";

export const reportNames={registrations:"Business registrations",businessActivity:"Business activity",users:"User registrations",
  partners:"Accounting partners",system:"System activity",setup:"Business Setup & Migration",backup:"Backup & Restore",permissions:"Tab Permissions"} as const;
export type ReportKind=keyof typeof reportNames;
type Row={id:string;createdAt:string;subject:string;business:string|null;detail:string;status:string;businessId:string|null};
type Result={rows:Row[];total:number;pageSize:number};
const reports=["registrations","businessActivity","users","partners","system"] as const;
const descriptions:Partial<Record<ReportKind,string>>={
  setup:"Review recorded setup and migration events across businesses.",
  backup:"Review backup and restore events across businesses.",
  permissions:"Review changes to tab access and permissions.",
};

function SetupSummary(){
  const [status,setStatus]=useState<{complete:number;draft:number;notStarted:number}>();
  const [error,setError]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    apiRequest<NonNullable<typeof status>>("/admin/setup-status",{signal:controller.signal}).then(result=>setStatus(result.data))
      .catch(()=>{if(!controller.signal.aborted)setError(true);});
    return ()=>controller.abort();
  },[]);
  return <section className="gk-admin-metrics" aria-label="Business setup status" aria-busy={!status&&!error}>
    {(["complete","draft","notStarted"] as const).map((key,index)=><div key={key} className="admin-panel admin-stat">
      <span className="text-sm font-semibold">{["Finalized setup","Setup drafts","Setup not started"][index]}</span>
      <strong>{status?number.format(status[key]):"—"}</strong>
    </div>)}
    {error&&<p role="alert" className="admin-panel admin-pad text-sm text-red-700">Could not load business setup status.</p>}
  </section>;
}

export function AdminReports({initial="registrations",fixed=false}:{initial?:ReportKind;fixed?:boolean}){
  const [kind,setKind]=useState(initial);
  const [period,setPeriod]=useState(()=>defaultPeriod());
  const [search,setSearch]=useState("");
  const [businessName,setBusinessName]=useState("");
  const [status,setStatus]=useState("");
  const [role,setRole]=useState("");
  const [sort,setSort]=useState("newest");
  const [pagination,setPagination]=useState({filter:"",page:1});
  const [retry,setRetry]=useState(0);
  const [response,setResponse]=useState<{key:string;data?:Result;error?:string}>();
  const [exporting,setExporting]=useState<string>();
  const [exportError,setExportError]=useState<string>();
  const datesValid=Boolean(period.from&&period.to&&period.from<=period.to);
  const params=new URLSearchParams({...period,sort});
  if(search.trim())params.set("q",search.trim());
  if(businessName.trim())params.set("businessName",businessName.trim());
  if(status)params.set("status",status);
  if(role&&kind!=="registrations"&&kind!=="partners")params.set("role",role);
  const filter=kind+"?"+params.toString();
  const page=pagination.filter===filter?pagination.page:1;
  const source="/admin/report/"+filter;
  const request=source+"&page="+page;
  const key=request+"#"+retry;
  useEffect(()=>{
    if(!datesValid)return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      apiRequest<Result>(request,{signal:controller.signal,timeoutMs:20000})
        .then(result=>{if(!controller.signal.aborted)setResponse({key,data:result.data});})
        .catch(error=>{if(!controller.signal.aborted)setResponse({key,error:error instanceof Error?error.message:"Could not load this report."});});
    },200);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[datesValid,key,request]);
  const result=response?.key===key?response.data:undefined;
  const error=response?.key===key?response.error:undefined;
  const pending=datesValid&&response?.key!==key;

  async function download(format:"pdf"|"xlsx",print=false){
    if(exporting)return;
    setExporting(format);setExportError(undefined);
    const printWindow=print?window.open("about:blank","_blank"):null;
    try{
      const response=await fetch(getBaseUrl()+source+"&format="+format,{credentials:"include",headers:{"x-portal":"admin"},signal:AbortSignal.timeout(60000)});
      if(!response.ok){
        const body=response.status<500?await response.json().catch(()=>undefined):undefined;
        throw new Error(body?.error??"Could not generate the export. Try again shortly.");
      }
      const url=URL.createObjectURL(await response.blob());
      if(printWindow)printWindow.location.replace(url);
      else{
        const anchor=document.createElement("a");anchor.href=url;anchor.download="goods-keeping-"+kind+"."+format;anchor.click();
      }
      setTimeout(()=>URL.revokeObjectURL(url),60000);
    }catch(error){
      printWindow?.close();
      setExportError(error instanceof Error?error.message:"Could not generate the export.");
    }finally{setExporting(undefined);}
  }
  const pages=Math.max(1,Math.ceil((result?.total??0)/(result?.pageSize??25)));
  const audit=kind!=="registrations"&&kind!=="users"&&kind!=="partners";
  return <div className="admin-page">
    <header className="admin-intro">
      <div><h1>{fixed?reportNames[kind]:"Reports & analytics"}</h1>
        <p>{descriptions[kind]??"Generate reports from business records, user registrations and the platform audit log."}</p></div>
      <div className="admin-toolrow">
        {kind==="permissions"&&<Link className="gk-action" href="/admin/permissions/manage">Manage tab access</Link>}
        {kind==="setup"&&<Link className="gk-action" href="/admin/businesses/new">Register business</Link>}
        {kind==="backup"&&<Link className="gk-action" href="/admin/businesses">View businesses</Link>}
        <button className="gk-action" type="button" aria-label="Refresh reports" onClick={()=>setRetry(value=>value+1)} disabled={pending}><RefreshCw size={15}/></button>
      </div>
    </header>
    {kind==="setup"&&<SetupSummary/>}
    <section className="admin-panel admin-pad grid gap-3">
      {!fixed&&<div className="admin-report-tabs" aria-label="Report type">{reports.map(item=><button type="button" key={item} aria-pressed={item===kind} onClick={()=>{setKind(item);setExportError(undefined);}}>{reportNames[item]}</button>)}</div>}
      <div className="admin-toolrow">
        <PeriodControls value={period} onChange={setPeriod}/>
        <label>Business name or code <AdminSuggestionInput scope="business" type="search" maxLength={120} value={businessName} onChange={e=>setBusinessName(e.target.value)}/></label>
        <label>Search <input type="search" maxLength={120} value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <label>{audit?"Business status":"Account status"} <select value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
        </select></label>
        {kind!=="registrations"&&kind!=="partners"&&<label>{audit?"Actor role":"User role"} <select value={role} onChange={e=>setRole(e.target.value)}>
          <option value="">All roles</option><option value="OWNER">Business owner</option><option value="ACCOUNTING_PARTNER">Accounting partner</option><option value="PLATFORM_ADMIN">Platform admin</option>
        </select></label>}
        <label>Sort by <select value={sort} onChange={e=>setSort(e.target.value)}>
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name</option>
        </select></label>
      </div>
      <p className="admin-subtext">{period.from} to {period.to} (IST)</p>
    </section>
    <section className="admin-panel">
      <header className="admin-pad flex flex-wrap items-center justify-between gap-3">
        <div><h2>{reportNames[kind]}</h2>{result&&<p className="admin-subtext">{number.format(result.total)} records</p>}</div>
        <div className="admin-toolrow">
          <button className="gk-action" disabled={!result?.total||Boolean(exporting)} onClick={()=>void download("pdf")}><Download size={15}/>PDF</button>
          <button className="gk-action" disabled={!result?.total||Boolean(exporting)} onClick={()=>void download("xlsx")}><Download size={15}/>Excel</button>
          <button className="gk-action" disabled={!result?.total||Boolean(exporting)} onClick={()=>void download("pdf",true)}>Open printable PDF</button>
        </div>
      </header>
      {exporting&&<p className="admin-pad" role="status">Generating {exporting==="xlsx"?"Excel":"PDF"}…</p>}
      {exportError&&<p className="admin-pad text-red-700" role="alert">{exportError}</p>}
      {!datesValid&&<p className="admin-pad text-red-700" role="alert">Select a valid date range.</p>}
      {error&&<p className="admin-pad text-red-700" role="alert">{error} <button className="underline" onClick={()=>setRetry(value=>value+1)}>Retry</button></p>}
      {pending&&<div className="admin-loading m-3" role="status" aria-label="Loading report"/>}
      {result&&<div className="gk-table-scroll" role="region" aria-label={reportNames[kind]} tabIndex={0}>
        <table className="gk-data-table">
          <thead><tr>{["Time (IST)",audit?"Actor":"Name","Business","Details",audit?"Action":"Status"].map(value=><th scope="col" key={value}>{value}</th>)}</tr></thead>
          <tbody>{result.rows.map(row=><tr key={row.id}><td>{time.format(new Date(row.createdAt))}</td><td>{row.subject}</td>
            <td>{row.businessId&&row.business?<Link className="underline" href={"/admin/businesses/"+row.businessId}>{row.business}</Link>:row.business??"Platform"}</td>
            <td>{row.detail}</td><td>{row.status.replaceAll("_"," ")}</td></tr>)}
            {!result.rows.length&&<tr><td colSpan={5}>No records match these filters.</td></tr>}
          </tbody>
        </table>
      </div>}
      {result&&<footer className="admin-pad flex flex-wrap items-center justify-end gap-2 text-sm">
        <button className="gk-action" disabled={page<=1} onClick={()=>setPagination({filter,page:page-1})}>Previous</button>
        <span>Page {page} of {pages}</span>
        <button className="gk-action" disabled={page>=pages} onClick={()=>setPagination({filter,page:page+1})}>Next</button>
      </footer>}
    </section>
  </div>;
}

