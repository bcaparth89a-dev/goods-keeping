"use client";

import { useEffect,useRef,useState,type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { ReportActionBar } from "@/components/report-action-bar";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest,getBaseUrl } from "@/lib/api-client";
import { finalReports,currentDay,presets,comparisonPeriod,reportPeriod,financialTone,reportMoney } from "@/lib/final-accounts";
import type { Preset,ReportData,ReportId } from "@/lib/final-accounts";
import { analyticsWorkbook } from "@/lib/analytics-workbook";
import { download } from "@/lib/report-download";
import { useOwnerContext } from "@/context/owner-context";
import { usePartnerContext } from "@/context/partner-context";

const invoices=["sales","purchases"];
const vouchers=["receipts","payments","journal"];
const snapshots=["closing-stock","receivables","payables","trial-balance"];
const partyFilters=[...invoices,...vouchers,"receivables","payables"];
const comparisons=["comparatives","ratios"];
const unavailable=["balance-sheet","adjustments","year-close"];
type Applied={from:string;to:string;previousFrom?:string;previousTo?:string;account?:string;party?:string;goods?:string;q?:string;mode?:string;group?:string;orientation:string};
const empty=(id:ReportId,initial?:{from:string;to:string}):Applied=>{
  const today=currentDay();
  const range=snapshots.includes(id)?{from:today,to:today}:initial??reportPeriod("This financial year",today);
  const prior=comparisonPeriod("This financial year",range.from,range.to);
  return {...range,...(comparisons.includes(id)?{previousFrom:prior.from,previousTo:prior.to}:{}),
    orientation:[...invoices,...vouchers,"ledger","cash-book","bank-book","closing-stock","receivables","payables"].includes(id)?"landscape":"portrait"};
};
async function load<T>(path:string){
  const result=await apiRequest<T>(path,{timeoutMs:25000});
  if(!result.data)throw Error("No report was returned.");
  return result.data;
}

function workbook(data:ReportData,orientation:"portrait"|"landscape"){
  const {report,identity}=data;
  const headings=report.tables[0]?.headers??["Particulars"];
  const rows:(string|number)[][]=[
    [identity.business.name,report.title],[identity.business.code,identity.reference],
    ["Period",identity.from+" to "+identity.to],["Financial year",identity.financialYear],
    ["Accounting basis",report.basis],["Prepared by",identity.generatedBy],["Generated (IST)",
      new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(identity.generatedAt))],
    ["Filters",identity.filters.join(" · ")],["Scope",report.status==="limited"?"Supporting schedule for review":"Recorded transactions"],
    ...(identity.previous?[["Comparison",identity.previous.from+" to "+identity.previous.to]]:[]),
    ...report.notes.map(note=>["Note",note]),[],
  ];
  const start=rows.length;
  rows.push(headings);
  const formats:Record<string,{tone?:string;total?:boolean}>={};
  report.tables.forEach((table,index)=>{
    if(index>0){rows.push([], [table.title],table.headers);}
    for(const row of table.rows){
      row.cells.forEach((cell,column)=>{
        if(row.total||cell!==null&&typeof cell!=="string")formats[rows.length+":"+column]={
          total:row.total,tone:cell!==null&&typeof cell!=="string"?financialTone(Number(cell.amount),cell.tone):undefined,
        };
      });
      rows.push(row.cells.map(cell=>cell===null?"":typeof cell!=="object"?cell:
        Math.abs(Number(cell.amount))>=1e13?cell.amount:Number(cell.amount)));
    }
  });
  return analyticsWorkbook(rows,start,{name:report.title,orientation,formats,filter:report.tables.length===1});
}

