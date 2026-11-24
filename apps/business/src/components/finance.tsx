"use client";
import { analyticsWorkbook } from "@/lib/analytics-workbook";
import { download } from "@/lib/report-download";
import { BrandLogo } from "@/shared/brand-logo";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect,useId,useRef,useState,type FormEvent } from "react";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useLanguage } from "@/components/language-selector";
import { useEditVerification } from "@/components/edit-verification";
import { useOwnerContext } from "@/context/owner-context";
import { usePartnerContext } from "@/context/partner-context";
import { SmartField } from "@/shared/smart-field";
import { SuggestionInput } from "@/components/search-suggestions";
import { ApiError,apiRequest } from "@/lib/api-client";
import { financialTone } from "@/lib/final-accounts";
import type { Message } from "@/lib/i18n";

type Direction="IN"|"OUT"|"TRANSFER"|"OPENING";
type Account={id:string;name:string;kind:"CASH"|"BANK"};
type Due={invoiceId:string;serial:number;date:string;partyId:string;partyName:string;net:string;settled:string;cashPaid:string;credits:string;outstanding:string};
type Dues={rows:Due[];count:number;total:string;party?:{name:string;mobile?:string};previouslyPaid?:string;recentMode?:string;recentAccountId?:string};
type Line={id:string;category:string;partyId?:string;partyName?:string;invoiceId?:string;invoiceSerial?:number;particulars:string;mode:string|null;amount:string;note?:string;outstanding?:string};
type Voucher={id:string;direction:Direction;number:number;postedOn:string;postedAt:string;updatedAt:string;accountId:string|null;destinationId?:string;reference?:string;lines:Line[];cancelledAt?:string};
type Transaction=Line & {day:string;happened:string;voucherId:string;direction:Direction;number:number;party?:string;serial?:number;reference?:string;debitCash:string;creditCash:string;runningBalance:string};
type Report={rows:Transaction[];totals:{count:number;received:string;paid:string;income:string;expense:string;debit:string;credit:string};balances:{opening:string;closing:string;openingAdjustments?:string;today:string;week:string;month:string};groups:{category:string;amount:string}[];pageSize:number};
const expenseChoices=["expense","salary","rent","transport","loading","electricity","water","telephone","repairs","fuel","packaging",
  "officeSupplies","bankCharges","commissionExpense","marketFees","warehouseRent","weighingCharges","vehicleFuel","tollParking",
  "insurance","professionalFees","cleaningSupplies"] as const;
const choices = {
  IN:["customerPayment","advanceReceived","otherIncome","interestIncome","commissionIncome","discountReceived","discountGiven","applyCustomerAdvance","capital","loanReceived","otherReceipt"],
  OUT:["supplierPayment","advancePaid",...expenseChoices,"discountGiven","discountReceived","applySupplierAdvance","loanRepayment","withdrawal","otherPayment"],
  TRANSFER:["transfer"],
  OPENING:["openingDebit","openingCredit"],
} as const;
const modes=["cash","bankTransfer","upi","cheque","other"] as const;
const keys=["finSummary","finDaily","finMonthly","finInReport","finOutReport","finReceivable","finPayable","finExpenses","finIncome","finCashLedger","finBankLedger","finPartyOutstanding"] as const;
type ReportKey=typeof keys[number];
const isDiscount=(category:string)=>category==="discountReceived"||category==="discountGiven"||category==="applyCustomerAdvance"||category==="applySupplierAdvance";
const isSettlement=(category:string)=>isDiscount(category)||category==="customerPayment"||category==="supplierPayment";
const sideOf=(direction:Direction,category:string):"IN"|"OUT"=>category==="discountReceived"?"OUT":category==="discountGiven"?"IN":direction==="IN"?"IN":"OUT";
const cents=(value:string|undefined)=>{const n=Number(value);return Number.isFinite(n)?Math.round(n*100):0;};
const day=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date());
const money=(v:string|number|null|undefined)=>v==null?"—":new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(v));
const code=(direction:Direction,number:number)=>({IN:"R",OUT:"P",TRANSFER:"T",OPENING:"O"}[direction])+"-"+String(number).padStart(3,"0");
const link="font-semibold text-[#1e60a3] underline underline-offset-2";
const control="entry-control";
const button="entry-button";
const positive="financial-incoming";
const negative="financial-outgoing";
const inputLine=(direction:Direction):Line=>({id:crypto.randomUUID(),category:direction==="IN"?"customerPayment":direction==="OUT"?"supplierPayment":direction==="OPENING"?"openingDebit":"transfer",particulars:"",mode:"cash",amount:""});
async function get<T>(path:string,options?:RequestInit) {
  const res=await apiRequest<T>(path,options);
  if(!res.data)throw Error("Missing financial data");
  return res.data;
}
function useFinance(owner:boolean){
  const main=useOwnerContext(),partner=usePartnerContext();
  const context=owner?main:partner;
  return {...context,base:owner?"/owner":"/partner",can:(key:string)=>owner||partner.permissions.includes(key)};
}
function Pager({page,count,size,go}:{page:number;count:number;size:number;go:(p:number)=>void}){
  const {t}=useLanguage();
  return <div className="flex flex-wrap items-center justify-end gap-2 px-2 py-1 text-xs print:hidden">
    <span className="me-auto">{t("ledgerRecordCount")} · {count}</span>
    <button type="button" className={button} disabled={page===1} onClick={()=>go(page-1)}>{t("previous")}</button>
    <button type="button" className={button} disabled={page*size>=count} onClick={()=>go(page+1)}>{t("next")}</button>
  </div>;
}
function PartyPicker({owner,value,onChange,direction,label}:{owner:boolean;value:string;onChange:(name:string,id?:string)=>void;direction?:"IN"|"OUT";label?:Message}){
  const {t}=useLanguage();
  const id=useId();
  const {business,user}=useFinance(owner);
  const [focused,setFocused]=useState(false);
  const [index,setIndex]=useState(-1);
  const [term,setTerm]=useState("");
  const {can,base}=useFinance(owner);
  useEffect(()=>{const timer=setTimeout(()=>setTerm(value.trim()),150);return ()=>clearTimeout(timer);},[value]);
  const allowed=!direction||can(direction==="IN"?"sales:view":"purchases:view");
  const list=useQuery({queryKey:["finance-parties",business?.id,user?.id,direction,term],enabled:allowed&&focused&&!!business?.id&&!!term,
    queryFn:()=>get<{name:string;id:string;serialNumber:number;mobile?:string;outstanding?:string}[]>("/finance/parties?"+new URLSearchParams({q:term,...(direction&&{direction})}))});
  const options=value.trim()===term?list.data??[]:[];
  const open=focused&&allowed&&!!value.trim();
  const select=(option:typeof options[number])=>{onChange(option.name,option.id);setFocused(false);setIndex(-1);};
  return <div className="min-w-40">
    <input className={control} aria-label={t(label??"partyName")} role="combobox" aria-autocomplete="list"
      aria-expanded={open} aria-controls={id} aria-activedescendant={open&&options[index]?id+"-"+index:undefined}
      autoComplete="off" value={value} maxLength={160}
      onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
      onChange={e=>{setFocused(true);setIndex(-1);onChange(e.target.value);}}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
        if(e.key==="Escape"&&open){e.preventDefault();e.stopPropagation();setFocused(false);setIndex(-1);return;}
        if(e.key==="Enter"&&open&&options[index]){e.preventDefault();select(options[index]);return;}
        if(e.key==="Enter"&&open){e.preventDefault();return;}
        if((e.key==="ArrowDown"||e.key==="ArrowUp")&&open&&options.length){e.preventDefault();
          setIndex(i=>e.key==="ArrowDown"?(i+1)%options.length:i<=0?options.length-1:i-1);}
      }}/>
    {open&&<div className="mt-1 rounded-md border border-blue-100 bg-white p-1 text-xs shadow-sm">
      <ul id={id} role="listbox" aria-label={t(label??"partyName")} className="max-h-48 overflow-y-auto">
        {options.map((option,i)=><li key={option.id} id={id+"-"+i} role="option" aria-selected={index===i}
          className={"cursor-pointer rounded p-2 "+(index===i?"bg-blue-100":"hover:bg-blue-50")}
          onMouseDown={e=>e.preventDefault()} onClick={()=>select(option)}>
          <strong className="block">{option.name} · #{option.serialNumber}</strong>
          {direction&&<span>{option.mobile||"—"} · {money(option.outstanding)}</span>}
        </li>)}
      </ul>
      {!options.length&&<p role="status" className="p-1">{t(list.isError?"ledgerLoadError":list.isFetching||value.trim()!==term?"ledgerLoading":"ledgerEmpty")}</p>}
    </div>}
    {direction&&can("contacts:create")&&can("contacts:view")&&<Link className={link+" mt-1 inline-block text-xs"} target="_blank" rel="noopener" href={base+"/contacts?type="+(direction==="IN"?"CUSTOMER":"SUPPLIER")+"#master-name"}>{t(direction==="IN"?"finAddCustomer":"finAddSupplier")}</Link>}
  </div>;
}
function AccountSelect({accounts,value,onChange,label,blank}:{accounts:Account[];value:string;onChange:(v:string)=>void;label:Message;blank?:boolean}){
  const {t}=useLanguage();
  return <label className="min-w-0 text-xs">{t(label)}<select className={control} value={value} onChange={e=>onChange(e.target.value)}>
    <option value="">{blank?t("allContacts"):"—"}</option>
    {accounts.map(a=><option key={a.id} value={a.id}>{a.name} · {t(a.kind==="CASH"?"finCash":"finBank")}</option>)}
  </select></label>;
}
function InvoicePicker({owner,direction,party,editing,choose,serial,invoiceId}:{owner:boolean;direction:"IN"|"OUT";party?:string;editing?:string;choose:(d:Due)=>void;serial?:number;invoiceId?:string}){
  const {t}=useLanguage();
  const {business,user}=useFinance(owner);
  const [q,setQ]=useState("");
  const [focus,setFocus]=useState(false);
  const list=useQuery({queryKey:["finance-invoice-options",business?.id,user?.id,direction,party,editing,q],enabled:focus,queryFn:()=>get<Dues>("/finance/outstanding?"+new URLSearchParams({direction,includePaid:"true",...(party&&{partyId:party}),...(editing&&{editing}),q}))});
  return <SmartField className={control} aria-label={t("ledgerInvoice")} value={focus?q:serial?"#"+serial:q}
    labels={{title:t("ledgerInvoice"),loading:t("masterLoading"),empty:t("ledgerEmpty"),error:t("ledgerLoadError")}}
    options={(list.data?.rows??[]).map(d=>({value:"#"+d.serial+" · "+d.partyName+" · "+d.invoiceId.slice(-8),detail:money(d.outstanding)}))} loading={list.isFetching} failed={list.isError}
    onText={setQ} onActive={setFocus} data-invoice-id={invoiceId} onChange={e=>{
      const hit=list.data?.rows.find(d=>"#"+d.serial+" · "+d.partyName+" · "+d.invoiceId.slice(-8)===e.target.value);
      if(hit){choose(hit);setQ("");setFocus(false);}else setQ(e.target.value);
    }}/>;
}
function DueTable({direction,owner,onSelect,partyId}:{direction:"IN"|"OUT";owner:boolean;onSelect?:(d:Due)=>void;partyId?:string}){
  const {t}=useLanguage();
  const {business,base,can}=useFinance(owner);
  const [q,setQ]=useState("");
  const [page,setPage]=useState(1);
  const allowed=can(direction==="IN"?"sales:view":"purchases:view");
  const query=useQuery({queryKey:["finance-dues",business?.id,direction,q,page,partyId],enabled:allowed&&Boolean(business?.id),
    queryFn:()=>get<Dues>("/finance/outstanding?"+new URLSearchParams({direction,q,page:String(page),...(partyId&&{partyId})}))});
  if(!allowed)return null;
  const labels:Message[]=["date","partyName","ledgerInvoice","amount",direction==="IN"?"finReceived":"finPaid","finCredits","finOutstanding","actions"];
  return <section className="entry-panel p-3 space-y-2 min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{t(direction==="IN"?"finReceivable":"finPayable")} <span className={direction==="IN"?positive:negative}>{money(query.data?.total)}</span></h2>
      <SuggestionInput scope={direction==="IN"?"sales":"purchases"} className={control+" max-w-64"} type="search" placeholder={t("carateSearch")} aria-label={t("search")} value={q} onChange={e=>{setQ(e.target.value);setPage(1);}}/>
    </div>
    <div className="invoice-scroll"><table className="invoice-grid goods-ledger-grid whitespace-nowrap"><thead><tr>{labels.map(x=><th key={x}>{t(x)}</th>)}</tr></thead>
      <tbody>{query.data?.rows.map(d=><tr className="invoice-item" key={d.invoiceId+d.partyId}>
        <td>{d.date.slice(0,10)}</td><td>{d.partyName}</td>
        <td><Link className={link} href={base+(direction==="IN"?"/sales/entries/":"/purchases/entries/")+d.invoiceId}>#{d.serial}</Link></td>
        <td className="text-end">{money(d.net)}</td><td className="text-end">{money(d.cashPaid)}</td><td className="text-end">{money(d.credits)}</td>
        <td className={"text-end "+(direction==="IN"?positive:negative)}>{money(d.outstanding)}</td>
        <td>{onSelect?<button className={button} type="button" onClick={()=>onSelect(d)}>{t(direction==="IN"?"finCollect":"finPay")}</button>:
          <Link className={link} href={base+(direction==="IN"?"/aavak":"/javak")+"?invoiceId="+d.invoiceId+"&partyId="+d.partyId}>{t(direction==="IN"?"finCollect":"finPay")}</Link>}</td>
      </tr>)}
      {!query.data?.rows.length&&<tr><td colSpan={8} className="text-center">{t(query.isPending?"ledgerLoading":query.isError?"ledgerLoadError":"ledgerEmpty")}</td></tr>}</tbody>
    </table></div>
    {query.data&&<Pager page={page} count={query.data.count} size={20} go={setPage}/>}
  </section>;
}

