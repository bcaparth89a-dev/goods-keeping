"use client";

import { useEffect,useRef,useState } from "react";
import { apiRequest } from "@/lib/api-client";

type Cycle={id:string;cycle:number;businessName:string;dueDate:string;amount:string|null;currency:string;provided:boolean;paid:boolean;paymentDate:string|null};
type Reminder=Cycle&{day:number;today:string};
const claims=new Map<string,Promise<Reminder|null>>();
const money=(cycle:Cycle)=>cycle.amount===null?"Amount to be confirmed":new Intl.NumberFormat("en-IN",{style:"currency",currency:cycle.currency}).format(Number(cycle.amount));
const status=(cycle:Cycle,today:string)=>cycle.paid?"Paid":cycle.dueDate<today?"Overdue":cycle.dueDate===today?"Due today":"Payment pending";

export function MaintenanceNotice({business,user}:{business:string;user:string}){
  const [data,setData]=useState<{cycles:Cycle[];today:string}>();
  const [reminder,setReminder]=useState<Reminder>();
  const [showDetails,setShowDetails]=useState(false);
  const [error,setError]=useState<string>();
  const [busy,setBusy]=useState(false);
  const modal=useRef<HTMLDialogElement>(null);
  const key=business+"."+user;
  useEffect(()=>{
    let active=true;
    function refresh(){
      apiRequest<{cycles:Cycle[];today:string}>("/business/maintenance")
        .then(r=>{if(active&&r.data){const value=r.data;setData(value);setReminder(current=>{
          const latest=value.cycles.find(cycle=>cycle.id===current?.id);
          return latest&&(latest.paid||latest.provided)?undefined:current;
        });}}).catch(()=>{});
    }
    refresh();
    window.addEventListener("focus",refresh);
    let claim=claims.get(key);
    if(!claim){
      claim=apiRequest<{reminder:Reminder|null}>("/business/maintenance/reminder",{method:"POST",body:"{}"})
        .then(result=>result.data?.reminder??null);
      claims.set(key,claim);
      const release=()=>{if(claims.get(key)===claim)claims.delete(key);};
      void claim.then(release,release);
    }
    void claim.then(value=>{if(active&&value)setReminder(value);},()=>{});
    return ()=>{active=false;window.removeEventListener("focus",refresh);};
  },[key]);

  useEffect(()=>{
    const dialog=modal.current;
    if((reminder||showDetails)&&dialog&&!dialog.open)dialog.showModal();
    if(!reminder&&!showDetails&&dialog?.open)dialog.close();
  },[reminder,showDetails]);
  const primary=data?.cycles.find(cycle=>!cycle.paid&&cycle.dueDate<=data.today)??data?.cycles[0];
  async function acknowledge(){
    if(!reminder||busy)return;
    setBusy(true);setError(undefined);
    try{
      await apiRequest("/business/maintenance/"+reminder.id+"/acknowledge",{method:"POST",body:JSON.stringify({date:reminder.today})});
      setReminder(undefined);setShowDetails(false);
    }catch{setError("Could not record your acknowledgement. Please try again.");}
    finally{setBusy(false);}
  }
  return <>
    {primary&&data&&<aside className="mx-3 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-100 bg-white px-3 py-2 text-sm sm:mx-5">
      <p><strong>Annual maintenance</strong> · {status(primary,data.today)} · {money(primary)} · Due {primary.dueDate}</p>
      <button type="button" className="entry-button" onClick={()=>setShowDetails(true)}>Maintenance details</button>
    </aside>}
    <dialog ref={modal} aria-labelledby="maintenance-heading" className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[min(33rem,calc(100%-2rem))] overflow-auto rounded-xl border border-blue-100 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50"
      onClose={()=>{setReminder(undefined);setShowDetails(false);setError(undefined);}}>
      <h2 id="maintenance-heading" className="text-xl font-bold">{reminder&&!showDetails?"Annual maintenance reminder":"Annual maintenance details"}</h2>
      {reminder&&!showDetails?<>
        <p className="mt-2 text-sm">Your annual Goods Keeping maintenance is due. {reminder.day===5?"This is the final reminder.":"Reminder "+reminder.day+" of 5."}</p>
        <dl className="my-4 grid gap-2 rounded-lg bg-blue-50 p-3 text-sm">
          <div><dt className="font-semibold">Business</dt><dd>{reminder.businessName}</dd></div>
          <div><dt className="font-semibold">Due date (IST)</dt><dd>{reminder.dueDate}</dd></div>
          <div><dt className="font-semibold">Maintenance amount</dt><dd>{money(reminder)}</dd></div>
        </dl>
        <p className="text-sm">Contact your platform administrator for payment instructions.</p>
      </>:<>
        <p className="mt-2 text-sm">Contact your platform administrator for payment instructions.</p>
        <div className="my-3 max-h-[45dvh] overflow-auto">
          {(data?.cycles??(reminder?[reminder]:[])).map(cycle=><article key={cycle.id} className="border-b border-blue-100 py-3 text-sm">
            <strong>Cycle {cycle.cycle} · {cycle.dueDate}</strong><p>{money(cycle)} · {status(cycle,data?.today??reminder?.today??"")}</p>
            <p>Service {cycle.provided?"completed":"pending"}{cycle.paymentDate&&" · Paid "+cycle.paymentDate}</p>
          </article>)}
        </div>
      </>}
      {error&&<p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        {reminder&&!showDetails&&<button type="button" className="entry-button" onClick={()=>setShowDetails(true)}>View maintenance details</button>}
        {reminder?<button type="button" className="entry-button entry-button-primary" disabled={busy} onClick={()=>void acknowledge()}>{busy?"Saving…":"Acknowledge"}</button>
          :<button type="button" className="entry-button" onClick={()=>modal.current?.close()}>Close</button>}
      </div>
    </dialog>
  </>;
}
