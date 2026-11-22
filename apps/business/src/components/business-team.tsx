"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { useState,type FormEvent,type ReactNode } from "react";
import { PasswordAccount } from "@/shared/password-account";
import { LocalSearchInput } from "@/components/search-suggestions";
import { ApiError,apiRequest } from "@/lib/api-client";
import { useLanguage } from "@/components/language-selector";
import { useEditVerification } from "@/components/edit-verification";
import { tabNames } from "@/lib/business-tabs";
import type { Message } from "@/lib/i18n";

type Person={id:string; name:string;loginId:string;email:string|null;phone:string|null;createdAt:string;lastLogin:string|null;isActive:boolean;tabs:string[]};
type Profile=Person&{business:string;role:string};
const label="text-xs font-medium";
const input="entry-control";
const button="entry-button";
const primary=button+" entry-button-primary";
const empty={name:"",email:"",phone:"",loginId:"",password:""};
async function api<T>(path:string,method="GET",body?:unknown) {
  const result=await apiRequest<T>(path,{method,...(body!==undefined&&{body:JSON.stringify(body)})});
  return result.data as T;
}
const errorKey=(error:unknown):Message=>error instanceof ApiError?error.statusCode===409?"teamDuplicate":error.statusCode===403?"teamWrongPassword":"teamInvalid":"teamInvalid";
function meetsPassword(value:string){return value.length>=10&&value.length<=128&&/\p{L}/u.test(value)&&/[^\p{L}\s]/u.test(value);}
function date(value:string|null,lang:string){return value?new Intl.DateTimeFormat(lang,{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(value)):"—";}
function Alert({message}:{message?:Message}) {
  const {t}=useLanguage();
  return message&&<p role={message==="teamSaved"?"status":"alert"} className={message==="teamSaved"?"text-emerald-700":"text-red-700"}>{t(message)}</p>;
}
function Shell({title,children}:{title:Message;children:ReactNode}){
  const {t}=useLanguage();
  return <main className="mx-auto w-full max-w-[1536px] min-w-0 space-y-3 p-3 text-sm sm:p-5"><h1 className="entry-panel p-3 text-xl font-semibold">{t(title)}</h1>{children}</main>;
}
const fields=[["teamName","name","text"],["teamEmail","email","email"],["mobile","phone","tel"]] as const;

export function TeamPage({permissions=false}:{permissions?:boolean}){
  const {t,language}=useLanguage();
  const params=useSearchParams();
  const client=useQueryClient();
  const {verify,prompt}=useEditVerification();
  const people=useQuery({queryKey:["business-team"],queryFn:()=>api<Person[]>("/business/partners")});
  const catalog=useQuery({queryKey:["team-tab-catalog"],enabled:permissions,queryFn:()=>api<string[]>("/business/tab-catalog")});
  const [filter,setFilter]=useState("");
  const [status,setStatus]=useState("all");
  const [edit,setEdit]=useState<Person|null>();
  const [reset,setReset]=useState<Person>();
  const [showResetPassword,setShowResetPassword]=useState(false);
  const [view,setView]=useState<Person>();
  const [form,setForm]=useState(empty);
  const [issue,setIssue]=useState<Message>();
  const [busy,setBusy]=useState(false);
  const [selection,setSelection]=useState<string|undefined>();
  const target=people.data?.find(p=>p.id===(selection??params.get("partner")));
  const [draft,setDraft]=useState<{id:string;tabs:string[]}>();
  const [tabSearch,setTabSearch]=useState("");
  const selected=draft?.id===target?.id?draft?.tabs??[]:target?.tabs??[];
  const rows=(people.data??[]).filter(p=>(status==="all"||(p.isActive===(status==="active")))&&
    [p.name,p.email,p.phone,p.loginId].some(v=>v?.toLowerCase().includes(filter.trim().toLowerCase())));
  function editPerson(person:Person|null){
    setIssue(undefined);setEdit(person);setReset(undefined);setView(undefined);
    setForm(person?{...empty,name:person.name,email:person.email??"",phone:person.phone??"",loginId:person.loginId}:empty);
  }
  async function mutate(run:()=>Promise<unknown>,done?:()=>void){
    if(busy)return;
    setBusy(true);setIssue(undefined);
    try{await run();await client.invalidateQueries({queryKey:["business-team"]});setIssue("teamSaved");done?.();}
    catch(error){setIssue(error instanceof ApiError&&error.statusCode===409?"teamDuplicate":"teamInvalid");}
    finally{setBusy(false);}
  }
  const change=(field:keyof typeof form,value:string)=>setForm(row=>({...row,[field]:value}));
  const submit=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    if(!edit&&!meetsPassword(form.password)){setIssue("teamPasswordRule");return;}
    void mutate(()=>api("/business/partners"+(edit?"/"+edit.id:""),edit?"PUT":"POST",edit?{name:form.name,email:form.email,phone:form.phone}:form),()=>{setEdit(undefined);setForm(empty);});
  };
  const saveReset=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    const password=String(new FormData(e.currentTarget).get("newPassword")??"");
    if(!reset||!meetsPassword(password)){setIssue("teamPasswordRule");return;}
    if(!window.confirm(t("teamConfirm")))return;
    const id=reset.id;
    void verify(()=>mutate(()=>api("/business/partners/"+id+"/reset-password","POST",{password}),()=>{setReset(undefined);setForm(empty);}));
  };
  const names=(tab:string)=>t(tabNames[tab]??"teamRestricted");
  return <Shell title={permissions?"teamTabs":"teamPartners"}>
    {prompt}
    <div className="entry-panel flex flex-wrap gap-2 p-3">
      <LocalSearchInput values={(people.data??[]).flatMap(p=>[p.name,p.email??"",p.phone??""]).filter(Boolean)} className={input+" max-w-80"} type="search" aria-label={t("search")} placeholder={t("search")} value={filter} onChange={e=>setFilter(e.target.value)}/>
      <select className={input+" max-w-44"} aria-label={t("teamStatus")} value={status} onChange={e=>setStatus(e.target.value)}>
        <option value="all">{t("allContacts")}</option><option value="active">{t("teamActive")}</option><option value="inactive">{t("teamInactive")}</option>
      </select>
      {!permissions&&<button className={primary+" ms-auto"} type="button" onClick={()=>editPerson(null)}>{t("teamAdd")}</button>}
    </div>
    <Alert message={issue}/>
    {edit!==undefined&&<form className="entry-panel grid gap-3 p-3 sm:grid-cols-3" onSubmit={submit}>
      {fields.map(([key,field,type])=><label className={label} key={field}>{t(key)}<input className={input} type={type} required={field==="name"} value={form[field]} onChange={e=>change(field,e.target.value)}/></label>)}
      {!edit&&<><label className={label}>{t("teamLogin")}<input className={input} value={form.loginId} minLength={3} required onChange={e=>change("loginId",e.target.value)}/></label>
        <label className={label}>{t("teamNew")}<input className={input} type="password" autoComplete="new-password" required value={form.password} onChange={e=>change("password",e.target.value)}/></label></>}
      <div className="flex items-end gap-2"><button className={primary} disabled={busy}>{t("save")}</button><button type="button" className={button} onClick={()=>{setEdit(undefined);setForm(empty);}}>{t("cancel")}</button></div>
    </form>}
    {reset&&<form method="post" key={reset.id} className="entry-panel flex flex-wrap items-end gap-2 p-3" onSubmit={saveReset}>
      <strong className="w-full">{t("teamReset")} · {reset.name}</strong>
      <label className={label}>{t("teamNew")}<input className={input} name="newPassword" type={showResetPassword?"text":"password"} autoComplete="new-password" required/></label>
      <label className="flex gap-2 text-xs"><input type="checkbox" checked={showResetPassword} onChange={e=>setShowResetPassword(e.target.checked)}/>{t("showNewPasswords")}</label>
      <button className={primary} disabled={busy}>{t("teamReset")}</button><button type="button" className={button} onClick={()=>{setReset(undefined);setForm(empty);}}>{t("cancel")}</button>
      <p className="w-full text-xs">{t("teamPasswordRule")}</p>
    </form>}
    {view&&<div className="entry-panel flex flex-wrap items-center gap-3 p-3"><strong>{view.name}</strong><span>{view.loginId}</span><span>{view.email}</span><span>{view.phone}</span>
      <button className={button} type="button" onClick={()=>setView(undefined)}>{t("close")}</button></div>}
    <div className="invoice-scroll entry-panel">
      <table className="invoice-grid goods-ledger-grid whitespace-nowrap">
        <thead><tr>{(["serial","teamName","teamEmail",...(permissions?[]:["mobile"]),"teamStatus",...(permissions?["teamTabs"]:["teamCreated","teamLastLogin"]),"actions"] as Message[]).map(k=><th key={k}>{t(k)}</th>)}</tr></thead>
        <tbody>{rows.map((p,i)=><tr className="invoice-item" key={p.id}>
          <td>{i+1}</td><td className="font-semibold">{p.name}</td><td>{p.email??"—"}</td>{!permissions&&<td>{p.phone??"—"}</td>}
          <td><span className={"rounded px-2 py-1 text-xs "+(p.isActive?"bg-emerald-50 text-emerald-700":"bg-slate-100 text-slate-700")}>{t(p.isActive?"teamActive":"teamInactive")}</span></td>
          {permissions?<td>{p.tabs?.length??0}</td>:<><td>{date(p.createdAt,language)}</td><td>{date(p.lastLogin,language)}</td></>}
          <td>{permissions?<button type="button" className={button} onClick={()=>{setSelection(p.id);setTabSearch("");setDraft(undefined);}}>{t("teamTabs")}</button>:
            <details><summary className="cursor-pointer">{t("actions")}</summary>
              <div className="flex flex-wrap gap-1 p-1">
                <button type="button" className={button} onClick={()=>setView(p)}>{t("viewMaster")}</button>
                <button type="button" className={button} onClick={()=>editPerson(p)}>{t("editMaster")}</button>
                <Link className={button} href={"/owner/permissions?partner="+p.id}>{t("teamTabs")}</Link>
                <button type="button" className={button} onClick={()=>{setReset(p);setShowResetPassword(false);setEdit(undefined);setForm(empty);setIssue(undefined);}}>{t("teamReset")}</button>
                <button type="button" className={button} disabled={busy} onClick={()=>{if(window.confirm(t("teamConfirm")))void mutate(()=>api("/business/partners/"+p.id+"/status","PATCH",{isActive:!p.isActive}));}}>{t(p.isActive?"teamDeactivate":"teamActivate")}</button>
                <button type="button" className={button+" text-red-700"} disabled={busy} onClick={()=>{if(window.confirm(t("teamConfirm")))void mutate(()=>api("/business/partners/"+p.id,"DELETE"));}}>{t("teamDelete")}</button>
              </div>
            </details>}</td>
        </tr>)}
        {!rows.length&&<tr><td colSpan={8} className="text-center">{t(people.isPending?"ledgerLoading":people.isError?"ledgerLoadError":"ledgerEmpty")}</td></tr>}</tbody>
      </table>
    </div>
    {permissions&&target&&<section className="entry-panel space-y-3 p-3">
      <h2 className="font-semibold">{target.name} · {selected.length} {t("teamAllowed")}</h2>
      <div className="flex flex-wrap gap-2">
        <LocalSearchInput values={(catalog.data??[]).map(names)} className={input+" max-w-64"} aria-label={t("search")} placeholder={t("search")} value={tabSearch} onChange={e=>setTabSearch(e.target.value)}/>
        <button className={button} type="button" onClick={()=>setDraft({id:target.id,tabs:catalog.data??[]})}>{t("teamAll")}</button>
        <button className={button} type="button" onClick={()=>setDraft({id:target.id,tabs:[]})}>{t("teamClear")}</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {(catalog.data??[]).filter(tab=>names(tab).toLowerCase().includes(tabSearch.trim().toLowerCase())).map(tab=>
          <label key={tab} className="flex items-center gap-2 rounded border border-blue-100 px-3 py-2">
            <input type="checkbox" checked={selected.includes(tab)} onChange={()=>setDraft({id:target.id,tabs:selected.includes(tab)?selected.filter(x=>x!==tab):[...selected,tab]})}/>
            {names(tab)}<span className="ms-auto text-xs text-slate-600">{t(selected.includes(tab)?"teamAllowed":"teamRestricted")}</span>
          </label>)}
      </div>
      <button type="button" className={primary} disabled={busy||!catalog.data||draft?.id!==target.id} onClick={()=>{if(window.confirm(t("teamConfirmTabs")))void mutate(()=>api("/business/partners/"+target.id+"/tabs","PUT",{tabs:selected}),()=>setDraft(undefined));}}>{t("save")}</button>
    </section>}
    {permissions&&target&&<OperationPermissions key={target.id} partner={target.id}/>}
  </Shell>;
}