type DueParty={partyId:string;partyName:string;invoices:number;outstanding:string};

function DuePartyList({owner,direction,onSelect}:{owner:boolean;direction:"IN"|"OUT";onSelect:(party:DueParty)=>void}){
  const {t}=useLanguage(),{business,can}=useFinance(owner);
  const [search,setSearch]=useState(""),[page,setPage]=useState(1);
  const allowed=can(direction==="IN"?"sales:view":"purchases:view");
  const query=useQuery({queryKey:["finance-dues",business?.id,"parties",direction,search,page],enabled:allowed&&!!business?.id,
    queryFn:()=>get<{rows:DueParty[];count:number;total:string}>("/finance/outstanding?"+new URLSearchParams({direction,group:"party",q:search,page:String(page)}))});
  if(!allowed)return null;
  return <section className="entry-panel min-w-0 space-y-2 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{t(direction==="IN"?"finCollectFrom":"finPayTo")}</h2>
      <SuggestionInput scope={direction==="IN"?"customer":"supplier"} className={control+" max-w-64"} type="search" aria-label={t("search")} value={search}
        onChange={event=>{setSearch(event.target.value);setPage(1);}}/>
    </div>
    <div className="invoice-scroll"><table className="invoice-grid whitespace-nowrap">
      <thead><tr>{(["partyName","finPending","finOutstanding","actions"] as const).map(key=><th key={key}>{t(key)}</th>)}</tr></thead>
      <tbody>{query.data?.rows.map(party=><tr key={party.partyId}><td>{party.partyName}</td><td className="text-end">{party.invoices}</td>
        <td className="text-end">{money(party.outstanding)}</td><td><button type="button" className={button} onClick={()=>onSelect(party)}>{t(direction==="IN"?"finCollect":"finPay")}</button></td></tr>)}
        {!query.data?.rows.length&&<tr><td colSpan={4}>{t(query.isPending?"ledgerLoading":query.isError?"ledgerLoadError":"ledgerEmpty")}</td></tr>}
      </tbody>
      {query.data&&<tfoot><tr><th colSpan={2}>{t("invoiceTotal")}</th><td className="text-end font-semibold">{money(query.data.total)}</td><td>—</td></tr></tfoot>}
    </table></div>
    {query.data&&<Pager page={page} count={query.data.count} size={20} go={setPage}/>}
  </section>;
}

