"use client";

import { use,useEffect,useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api-client";

type Account={id:string;name:string;loginId:string;email:string|null;phone:string|null;role:string;businessId:string|null;businessName:string|null;isActive:boolean};

export default function Page({params}:{params:Promise<{id:string}>}){
  const {id}=use(params);
  const [account,setAccount]=useState<Account>();
  const [error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    apiRequest<Account>("/admin/users/"+encodeURIComponent(id),{signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted)setAccount(result.data);})
      .catch(error=>{if(!controller.signal.aborted)setError(error.message);});
    return ()=>controller.abort();
  },[id]);
  const partner=account?.role==="ACCOUNTING_PARTNER";
  return <div className="admin-page">
    <header className="admin-intro"><div><h1>{account?.name??"Account details"}</h1>{account&&<p>{partner?"Accounting partner":account.role.replaceAll("_"," ").toLowerCase()} · {account.isActive?"Active":"Inactive"}</p>}</div>
      <Link className="gk-action" href="/admin/hierarchy">Business hierarchy</Link></header>
    {error&&<p role="alert" className="admin-panel admin-pad text-red-700">{error}</p>}
    {!account&&!error&&<div className="admin-loading" role="status" aria-label="Loading account"/>}
    {account&&<section className="admin-panel admin-pad grid gap-3">
      <dl className="grid gap-4 sm:grid-cols-2">
        {([["Login ID",account.loginId],["Email",account.email],["Mobile",account.phone],["Business",account.businessName]] as const).map(([label,value])=>
          <div key={label} className="min-w-0"><dt className="admin-subtext">{label}</dt><dd className="break-words text-sm font-semibold">{value||"—"}</dd></div>)}
      </dl>
      <div className="flex flex-wrap gap-2">
        <Link className="gk-action" href={(partner?"/admin/partners":"/admin/users")+"?q="+encodeURIComponent(account.loginId)}>Manage account</Link>
        <Link className="gk-action" href={"/admin/activities?targetUserId="+account.id}>Account activity</Link>
        {partner&&account.businessId&&<Link className="gk-action" href={"/admin/permissions/manage?business="+account.businessId+"&partner="+account.id}>Manage tab access</Link>}
      </div>
    </section>}
  </div>;
}