function ReportTableView({table}:{table:ReportData["report"]["tables"][number]}){
  const [page,setPage]=useState(1);
  const pageSize=30;
  const pages=Math.max(1,Math.ceil(table.rows.length/pageSize));
  const current=Math.min(page,pages);
  return <section className="space-y-2">
    <h3 className="font-semibold">{table.title}</h3>
    <div className="invoice-scroll" role="region" aria-label={table.title} tabIndex={0}>
      <table className="invoice-grid goods-ledger-grid"><thead><tr>{table.headers.map((heading,index)=><th key={index} scope="col">{heading}</th>)}</tr></thead>
        <tbody>{table.rows.slice((current-1)*pageSize,current*pageSize).map((row,index)=><tr key={index} className={row.total?"bg-blue-50 font-semibold":undefined}>
          {row.cells.map((cell,n)=><td key={n} className={cell!==null&&typeof cell==="object"?financialTone(Number(cell.amount),cell.tone)+" text-end tabular-nums":undefined}>
            {cell===null?"—":typeof cell==="object"?reportMoney(cell.amount):cell}
          </td>)}
        </tr>)}</tbody>
      </table>
    </div>
    {pages>1&&<div className="flex items-center justify-end gap-2 text-sm">
      <button className="entry-button" type="button" disabled={current===1} onClick={()=>setPage(current-1)}>Previous</button>
      <span>{current} / {pages}</span>
      <button className="entry-button" type="button" disabled={current===pages} onClick={()=>setPage(current+1)}>Next</button>
    </div>}
  </section>;
}

