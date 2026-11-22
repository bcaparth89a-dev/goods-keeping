"use client";

import { useEffect,useRef,useState } from "react";
import { moveResults } from "./smart-field";

export function PortalControls({searchOptions,close,empty}:{searchOptions:string;close:string;empty:string}){
  const dialog=useRef<HTMLDialogElement>(null);
  const select=useRef<HTMLSelectElement|null>(null);
  const [options,setOptions]=useState<{index:number;label:string}[]>([]);
  const [query,setQuery]=useState("");
  useEffect(()=>{
    function handle(event:KeyboardEvent){
      if(event.defaultPrevented||event.isComposing)return;
      const active=document.activeElement;
      if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==="k"){
        const launch=document.querySelector<HTMLButtonElement>("[data-global-search]");
        if(launch&&!document.querySelector("dialog[open]")){event.preventDefault();launch.click();}
        return;
      }
      if(!event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.key!=="ArrowDown")return;
      if(!(active instanceof HTMLSelectElement)||active.multiple||active.disabled||document.querySelector("dialog[open]"))return;
      const rows=Array.from(active.options).flatMap((option,index)=>option.disabled||(option.parentElement instanceof HTMLOptGroupElement&&option.parentElement.disabled)?[]:[{index,label:option.label}]);
      if(rows.length<5)return;
      event.preventDefault();
      select.current=active;
      setQuery("");
      setOptions(rows);
      dialog.current?.showModal();
      dialog.current?.querySelector("input")?.focus();
    }
    document.addEventListener("keydown",handle);
    return()=>document.removeEventListener("keydown",handle);
  },[]);
  const shown=options.filter(option=>option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  function commit(index:number){
    const control=select.current;
    if(control?.isConnected){
      control.selectedIndex=index;
      control.dispatchEvent(new Event("change",{bubbles:true}));
    }
    dialog.current?.close();
  }
  return <dialog ref={dialog} aria-label={searchOptions}
    onKeyDown={event=>moveResults(event,dialog.current)}
    className="fixed inset-0 m-auto max-h-[80dvh] w-[min(28rem,calc(100vw-2rem))] overflow-auto rounded-xl border border-blue-100 bg-white p-4 text-[#123d63] shadow-xl backdrop:bg-slate-900/40 print:hidden">
    <div className="mb-2 flex items-center justify-between gap-2">
      <h2 className="font-semibold">{searchOptions}</h2>
      <button type="button" className="rounded border border-blue-100 px-2 py-1 text-sm" onClick={()=>dialog.current?.close()}>{close}</button>
    </div>
    <input type="search" aria-label={searchOptions} className="w-full rounded border border-blue-200 px-3 py-2" value={query}
      onChange={event=>setQuery(event.target.value)} onKeyDown={event=>{if(event.key==="Enter"&&shown[0]){event.preventDefault();commit(shown[0].index);}}}/>
    <ul className="mt-2 divide-y divide-blue-100">{shown.map(option=><li key={option.index}>
      <button type="button" data-search-result className="w-full rounded px-2 py-1.5 text-start hover:bg-blue-50 focus:bg-blue-100" onClick={()=>commit(option.index)}>{option.label}</button>
    </li>)}</ul>
    {!shown.length&&<p role="status" className="p-2 text-sm">{empty}</p>}
  </dialog>;
}