function OperationPermissions({partner}:{partner:string}){
  const {t}=useLanguage();
  const query=useQuery({queryKey:["team-operations",partner],queryFn:()=>api<{permissions:{code:string;module:string;action:string;name:string;isEffective:boolean}[]}>("/business/users/"+partner+"/permissions")});
  const [updates,setUpdates]=useState<Record<string,boolean>>({});
  const [issue,setIssue]=useState<Message>();
  const [busy,setBusy]=useState(false);
  const verbs:Record<string,Message>={view:"viewMaster",create:"teamEventCreate",edit:"editMaster",delete:"remove",manage:"permissions"};
  async function save(){
    if(busy||!window.confirm(t("teamConfirm")))return;
    setBusy(true);
    try{await api("/business/users/"+partner+"/permissions","PUT",{permissions:Object.entries(updates).map(([code,isGranted])=>({code,isGranted}))});
      await query.refetch();setUpdates({});setIssue("teamSaved");
    }catch{setIssue("teamInvalid");}finally{setBusy(false);}
  }
  return <details className="entry-panel p-3">
    <summary className="cursor-pointer font-semibold">{t("teamOperations")}</summary>
    <div className="my-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {query.data?.permissions.map(row=><label key={row.code} className="flex gap-2 p-1">
        <input type="checkbox" checked={updates[row.code]??row.isEffective} onChange={e=>setUpdates({...updates,[row.code]:e.target.checked})}/>
        {t(tabNames[row.module]??(row.module==="accounting"?"finReports":"teamModule"))} · {verbs[row.action]?t(verbs[row.action]):row.action}
        <span className="sr-only">{row.code}</span>
      </label>)}
    </div>
    <Alert message={issue??(query.isError?"ledgerLoadError":undefined)}/>
    <button className={primary} disabled={busy||!Object.keys(updates).length} onClick={()=>void save()}>{t("save")}</button>
  </details>;
}

