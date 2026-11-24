"use client";

import Link from "next/link";
import { useEffect,useRef,useState } from "react";
import { apiRequest } from "@/lib/api-client";

type Access={name:string;tabs:string[];catalog:string[]};
type Partner={id:string;name:string;businessId:string;businessName:string;isActive:boolean};
const tabLabels:Record<string,string>={aavak:"Aavak",javak:"Javak",finReports:"Financial reports",aavakReport:"Aavak report",javakReport:"Javak report",carates:"Crate management"};
const title=(tab:string)=>tabLabels[tab]??tab.replace(/([a-z])([A-Z])/g,"$1 $2").replaceAll("-"," ").replace(/^./,value=>value.toUpperCase());

export function TabManager({business,partner}:{business?:string;partner?:string}){
  const endpoint=business&&partner?"/admin/businesses/"+encodeURIComponent(business)+"/partners/"+encodeURIComponent(partner)+"/tabs":undefined;
  const [summary,setSummary]=useState<Access>();
  const [tabs,setTabs]=useState<string[]>([]);
  const [search,setSearch]=useState("");
  const [partners,setPartners]=useState<Partner[]>();
  const [error,setError]=useState<string>();
  const [retry,setRetry]=useState(0);
  const saving=useRef(false);
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const options={signal:controller.signal};
        if(endpoint){
          const result=await apiRequest<Access>(endpoint,options);
          if(result.data&&!controller.signal.aborted){setSummary(result.data);setTabs(result.data.tabs);}
        }else{
          const params=new URLSearchParams({role:"ACCOUNTING_PARTNER",limit:"25",search});
          const result=await apiRequest<{items:Partner[]}>("/admin/users?"+params,options);
          if(!controller.signal.aborted)setPartners(result.data?.items??[]);
        }
      }catch(error){if(!controller.signal.aborted)setError(error instanceof Error?error.message:"Unable to load tab access.");}
    },200);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[endpoint,retry,search]);
  const changed=summary&&(tabs.length!==summary.tabs.length||tabs.some(tab=>!summary.tabs.includes(tab)));
  async function save(){
    if(!endpoint||!summary||!changed||saving.current||!window.confirm("Save tab access changes? This signs the accounting partner out of active sessions."))return;
    saving.current=true;setBusy(true);setSaved(false);setError(undefined);
    try{
      const result=await apiRequest<{tabs:string[]}>(endpoint,{method:"PUT",body:JSON.stringify({tabs})});
      if(result.data){setSummary({...summary,tabs:result.data.tabs});setTabs(result.data.tabs);setSaved(true);}
    }catch(error){setError(error instanceof Error?error.message:"Unable to save tab access.");}
    finally{saving.current=false;setBusy(false);}
  }
  return <div className="admin-page">
    <header className="admin-intro"><div><h1>Manage tab access</h1><p>{summary?.name??"Choose an accounting partner to review their access."}</p></div>
      <Link className="gk-action" href="/admin/permissions">View permission history</Link>
    </header>
    {error&&<p className="admin-panel admin-pad text-red-700" role="alert">{error} <button className="underline" onClick={()=>{setError(undefined);setRetry(n=>n+1);}}>Try again</button></p>}
    {!endpoint&&<section className="admin-panel admin-pad">
      <div className="admin-toolrow"><label>Find partner <input type="search" maxLength={120} value={search} onChange={e=>{setSearch(e.target.value);setPartners(undefined);setError(undefined);}}/></label></div>
      <ul className="mt-2 divide-y divide-slate-100">{partners?.map(row=><li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
        <div><strong>{row.name}</strong><p className="admin-subtext">{row.businessName} · {row.isActive?"Active":"Inactive"}</p></div>
        <Link className="gk-action" href={"/admin/permissions/manage?business="+row.businessId+"&partner="+row.id}>Manage tabs</Link>
      </li>)}</ul>
      {partners?.length===0&&<p className="admin-empty">No partners found.</p>}
      {!partners&&!error&&<p role="status" className="admin-empty">Loading partners…</p>}
    </section>}
    {endpoint&&!summary&&!error&&<p role="status" className="admin-panel admin-pad">Loading tab permissions…</p>}
    {summary&&<section className="admin-panel admin-pad">
      <h2>Allowed tabs · {tabs.length} of {summary.catalog.length}</h2>
      <fieldset disabled={busy} className="my-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="sr-only">Allowed tabs</legend>
        {summary.catalog.map(tab=><label className="flex items-center gap-2 rounded-lg border border-blue-100 p-3 text-sm" key={tab}>
          <input type="checkbox" checked={tabs.includes(tab)} onChange={event=>{setSaved(false);setTabs(event.target.checked?[...tabs,tab]:tabs.filter(value=>value!==tab));}}/>{title(tab)}
        </label>)}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button className="gk-action gk-action-primary" disabled={!changed||busy} onClick={()=>void save()}>{busy?"Saving…":"Save changes"}</button>
        <Link className="gk-action" href="/admin/permissions/manage">Choose another partner</Link>
      </div>
      {saved&&<p role="status" className="mt-3 text-sm text-emerald-700">Tab permissions saved.</p>}
    </section>}
  </div>;
}
