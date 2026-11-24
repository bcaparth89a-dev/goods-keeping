"use client";

import { useEffect,useRef,useState,type FormEvent,type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { apiRequest,ApiError } from "@/lib/api-client";
import { BrandLogo } from "@/shared/brand-logo";
import { LogoutButton } from "@/components/logout-button";
import { useLanguage } from "@/components/language-selector";

const endpoint="/business/instructions";
type Status={version:string;acknowledged:boolean};

export function InstructionsGate({owner,landing,children}:{owner:boolean;landing?:string;children:ReactNode}){
  const base=owner?"/owner":"/partner";
  const instructions=base+"/instructions";
  const path=usePathname();
  const {t}=useLanguage();
  const [status,setStatus]=useState<Status>();
  const [failure,setFailure]=useState(false);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    const abort=new AbortController();
    apiRequest<Status>(endpoint,{signal:abort.signal}).then(result=>{
      if(!result.data)throw Error("Missing instructions status");
      if(!abort.signal.aborted)setStatus(result.data);
    }).catch(error=>{
      if(abort.signal.aborted)return;
      if(error instanceof ApiError&&error.statusCode===401){window.location.replace("/login?reason=session_expired");return;}
      setFailure(true);
    });
    return ()=>abort.abort();
  },[attempt]);

  if(status?.acknowledged||path===instructions)return children;
  if(status)return <Acknowledgement version={status.version} instructions={instructions} landing={landing??base+"/dashboard"}/>;
  return <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-5 text-center">
    <BrandLogo variant="icon" className="h-14 w-14"/>
    <p role={failure?"alert":"status"}>{t(failure?"instructionsLoadFailed":"instructionsChecking")}</p>
    <div className="flex flex-wrap justify-center gap-2">
      {failure&&<button type="button" className="entry-button" onClick={()=>{setFailure(false);setAttempt(value=>value+1);}}>{t("instructionsRetry")}</button>}
      <Link href={instructions} className="entry-button">{t("instructionsOpen")}</Link>
      <LogoutButton showText className="entry-button"/>
    </div>
  </div>;
}

function Acknowledgement({version,instructions,landing}:{version:string;instructions:string;landing:string}){
  const dialog=useRef<HTMLDialogElement>(null);
  const submitting=useRef(false);
  const {t}=useLanguage();
  const [checked,setChecked]=useState(false);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const [changed,setChanged]=useState(false);
  useEffect(()=>{const modal=dialog.current;if(modal&&!modal.open)modal.showModal();},[]);
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!checked||changed||submitting.current)return;
    submitting.current=true;setBusy(true);setFailed(false);
    try{
      const result=await apiRequest<Status>(endpoint+"/acknowledge",{method:"POST",body:JSON.stringify({version,read:true})});
      if(result.data?.acknowledged!==true||result.data.version!==version)throw Error("Missing acknowledgement");
      window.location.replace(landing);
    }catch(error){
      if(error instanceof ApiError&&error.statusCode===401){window.location.replace("/login?reason=session_expired");return;}
      if(error instanceof ApiError&&error.code==="INSTRUCTIONS_VERSION_CHANGED"){setChecked(false);setChanged(true);}
      else setFailed(true);
      submitting.current=false;setBusy(false);
    }
  }
  return <dialog ref={dialog} aria-labelledby="instructions-heading" aria-describedby="instructions-explainer"
    onCancel={event=>event.preventDefault()}
    className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[min(94vw,32rem)] overflow-auto rounded-xl border border-blue-100 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50 sm:p-7">
    <BrandLogo variant="icon" className="mb-2 h-12 w-12"/>
    <h1 id="instructions-heading" className="text-xl font-bold">{t("instructionsHeading")}</h1>
    <p id="instructions-explainer" className="mt-2 text-sm text-slate-600">{t("instructionsExplain")}</p>
    <Link href={instructions} className="my-4 inline-block font-semibold text-blue-800 underline">{t("instructionsOpen")}</Link>
    <form onSubmit={save}>
      <label className="flex items-start gap-3 rounded-lg border border-blue-100 p-3 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={checked} disabled={busy||changed} onChange={e=>{setChecked(e.target.checked);setFailed(false);}}/>
        {t("instructionsRead")}
      </label>
      {(failed||changed)&&<p role="alert" className="mt-2 text-sm text-red-700">{t(changed?"instructionsChanged":"instructionsSaveFailed")}</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <LogoutButton showText className="entry-button"/>
        {changed?<button type="button" className="entry-button" onClick={()=>window.location.replace(instructions)}>{t("instructionsOpen")}</button>:
          <button type="submit" className="entry-button entry-button-primary" disabled={!checked||busy}>{t(busy?"saving":"instructionsContinue")}</button>}
      </div>
    </form>
  </dialog>;
}