export function ProfilePage(){
  const {t}=useLanguage();
  const data=useQuery({queryKey:["own-business-profile"],queryFn:()=>api<Profile>("/business/profile")});
  return <Shell title="teamProfile">{data.data?<ProfileForm key={data.data.id} profile={data.data} refresh={()=>void data.refetch()}/>:<p>{t(data.isError?"ledgerLoadError":"ledgerLoading")}</p>}</Shell>;
}
function ProfileForm({profile,refresh}:{profile:Profile;refresh:()=>void}){
  const {t,language}=useLanguage();
  const initial={name:profile.name,email:profile.email??"",phone:profile.phone??""};
  const [form,setForm]=useState(initial);
  const [show,setShow]=useState(false);
  const [issue,setIssue]=useState<Message>();
  const [busy,setBusy]=useState(false);
  async function save(e:FormEvent<HTMLFormElement>,security:boolean){
    e.preventDefault();if(busy)return;
    const submitted=e.currentTarget;
    const values=security?new FormData(submitted):undefined;
    const password=String(values?.get("password")??"");
    if(security&&(!meetsPassword(password)||password!==values?.get("confirm"))){setIssue("teamPasswordRule");return;}
    setBusy(true);setIssue(undefined);
    try{
      if(security){await api("/business/profile/password","POST",{current:String(values?.get("current")??""),password});submitted.reset();setShow(false);}
      else {await api("/business/profile","PUT",form);refresh();}
      setIssue("teamSaved");
    }catch(error){setIssue(errorKey(error));}finally{setBusy(false);}
  }
  return <>
    <Alert message={issue}/>
    <form className="entry-panel space-y-3 p-3" onSubmit={e=>void save(e,false)}>
      <div className="flex flex-wrap items-center gap-3">
        <div><strong className="block">{profile.business}</strong>{t(profile.role==="OWNER"?"owner":"partner")} · {t(profile.isActive?"teamActive":"teamInactive")}</div>
        <div className="text-xs">{t("teamCreated")} · {date(profile.createdAt,language)}<br/>{t("teamLastLogin")} · {date(profile.lastLogin,language)}</div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {fields.map(([key,field,type])=><label className={label} key={field}>{t(key)}<input className={input} autoComplete={field==="phone"?"tel":field} type={type} required={field==="name"} value={form[field]} onChange={e=>setForm({...form,[field]:e.target.value})}/></label>)}
      </div>
      <button className={primary} disabled={busy}>{t("save")}</button> <button className={button} type="button" onClick={()=>{setForm(initial);setIssue(undefined);}}>{t("cancel")}</button>
    </form>
    <form method="post" className="entry-panel space-y-3 p-3" onSubmit={e=>void save(e,true)}>
      <h2 className="font-semibold">{t("teamSecurity")}</h2>
      <PasswordAccount loginId={profile.loginId}/>
      <div className="grid gap-2 sm:grid-cols-3">
        {([["teamCurrent","current"],["teamNew","password"],["teamConfirmPassword","confirm"]] as const).map(([key,field])=>
          <label className={label} key={field}>{t(key)}<input className={input} name={field} required type={show&&field!=="current"?"text":"password"} autoComplete={field==="current"?"current-password":"new-password"}/></label>)}
      </div>
      <label className="flex gap-2 text-xs"><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/>{t("showNewPasswords")}</label>
      <p className="text-xs">{t("teamPasswordRule")}</p><button className={primary} disabled={busy}>{t("save")}</button>
    </form>
  </>;
}
