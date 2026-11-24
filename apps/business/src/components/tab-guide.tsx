"use client";

import { useRef,useState } from "react";
import { CircleHelp } from "lucide-react";
import { usePathname } from "next/navigation";

import { guides } from "@/lib/business-guide";

const headings=["What this is for","What you need","How to use it","What changes","Common mistake"];
export function TabGuide(){
 const path=usePathname().replace(/^\/(owner|partner)/,"");
 const key=Object.keys(guides).filter(item=>path===item||path.startsWith(item+"/")).sort((a,b)=>b.length-a.length)[0];
 const content=guides[key];
 const dialog=useRef<HTMLDialogElement>(null);
 const [step,setStep]=useState<number>();
 if(!content)return null;
 return <>
  <button className="entry-button gk-tab-guide" onClick={()=>{setStep(undefined);dialog.current?.showModal();}}><CircleHelp size={16}/>How to use this tab</button>
  <dialog ref={dialog} aria-labelledby="tab-guide-heading" className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,34rem)] overflow-auto rounded-xl border border-blue-100 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/55">
   <h2 id="tab-guide-heading" className="text-lg font-bold">How to use this tab</h2>
   <dl className="my-4 space-y-3 text-sm">{content.map((text,index)=>(step===undefined||step===index)&&<div key={headings[index]}><dt className="font-semibold">{headings[index]}</dt><dd>{text}</dd></div>)}</dl>
   <div className="flex flex-wrap justify-end gap-2">
    {step===undefined?<button className="entry-button entry-button-primary" onClick={()=>setStep(0)}>Start walkthrough</button>:<>
      <button className="entry-button" onClick={()=>setStep(0)} disabled={step===0}>Replay</button>
      <button className="entry-button" onClick={()=>setStep(step-1)} disabled={step===0}>Previous</button>
      <button className="entry-button entry-button-primary" onClick={()=>step===content.length-1?dialog.current?.close():setStep(step+1)}>{step===content.length-1?"Finish":"Next"}</button>
     </>}
    <button className="entry-button" onClick={()=>dialog.current?.close()}>{step===undefined?"Close":"Skip"}</button>
   </div>
  </dialog>
 </>;
}