export function FinanceEntry({owner,direction}:{owner:boolean;direction:Direction}){
  const {t}=useLanguage();
  const {business,base,can}=useFinance(owner);
  const params=useSearchParams();
  const edit=params.get("edit");
  const {verify,prompt}=useEditVerification();
  const [unlocked,setUnlocked]=useState(false);
  const query=useQuery({queryKey:["finance-voucher",business?.id,edit],enabled:Boolean(edit&&unlocked&&can("accounting:edit")),queryFn:()=>get<Voucher>("/finance/vouchers/"+edit)});
  if(!can("accounting:view")||(edit&&!can("accounting:edit")))return <p className="p-4">{t("masterDenied")}</p>;
  if(!edit&&!can("accounting:create"))return direction==="IN"||direction==="OUT"?<main className="mx-auto max-w-[1536px] p-3 sm:p-5">
    <MoneyRegisterHistory owner={owner} direction={direction}/>
  </main>:<p className="p-4">{t("masterDenied")}</p>;
  if(edit&&!unlocked)return <main className="p-4">{prompt}<button type="button" className={button} onClick={()=>void verify(()=>setUnlocked(true))}>{t("editVerify")}</button></main>;
  if(edit&&!query.data)return <p className="p-4">{t(query.isError?"ledgerLoadError":"ledgerLoading")}</p>;
  if(query.data&&(query.data.direction!==direction||query.data.cancelledAt))return <p className="p-4">{t("finInvalid")}</p>;
  return <VoucherForm key={edit??direction} owner={owner} direction={direction} existing={query.data} name={business?.name??""} base={base}
    prefill={params.get("invoiceId")} partyId={params.get("partyId")}/>;
}
function VoucherForm({owner,direction,existing,name,base,prefill,partyId}:{owner:boolean;direction:Direction;existing?:Voucher;name:string;base:string;prefill:string|null;partyId:string|null}){
  const {t,language}=useLanguage();
  const {business}=useFinance(owner);
  const cache=useQueryClient();
  const [lines,setLines]=useState(()=>existing?.lines??[inputLine(direction)]);
  const [account,setAccount]=useState(existing?.accountId??"");
  const [destination,setDestination]=useState(existing?.destinationId??"");
  const [date,setDate]=useState(existing?.postedOn.slice(0,10)??day());
  const [reference,setReference]=useState(existing?.reference??"");
  const [showReference,setShowReference]=useState(Boolean(existing?.reference));
  const [request,setRequest]=useState(()=>crypto.randomUUID());
  const [issue,setIssue]=useState<Message>();
  const [saveIssue,setSaveIssue]=useState<{key:Message;field:string;rowId?:string;outstanding?:string}>();
  const voucherForm=useRef<HTMLFormElement>(null);
  useEffect(()=>{
    if(saveIssue)voucherForm.current?.querySelector("[data-voucher-error]")?.scrollIntoView({block:"nearest"});
  },[saveIssue]);
  const [saved,setSaved]=useState<Voucher>();
  const [busy,setBusy]=useState(false);
  const submitting=useRef(false);
  const [dirty,setDirty]=useState(false);
  const [activeId,setActiveId]=useState(existing?.lines.find(row=>isSettlement(row.category))?.id);
  const [allocationPage,setAllocationPage]=useState(1);
  const [receiptAmounts,setReceiptAmounts]=useState<Record<string,string>>({});
  const [selecting,setSelecting]=useState(false);
  const title=direction==="IN"?"finIn":direction==="OUT"?"finOut":direction==="OPENING"?"partyOpening":"finTransfer";
  const normallyCash=direction==="IN"||direction==="OUT";
  const accounts=useQuery({queryKey:["finance-accounts",business?.id],enabled:!!business?.id,queryFn:()=>get<Account[]>("/finance/accounts")});
  const available=accounts.data??[];
  const active=lines.find(row=>row.id===activeId);
  const selectedParty=active?.partyId;
  const activeSide=active?sideOf(direction,active.category):direction==="IN"?"IN":"OUT";
  const allocationParams=new URLSearchParams({direction:activeSide,...(selectedParty&&{partyId:selectedParty}),...(existing&&{editing:existing.id})});
  const allocation=useQuery({queryKey:["finance-dues",business?.id,activeSide,selectedParty,existing?.id,allocationPage],
    enabled:!!business?.id&&!!selectedParty&&!!active&&isSettlement(active.category)&&!saved,staleTime:0,
    queryFn:()=>get<Dues>("/finance/outstanding?"+allocationParams+"&page="+allocationPage)});
  const cashAccounts=available.filter(a=>a.kind==="CASH");
  const effectiveAccount=account||(!existing&&normallyCash&&lines.filter(x=>!isDiscount(x.category)).every(x=>x.mode==="cash")&&cashAccounts.length===1?cashAccounts[0].id:"");
  const cashOnly=lines.some(row=>!isDiscount(row.category))&&lines.every(row=>isDiscount(row.category)||row.mode==="cash");
  const autoCash=direction==="IN"&&!account&&cashOnly&&cashAccounts.length<=1;
  const selected=available.find(a=>a.id===effectiveAccount);
  const newLine=()=>({...inputLine(direction),mode:selected?.kind==="BANK"?"bankTransfer":"cash"});
  const preselected=useQuery({queryKey:["finance-prefill",prefill,partyId,direction,business?.id],enabled:!!prefill&&!!partyId&&normallyCash&&!!business?.id,
    queryFn:()=>get<Dues>("/finance/outstanding?"+new URLSearchParams({direction,partyId:partyId!,invoiceId:prefill!}))});
  const due=preselected.data?.rows.find(r=>r.invoiceId===prefill);
  const change=(id:string,patch:Partial<Line>)=>{setDirty(true);setSaveIssue(undefined);setLines(values=>values.map(x=>x.id===id?{...x,...patch}:x));};
  const inScope=(line:Line)=>!!active&&line.partyId===selectedParty&&line.category===active.category;
  const allocated=(due:Due,except?:string)=>lines.reduce((sum,row)=>row.id!==except&&row.invoiceId===due.invoiceId&&row.partyId===due.partyId?sum+cents(row.amount):sum,0);
  const remaining=(due:Due,except?:string)=>cents(due.outstanding)-allocated(due,except);
  const pick=(d:Due,id?:string)=>{
    const target=lines.find(row=>row.id===id);
    const category=target?.category??(direction==="IN"?"customerPayment":"supplierPayment");
    if(lines.some(row=>row.id!==id&&row.partyId===d.partyId&&row.invoiceId===d.invoiceId&&row.category===category))return;
    const patch={partyId:d.partyId,partyName:d.partyName,invoiceId:d.invoiceId,invoiceSerial:d.serial,outstanding:d.outstanding,
      amount:(Math.max(0,remaining(d,id))/100).toFixed(2)};
    if(id){change(id,patch);setActiveId(id);}
    else {
      const row={...newLine(),...patch,category};
      if(lines.length>=40){setIssue("finAllocationLimit");return;}
      setLines(prev=>prev.length===1&&!prev[0].amount&&!prev[0].partyId&&!prev[0].particulars?[row]:[...prev,row]);
      setActiveId(row.id);setDirty(true);
    }
    setAllocationPage(1);
  };
  const removeAllocation=(row:Line)=>{
    const next=lines.filter(line=>line.id!==row.id);
    if(row.id===activeId){
      const fallback=next.find(inScope);
      if(fallback)setActiveId(fallback.id);
      else next.push({...row,invoiceId:undefined,invoiceSerial:undefined,outstanding:undefined,amount:""});
    }
    setLines(next.length?next:[inputLine(direction)]);
    setDirty(true);
  };
  const toggleInvoice=(d:Due,row?:Line)=>{
    if(row){removeAllocation(row);return;}
    if(!active||remaining(d)<=0||d.date.slice(0,10)>date)return;
    if(!active.invoiceId){pick(d,active.id);return;}
    if(lines.length>=40){setIssue("finAllocationLimit");return;}
    setLines([...lines,{...inputLine(direction),category:active.category,mode:active.mode,partyId:d.partyId,partyName:d.partyName,
      invoiceId:d.invoiceId,invoiceSerial:d.serial,outstanding:d.outstanding,amount:(remaining(d)/100).toFixed(2)}]);
    setDirty(true);
  };
  const paymentCategory=direction==="IN"?"customerPayment":"supplierPayment";
  const deductionCategory=direction==="IN"?"discountGiven":"discountReceived";
  const showDeduction=normallyCash&&active?.category===paymentCategory;
  const matchingDeduction=(due:Due)=>lines.find(row=>row.invoiceId===due.invoiceId&&row.partyId===due.partyId&&row.category===deductionCategory);
  function setDeduction(due:Due,payment:Line,value:string){
    const existing=matchingDeduction(due);
    const amount=cents(value);
    if(!/^\d{0,12}(?:\.\d{0,2})?$/.test(value))return;
    const unrelated=allocated(due,payment.id)-cents(existing?.amount);
    const maximum=Math.max(0,cents(due.outstanding)-unrelated);
    if(amount>maximum){setIssue("finTooMuch");return;}
    if(!existing&&value&&lines.length>=40){setIssue("finAllocationLimit");return;}
    setIssue(undefined);setDirty(true);
    setLines(current=>{
      const updated=current.filter(row=>row.id!==existing?.id).map(row=>row.id===payment.id&&cents(row.amount)>maximum-amount?
        {...row,amount:((maximum-amount)/100).toFixed(2)}:row);
      if(value)updated.push(existing?{...existing,amount:value}:{
        ...newLine(),category:deductionCategory,mode:null,partyId:due.partyId,partyName:due.partyName,invoiceId:due.invoiceId,
        invoiceSerial:due.serial,outstanding:due.outstanding,amount:value,
      });
      return updated;
    });
  }

  function chooseDueParty(party:DueParty){
    const alreadySelected=lines.find(row=>row.category===paymentCategory&&row.partyId===party.partyId);
    if(alreadySelected){
      setActiveId(alreadySelected.id);setAllocationPage(1);
      document.getElementById("finance-allocation-anchor")?.scrollIntoView({block:"nearest"});
      return;
    }
    const reusable=lines.find(row=>row.category===paymentCategory&&!row.invoiceId&&!row.amount&&!row.particulars&&!row.note);
    if(!reusable&&lines.length>=40){setIssue("finAllocationLimit");return;}
    const row={...(reusable??newLine()),category:paymentCategory,partyId:party.partyId,partyName:party.partyName};
    setLines(current=>reusable?current.map(item=>item.id===reusable.id?row:item):[...current,row]);
    setActiveId(row.id);setAllocationPage(1);setDirty(true);
    document.getElementById("finance-allocation-anchor")?.scrollIntoView({block:"nearest"});
  }

  const clearAllocations=()=>{
    if(!active)return;
    setLines([...lines.filter(row=>!inScope(row)),{...active,invoiceId:undefined,invoiceSerial:undefined,outstanding:undefined,amount:""}]);
    setDirty(true);
  };
  function setFullAmounts(clear:boolean){
    const used=new Map<string,number>();
    setLines(lines.map(row=>{
      if(!inScope(row)||!row.invoiceId)return row;
      if(clear)return {...row,amount:""};
      const due=allocation.data?.rows.find(d=>d.invoiceId===row.invoiceId);
      const current=due?.outstanding??row.outstanding;
      if(current===undefined)return row;
      const other=lines.reduce((sum,x)=>!inScope(x)&&x.invoiceId===row.invoiceId&&x.partyId===row.partyId?sum+cents(x.amount):sum,0);
      const amount=Math.max(0,cents(current)-other-(used.get(row.invoiceId)??0));
      used.set(row.invoiceId,(used.get(row.invoiceId)??0)+amount);
      return {...row,amount:(amount/100).toFixed(2)};
    }));
  }
  async function selectAll(){
    if(!active||selecting)return;
    setSelecting(true);setIssue(undefined);
    try{
      const data=await get<Dues>("/finance/outstanding?"+allocationParams+"&limit=40");
      const candidates=data.rows.filter(d=>d.date.slice(0,10)<=date&&remaining(d)>0&&!lines.some(row=>inScope(row)&&row.invoiceId===d.invoiceId));
      const unused=active.invoiceId?null:active;
      const room=40-lines.length+(unused?1:0);
      if(!candidates.length)return;
      if(room<=0){setIssue("finAllocationLimit");return;}
      const added=candidates.slice(0,room).map((d,i)=>({...newLine(),...(unused&&i===0?unused:{}),
        category:active.category,mode:active.mode,partyId:d.partyId,partyName:d.partyName,invoiceId:d.invoiceId,
        invoiceSerial:d.serial,outstanding:d.outstanding,amount:(remaining(d)/100).toFixed(2)}));
      setLines([...lines.filter(row=>row.id!==unused?.id),...added]);setDirty(true);
      if(data.count>40||candidates.length>room)setIssue("finAllocationLimit");
    }catch{setIssue("ledgerLoadError");}finally{setSelecting(false);}
  }
  const setAccountChoice=(id:string)=>{
    setSaveIssue(undefined);setAccount(id);
    if(available.find(a=>a.id===id)?.kind==="CASH")setLines(rows=>rows.map(row=>({...row,mode:"cash"})));
    else if(id)setLines(rows=>rows.map(row=>({...row,mode:!row.mode||row.mode==="cash"?"bankTransfer":row.mode})));
  };
  const changeMode=(id:string,mode:string)=>{
    const kind=mode==="cash"?"CASH":"BANK";
    if(selected?.kind!==kind){
      const matches=available.filter(a=>a.kind===kind);
      const recent=matches.find(a=>a.id===allocation.data?.recentAccountId);
      setAccount(recent?.id??(matches.length===1?matches[0].id:""));
      setLines(rows=>rows.map(row=>({...row,mode:kind==="CASH"?"cash":!row.mode||row.mode==="cash"?"bankTransfer":row.mode})));
    }
    change(id,{mode});
  };
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(submitting.current||saved||selecting)return;
    const voucherLines=lines.filter(row=>{
      if(!row.invoiceId)return true;
      if(row.category===deductionCategory&&(!row.amount||/^0+(?:\.0+)?$/.test(row.amount)))return false;
      return !(row.category===paymentCategory&&/^0+(?:\.0+)?$/.test(row.amount)&&lines.some(deduction=>
        deduction.category===deductionCategory&&deduction.invoiceId===row.invoiceId&&deduction.partyId===row.partyId&&cents(deduction.amount)>0));
    });
    setIssue(undefined);setSaveIssue(undefined);
    const missingParty=voucherLines.find(row=>(isSettlement(row.category)||row.category==="advanceReceived"||row.category==="advancePaid")&&!row.partyId);
    if(missingParty){setSaveIssue({key:"receiptParty",field:"party",rowId:missingParty.id});return;}
    const missingInvoice=voucherLines.find(row=>isSettlement(row.category)&&!row.invoiceId);
    if(missingInvoice){setSaveIssue({key:"receiptInvoice",field:"invoice",rowId:missingInvoice.id});return;}
    if(!voucherLines.length || (direction==="TRANSFER"&&(!destination||destination===effectiveAccount))){setIssue("finInvalid");return;}
    if(!date||date>day()){setSaveIssue({key:"receiptDate",field:"date"});return;}
    if(!effectiveAccount&&!autoCash&&(direction==="OPENING"||voucherLines.some(row=>!isDiscount(row.category)))){
      setSaveIssue({key:cashOnly?"receiptCashAccount":"receiptBankAccount",field:"account"});return;
    }
    const invalid=voucherLines.find(row=>!/^-?[0-9]{1,12}(\.[0-9]{1,2})?$/.test(row.amount)||Number(row.amount)===0||
      ((!normallyCash||isDiscount(row.category))&&Number(row.amount)<0));
    if(invalid){setSaveIssue({key:normallyCash?"moneyRegisterAmount":"finAmountCheck",field:"amount",rowId:invalid.id});return;}
    // The server checks outstanding after looking up retries, so a committed payment can be confirmed after a timeout.
    for(const [party,total] of Object.entries(receiptAmounts)){
      const payments=voucherLines.filter(row=>row.category==="customerPayment"&&row.partyId===party);
      if(total&&payments.length&&(!/^-?\d{1,12}(\.\d{1,2})?$/.test(total)||
         payments.reduce((sum,row)=>sum+cents(row.amount),0)!==cents(total))){
        setIssue("receiptUnallocatedError");return;
      }
    }
    if (normallyCash&&!existing&&!reference.trim()&&voucherLines.some(row=>!isDiscount(row.category)&&["bankTransfer","upi","cheque"].includes(row.mode??""))) {
      setSaveIssue({key:"finReferenceRequired",field:"reference"});return;
    }
    const saveNew=(event.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="new";
    submitting.current=true;setBusy(true);
    try{
      const result=await get<Voucher>("/finance/vouchers"+(existing?"/"+existing.id:""),{method:existing?"PATCH":"POST",body:JSON.stringify({
        requestId:request,direction,accountId:autoCash?null:effectiveAccount||null,destinationId:destination||null,date,reference,expectedUpdatedAt:existing?.updatedAt,
        lines:voucherLines.map(row=>({...row,partyName:row.partyName??undefined,note:row.note??undefined,mode:isDiscount(row.category)||direction==="OPENING"?null:direction==="TRANSFER"?(selected?.kind==="CASH"?"cash":"bankTransfer"):
          row.mode})),
      })});
      for(const key of ["finance-accounts","finance-report","finance-dues","finance-invoice-options","finance-parties","finance-prefill","party-ledger","party-ledger-profile","party-ledger-directory","finance-voucher"])void cache.invalidateQueries({queryKey:[key]});
      if(saveNew&&!existing){setLines([newLine()]);setReference("");setRequest(crypto.randomUUID());setDirty(false);setActiveId(undefined);}
      else setSaved(result);
    }catch(error){
      const payload=error instanceof ApiError?error.data as {data?:{reason?:string;row?:number;outstanding?:string}}|undefined:undefined;
      const failure=payload?.data;
      const reasons:Record<string,[Message,string]>={
        amount:["moneyRegisterAmount","amount"],party:["receiptParty","party"],invoice:["receiptInvoice","invoice"],
        invoiceParty:["receiptInvoiceParty","invoice"],invoiceMissing:["receiptInvoiceMissing","invoice"],
        date:["receiptDate","date"],invoiceDate:["receiptInvoiceDate","date"],openingDate:["receiptOpeningDate","date"],
        account:["receiptAccount","account"],cashAccount:["receiptCashAccount","account"],bankAccount:["receiptBankAccount","account"],
        reference:["finReferenceRequired","reference"],fullyPaid:["receiptFullyPaid","amount"],outstanding:["receiptOutstanding","amount"],
        reversal:["receiptReversal","amount"],mode:["receiptMode","mode"],
      };
      const matched=failure?.reason&&reasons[failure.reason];
      if(matched)setSaveIssue({key:matched[0],field:matched[1],rowId:failure.row===undefined?undefined:voucherLines[failure.row]?.id,outstanding:failure.outstanding});
      else if(error instanceof ApiError&&error.statusCode===409)setIssue("receiptConflict");
      else if(error instanceof ApiError&&error.statusCode>=400&&error.statusCode<500&&error.statusCode!==408)setIssue("receiptRejected");
      else setIssue("receiptSaveFailed");
    }finally{submitting.current=false;setBusy(false); }
  }
  const fieldError=(field:string,rowId?:string)=>saveIssue?.field===field&&(!rowId||saveIssue.rowId===rowId)
    ? <span data-voucher-error role="alert" className="mt-1 block text-sm text-red-700">{t(saveIssue.key)}{saveIssue.outstanding!==undefined&&" "+money(saveIssue.outstanding)}</span>:null;
  const partyLines=lines.filter(row=>row.partyId===selectedParty&&row.invoiceId&&sideOf(direction,row.category)===activeSide);
  const sumLines=(items:Line[])=>items.reduce((sum,line)=>sum+cents(line.amount),0);
  const partyCash=sumLines(partyLines.filter(line=>!isDiscount(line.category)));
  const enteredReceipt=selectedParty?receiptAmounts[selectedParty]??"":"";
  const allocatedReceipt=sumLines(partyLines.filter(line=>line.category==="customerPayment"));
  const partyCredits=sumLines(partyLines.filter(line=>isDiscount(line.category)));
  const stamp=existing?new Date(existing.postedAt):new Date();
  const dateOnly=new Date(date+"T00:00:00Z");
  const cashTotal=sumLines(lines.filter(line=>!isDiscount(line.category)));
  const requiresInvoice=lines.some(line=>isSettlement(line.category));
  const movement=direction==="IN"?"finReceived":"finPaid";
  const titles:Message[]=["serial","finCategory","partyName","ledgerInvoice","finParticulars","finMode","amount","note","actions"];
  return <main className="mx-auto w-full min-w-0 max-w-[1536px] p-3 space-y-3 sm:p-5">
    {normallyCash ? <header className="money-register-sheet p-4 sm:p-5">
      <h1 className="text-2xl font-bold">{t(title)} – {t(movement)}</h1>
      <p className="mt-1">{t(direction==="IN"?"moneyRegisterInHint":"moneyRegisterOutHint")}</p>
      <p className="mt-2 text-sm">{name} · <time dateTime={day()}>{day().split("-").reverse().join("-")}</time></p>
      <MoneyRegisterToday owner={owner} direction={direction}/>
    </header> : <h1 className="entry-panel p-3 text-lg font-semibold">{t(title)} · {name}</h1>}
    {!available.length&&!autoCash&&<Link className={button} href={base+"/reports"}>{t("finAddAccount")}</Link>}
    <form ref={voucherForm} className={normallyCash?"money-register-sheet min-w-0":"entry-panel min-w-0"} onSubmit={save}>
      <fieldset disabled={busy||selecting||!!saved} className={normallyCash?"grid items-start gap-3 p-3 sm:grid-cols-3 text-sm":"grid gap-2 p-3 sm:grid-cols-3 xl:grid-cols-6 text-xs"}>
        <div>{t("finVoucher")}<strong className="block">{saved||existing?code(direction,(saved??existing)!.number):t("finAutomatic")}</strong></div>
        <label>{t("date")}<input className={control} type="date" value={date} max={day()} required disabled={busy||!!saved} onChange={e=>{setDate(e.target.value);setDirty(true);setSaveIssue(undefined);}}/>{fieldError("date")}</label>
        {!normallyCash&&<><div>{t("day")}<strong className="block">{date?new Intl.DateTimeFormat(language,{weekday:"long",timeZone:"UTC"}).format(dateOnly):"—"}</strong></div>
        <div>{t("time")}<strong className="block">{new Intl.DateTimeFormat(language,{timeStyle:"medium",timeZone:"Asia/Kolkata"}).format(stamp)}</strong></div></>}
        <div>{autoCash?<div className="text-sm">{t("finAccount")}<strong className="block">{cashAccounts[0]?.name??t("receiptCashAutomatic")}</strong></div>
          :<AccountSelect label="finAccount" accounts={available} value={effectiveAccount} onChange={setAccountChoice}/>}
          {fieldError("account")}
        </div>
        {direction==="TRANSFER"&&<AccountSelect label="finDestination" accounts={available} value={destination} onChange={setDestination}/>}
        {(!normallyCash||showReference||lines.some(row=>row.mode&&row.mode!=="cash"))&&<label>{t("finReference")}<input className={control} value={reference} maxLength={120} onChange={e=>{setReference(e.target.value);setSaveIssue(undefined);}}/>{fieldError("reference")}</label>}
        {normallyCash&&!showReference&&!lines.some(row=>row.mode&&row.mode!=="cash")&&
          <button type="button" className={link+" self-end justify-self-start"} onClick={()=>setShowReference(true)}>{t("finReference")}</button>}
      </fieldset>
      {due&&!dirty&&<button type="button" className={button+" m-2"} onClick={()=>pick(due)}>{t(direction==="IN"?"finCollect":"finPay")} · #{due.serial} · {due.partyName}</button>}
      <div id="finance-allocation-anchor" className="scroll-mt-64"/>
      {active&&selectedParty&&isSettlement(active.category)&&!saved&&<section className="mx-3 mb-3 rounded-md border border-stone-200" aria-label={t("finAllocate")}>
        <div className="flex flex-wrap gap-x-5 gap-y-2 p-3 text-xs">
          <div><h2 className="font-semibold text-sm">{allocation.data?.party?.name??active.partyName}</h2><span>{allocation.data?.party?.mobile??"—"}</span></div>
          <div><span>{t("finOutstanding")}</span><strong className="block">{money(allocation.data?.total)}</strong></div>
          <div><span>{t(activeSide==="IN"?"finReceived":"finPaid")}</span><strong className="block">{money(allocation.data?.previouslyPaid)}</strong></div>
          <div><span>{t("finPending")}</span><strong className="block">{allocation.data?.count??"—"}</strong></div>
          {allocation.data?.recentMode&&modes.includes(allocation.data.recentMode as typeof modes[number])&&!isDiscount(active.category)&&
            <button type="button" className={button} disabled={busy||selecting} onClick={()=>changeMode(active.id,allocation.data!.recentMode!)}>{t("finSuggestedMode")} · {t(("fin"+allocation.data.recentMode) as Message)}</button>}
        </div>
        <fieldset disabled={selecting||busy} className="min-w-0">
          {direction==="IN"&&active.category==="customerPayment"&&<div className="flex flex-wrap items-end gap-3 px-3 pb-3 text-sm">
            <label>{t("receiptExpected")}<input className={control+" max-w-36"} inputMode="text" value={enteredReceipt}
              onChange={event=>{const value=event.target.value;if(/^-?\d{0,12}(?:\.\d{0,2})?$/.test(value)){
                setReceiptAmounts(current=>({...current,[selectedParty]:value}));setIssue(undefined);
              }}}/></label>
            <span>{t("receiptAllocated")} <strong>{money(allocatedReceipt/100)}</strong></span>
            <span>{t("receiptUnallocated")} <strong>{money(enteredReceipt?(cents(enteredReceipt)-allocatedReceipt)/100:null)}</strong></span>
          </div>}
          <div className="flex flex-wrap gap-1 px-3 pb-2">
            <button type="button" className={button} disabled={!allocation.data?.count} onClick={()=>void selectAll()}>{t("finSelectAll")}</button>
            <button type="button" className={button} onClick={clearAllocations}>{t("finClearSelection")}</button>
            <button type="button" className={button} onClick={()=>setFullAmounts(false)}>{t("finFillFull")}</button>
            <button type="button" className={button} onClick={()=>setFullAmounts(true)}>{t("finClearAmounts")}</button>
          </div>
          <div className="invoice-scroll" role="region" aria-label={t("finAllocate")} tabIndex={0}>
            <table className="invoice-grid goods-ledger-grid whitespace-nowrap">
              <thead><tr>{(["date","ledgerInvoice","amount",activeSide==="IN"?"finReceived":"finPaid","finCredits","finOutstanding","actions",...(showDeduction?["finDeduction"]:[]),"finRemaining"] as Message[]).map((key,i)=>
                <th scope="col" className={i>=2&&i!==6?"text-end":"text-start"} key={key}>{t(key)}</th>)}</tr></thead>
              <tbody>{allocation.data?.rows.map(d=>{
                const row=lines.find(x=>inScope(x)&&x.invoiceId===d.invoiceId);
                const left=remaining(d);
                return <tr key={d.invoiceId} className="invoice-item">
                  <td>{d.date.slice(0,10)}</td><td><Link className={link} href={base+(activeSide==="IN"?"/sales/entries/":"/purchases/entries/")+d.invoiceId}>#{d.serial}</Link></td>
                  {[d.net,d.cashPaid,d.credits,d.outstanding].map((n,i)=><td key={i} className="text-end tabular-nums">{money(n)}</td>)}
                  <td><div className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={!!row} disabled={!row&&(d.date.slice(0,10)>date||left<=0)} onChange={()=>toggleInvoice(d,row)}
                      aria-label={t(activeSide==="IN"?"finCollect":"finPay")+" #"+d.serial+" · "+d.date.slice(0,10)}/>
                    {row?<input className={control+" max-w-32 text-end"} inputMode="text" value={row.amount}
                      aria-label={t("amount")+" #"+d.serial+" · "+d.date.slice(0,10)} onChange={e=>change(row.id,{amount:e.target.value})}/>:
                      <button type="button" className={link+" text-xs"} disabled={d.date.slice(0,10)>date||left<=0} onClick={()=>toggleInvoice(d)}>{t(activeSide==="IN"?"finCollect":"finPay")}</button>}
                  </div></td>
                  {showDeduction&&<td>{row&&<input className={control+" max-w-28 text-end"} inputMode="decimal"
                    aria-label={t("finDeduction")+" #"+d.serial} value={matchingDeduction(d)?.amount??""}
                    onChange={event=>setDeduction(d,row,event.target.value)}/>}</td>}
                  <td className={"text-end tabular-nums "+(left<0?negative:"")}>{money(left/100)}</td>
                </tr>;
              })}
              {!allocation.data?.rows.length&&<tr><td colSpan={showDeduction?9:8} className="text-center" role="status">{t(allocation.isError?"ledgerLoadError":allocation.isPending?"ledgerLoading":"ledgerEmpty")}</td></tr>}</tbody>
              {allocation.data&&<tfoot><tr><th colSpan={5}>{t("invoiceTotal")}</th>
                <td className="text-end">{money(allocation.data.total)}</td>
                <td className="text-end">{money(partyCash/100)}</td>
                {showDeduction&&<td className="text-end">{money(partyCredits/100)}</td>}
                <td className="text-end">{money((cents(allocation.data.total)-partyCash-partyCredits)/100)}</td>
              </tr></tfoot>}
            </table>
          </div>
          {allocation.data&&<Pager page={allocationPage} count={allocation.data.count} size={20} go={setAllocationPage}/>}
        </fieldset>
      </section>}
      <fieldset disabled={busy||selecting||!!saved} className="min-w-0">
        <div className="invoice-scroll" role="region" aria-label={t("moneyRegisterEntries")} tabIndex={0}><table className={"invoice-grid goods-ledger-grid "+(normallyCash?"money-entry-grid":"min-w-[1030px]")}>
          <thead><tr>{titles.map(key=><th scope="col" key={key} hidden={normallyCash&&key==="ledgerInvoice"&&!requiresInvoice}>{t(normallyCash&&key==="finCategory"?"moneyRegisterType":key)}</th>)}</tr></thead>
          <tbody onKeyDown={event=>{
            if(!normallyCash||event.key!=="Enter"||event.defaultPrevented||event.nativeEvent.isComposing||
              !(event.target instanceof HTMLInputElement)||event.target.getAttribute("role")==="combobox")return;
            event.preventDefault();
            const fields=Array.from(event.currentTarget.querySelectorAll<HTMLElement>("input, select")).filter(field=>field.getClientRects().length);
            (fields[fields.indexOf(event.target)+1]??event.currentTarget.closest("fieldset")?.querySelector<HTMLElement>("[data-add-money]"))?.focus();
          }}>{lines.map((row,i)=>{
            const discount=isDiscount(row.category);
            const side=sideOf(direction,row.category);
            const restricted=isSettlement(row.category)||row.category==="advanceReceived"||row.category==="advancePaid";
            const partyLabel=!restricted?"partyName":side==="IN"?"CUSTOMER":"SUPPLIER";
            return <tr className="invoice-item" key={row.id}><th scope="row">{i+1}</th>
              <td data-label={t("moneyRegisterType")}><select className={control} aria-label={t("finCategory")} value={row.category} onChange={e=>{change(row.id,{category:e.target.value,partyId:undefined,partyName:undefined,invoiceId:undefined,invoiceSerial:undefined,outstanding:undefined,amount:row.invoiceId?"":row.amount});setActiveId(row.id);setAllocationPage(1);}}>
                {choices[direction].filter(c=>direction!=="OUT"||!(expenseChoices as readonly string[]).includes(c)).map(c=><option key={c} value={c}>{t(c)}</option>)}
                {direction==="OUT"&&<optgroup label={t("finExpenseTypes")}>{expenseChoices.map(c=><option key={c} value={c}>{t(c)}</option>)}</optgroup>}</select></td>
              <td data-label={t(partyLabel)}>{normallyCash?<><PartyPicker owner={owner} value={row.partyName??""} direction={restricted?side:undefined} label={partyLabel} onChange={(name,id)=>{change(row.id,{partyName:name,partyId:id,invoiceId:undefined,invoiceSerial:undefined,outstanding:undefined,amount:row.invoiceId?"":row.amount});setActiveId(row.id);setAllocationPage(1);}}/>
                {row.partyId&&isSettlement(row.category)&&<button type="button" className={link+" text-xs"} onClick={()=>{setActiveId(row.id);setAllocationPage(1);}}>{t("finAllocate")}</button>}</>:"—"}{fieldError("party",row.id)}</td>
              <td data-label={t("ledgerInvoice")} hidden={normallyCash&&!requiresInvoice}>{isSettlement(row.category)?<InvoicePicker owner={owner} direction={side} party={row.partyId} editing={existing?.id} choose={d=>pick(d,row.id)} serial={row.invoiceSerial} invoiceId={row.invoiceId}/>:"—"}{fieldError("invoice",row.id)}</td>
              <td data-label={t("finParticulars")}><input className={control} value={row.particulars} maxLength={200} aria-label={t("finParticulars")} onChange={e=>change(row.id,{particulars:e.target.value})}/></td>
              <td data-label={t("finMode")}>{discount?t("finNonCash"):!normallyCash?"—":<select className={control} aria-label={t("finMode")}
                value={row.mode??"cash"} onChange={e=>changeMode(row.id,e.target.value)}>
                {modes.map(m=><option key={m} value={m}>{t(`fin${m}`)}</option>)}</select>}{fieldError("mode",row.id)}</td>
              <td data-label={t("amount")}><input className={control+" min-w-28 text-end"} inputMode={normallyCash?"text":"decimal"} value={row.amount} aria-label={t("amount")} onChange={e=>change(row.id,{amount:e.target.value})}/>{fieldError("amount",row.id)}</td>
              <td data-label={t("note")}><input className={control} value={row.note??""} maxLength={500} aria-label={t("note")} onChange={e=>change(row.id,{note:e.target.value})}/></td>
              <td><button type="button" className={button} disabled={lines.length<=1} aria-label={t("remove")} onClick={()=>removeAllocation(row)}><Trash2 size={15}/></button></td>
            </tr>;
          })}</tbody>
          {!normallyCash&&<tfoot><tr>{titles.map((key,i)=>i===0?<th key={key}>{t("invoiceTotal")}</th>:<td key={key} className="text-end">{key==="amount"?money(lines.filter(x=>!isDiscount(x.category)).reduce((sum,x)=>sum+Math.round((Number(x.amount)||0)*100),0)/100):"—"}</td>)}</tr></tfoot>}
        </table></div>
        <div className="flex flex-wrap items-center justify-between gap-2 p-3">
          <p className="text-sm">{normallyCash?<><strong className={financialTone(cashTotal,direction==="IN"?"incoming":"outgoing")}>{t(movement)} {money(cashTotal/100)}</strong>{lines.some(line=>isDiscount(line.category))&&<span className="ms-3">{t("finDeductionTotal")} {money(sumLines(lines.filter(line=>isDiscount(line.category)))/100)}</span>}</>:t("finSettlementRules")}</p>
          {normallyCash&&<button type="button" data-add-money className={button} disabled={lines.length>=40} onClick={()=>{setLines(rows=>[...rows,newLine()]);requestAnimationFrame(()=>document.querySelector<HTMLSelectElement>(".money-entry-grid tbody tr:last-child select")?.focus());}}>{t("moneyRegisterAdd")}</button>}
        </div>
      </fieldset>
      {saveIssue&&!saveIssue.rowId&&["amount","party","invoice","mode"].includes(saveIssue.field)&&<p role="alert" className="px-3 text-red-700">{t(saveIssue.key)}</p>}
      {issue&&<p role="alert" className="px-3 text-sm text-red-700">{t(issue)}</p>}
      {saved&&<p role="status" className="px-3 text-emerald-700">{t(normallyCash?"moneyRegisterSaved":"finSaved")} {code(direction,saved.number)}</p>}
      <footer className="flex flex-wrap justify-end gap-2 p-3">
        <Link className={button} href={base+(direction==="IN"?"/aavak-report":direction==="OUT"?"/javak-report":"/reports")}>{t(saved?"finReports":"cancel")}</Link>
        {!normallyCash&&!existing&&!saved&&<button type="submit" className={button} value="new" disabled={busy}>{t("invoiceSaveNew")}</button>}
        {saved&&!existing&&<button type="button" className={button} onClick={()=>{setSaved(undefined);setLines([newLine()]);setRequest(crypto.randomUUID());setReference("");setShowReference(false);setReceiptAmounts({});setDate(day());setDirty(false);setActiveId(undefined);}}>{t(normallyCash?"moneyRegisterNew":"invoiceSaveNew")}</button>}
        {!saved&&<button type="submit" className={button+" entry-button-primary"} disabled={busy||selecting||accounts.isPending}>{t(busy?"saving":normallyCash?"moneyRegisterSave":"save")}</button>}
      </footer>

    </form>
    {normallyCash&&<MoneyRegisterHistory owner={owner} direction={direction}/>}
    {normallyCash&&!existing&&!saved&&<details className="money-register-sheet p-3">
      <summary className="cursor-pointer font-semibold">{t(direction==="IN"?"finCollectFrom":"finPayTo")}</summary>
      <DuePartyList owner={owner} direction={direction} onSelect={chooseDueParty}/>
    </details>}
  </main>;
}

function dates(preset:string){
  const today=new Date(day()+"T00:00:00Z"),start=new Date(today),end=new Date(today);
  if(preset==="yesterday"){start.setUTCDate(start.getUTCDate()-1);end.setUTCDate(end.getUTCDate()-1);}
  if(preset==="week")start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
  if(preset==="month")start.setUTCDate(1);
  if(preset==="previous"){start.setUTCDate(1);start.setUTCMonth(start.getUTCMonth()-1);end.setUTCDate(0);}
  if(preset==="year"){const year=start.getUTCFullYear()-(start.getUTCMonth()<3?1:0);start.setUTCFullYear(year,3,1);}
  return ["today","yesterday","week","month","previous","year"].includes(preset)?{from:start.toISOString().slice(0,10),to:end.toISOString().slice(0,10)}:{};
}
const registerPeriods = {
  today:"carateToday", yesterday:"carateYesterday", month:"carateMonth", custom:"moneyRegisterDate",
} as const;

function useMoneyRegister(owner:boolean,direction:"IN"|"OUT",range:{from?:string;to?:string;partyId?:string;mode?:string;q?:string},page:number){
  const {business,user}=useFinance(owner);
  return useQuery({
    queryKey:["finance-report","money-register",business?.id,user?.id,direction,range,page],
    enabled:Boolean(business?.id&&range.from),
    queryFn:()=>get<Report>("/finance/report?"+new URLSearchParams({from:range.from??"",to:range.to??"",
      ...(range.partyId&&{partyId:range.partyId}),...(range.mode&&{mode:range.mode}),...(range.q&&{q:range.q}),
      report:"flow",direction,page:String(page)})),
  });
}

function MoneyRegisterToday({owner,direction}:{owner:boolean;direction:"IN"|"OUT"}){
  const {t}=useLanguage();
  const {data}=useMoneyRegister(owner,direction,dates("today"),1);
  if(!data)return null;
  return <p className="mt-3 flex flex-wrap gap-4 border-t border-stone-200 pt-3 text-sm">
    <strong>{t("carateToday")}</strong>
    <span>{t("moneyRegisterEntries")} <strong>{data.totals.count}</strong></span>
    <span>{t(direction==="IN"?"finReceived":"finPaid")} <strong>{money(direction==="IN"?data.totals.received:data.totals.paid)}</strong></span>
  </p>;
}

function MoneyRegisterHistory({owner,direction}:{owner:boolean;direction:"IN"|"OUT"}){
  const {t,language}=useLanguage();
  const {base,can}=useFinance(owner);
  const [period,setPeriod]=useState<keyof typeof registerPeriods>("today");
  const [date,setDate]=useState(day);
  const [page,setPage]=useState(1);
  const [customer,setCustomer]=useState({name:"",id:""});
  const [paymentMode,setPaymentMode]=useState("");
  const [voucher,setVoucher]=useState("");
  const [voucherFilter,setVoucherFilter]=useState("");
  const range={...(period==="custom"?{from:date,to:date}:dates(period)),
    ...(customer.id&&{partyId:customer.id}),...(paymentMode&&{mode:paymentMode}),...(voucherFilter&&{q:voucherFilter})};
  const columns:Message[]=direction==="IN"?["date","finVoucher","partyName","ledgerInvoice","finParticulars","finMode","amount","note","actions"]:
    ["date","finVoucher","partyName","finParticulars","amount","actions"];
  const reportLink=base+(direction==="IN"?"/aavak-report":"/javak-report");
  const entryLink=base+(direction==="IN"?"/aavak":"/javak");
  const movement=direction==="IN"?"finReceived":"finPaid";
  const query=useMoneyRegister(owner,direction,range,page);
  const data=query.data;
  const format=new Intl.DateTimeFormat(language,{dateStyle:"medium",timeZone:"UTC"});
  return <section className="money-register-sheet" aria-labelledby="money-register-history">
    <header className="flex flex-wrap items-center justify-between gap-3 p-3">
      <h2 id="money-register-history" className="text-lg font-semibold">{t("moneyRegisterHistory")}</h2>
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(registerPeriods) as Array<keyof typeof registerPeriods>).map(value=>
          <button key={value} type="button" className={button} aria-pressed={period===value}
            onClick={()=>{setPeriod(value);setPage(1);}}>{t(registerPeriods[value])}</button>)}
        {period==="custom"&&<input className={control+" w-auto"} type="date" aria-label={t("moneyRegisterDate")}
          max={day()} value={date} onChange={event=>{setDate(event.target.value);setPage(1);}}/>}
      </div>
    </header>
    {direction==="IN"&&<form className="flex flex-wrap items-end gap-3 px-3 pb-3" onSubmit={event=>{
      event.preventDefault();setVoucherFilter(voucher.trim());setPage(1);
    }}>
      <div><span className="block text-sm">{t("CUSTOMER")}</span>
        <PartyPicker owner={owner} value={customer.name} label="CUSTOMER" onChange={(name,id)=>{
          setCustomer({name,id:id??""});setPage(1);
        }}/></div>
      <label className="text-sm">{t("finMode")}<select className={control} value={paymentMode}
        onChange={event=>{setPaymentMode(event.target.value);setPage(1);}}>
        <option value="">{t("carateAll")}</option>{modes.map(mode=><option value={mode} key={mode}>{t(("fin"+mode) as Message)}</option>)}
      </select></label>
      <label className="text-sm">{t("finVoucher")}<input className={control} value={voucher} maxLength={160}
        onChange={event=>setVoucher(event.target.value)}/></label>
      <button type="submit" className={button}>{t("search")}</button>
    </form>}
    <div className="invoice-scroll" role="region" aria-labelledby="money-register-history" tabIndex={0}>
      <table className="invoice-grid goods-ledger-grid min-w-[38rem]">
        <thead><tr>{columns.map(label=>
          <th scope="col" key={label}>{t(label)}</th>)}</tr></thead>
        <tbody>{data?.rows.map(row=><tr key={row.id}>
          <td>{format.format(new Date(row.day))}</td>
          <td>{code(direction,row.number)}</td>
          <td>{row.party||"—"}</td>
          {direction==="IN"&&<td>{row.serial?"#"+row.serial:"—"}</td>}
          <td>{row.particulars||t(row.category as Message)}</td>
          {direction==="IN"&&<td>{row.mode?t(("fin"+row.mode) as Message):t("finNonCash")}</td>}
          <td className="text-end tabular-nums">{money(row.amount)}</td>
          {direction==="IN"&&<td>{row.note||"—"}</td>}
          <td>
            <details>
              <summary className={link+" cursor-pointer"}>{t("viewMaster")}</summary>
              <div className="mt-1 space-y-1 text-sm">
                <div>{t("moneyRegisterType")} · {t(row.category as Message)}</div>
                <div>{t("finMode")} · {row.mode?t(("fin"+row.mode) as Message):t("finNonCash")}</div>
                {row.serial&&<div>{t("ledgerInvoice")} · #{row.serial}</div>}
                {row.reference&&<div>{t("finReference")} · {row.reference}</div>}
                {row.note&&<div>{t("note")} · {row.note}</div>}
              </div>
            </details>
            {can("accounting:edit")&&<Link className={link} href={entryLink+"?edit="+row.voucherId}>{t("editMaster")}</Link>}
          </td>
        </tr>)}
        {!data?.rows.length&&<tr><td colSpan={columns.length} role="status">{t(!range.from?"moneyRegisterDate":query.isError?"ledgerLoadError":query.isPending?"ledgerLoading":"ledgerEmpty")}</td></tr>}
        </tbody>
      </table>
    </div>
    <footer className="flex flex-wrap items-center gap-4 p-3 text-sm">
      {data&&<><span>{t("moneyRegisterEntries")} <strong>{data.totals.count}</strong></span>
        <span>{t(movement)} <strong>{money(direction==="IN"?data.totals.received:data.totals.paid)}</strong></span></>}
      <Link className={link+" ms-auto"} href={reportLink}>{t(direction==="IN"?"finInReport":"finOutReport")}</Link>
    </footer>
    {data&&(page>1||data.totals.count>data.pageSize)&&<Pager page={page} count={data.totals.count} size={data.pageSize} go={setPage}/>}
  </section>;
}

