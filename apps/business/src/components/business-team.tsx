"use client";

import Link from "next/link";
import { z } from "zod";
import { useSearchParams } from "next/navigation";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { useId,useRef,useState,type FormEvent,type ReactNode } from "react";
import { PasswordAccount } from "@/shared/password-account";
import { LocalSearchInput } from "@/components/search-suggestions";
import { ApiError,apiRequest } from "@/lib/api-client";
import { useLanguage } from "@/components/language-selector";
import { useEditVerification } from "@/components/edit-verification";
import { tabNames } from "@/lib/business-tabs";
import { useFormValidation } from "@/lib/use-form-validation";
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
const errorKey=(error:unknown):Message=>error instanceof ApiError?error.code==="DUPLICATE_EMAIL"?"teamDuplicateEmail":error.code==="DUPLICATE_LOGIN_ID"?"teamDuplicateLogin":error.code==="BAD_CURRENT_PASSWORD"?"teamWrongPassword":error.statusCode===401?"teamSessionExpired":error.statusCode===403?"teamDenied":error.statusCode===409?"teamConflict":error.statusCode===0||error.statusCode===408||error.statusCode>=500?"teamSaveFailed":"teamInvalid":"teamInvalid";
function meetsPassword(value:string){return value.length>=10&&value.length<=128&&/\p{L}/u.test(value)&&/[^\p{L}\s]/u.test(value);}
function PasswordField({value,onChange,onBlur,invalid}:{value:string;onChange:(value:string)=>void;onBlur:()=>void;invalid:boolean}) {
  const {t}=useLanguage();
  const id=useId();
  const [visible,setVisible]=useState(false);
  return <div className="min-w-0">
    <label className={label} htmlFor={id}>{t("teamNew")} *</label>
    <input id={id} className={input} type={visible?"text":"password"} autoComplete="new-password"
      aria-required maxLength={128} value={value} onChange={e=>onChange(e.target.value)} onBlur={onBlur}
      aria-invalid={invalid||undefined} aria-describedby={id+"-rule"}/>
    <p id={id+"-rule"} className={invalid?"mt-1 text-xs text-red-700":"mt-1 text-xs text-slate-600"}>{t("teamPasswordRule")}</p>
    <label className="mt-2 flex items-center gap-2 text-xs">
      <input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/>{t("showNewPasswords")}
    </label>
  </div>;
}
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
type DetailField=typeof fields[number][1]|"loginId";
const detailRules={
  name: {check:(value:string)=>value.length>=2&&value.length<=255,message:"teamNameInvalid"},
  email: {check:(value:string)=>!value||(value.length<=255&&z.email().safeParse(value).success),message:"teamEmailInvalid"},
  phone: {check:(value:string)=>value.length<=50&&/^[+\d\s()-]*$/.test(value),message:"teamPhoneInvalid"},
  loginId: {check:(value:string)=>value.length>=3&&value.length<=100,message:"teamLoginInvalid"},
} satisfies Record<DetailField,{check:(value:string)=>boolean;message:Message}>;
const detailIssue=(field:DetailField,value:string)=>detailRules[field].check(value.trim())?undefined:detailRules[field].message;

