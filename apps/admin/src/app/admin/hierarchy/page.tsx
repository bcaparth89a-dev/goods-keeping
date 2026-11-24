"use client";

import { useEffect,useState } from "react";
import Link from "next/link";
import { Building2,ChevronDown,ChevronRight,Shield,UserRound,Users } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { time } from "@/components/admin-period";

type Member={id:string;name:string;loginId:string;email:string|null;phone:string|null;isActive:boolean;roles:string[];category:string;lastLogin:string|null};
type Business={id:string;name:string;code:string;createdAt:string;status:string;users:Member[]};
type Result={total:number;page:number;size:number;businesses:Business[]};
const groups=[["OWNER","Business owners",Shield],["other","Users and employees",Users],["ACCOUNTING_PARTNER","Accounting partners",UserRound]] as const;

export default function Page(){
  const [q,setQuery]=useState("");
  const [status,setStatus]=useState("all");
  const [role,setRole]=useState("all");
  const [account,setAccount]=useState("all");
  const [page,setPage]=useState(1);
  const [open,setOpen]=useState<Set<string>>(new Set());
  const [retry,setRetry]=useState(0);
  const [result,setResult]=useState<{key:string;data?:Result;error?:string}>();
  const query=new URLSearchParams({q,status,role,account,page:String(page)}).toString();
  const key=query+"#"+retry;
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      apiRequest<Result>("/admin/hierarchy?"+query,{signal:controller.signal}).then(response=>{
        if(!controller.signal.aborted){
          setResult({key,data:response.data});
          setOpen(new Set(q.trim()?response.data?.businesses.map(row=>row.id):[]));
        }
      }).catch(error=>{if(!controller.signal.aborted)setResult({key,error:error.message});});
    },180);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[key,q,query]);
  const data=result?.key===key?result.data:undefined;
  const error=result?.key===key?result.error:undefined;
  const pages=Math.max(1,Math.ceil((data?.total??0)/(data?.size??20)));
  return <div className="admin-page">
    <header className="admin-intro"><div><h1>Business hierarchy</h1><p>Find businesses and see the owners, users, and accounting partners assigned to each one.</p></div></header>
    <div className="admin-panel admin-pad admin-toolrow">
      <label>Search businesses or users <input type="search" value={q} maxLength={120} onChange={e=>{setQuery(e.target.value);setPage(1);}}/></label>
      <label>Business status <select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}>
        <option value="all">All businesses</option><option value="active">Active</option><option value="inactive">Inactive</option>
      </select></label>
      <label>User role <select value={role} onChange={e=>{setRole(e.target.value);setPage(1);}}>
        <option value="all">All roles</option>{groups.map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select></label>
      <label>Account status <select value={account} onChange={e=>{setAccount(e.target.value);setPage(1);}}>
        <option value="all">All accounts</option><option value="active">Active</option><option value="inactive">Inactive</option>
      </select></label>
    </div>
    <section className="admin-panel admin-pad">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2"><Building2 size={18}/> Goods Keeping {data&&<small className="font-normal text-slate-600">· {data.total} businesses</small>}</h2>
        <div className="flex flex-wrap gap-2">
          <button className="gk-action" disabled={!data?.businesses.length} onClick={()=>setOpen(new Set(data?.businesses.map(b=>b.id)))}>Expand all</button>
          <button className="gk-action" disabled={!open.size} onClick={()=>setOpen(new Set())}>Collapse all</button>
        </div>
      </header>
      {error&&<p role="alert" className="text-red-700">{error} <button className="underline" onClick={()=>setRetry(v=>v+1)}>Retry</button></p>}
      {!data&&!error&&<div className="admin-loading" role="status" aria-label="Loading business hierarchy"/>}
      {data?.businesses.length===0&&<p className="admin-empty">No businesses or accounts match these filters.</p>}
      <ul className="divide-y divide-slate-100">
        {data?.businesses.map(b=><li key={b.id} className="py-3">
          <div className="flex items-start gap-2">
            <button className="gk-action shrink-0" aria-label={(open.has(b.id)?"Collapse ":"Expand ")+b.name} aria-expanded={open.has(b.id)} aria-controls={"members-"+b.id}
              onClick={()=>setOpen(previous=>{const next=new Set(previous);if(next.has(b.id))next.delete(b.id);else next.add(b.id);return next;})}>
              {open.has(b.id)?<ChevronDown size={16}/>:<ChevronRight size={16}/>}
            </button>
            <div className="min-w-0 flex-1"><Link href={"/admin/businesses/"+b.id} className="break-words font-semibold hover:underline">{b.name}</Link>
              <p title={b.id} className="admin-subtext break-words">{b.code} · Registered {time.format(new Date(b.createdAt))} IST</p>
            </div>
            <Status active={b.status==="Active"}/>
          </div>
          <div id={"members-"+b.id} hidden={!open.has(b.id)} className="ml-4 mt-3 border-l-2 border-blue-100 pl-3 sm:ml-8">
            {groups.filter(([id])=>role==="all"||role===id).map(([id,label,Icon])=>{
              const rows=b.users.filter(u=>u.category===id);
              return <div key={id} className="mb-3"><h3 className="flex items-center gap-2 text-sm font-semibold"><Icon size={15}/>{label}</h3>
                {rows.length===0?<p className="admin-subtext">No matching accounts.</p>:
                  <ul className="ml-2 mt-1 space-y-2 border-l border-blue-100 pl-3">
                    {rows.map(u=><li key={u.id} className="flex flex-wrap items-start justify-between gap-2 rounded-md bg-slate-50 p-2 text-sm">
                      <div className="min-w-0"><Link className="break-words font-semibold underline" href={"/admin/hierarchy/user/"+u.id}>{u.name}</Link>
                        <p className="admin-subtext break-words">{u.loginId}{u.email&&" · "+u.email}{u.phone&&id==="OWNER"&&" · "+u.phone}</p>
                        <p className="admin-subtext">{u.roles.map(role=>role.replaceAll("_"," ").toLowerCase()).join(", ")} · Last login {u.lastLogin?time.format(new Date(u.lastLogin))+" IST":"not recorded"}</p>
                      </div><Status active={u.isActive}/>
                    </li>)}
                  </ul>}
              </div>;
            })}
          </div>
        </li>)}
      </ul>
      {data&&<div className="mt-3 flex items-center justify-end gap-3 text-sm">
        <button className="gk-action" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} of {pages}</span>
        <button className="gk-action" disabled={page>=pages} onClick={()=>setPage(page+1)}>Next</button>
      </div>}
    </section>
  </div>;
}
function Status({active}:{active:boolean}){
  return <span className={"rounded-full px-2 py-1 text-xs font-semibold "+(active?"bg-emerald-50 text-emerald-800":"bg-red-50 text-red-800")}>{active?"Active":"Inactive"}</span>;
}