const periods={all:"carateAll",today:"carateToday",yesterday:"carateYesterday",week:"carateWeek",month:"carateMonth",previous:"finPreviousMonth",year:"finYear",custom:"carateCustom"} as const;
function Accounts({owner,accounts,changed}:{owner:boolean;accounts:Account[];changed:()=>void}){
  const {t}=useLanguage();
  const {can,base}=useFinance(owner);
  const [issue,setIssue]=useState(false);
  const [busy,setBusy]=useState(false);
  async function add(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy)return;
    const form=event.currentTarget;
    setIssue(false);setBusy(true);
    try{await get<Account>("/finance/accounts",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(form)))});form.reset();changed();}
    catch{setIssue(true);}finally{setBusy(false);}
  }
  return <details className="entry-panel p-3 print:hidden" open={!accounts.length||undefined}>
    <summary className="cursor-pointer font-semibold">{t("finAccounts")}</summary>
    <ul className="m-2 flex flex-wrap gap-3 text-sm">{accounts.map(a=><li key={a.id}>{a.name} · {t(a.kind==="CASH"?"finCash":"finBank")}</li>)}</ul>
    {can("accounting:create")&&<form className="flex flex-wrap items-end gap-2" onSubmit={add}>
      <label className="text-xs">{t("finAccountName")}<input className={control} name="name" required maxLength={100}/></label>
      <label className="text-xs">{t("finAccount")}<select name="kind" className={control}><option value="CASH">{t("finCash")}</option><option value="BANK">{t("finBank")}</option></select></label>
      <button className={button} disabled={busy}>{t("finAddAccount")}</button>
      {accounts.length>0&&<Link className={button} href={base+"/opening-balance"}>{t("partyOpening")}</Link>}
      {accounts.length>1&&<Link className={button} href={base+"/transfers"}>{t("finTransfer")}</Link>}
      {issue&&<p role="alert" className="text-red-700 text-xs">{t("finInvalid")}</p>}
    </form>}
  </details>;
}
export function FinanceReports({owner,initial="finSummary"}:{owner:boolean;initial?:ReportKey}){
  const {t}=useLanguage();
  const {business,base,can}=useFinance(owner);
  const params=useSearchParams();
  const viewKey=params.get("report");
  const active=keys.includes(viewKey as ReportKey)?viewKey as ReportKey:initial;
  if(!can("accounting:view"))return <p className="p-4">{t("masterDenied")}</p>;
  return <main className="finance-print mx-auto w-full min-w-0 max-w-[1536px] p-3 space-y-3 sm:p-5">
    <header className="entry-panel flex flex-wrap items-center justify-between gap-2 p-3"><h1 className="text-lg font-semibold">{t(active)} · {business?.name}</h1>
      {initial==="finSummary"&&<Link href={base+"/reports/final-accounts"} className={button}>{t("finalAccountsNav")}</Link>}</header>
    <nav aria-label={t("finReports")} className="entry-panel flex flex-wrap gap-1 p-2 print:hidden">
      {keys.map(k=><Link className={button+(active===k?" entry-button-primary":"")} href={base+(k==="finInReport"?"/aavak-report":k==="finOutReport"?"/javak-report":"/reports?report="+k)} key={k}>{t(k)}</Link>)}
    </nav>
    {active==="finReceivable"||active==="finPayable"||active==="finPartyOutstanding"?
      <>{active!=="finPayable"&&<DueTable key="receivable" owner={owner} direction="IN"/>}{active!=="finReceivable"&&<DueTable key="payable" owner={owner} direction="OUT"/>}</>:
      <TransactionReport key={active+params.toString()} owner={owner} view={active} partyId={params.get("partyId")} initialSearch={params.get("q")??""}/>}
  </main>;
}
function TransactionReport({owner,view,partyId,initialSearch}:{owner:boolean;view:ReportKey;partyId:string|null;initialSearch:string}){
  const {t,language}=useLanguage();
  const {business,base,can}=useFinance(owner);
  const {verify,prompt}=useEditVerification();
  const cache=useQueryClient();
  const [preset,setPreset]=useState(view==="finDaily"?"today":view==="finMonthly"?"month":"all");
  const [filters,setFilters]=useState<Record<string,string>>(()=>({...dates(preset),...(initialSearch&&{q:initialSearch})}) as Record<string,string>);
  const [selected,setSelected]=useState("");
  const [page,setPage]=useState(1);
  const [party,setParty]=useState({name:"",id:partyId??""});
  const [issue,setIssue]=useState<Message>();
  const [busy,setBusy]=useState(false);
  const [print,setPrint]=useState<Report>();
  const direction=view==="finInReport"?"IN":view==="finOutReport"?"OUT":undefined;
  const book=["finDaily","finMonthly","finCashLedger","finBankLedger"].includes(view);
  const kind=book?(view==="finBankLedger"?"BANK":"CASH"):undefined;
  const report=book?"book":view==="finIncome"?"income":view==="finExpenses"?"expense":view==="finSummary"?"summary":"flow";
  const queryString=(n:number,limit?:number)=>new URLSearchParams({...filters,report,page:String(n),...(limit&&{limit:String(limit)}),...(direction&&{direction}),...(kind&&{kind}),...(partyId&&{partyId})});
  const query=useQuery({queryKey:["finance-report",business?.id,view,partyId,filters,page],enabled:!!business?.id,staleTime:0,
    queryFn:()=>get<Report>("/finance/report?"+queryString(page))});
  const accounts=useQuery({queryKey:["finance-accounts",business?.id],enabled:!!business?.id,queryFn:()=>get<Account[]>("/finance/accounts")});
  const snapshots=useQuery({queryKey:["finance-report",business?.id,"snapshot",filters.from,filters.to],enabled:!!business?.id&&view==="finSummary",
    queryFn:()=>get<{sales:string|null;purchases:string|null;waste:string|null;advanceReceived:string;advancePaid:string}>("/finance/dashboard?"+new URLSearchParams({...(filters.from&&{from:filters.from}),...(filters.to&&{to:filters.to})}))});
  const dashboard=useQuery({queryKey:["finance-report",business?.id,"balance-summary"],enabled:!!business?.id&&view==="finSummary",
    queryFn:async()=>Promise.all(["CASH","BANK"].map(k=>get<Report>("/finance/report?report=book&limit=1&kind="+k)))});
  const outstanding=useQuery({queryKey:["finance-dues",business?.id,"balance-summary"],enabled:!!business?.id&&view==="finSummary",
    queryFn:async()=>Promise.all((["IN","OUT"] as const).map(dir=>can(dir==="IN"?"sales:view":"purchases:view")?get<Dues>("/finance/outstanding?direction="+dir):null))});
  const allowedAccounts=(accounts.data??[]).filter(a=>!kind||a.kind===kind);
  const columns:Message[]=book?["date","time","finParticulars","finVoucher","partyDebit","partyCredit","partyRunning","actions"]:
    ["date","time","finVoucher","partyName","finCategory","ledgerInvoice","finMode","finReference","amount","note","actions"];
  const date=(d:string)=>new Intl.DateTimeFormat(language,{dateStyle:"medium",timeZone:"UTC"}).format(new Date(d));
  const time=(d:string)=>new Intl.DateTimeFormat(language,{timeStyle:"medium",timeZone:"Asia/Kolkata"}).format(new Date(d));
  const tr=(name:string)=>t(name as Message);
  function output(row:Transaction){
    const common=[date(row.day),time(row.happened)],voucher=code(row.direction,row.number),details=row.particulars||tr(row.category);
    return book?[...common,details,voucher,row.direction==="OPENING"?"—":money(row.debitCash),row.direction==="OPENING"?"—":money(row.creditCash),money(row.runningBalance)]:
      [...common,voucher,row.party??"—",tr(row.category),row.serial?"#"+row.serial:"—",row.mode?tr("fin"+row.mode):t("finNonCash"),row.reference??"—",money(row.amount),row.note??details];
  }
  function apply(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setIssue(undefined);
    const fields=Object.fromEntries([...new FormData(event.currentTarget)].filter(([,v])=>String(v).trim()!=="").map(([k,v])=>[k,String(v).trim()]));
    const values={...fields,...dates(preset),...(selected&&{accountId:selected}),...(party.id&&{partyId:party.id})};
    setFilters(values as Record<string,string>);setPage(1);
  }
  async function exportReport(format:"print"|"csv"|"xlsx"){
    setIssue(undefined);setBusy(true);
    try{
      const all=await get<Report>("/finance/report?"+queryString(1,1000));
      if(all.totals.count>1000){setIssue("partyExportLimit");return;}
      if(format==="print"){setPrint(all);requestAnimationFrame(()=>requestAnimationFrame(()=>window.print()));return;}
      const rows=[
        [t(view),business?.name??""],
        [t("ledgerFrom"),filters.from??"",t("ledgerTo"),filters.to??""],
        ...(book?[[t("partyOpening"),all.balances.opening,t("partyClosing"),all.balances.closing],
          [t("partyDebit"),all.totals.debit,t("partyCredit"),all.totals.credit],
          [t("finOpeningAdjustments"),all.balances.openingAdjustments??"0"]]:
          [[t("finReceived"),all.totals.received,t("finPaid"),all.totals.paid]]),
        columns.slice(0,-1).map(t),...all.rows.map(row=>output(row).map((value,i)=>book ?
          i===4&&row.direction!=="OPENING"?row.debitCash:i===5&&row.direction!=="OPENING"?row.creditCash:i===6?row.runningBalance:value
          : i===8?row.amount:value)),
      ];
      if(format==="xlsx"){
        const heading=rows.length-all.rows.length-1;
        const numericColumns=book?[4,5,6]:[8];
        const formats:Record<string,{tone:string}>={};
        const workbookRows=rows.map((row,index)=>row.map((value,column)=>{
          if(index<=heading||!numericColumns.includes(column)||!/^[-+]?\d+(\.\d+)?$/.test(value)||Math.abs(Number(value))>=1e13)return value;
          formats[index+":"+column]={tone:"financial-neutral"};
          return Number(value);
        }));
        download("GoodsKeeping_"+t(view).replace(/[^a-zA-Z0-9]+/g,"_")+"_"+(filters.to??day())+".xlsx",
          analyticsWorkbook(workbookRows,heading,{name:"Register",orientation:"landscape",formats}),
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        return;
      }
      const safe=(value:string)=>'"'+(/^[\s]*[=+\-@\t\n\r]/.test(value)&&!/^[-+]?\d+(\.\d+)?$/.test(value)?"'"+value:value).replaceAll('"','""')+'"';
      const blob=new Blob(["\uFEFF",rows.map(row=>row.map(safe).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"});
      const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=view+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{setIssue("ledgerLoadError");}finally{setBusy(false);}
  }
  async function cancel(id:string){
    if(!window.confirm(t("finConfirm")))return;
    await verify(async()=>{
      try{await get<Voucher>("/finance/vouchers/"+id+"/cancel",{method:"POST"});
        for(const key of ["finance-report","finance-dues","party-ledger","finance-voucher"])void cache.invalidateQueries({queryKey:[key]});
      }catch{setIssue("finInvalid");}
    });
  }
  const table=(data:Report|undefined,paper=false)=><div className="invoice-scroll entry-panel"><table className="invoice-grid goods-ledger-grid whitespace-nowrap">
    <thead><tr>{columns.filter(k=>!paper||k!=="actions").map(k=><th key={k}>{t(k)}</th>)}</tr></thead>
    <tbody>{data?.rows.map(row=><tr className="invoice-item" key={row.id}>{output(row).map((v,i)=>{
      const numeric=book?i>=4:i===8;
      const shade=book?(i===4?financialTone(Number(row.debitCash),"incoming"):i===5?financialTone(Number(row.creditCash),"outgoing"):i===6?"financial-neutral":""):
        i===8?financialTone(Number(row.amount),row.direction==="OUT"?"outgoing":row.direction==="IN"?"incoming":"neutral"):"";
      const sale = row.category==="discountGiven" || (row.direction==="IN" && row.category!=="discountReceived");
      const invoice = !paper&&!book&&i===5&&row.invoiceId&&can(sale?"sales:view":"purchases:view");
      return <td key={i} className={(numeric?"text-end tabular-nums ":"")+(shade||"")}>{invoice?<Link className={link} href={base+(sale?"/sales/entries/":"/purchases/entries/")+row.invoiceId}>{v}</Link>:v}</td>;
    })}{!paper&&<td className="flex flex-wrap gap-1">
      {can("accounting:edit")&&<Link className={link} href={base+(row.direction==="IN"?"/aavak":row.direction==="OUT"?"/javak":row.direction==="OPENING"?"/opening-balance":"/transfers")+"?edit="+row.voucherId}>{t("editMaster")}</Link>}
      {can("accounting:delete")&&<button className="text-xs text-red-700 underline" onClick={()=>void cancel(row.voucherId)}>{t("finCancelVoucher")}</button>}
    </td>}</tr>)}
    {!data?.rows.length&&<tr><td colSpan={columns.length} className="text-center">{t(query.isPending?"ledgerLoading":query.isError?"ledgerLoadError":"ledgerEmpty")}</td></tr>}</tbody>
  </table></div>;
  const metrics=(data:Report)=>{
    const total=data.totals,balance=data.balances;
    const figures:[Message,string,string?][]=book?[["partyOpening",balance.opening],["partyDebit",total.debit,positive],["partyCredit",total.credit,negative],...(Number(balance.openingAdjustments)?[["finOpeningAdjustments",balance.openingAdjustments!]] as [Message,string][]:[]),["partyClosing",balance.closing,Number(balance.closing)<0?negative:positive]]:[
      ...(direction?[]:[["finIncome",total.income,positive],["finExpenses",total.expense,negative]] as [Message,string,string][]),
      ...(direction==="OUT"?[]:[["finReceived",total.received,positive]] as [Message,string,string][]),
      ...(direction==="IN"?[]:[["finPaid",total.paid,negative]] as [Message,string,string][]),
      ...(direction?[["carateToday",balance.today],["carateWeek",balance.week],["carateMonth",balance.month]] as [Message,string][]:[]),
    ];
    return <dl className="entry-panel flex flex-wrap gap-x-5 gap-y-2 p-3 text-xs">{figures.map(([label,value,shade])=><div key={label}>
      <dt>{t(label)}</dt><dd className={"font-semibold tabular-nums "+(shade??"")}>{money(value)}</dd></div>)}</dl>;
  };
  return <>
    {prompt}
    <section className="space-y-3 print:hidden">
      {view==="finSummary"&&<>
        <Accounts owner={owner} accounts={accounts.data??[]} changed={()=>void accounts.refetch()}/>
        <dl className="entry-panel flex flex-wrap gap-x-5 gap-y-2 p-3 text-xs">
          {([["finCashLedger",dashboard.data?.[0].balances.closing],["finBankLedger",dashboard.data?.[1].balances.closing],
            ["finReceivable",outstanding.data?.[0]?.total],["finPayable",outstanding.data?.[1]?.total],
            ["finLegacySales",snapshots.data?.sales],["finLegacyPurchases",snapshots.data?.purchases],["wastageLoss",snapshots.data?.waste],
            ["finAdvanceOutstanding",snapshots.data?.advanceReceived],["finSupplierAdvanceOutstanding",snapshots.data?.advancePaid]] as const).map(([k,v])=><div key={k}><dt>{t(k)}</dt><dd className={Number(v)<0||(["finPayable","finLegacyPurchases","wastageLoss","finSupplierAdvanceOutstanding"] as string[]).includes(k)?negative:positive}>{money(v)}</dd></div>)}
        </dl><p className="px-1 text-xs">{t("finRecordedBalance")}</p>
      </>}
      <form className="entry-panel grid grid-cols-2 items-end gap-2 p-3 text-xs sm:grid-cols-4 xl:grid-cols-6" onSubmit={apply}>
        <label className="min-w-0">{t("search")}<SuggestionInput scope={direction==="IN"?"aavak":direction==="OUT"?"javak":"finance"} name="q" className={control} type="search" defaultValue={initialSearch} maxLength={160}/></label>
        <label className="min-w-0">{t("partyName")}<PartyPicker owner={owner} value={party.name} onChange={(name,id)=>setParty({name,id:id??""})}/></label>
        <label className="min-w-0">{t("caratePeriod")}<select className={control} value={preset} onChange={e=>setPreset(e.target.value)}>
          {Object.entries(periods).map(([k,v])=><option key={k} value={k}>{t(v)}</option>)}</select></label>
        {preset==="custom"&&<><label className="min-w-0">{t("ledgerFrom")}<input className={control} type="date" name="from"/></label>
          <label className="min-w-0">{t("ledgerTo")}<input className={control} type="date" name="to"/></label></>}
        <label className="min-w-0">{t("carateFromTime")}<input className={control} type="time" name="fromTime"/></label>
        <label className="min-w-0">{t("carateToTime")}<input className={control} type="time" name="toTime"/></label>
        <label className="min-w-0">{t("finCategory")}<select className={control} name="category"><option value="">{t("allContacts")}</option>
          {(direction?choices[direction]:[...choices.IN,...choices.OUT,...choices.TRANSFER,...choices.OPENING]).map(k=><option key={k} value={k}>{t(k)}</option>)}</select></label>
        <label className="min-w-0">{t("finMode")}<select className={control} name="mode"><option value="">{t("allContacts")}</option>
          {modes.map(k=><option key={k} value={k}>{t(`fin${k}`)}</option>)}</select></label>
        <AccountSelect label="finAccount" accounts={allowedAccounts} value={selected} onChange={setSelected} blank/>
        <button className={button+" entry-button-primary"}>{t("ledgerApply")}</button>
      </form>
      {query.data&&metrics(query.data)}
      {query.data&&direction&&<div className="entry-panel flex flex-wrap gap-3 p-3 text-xs">{query.data.groups.map(group=><p key={group.category}>{tr(group.category)} <strong className={direction==="IN"?positive:negative}>{money(group.amount)}</strong></p>)}</div>}
      {book&&<p className="text-xs">{t("finRecordedBalance")}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button className={button} disabled={busy||!query.data} onClick={()=>void exportReport("xlsx")}>Download Excel</button>
        <button className={button} disabled={busy||!query.data} onClick={()=>void exportReport("csv")}>{t("partyExport")}</button>
        <button className={button} disabled={busy||!query.data} onClick={()=>void exportReport("print")}>{t("ledgerPrint")}</button>
      </div>
      {issue&&<p role="alert" className="text-sm text-red-700">{t(issue)}</p>}
      {table(query.data)}
      {query.data&&<Pager page={page} count={query.data.totals.count} size={query.data.pageSize} go={setPage}/>}
    </section>
    {print&&<section className="hidden space-y-2 print:block">
      <BrandLogo variant="icon" className="h-9 w-9"/>
      <p>{t("ledgerFrom")} {filters.from??"—"} · {t("ledgerTo")} {filters.to??"—"}</p>
      {metrics(print)}{table(print,true)}
    </section>}
  </>;
}