export function FinalAccounts({owner,id,initial}:{owner:boolean;id:ReportId;initial?:{from:string;to:string}}){
  const router=useRouter();
  const ownerContext=useOwnerContext(),partner=usePartnerContext();
  const {business,user}=owner?ownerContext:partner;
  const base=owner?"/owner":"/partner";
  const today=currentDay();
  const [draft,setDraft]=useState<Applied>(()=>empty(id,initial));
  const [applied,setApplied]=useState<Applied>(()=>empty(id,initial));
  const [preset,setPreset]=useState<Preset>(initial?"Custom":"This financial year");
  const [preview,setPreview]=useState(false);
  const [issue,setIssue]=useState("");
  const [exporting,setExporting]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const frame=useRef<HTMLIFrameElement>(null);
  const query=new URLSearchParams(Object.entries(applied).filter((entry):entry is [string,string]=>Boolean(entry[1]))).toString();
  const endpoint="/final-accounts/"+id+"?"+query;
  const accounts=useQuery({queryKey:["final-accounts-keys",business?.id,user?.id],enabled:!!business?.id&&id==="ledger",
    queryFn:()=>load<{key:string;label:string}[]>("/final-accounts/accounts")});
  const report=useQuery({queryKey:["final-accounts",business?.id,user?.id,id,query],enabled:!!business?.id,
    queryFn:()=>load<ReportData>(endpoint),staleTime:0,refetchOnWindowFocus:false});
  const data=report.data;
  const canExport=!!data&&data.report.status!=="unavailable";
  useEffect(()=>{
    if(preview&&!dialog.current?.open)dialog.current?.showModal();
  },[preview]);

  function choose(value:Preset){
    setPreset(value);
    if(value==="Custom")return;
    const next=reportPeriod(value,today),prior=comparisonPeriod(value,next.from,next.to);
    setDraft(current=>({...current,...next,...(comparisons.includes(id)?{previousFrom:prior.from,previousTo:prior.to}:{})}));
  }
  function apply(event:FormEvent){
    event.preventDefault();
    setIssue("");
    setApplied(draft);
    if(query===new URLSearchParams(Object.entries(draft).filter((entry):entry is [string,string]=>Boolean(entry[1]))).toString())void report.refetch();
  }
  function field(key:keyof Applied,label:string){
    return <label className="text-sm">{label}<input className="entry-control" maxLength={160} value={draft[key]??""}
      onChange={event=>setDraft({...draft,[key]:event.target.value})}/></label>;
  }
  async function pdf(){
    if(!data)return;
    setIssue("");setExporting(true);
    try{
      const response=await fetch(getBaseUrl()+endpoint+"&format=pdf&revision="+data.revision,{credentials:"include",headers:{"x-portal":"business"},signal:AbortSignal.timeout(35000)});
      if(!response.ok){const body=await response.json().catch(()=>({}));throw Error(body.error??"PDF could not be generated.");}
      download("GoodsKeeping_"+id.replaceAll("-","_")+"_"+applied.from+"_to_"+applied.to+".pdf",await response.arrayBuffer(),"application/pdf");
    }catch(error){setIssue(error instanceof Error?error.message:"PDF could not be generated.");}
    finally{setExporting(false);}
  }
  function excel(){
    if(!data)return;
    try{download("GoodsKeeping_"+id.replaceAll("-","_")+"_"+applied.from+"_to_"+applied.to+".xlsx",workbook(data,applied.orientation==="landscape"?"landscape":"portrait"),"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");}
    catch{setIssue("Excel export failed. Refresh the report and try again.");}
  }
  if(!business?.id)return null;
  return <main className="mx-auto max-w-[1536px] space-y-4 p-3 sm:p-5">
    <header className="entry-panel flex flex-wrap justify-between gap-3 p-4">
      <div><h1 className="text-2xl font-bold">Final Accounts</h1>
        <p className="mt-1 text-sm text-slate-600">{business.name} · Statements and supporting schedules</p></div>
      <Link href={base+"/reports"} className="entry-button self-start">Financial reports</Link>
    </header>
    <nav className="entry-panel p-3" aria-label="Final Accounts reports">
      <label className="block max-w-sm text-sm font-medium">Choose report
        <select className="entry-control" value={id} onChange={event=>router.push(base+"/reports/final-accounts/"+event.target.value)}>
          <optgroup label="Statements and year-end review">{finalReports.slice(0,9).map(([key,label])=><option key={key} value={key}>{label}</option>)}</optgroup>
          <optgroup label="Registers and supporting schedules">{finalReports.slice(9).map(([key,label])=><option key={key} value={key}>{label}</option>)}</optgroup>
        </select>
      </label>
    </nav>
    <section className="entry-panel p-4" aria-labelledby="report-options">
      <h2 id="report-options" className="font-semibold">{finalReports.find(([key])=>key===id)?.[1]}</h2>
      <form onSubmit={apply} className="mt-3 grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {!unavailable.includes(id)&&!snapshots.includes(id)&&<label className="text-sm">Period
          <select className="entry-control" value={preset} onChange={e=>choose(e.target.value as Preset)}>
            {presets.map(value=><option key={value}>{value}</option>)}
          </select>
        </label>}
        {!unavailable.includes(id)&&!snapshots.includes(id)&&<label className="text-sm">From date
          <input className="entry-control" type="date" required max={today} value={draft.from}
            onChange={e=>{setPreset("Custom");setDraft({...draft,from:e.target.value});}}/>
        </label>}
        {(invoices.includes(id)||id==="receipts"||id==="payments")&&<label className="text-sm">Add summary by<select className="entry-control" value={draft.group??""}
          onChange={e=>setDraft({...draft,group:e.target.value})}>
          <option value="">No summary</option><option value="day">Date</option><option value="month">Month</option><option value="party">Party</option>
          {invoices.includes(id)?<option value="goods">Goods</option>:<option value="category">Category</option>}
        </select></label>}
        {!unavailable.includes(id)&&<label className="text-sm">{snapshots.includes(id)?"As of":"To date"}
          <input className="entry-control" type="date" required max={today} value={draft.to}
            onChange={e=>{setPreset("Custom");setDraft({...draft,to:e.target.value,
              ...(snapshots.includes(id)&&{from:e.target.value})});}}/>
        </label>}
        {comparisons.includes(id)&&<>
          <label className="text-sm">Compare from<input className="entry-control" type="date" required max={today}
            value={draft.previousFrom} onChange={e=>setDraft({...draft,previousFrom:e.target.value})}/></label>
          <label className="text-sm">Compare to<input className="entry-control" type="date" required max={today}
            value={draft.previousTo} onChange={e=>setDraft({...draft,previousTo:e.target.value})}/></label>
        </>}
        {id==="ledger"&&<label className="text-sm">Account<select className="entry-control" required value={draft.account??""}
          onChange={e=>setDraft({...draft,account:e.target.value})}>
          <option value="">{accounts.isError?"Accounts unavailable":"Choose an account"}</option>
          {accounts.data?.map(account=><option key={account.key} value={account.key}>{account.label}</option>)}
        </select></label>}
        {partyFilters.includes(id)&&field("party","Customer / supplier")}
        {(invoices.includes(id)||id==="closing-stock")&&field("goods","Goods")}
        {partyFilters.includes(id)&&field("q","Document / reference")}
        {vouchers.includes(id)&&<label className="text-sm">Payment mode<select className="entry-control" value={draft.mode??""}
          onChange={e=>setDraft({...draft,mode:e.target.value})}>
          <option value="">All modes</option><option value="cash">Cash</option><option value="bankTransfer">Bank transfer</option>
          <option value="upi">UPI</option><option value="cheque">Cheque</option><option value="other">Other</option>
        </select></label>}
        {!unavailable.includes(id)&&<label className="text-sm">A4 orientation<select className="entry-control" value={draft.orientation}
          onChange={e=>setDraft({...draft,orientation:e.target.value})}>
          <option value="portrait">Portrait</option><option value="landscape">Landscape</option>
        </select></label>}
        <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-4">
          <button className="entry-button entry-button-primary" type="submit">Apply filters</button>
          <button className="entry-button" type="button" onClick={()=>{const defaults=empty(id);setDraft(defaults);setApplied(defaults);setPreset("This financial year");setIssue("");}}>Reset filters</button>
        </div>
      </form>
    </section>
    <section className="entry-panel space-y-3 p-4" aria-live="polite">
      {report.isPending&&<p role="status">Generating report…</p>}
      {report.isError&&<p role="alert" className="financial-outgoing">{report.error.message}</p>}
      {data&&<>
        <header className="flex flex-wrap justify-between gap-3">
          <div><h2 className="text-xl font-semibold">{data.report.title}</h2>
            <p className="text-sm text-slate-600">{data.identity.from} to {data.identity.to} · FY {data.identity.financialYear}</p></div>
          <ReportActionBar preview={()=>setPreview(true)} pdf={()=>void pdf()} excel={excel} disabled={!canExport} exporting={exporting}/>
        </header>
        {issue&&<p role="alert" className="financial-outgoing">{issue}</p>}
        <p className="text-sm">{data.report.basis}{data.report.totalRecords!==undefined&&" · "+data.report.totalRecords+" records"}</p>
        {!!data.identity.filters.length&&<p className="text-sm text-slate-600">Applied filters · {data.identity.filters.join(" · ")}</p>}
        {data.report.status!=="verified-records"&&<p className="rounded-md border bg-slate-50 p-3 text-sm font-semibold">
          {data.report.status==="limited"?"Supporting schedule for review":"Report unavailable"}</p>}
        {!!data.report.notes.length&&<ul className="list-disc space-y-1 ps-5 text-sm text-slate-700">{data.report.notes.map(note=><li key={note}>{note}</li>)}</ul>}
        {data.report.tables.map(table=><ReportTableView key={data.revision+":"+table.title} table={table}/>)}
        {["trading","profit-loss","balance-sheet","cash-flow","trial-balance"].includes(id)&&<div className="flex flex-wrap gap-2 border-t pt-3">
          {(id==="trading"?["sales","purchases","closing-stock"]:id==="profit-loss"?["trading","receipts","payments"]:
            id==="balance-sheet"?["receivables","payables","closing-stock","cash-book","bank-book"]:
            id==="cash-flow"?["cash-book","bank-book","journal"]:["journal","ledger"]).map(key=><Link key={key}
            className="entry-button" href={base+"/reports/final-accounts/"+key+(snapshots.includes(key)?"":"?"+new URLSearchParams({from:applied.from,to:applied.to}))}>{finalReports.find(([name])=>name===key)?.[1]}</Link>)}
        </div>}
      </>}
    </section>
    <dialog ref={dialog} aria-labelledby="professional-preview" onClose={()=>setPreview(false)}
      className="fixed inset-0 m-auto h-[min(90dvh,60rem)] w-[min(96vw,65rem)] rounded-lg border border-slate-200 bg-white p-3 shadow-xl backdrop:bg-slate-900/35">
      <div className="flex h-full flex-col gap-2">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="professional-preview" className="font-semibold">Report preview · {applied.orientation}</h2>
          <div className="flex gap-2">
            <button type="button" className="entry-button entry-button-primary" disabled={!canExport} onClick={()=>frame.current?.contentWindow?.print()}><Printer size={16} aria-hidden/> Print</button>
            <button type="button" className="entry-button" onClick={()=>dialog.current?.close()}>Close</button>
          </div>
        </header>
        {preview&&data&&<iframe ref={frame} title="Professional report" sandbox="allow-same-origin allow-modals"
          className="min-h-0 flex-1 rounded border border-slate-200" srcDoc={data.html}/>}
      </div>
    </dialog>
  </main>;
}