function DetailInput({field,title,type="text",value,onChange,validation}:{
  field:DetailField;title:Message;type?:string;value:string;onChange:(value:string)=>void;
  validation:{show:(field:DetailField)=>boolean;blur:(field:DetailField)=>void};
}) {
  const {t}=useLanguage();
  const id=useId();
  const error=validation.show(field)?detailIssue(field,value):undefined;
  return <div className="min-w-0">
    <label className={label} htmlFor={id}>{t(title)}{(field==="name"||field==="loginId")&&" *"}</label>
    <input id={id} className={input} type={type} value={value}
      maxLength={field==="phone"?50:field==="loginId"?100:255}
      autoComplete={field==="phone"?"tel":field==="loginId"?"username":field}
      aria-required={field==="name"||field==="loginId"} aria-invalid={Boolean(error)||undefined}
      aria-describedby={error?id+"-error":undefined}
      onChange={e=>onChange(e.target.value)} onBlur={()=>validation.blur(field)}/>
    {error&&<p id={id+"-error"} className="mt-1 text-xs text-red-700">{t(error)}</p>}
  </div>;
}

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
  const [resetPassword,setResetPassword]=useState("");
  const validation=useFormValidation<DetailField|"password">();
  const resetValidation=useFormValidation<"password">();
  const mutationInFlight=useRef(false);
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
    validation.reset();setIssue(undefined);setEdit(person);setReset(undefined);setView(undefined);
    setForm(person?{...empty,name:person.name,email:person.email??"",phone:person.phone??"",loginId:person.loginId}:empty);
  }
  async function mutate(run:()=>Promise<unknown>,done?:()=>void){
    if(mutationInFlight.current)return;
    mutationInFlight.current=true;
    setBusy(true);setIssue(undefined);
    try{await run();await client.invalidateQueries({queryKey:["business-team"]});setIssue("teamSaved");done?.();}
    catch(error){setIssue(errorKey(error));}
    finally{mutationInFlight.current=false;setBusy(false);}
  }
  const change=(field:keyof typeof form,value:string)=>setForm(row=>({...row,[field]:value}));
  const submit=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    validation.submit();
    setIssue(undefined);
    if(fields.some(([,field])=>detailIssue(field,form[field])))return;
    if(!edit&&(detailIssue("loginId",form.loginId)||!meetsPassword(form.password)))return;
    void mutate(()=>api("/business/partners"+(edit?"/"+edit.id:""),edit?"PUT":"POST",edit?{name:form.name,email:form.email,phone:form.phone}:form),()=>{setEdit(undefined);setForm(empty);});
  };
  const saveReset=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    resetValidation.submit();
    setIssue(undefined);
    if(!reset||!meetsPassword(resetPassword))return;
    const password=resetPassword;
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
    {edit!==undefined&&<form noValidate method="post" className="entry-panel grid gap-3 p-3 sm:grid-cols-3" onSubmit={submit}>
      {fields.map(([key,field,type])=><DetailInput key={field} title={key} field={field} type={type} value={form[field]} onChange={value=>change(field,value)} validation={validation}/>)}
      {!edit&&<><DetailInput title="teamLogin" field="loginId" value={form.loginId} onChange={value=>change("loginId",value)} validation={validation}/>
        <PasswordField value={form.password} onChange={value=>change("password",value)} onBlur={()=>validation.blur("password")} invalid={validation.show("password")&&!meetsPassword(form.password)}/></>}
      <div className="flex items-end gap-2"><button className={primary} disabled={busy}>{t(busy?"saving":"save")}</button><button type="button" className={button} onClick={()=>{setEdit(undefined);setForm(empty);}}>{t("cancel")}</button></div>
    </form>}
    {reset&&<form noValidate method="post" key={reset.id} className="entry-panel flex flex-wrap items-end gap-2 p-3" onSubmit={saveReset}>
      <strong className="w-full">{t("teamReset")} · {reset.name}</strong>
      <PasswordField value={resetPassword} onChange={setResetPassword} onBlur={()=>resetValidation.blur("password")} invalid={resetValidation.show("password")&&!meetsPassword(resetPassword)}/>
      <button className={primary} disabled={busy}>{t(busy?"saving":"teamReset")}</button><button type="button" className={button} onClick={()=>{setReset(undefined);setForm(empty);}}>{t("cancel")}</button>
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
                <button type="button" className={button} onClick={()=>{setReset(p);setResetPassword("");resetValidation.reset();setEdit(undefined);setForm(empty);setIssue(undefined);}}>{t("teamReset")}</button>
                <button type="button" className={button} disabled={busy} onClick={()=>{if(window.confirm(t("teamConfirm")))void mutate(()=>api("/business/partners/"+p.id+"/status","PATCH",{isActive:!p.isActive}));}}>{t(p.isActive?"teamDeactivate":"teamActivate")}</button>
                <button type="button" className={button+" text-red-700"} disabled={busy} onClick={()=>{if(window.confirm(t("teamConfirm")))void mutate(()=>api("/business/partners/"+p.id,"DELETE"));}}>{t("teamDelete")}</button>
              </div>
            </details>}</td>
        </tr>)}
        {!rows.length&&<tr><td colSpan={permissions?6:8} className="text-center">{t(people.isPending?"ledgerLoading":people.isError?"ledgerLoadError":people.data?.length?"ledgerEmpty":"teamEmpty")}{people.isError&&<button type="button" className={button+" ms-2"} onClick={()=>void people.refetch()}>{t("teamRetry")}</button>}</td></tr>}</tbody>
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
  const [credentials,setCredentials]=useState({current:"",password:"",confirm:""});
  const validation=useFormValidation<keyof typeof credentials>();
  const detailValidation=useFormValidation<DetailField>();
  const requestInFlight=useRef(false);
  const [issue,setIssue]=useState<Message>();
  const [busy,setBusy]=useState(false);
  async function save(e:FormEvent<HTMLFormElement>,security:boolean){
    e.preventDefault();
    if(requestInFlight.current)return;
    setIssue(undefined);
    const {current,password,confirm}=credentials;
    if(security){
      validation.submit();
      if(!current||!meetsPassword(password)||password!==confirm)return;
    }else{
      detailValidation.submit();
      if(fields.some(([,field])=>detailIssue(field,form[field])))return;
    }
    requestInFlight.current=true;
    setBusy(true);
    try{
      if(security){await api("/business/profile/password","POST",{current,password});setCredentials({current:"",password:"",confirm:""});validation.reset();setShow(false);}
      else {await api("/business/profile","PUT",form);refresh();}
      setIssue("teamSaved");
    }catch(error){setIssue(errorKey(error));}finally{requestInFlight.current=false;setBusy(false);}
  }
  return <>
    <Alert message={issue}/>
    <form noValidate className="entry-panel space-y-3 p-3" onSubmit={e=>void save(e,false)}>
      <div className="flex flex-wrap items-center gap-3">
        <div><strong className="block">{profile.business}</strong>{t(profile.role==="OWNER"?"owner":"partner")} · {t(profile.isActive?"teamActive":"teamInactive")}</div>
        <div className="text-xs">{t("teamCreated")} · {date(profile.createdAt,language)}<br/>{t("teamLastLogin")} · {date(profile.lastLogin,language)}</div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {fields.map(([key,field,type])=><DetailInput key={field} title={key} field={field} type={type} value={form[field]} onChange={value=>setForm({...form,[field]:value})} validation={detailValidation}/>)}
      </div>
      <button className={primary} disabled={busy}>{t("save")}</button> <button className={button} type="button" onClick={()=>{setForm(initial);detailValidation.reset();setIssue(undefined);}}>{t("cancel")}</button>
    </form>
    <form noValidate method="post" className="entry-panel space-y-3 p-3" onSubmit={e=>void save(e,true)}>
      <h2 className="font-semibold">{t("teamSecurity")}</h2>
      <PasswordAccount loginId={profile.loginId}/>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={label}>{t("teamCurrent")}
          <input className={input} type="password" autoComplete="current-password" aria-required maxLength={1024}
            value={credentials.current} onChange={e=>setCredentials({...credentials,current:e.target.value})}
            onBlur={()=>validation.blur("current")} aria-invalid={validation.show("current")&&!credentials.current||undefined}/>
          {validation.show("current")&&!credentials.current&&<span className="mt-1 block text-red-700">{t("teamCurrentRequired")}</span>}
        </label>
        <PasswordField value={credentials.password} onChange={password=>setCredentials({...credentials,password})}
          onBlur={()=>validation.blur("password")} invalid={validation.show("password")&&!meetsPassword(credentials.password)}/>
        <label className={label}>{t("teamConfirmPassword")}
          <input className={input} type={show?"text":"password"} autoComplete="new-password" aria-required maxLength={128}
            value={credentials.confirm} onChange={e=>setCredentials({...credentials,confirm:e.target.value})}
            onBlur={()=>validation.blur("confirm")} aria-invalid={validation.show("confirm")&&(!credentials.confirm||credentials.password!==credentials.confirm)||undefined}/>
          {validation.show("confirm")&&(!credentials.confirm||credentials.password!==credentials.confirm)&&<span className="mt-1 block text-red-700">{t("teamConfirmMismatch")}</span>}
        </label>
      </div>
      <label className="flex gap-2 text-xs"><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/>{t("teamShowConfirmation")}</label>
      <button className={primary} disabled={busy}>{t(busy?"saving":"save")}</button>
    </form>
  </>;
}
