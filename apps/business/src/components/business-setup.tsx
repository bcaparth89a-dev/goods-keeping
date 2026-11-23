"use client";
import { Download } from "lucide-react";
import { useEffect,useRef,useState } from "react";
import { useLanguage } from "@/components/language-selector";
import { useEditVerification } from "@/components/edit-verification";
import { BackupRestore } from "./backup-restore";
import { apiRequest,getBaseUrl } from "@/lib/api-client";
type Row=Record<string,string>;
type Draft={mode:"new"|"transfer";date:string;contacts:Row[];goods:Row[];balances:Row[]};
type Issue={section:string;row:number;code:string;field?:string};
type Account={id:string;name:string};
const empty:Draft={mode:"new",date:"",contacts:[],goods:[],balances:[]};
const sections=["contacts","goods","balances"] as const;
const columns={contacts:["name","type","mobile","address","state","note"],goods:["name","unit","note"],balances:["accountId","amount"]};
const errorText=(error:unknown)=>error instanceof Error?error.message:"Request failed.";
function download(blob:Blob,name:string){
  const url=URL.createObjectURL(blob);
  const link=document.createElement("a");
  link.href=url;link.download=name;link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),10000);
}
function csv(text:string){
  const rows:string[][]=[];
  let row:string[]=[],field="",quoted=false,closed=false;
  function cell(){row.push(field);field="";closed=false;}
  function line(){cell();if(row.some(value=>value.trim()))rows.push(row);row=[];}
  for(let i=0;i<text.length;i++){
    const char=text[i];
    if(quoted){
      if(char==='"'&&text[i+1]==='"'){field+='"';i++;}
      else if(char==='"'){quoted=false;closed=true;}
      else field+=char;
    }else if(char===",")cell();
    else if(char==="\n"||char==="\r"){if(char==="\r"&&text[i+1]==="\n")i++;line();}
    else if(char==='"'&&!field&&!closed)quoted=true;
    else if(char==='"'||closed)throw Error("Invalid CSV quoting.");
    else field+=char;
  }
  if(quoted)throw Error("Unclosed CSV quote.");
  line();
  return rows;
}
export function BusinessSetup(){
  const {t,language}=useLanguage(),{verify,prompt}=useEditVerification();
  const [data,setData]=useState<Draft>(empty),[step,setStep]=useState(0);
  const [revision,setRevision]=useState<string|null>(null),[finalized,setFinalized]=useState<string|null>(null);
  const [accounts,setAccounts]=useState<Account[]>([]);
  const [preview,setPreview]=useState<{issues:Issue[];customers:number;suppliers:number;goods:number;cash:string;bank:string;openingEquity:string}>();
  const [error,setError]=useState(""),[status,setStatus]=useState(""),[busy,setBusy]=useState(true);
  useEffect(()=>{
    apiRequest<{setup:{draft:Draft;revision:string;finalizedAt:string|null}|null;accounts:Account[]}>("/business/setup").then(({data:response})=>{
      if(!response)throw Error("Setup unavailable.");
      if(response.setup){setData(response.setup.draft);setRevision(response.setup.revision);setFinalized(response.setup.finalizedAt);}
      setAccounts(response.accounts);setBusy(false);
    }).catch(e=>setError(errorText(e)));
  },[]);
  const section=sections[step-1];
  const fieldLabels:Record<string,string>={name:t(section==="goods"?"goodsName":"contactName"),type:t("contactType"),
    mobile:t("mobile"),address:t("address"),state:t("state"),note:t("note"),unit:t("unitType"),accountId:t("finAccount"),amount:t("amount")};
  const labels=[t("date"),t("contactsMaster"),t("goodsName"),t("finAccount"),t("setupReview")];
  const set=(next:Draft)=>{setData(next);setPreview(undefined);setStatus("");};
  async function run(action:"draft"|"preview"|"finalize"){
    setBusy(true);setError("");setStatus("");
    try{
      if(action==="preview")setPreview((await apiRequest<NonNullable<typeof preview>>("/business/setup/preview",{method:"POST",body:JSON.stringify(data)})).data);
      else {
        const saved=await apiRequest<{revision:string}>("/business/setup",{method:"PUT",body:JSON.stringify({revision,data})});
        if(!saved.data)throw Error("Draft was not saved.");
        const updated=saved.data.revision;
        setRevision(updated);
        if(action==="draft")setStatus(t("setupDraftSaved"));
        else{
          const result=await apiRequest<{finalizedAt:string}>("/business/setup/finalize",{method:"POST",body:JSON.stringify({revision:updated}),timeoutMs:65000});
          if(result.data)setFinalized(result.data.finalizedAt);
        }
      }
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function importFile(file:File,kind:typeof sections[number]){
    setError("");
    try{
      const extension=file.name.toLowerCase().split(".").at(-1);
      if((extension!=="csv"&&extension!=="xlsx")||file.size>1_000_000)throw Error(t("setupSpreadsheetLimit"));
      const parsed=extension==="xlsx"
        ? (await (await import("read-excel-file/browser")).readSheet(file)).map(row=>row.map(cell=>cell==null?"":String(cell)))
        : csv((await file.text()).replace(/^\uFEFF/,""));
      const [header,...body]=parsed;
      const expected=columns[kind];
      if(!header||header.length!==expected.length||!expected.every(value=>header.includes(value)))throw Error("Use the template headings for this section.");
      if(body.length+data[kind].length>(kind==="balances"?40:500))throw Error("Too many rows for this section.");
      if(body.some(row=>row.length>header.length||extension==="csv"&&row.length!==header.length))throw Error("Each row must match the template columns.");
      set({...data,[kind]:[...data[kind],...body.map(row=>Object.fromEntries(header.map((column,index)=>[column,(row[index]??"").trim()])))]});
    }catch(e){setError(errorText(e));}
  }
  return <main className="mx-auto max-w-6xl space-y-3 p-4 text-sm text-[#123D63]">
    <h1 className="entry-panel p-3 text-xl font-semibold">{t("businessSetup")}</h1>
    {prompt}
    {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-900">{error}</p>}
    {status&&<p role="status">{status}</p>}
    {finalized?<p className="entry-panel p-4">{t("setupCompleted")} · {new Date(finalized).toLocaleString(language+"-IN")}</p>:<>
      <ol className="flex flex-wrap gap-2">{labels.map((label,i)=><li key={i}><button className={"entry-button "+(step===i?"entry-button-primary":"")} type="button" disabled={busy} aria-current={step===i?"step":undefined} onClick={()=>setStep(i)}>{i+1}. {label}</button></li>)}</ol>
      <fieldset disabled={busy} className="entry-panel min-w-0 space-y-3 p-3">
        {step===0&&<>
          <label className="block max-w-80">{t("businessSetup")}<select className="entry-control" value={data.mode} onChange={e=>set({...data,mode:e.target.value as Draft["mode"]})}><option value="new">{t("setupNew")}</option><option value="transfer">{t("setupTransfer")}</option></select></label>
          <label className="block max-w-80">{t("setupDate")}<input type="date" className="entry-control" value={data.date} onChange={e=>set({...data,date:e.target.value})}/></label>
        </>}
        {section&&<>
          <div className="flex flex-wrap gap-2">
            <button className="entry-button" onClick={()=>set({...data,[section]:[...data[section],{}]})}>{t("setupManual")}</button>
            <button className="entry-button" onClick={()=>download(new Blob([columns[section].join(",")+"\r\n"],{type:"text/csv"}),section+".csv")}>{t("setupTemplate")}</button>
            <label className="entry-button">{t("setupCsv")} <input type="file" accept=".xlsx,.csv,text/csv" onChange={e=>{const file=e.target.files?.[0];if(file)void importFile(file,section);e.target.value="";}}/></label>
          </div>
          <div className="invoice-scroll"><table className="invoice-grid min-w-[42rem]">
            <thead><tr>{columns[section].map(column=><th key={column}>{fieldLabels[column]}</th>)}<th>{t("actions")}</th></tr></thead>
            <tbody>{data[section].map((row,index)=><tr key={index}>{columns[section].map(column=>{
              const change=(value:string)=>set({...data,[section]:data[section].map((old,i)=>i===index?{...old,[column]:value}:old)});
              const options=column==="accountId"?accounts.map(a=>[a.id,a.name]):column==="type"?(["CUSTOMER","SUPPLIER","BOTH"] as const).map(key=>[key,t(key)]):column==="unit"?[["CRATE",t("CRATE")],["BOX",t("BOX")]]:null;
              return <td key={column}>{options?<select className="entry-control" aria-label={fieldLabels[column]} value={row[column]??""} onChange={e=>change(e.target.value)}><option value="">—</option>{options.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>:
                <input aria-label={fieldLabels[column]} className="entry-control" value={row[column]??""} onChange={e=>change(e.target.value)}/>}</td>;
            })}<td><button className="entry-button" onClick={()=>set({...data,[section]:data[section].filter((_,i)=>i!==index)})}>{t("remove")}</button></td></tr>)}</tbody>
          </table></div>
          {section==="balances"&&<a className="underline" href="/owner/reports">{t("finAddAccount")}</a>}
        </>}
        {step===4&&<>
          <button className="entry-button" onClick={()=>void run("preview")}>{t("setupReview")}</button>
          {preview&&(preview.issues.length?<><ul>{preview.issues.map((issue,i)=><li key={i}>{issue.section} {issue.row||""} · {issue.code} {issue.field}</li>)}</ul>
            <button className="entry-button" onClick={()=>download(new Blob([JSON.stringify(preview.issues,null,2)],{type:"application/json"}),"setup-errors.json")}>{t("setupErrors")}</button></>:
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">{[[t("CUSTOMER"),preview.customers],[t("SUPPLIER"),preview.suppliers],[t("goodsName"),preview.goods],[t("finCashLedger"),preview.cash],[t("finBankLedger"),preview.bank],["Opening equity",preview.openingEquity]].map(([key,value])=><div key={key}><dt>{key}</dt><dd className="font-semibold">{value}</dd></div>)}</dl>)}
          <button className="entry-button entry-button-primary" disabled={!preview||!!preview.issues.length} onClick={()=>{if(window.confirm(t("setupFinalizeConfirm")))void verify(()=>void run("finalize"));}}>{t("setupFinalize")}</button>
        </>}
        <div className="flex flex-wrap gap-2">
          <button className="entry-button" disabled={!step} onClick={()=>setStep(step-1)}>{t("previous")}</button>
          <button className="entry-button" disabled={step===4} onClick={()=>setStep(step+1)}>{t("next")}</button>
          <button className="entry-button" onClick={()=>void run("draft")}>{t("setupDraft")}</button>
        </div>
      </fieldset>
    </>}
    {data.mode==="transfer"&&<BackupRestore onRestored={()=>setFinalized(new Date().toISOString())}/>}
  </main>;
}
type BackupLog={id:string;entityId?:string;createdAt:string;metadata?:{name?:string;size?:number;stored?:boolean}};

export function BusinessBackup(){
  const {t}=useLanguage();
  const running=useRef(false);
  const [busy,setBusy]=useState(false),[started,setStarted]=useState(false),[failed,setFailed]=useState(false);

  async function backup(){
    if(running.current)return;
    running.current=true;setBusy(true);setStarted(false);setFailed(false);
    try{
      const response=await apiRequest<{id:string;name:string}>("/business/backup",{method:"POST",body:"{}",timeoutMs:270000});
      if(!response.data)throw new Error();
      const link=document.createElement("a");
      link.href=getBaseUrl()+"/business/backup/"+encodeURIComponent(response.data.id)+"/download";
      document.body.append(link);
      link.click();
      link.remove();
      setStarted(true);
    }catch{setFailed(true);}
    finally{running.current=false;setBusy(false);}
  }

  return <main className="mx-auto max-w-6xl space-y-4 p-4 text-sm text-[#123D63]">
    <h1 className="text-2xl font-semibold">{t("businessBackup")}</h1>
    <div className="grid gap-4 md:grid-cols-2">
      <section className="entry-panel flex min-w-0 flex-col items-start gap-4 p-5 sm:p-7" aria-busy={busy}>
        <Download className="size-11 text-blue-700" aria-hidden/>
        <div><h2 className="text-xl font-semibold">{t("backupDownloadTitle")}</h2><p className="mt-1 text-slate-600">{t("backupDownloadDesc")}</p></div>
        {busy&&<progress className="w-full accent-blue-700" aria-label={t("backupCreating")}/>}
        <button type="button" disabled={busy} className="entry-button entry-button-primary min-h-12 px-5" onClick={()=>void backup()}>{busy?t("backupCreating"):t("backupDownloadButton")}</button>
        {started&&<p role="status" className="text-emerald-700">{t("backupDownloadStarted")}</p>}
        {failed&&<p role="alert" className="text-red-800">{t("backupDownloadFailed")}</p>}
      </section>
      <BackupRestore/>
    </div>
  </main>;
}

export function BackupHistory(){
  const {t,language}=useLanguage();
  const [history,setHistory]=useState<BackupLog[]>([]);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const [sharing,setSharing]=useState<{id:string;name:string}>();
  const [shared,setShared]=useState(false),[sharingBusy,setSharingBusy]=useState(false);
  async function allowRestore(targetCode:string){
    if(!sharing||sharingBusy)return;
    setError("");setShared(false);setSharingBusy(true);
    try{
      await apiRequest("/business/backup/"+encodeURIComponent(sharing.id)+"/allow-restore",{method:"POST",body:JSON.stringify({targetCode})});
      setSharing(undefined);setShared(true);
    }catch(e){setError(errorText(e));}finally{setSharingBusy(false);}
  }

  async function load(){
    try {setHistory((await apiRequest<BackupLog[]>("/business/backup")).data??[]);}
    catch(e){setError(errorText(e));}
    finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);

  return <main className="mx-auto max-w-6xl space-y-3 p-4 text-sm text-[#123D63]">
    <h1 className="entry-panel p-3 text-xl font-semibold">{t("businessBackup")}</h1>
    {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-900">{error}</p>}
    <div className="entry-panel p-3"><h2 className="mb-2 font-semibold">{t("backupHistory")}</h2>
      <div className="invoice-scroll"><table className="invoice-grid">
        <thead><tr><th>{t("date")}</th><th>{t("backupFile")}</th><th>{t("backupBytes")}</th><th>{t("actions")}</th></tr></thead>
        <tbody>{history.map(row=><tr key={row.id}>
          <td>{new Date(row.createdAt).toLocaleString(language+"-IN",{timeZone:"Asia/Kolkata"})}</td>
          <td>{row.metadata?.name??"—"}</td>
          <td>{row.metadata?.size?.toLocaleString(language+"-IN")??"—"}</td>
          <td>{row.metadata?.stored&&row.entityId?
            <div className="flex flex-wrap gap-1"><a className="entry-button" href={getBaseUrl()+"/business/backup/"+encodeURIComponent(row.entityId)+"/download"}>{t("backupDownload")}</a>
              <button type="button" className="entry-button" onClick={()=>{setShared(false);setSharing({id:row.entityId!,name:row.metadata?.name??""});}}>{t("backupAllowRestore")}</button></div>:
            <span>{t("backupLegacy")}</span>}</td>
        </tr>)}
        {!history.length&&<tr><td colSpan={4}>{loading?t("masterLoading"):t("backupEmpty")}</td></tr>}</tbody>
      </table></div>
    </div>
    {sharing&&<form className="entry-panel space-y-2 p-3" onSubmit={event=>{
      event.preventDefault();void allowRestore(String(new FormData(event.currentTarget).get("targetCode")??""));
    }}>
      <p className="font-semibold">{sharing.name}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label>{t("backupTargetCode")}<input className="entry-control" name="targetCode" maxLength={50} required/></label>
        <button className="entry-button entry-button-primary" disabled={sharingBusy}>{t("backupAllowRestore")}</button>
        <button type="button" className="entry-button" disabled={sharingBusy} onClick={()=>setSharing(undefined)}>{t("cancel")}</button>
      </div>
    </form>}
    {shared&&<p role="status" className="entry-panel p-3">{t("backupRestoreAllowed")}</p>}
  </main>;
}
