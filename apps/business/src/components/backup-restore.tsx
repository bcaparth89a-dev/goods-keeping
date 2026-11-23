"use client";
import { useRef,useState } from "react";
import { Upload } from "lucide-react";
import Link from "next/link";
import { ApiError,apiRequest,getBaseUrl } from "@/lib/api-client";
import { useEditVerification } from "./edit-verification";
import { useLanguage } from "./language-selector";

type Preview={business:{name:string};createdAt:string;version:number;applicationVersion?:string;counts:Record<string,number>;target:string;targetName:string;canRestore:boolean};

export function BackupRestore({onRestored}:{onRestored?:()=>void}){
  const {t,language}=useLanguage();
  const {verify,prompt}=useEditVerification();
  const [mode,setMode]=useState<"empty"|"new"|"replace">("empty");
  const [credentials,setCredentials]=useState<{loginId:string;password:string;businessName:string}>();
  const input=useRef<HTMLInputElement>(null);
  const running=useRef(false);
  const [review,setReview]=useState<{file:File;preview:Preview}>();
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState(false);
  const [safetyBackupId,setSafetyBackupId]=useState<string>();
  const [fileName,setFileName]=useState("");

  async function inspect(file:File|undefined){
    if(!file||running.current)return;
    setReview(undefined);setError("");setDone(false);setCredentials(undefined);setSafetyBackupId(undefined);setFileName(file.name);
    if(!file.name.toLowerCase().endsWith(".gkb")||file.size>8*1024*1024){setError(t("backupChoose"));return;}
    running.current=true;setBusy(true);
    try{
      const response=await apiRequest<Preview>("/business/backup/preview",{method:"POST",body:file,
        headers:{"Content-Type":"application/vnd.goodskeeping.backup"},timeoutMs:30000});
      if(!response.data)throw new Error();
      setMode(response.data.canRestore?"empty":"new");
      setReview({file,preview:response.data});
    }catch(error){
      const code=error instanceof ApiError?(error.data as {code?:string}|undefined)?.code:undefined;
      setError(t(code==="BACKUP_OLDER_MANAGED"?"backupOlderManaged":code==="BACKUP_LEGACY"?"backupLegacyLocked":
        code==="BACKUP_UNSUPPORTED"?"backupUnsupported":code==="BACKUP_INVALID_SIZE"?"backupChoose":"backupReadFailed"));
    }
    finally{running.current=false;setBusy(false);}
  }

  async function restore(){
    if(running.current||!review||(mode==="empty"&&!review.preview.canRestore))return;
    running.current=true;setBusy(true);setError("");
    try{
      const response=await apiRequest<{safetyBackupId?:string;credentials?:{loginId:string;password:string;businessName:string}}>("/business/backup/restore",{method:"POST",timeoutMs:125000,body:review.file,
        headers:{"Content-Type":"application/vnd.goodskeeping.backup","x-backup-target":review.preview.target,"x-backup-mode":mode}});
      setReview(undefined);setFileName("");setDone(true);if(input.current)input.current.value="";
      setCredentials(response.data?.credentials);
      setSafetyBackupId(response.data?.safetyBackupId);
      if(mode!=="new")onRestored?.();
    }catch(error){setError(t(error instanceof ApiError&&error.statusCode===409?"backupExisting":"backupRestoreFailed"));}
    finally{running.current=false;setBusy(false);}
  }

  return <section className="entry-panel flex min-w-0 flex-col items-start gap-4 p-5 sm:p-7" aria-busy={busy}>
    {prompt}
    <Upload className="size-11 text-blue-700" aria-hidden/>
    <div><h2 className="text-xl font-semibold">{t("backupRestore")}</h2><p className="mt-1 text-slate-600">{t("backupRestoreDesc")}</p></div>
    <label className="flex w-full cursor-pointer flex-col gap-2 rounded-xl border border-dashed border-blue-300 bg-blue-50 p-4 focus-within:ring-2 focus-within:ring-blue-600"
      onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();if(event.dataTransfer.files.length===1)void inspect(event.dataTransfer.files[0]);}}>
      {t("backupDrop")}
      <input ref={input} className="sr-only" type="file" accept=".gkb" disabled={busy} onChange={event=>void inspect(event.target.files?.[0])}/>
      {fileName&&<span className="break-all text-xs">{fileName}</span>}
    </label>
    {error&&<p role="alert" className="text-red-800">{error}</p>}
    {done&&<p role="status" className="text-emerald-700">{t("backupRestored")}</p>}
    {safetyBackupId&&<a className="entry-button" href={getBaseUrl()+"/business/backup/"+encodeURIComponent(safetyBackupId)+"/download"}>{t("backupSafetyDownload")}</a>}
    {credentials&&<div className="space-y-1 rounded border border-blue-200 p-3">
      <p className="font-semibold">{credentials.businessName}</p>
      <p>{t("backupNewCredentials")}</p>
      <p>{t("backupLoginId")} <code className="break-all">{credentials.loginId}</code></p>
      <p>{t("backupPassword")} <code className="break-all">{credentials.password}</code></p>
    </div>}
    {review&&<div aria-live="polite" className="space-y-2">
      <p className="font-semibold">{review.preview.business.name} · {new Date(review.preview.createdAt).toLocaleDateString(language+"-IN",{timeZone:"Asia/Kolkata"})}</p>
      <p className="text-xs text-slate-600">{t("backupVersion")} {review.preview.applicationVersion??"—"} · {t("backupFormat")} {review.preview.version} · {Object.values(review.preview.counts??{}).reduce((sum,count)=>sum+count,0)} {t("entries")}</p>
      <label className="block">{t("backupRestoreTo")}
        <select className="entry-control" disabled={busy} value={mode} onChange={event=>setMode(event.target.value as typeof mode)}>
          {review.preview.canRestore&&<option value="empty">{review.preview.targetName}</option>}
          <option value="new">{t("backupNewBusiness")}</option>
          <option value="replace">{t("backupReplaceBusiness")} · {review.preview.targetName}</option>
        </select>
      </label>
      {mode==="replace"&&<p className="text-amber-900">{t("backupReplaceWarning").replace("{business}",review.preview.targetName)}</p>}
    
    </div>}
    {busy&&<progress className="w-full accent-blue-700" aria-label={t("masterLoading")}/>}
    <button type="button" disabled={busy||!review} className="entry-button entry-button-primary min-h-12 px-5 disabled:opacity-50" onClick={()=>{if(mode!=="replace")void restore();else if(review&&window.confirm(t("backupReplaceWarning").replace("{business}",review.preview.targetName)))void verify(()=>void restore());}}>{t("backupRestore")}</button>
    {onRestored&&<Link href="/owner/backup/history" className="text-xs underline">{t("backupHistory")}</Link>}
  </section>;
}
