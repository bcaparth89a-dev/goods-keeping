"use client";

import { useEffect,useState } from "react";
import Link from "next/link";
import { Bell, Check } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAdminContext } from "@/context/admin-context";
import { time } from "@/components/admin-period";

type Notice={id:string;category:string;createdAt:string;detail:string;business:string|null;businessId:string|null;action:string};
const categories=["Business registrations","Backup and restore","Permissions","Maintenance","Security","System"];

export default function Page(){
  const {user}=useAdminContext();
  const key="gk:admin:notifications:"+user?.id;
  const [rows,setRows]=useState<Notice[]>();
  const [stored,setStored]=useState<{key:string;ids:string[]}>();
  const [category,setCategory]=useState("");
  const [unreadOnly,setUnreadOnly]=useState(false);
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    apiRequest<Notice[]>("/admin/notifications",{signal:controller.signal}).then(response=>setRows(response.data??[]))
      .catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>controller.abort();
  },[retry]);
  useEffect(()=>{
    if(!user?.id)return;
    try{
      const values:unknown=JSON.parse(localStorage.getItem(key)??"[]");
      if(Array.isArray(values))setStored({key,ids:values.filter(value=>typeof value==="string")});
    }catch{}
  },[key,user?.id]);
  const read=new Set(stored?.key===key?stored.ids:[]);
  function mark(ids:string[]){
    const values=[...new Set([...read,...ids])].slice(-500);
    setStored({key,ids:values});
    try{if(user?.id)localStorage.setItem(key,JSON.stringify(values));}catch{}
  }
  const unread=rows?.filter(row=>!read.has(row.id)).length??0;
  const filtered=rows?.filter(row=>(!category||row.category===category)&&(!unreadOnly||!read.has(row.id)));
  return <div className="admin-page">
    <header className="admin-intro"><div><h1>Notifications</h1><p>Recent platform events · {unread} unread</p></div>
      <button className="gk-action" disabled={!unread} onClick={()=>mark(rows?.map(row=>row.id)??[])}><Check size={16}/>Mark all as read</button>
    </header>
    <section className="admin-panel admin-pad">
      <div className="admin-toolrow">
        <label>Category <select value={category} onChange={event=>setCategory(event.target.value)}><option value="">All categories</option>
          {categories.map(item=><option key={item}>{item}</option>)}</select></label>
        <label className="!flex items-center gap-2"><input type="checkbox" checked={unreadOnly} onChange={e=>setUnreadOnly(e.target.checked)}/>Unread only</label>
      </div>
      {failed&&<p role="alert" className="admin-empty text-red-700">Could not load notifications. <button className="underline" onClick={()=>{setFailed(false);setRetry(n=>n+1);}}>Try again</button></p>}
      {!rows&&!failed&&<div className="admin-loading mt-3" role="status" aria-label="Loading notifications"/>}
      {filtered?.length===0&&<p className="admin-empty">No notifications match these filters.</p>}
      <ul className="mt-2 divide-y divide-slate-100">
        {filtered?.map(row=><li key={row.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
          <div className="min-w-0 flex-1 basis-60">
            <h2 className="flex items-center gap-2 text-sm"><Bell size={15}/>{row.action.toLowerCase().replaceAll("_"," ")}{!read.has(row.id)&&<span className="gk-status-tag">Unread</span>}</h2>
            <p className="mt-1 break-words text-sm">{row.detail}</p>
            <p className="admin-subtext">{row.category} · {time.format(new Date(row.createdAt))} IST{row.business&&" · "+row.business}</p>
            <Link className="mt-2 inline-block text-sm underline" href={row.category==="Backup and restore"?"/admin/backup":row.category==="Permissions"?"/admin/permissions":row.category==="Maintenance"?"/admin/maintenance":row.businessId?"/admin/businesses/"+row.businessId:"/admin/activities"} onClick={()=>mark([row.id])}>View related page</Link>
          </div>
          {!read.has(row.id)&&<button className="gk-action" onClick={()=>mark([row.id])}>Mark as read</button>}
        </li>)}
      </ul>
    </section>
  </div>;
}
