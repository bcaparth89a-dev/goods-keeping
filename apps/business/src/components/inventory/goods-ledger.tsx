"use client";
import { BrandLogo } from "@/shared/brand-logo";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Download, Printer } from "lucide-react";
import { GoodsFlowPage } from "./goods-flow-page";
import { HelpIcon } from "@/components/help-icon";
import { SearchMonth, SuggestionInput } from "@/components/search-suggestions";
import { useLanguage } from "@/components/language-selector";
import { useOwnerContext } from "@/context/owner-context";
import { usePartnerContext } from "@/context/partner-context";
import { ApiError, apiRequest } from "@/lib/api-client";
import type { HelpTopic } from "@/lib/help-content";
import type { Message } from "@/lib/i18n";

type Value = string | number | null | undefined;
type Row = Record<string, Value>;
type Lot = Row & { purchaseInvoice: { serialNumber: number }; purchaseLine: { customerName: string }; allocations: Row[]; balanceItems: Row[] };
type Directory = { rows: Row[]; count: number; pageSize: number };
type Ledger = Directory & { good: Row; summary: Row; balances: Row; stock: Row; links: { purchase: boolean; sale: boolean; party: boolean; waste: boolean } };
type Column = { label: Message; cell: (row: Row) => ReactNode; numeric?: boolean; help?: HelpTopic };
const dash = "—";
const movementFilter = {purchase:"ledgerPurchases",sale:"ledgerSales",waste:"ledgerWastage",opening:"ledgerOpening",reversals:"ledgerReversals"} as const;
const currency = new Intl.NumberFormat("en-IN", { style:"currency",currency:"INR" });
const decimal = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
const num = (value: Value) => value == null ? dash : decimal.format(Number(value));
const money = (value: Value) => value == null ? dash : currency.format(Number(value));
const linkStyle = "font-semibold text-[#1E60A3] underline underline-offset-2";
const tabs = {overview:"ledgerOverview",purchase:"ledgerPurchases",sale:"ledgerSales",waste:"ledgerWastage",
  lots:"ledgerLots",suppliers:"ledgerSuppliers",customers:"ledgerCustomers",flow:"goodsFlow"} as const;
type Tab = keyof typeof tabs;
const kinds: Record<string, Message> = { purchase:"purchaseMovement",sale:"saleMovement",legacySale:"ledgerLegacySale",
  waste:"balanceItems",wasteReversal:"ledgerWasteReversal",saleReversal:"ledgerSaleReversal",purchaseReversal:"ledgerPurchaseReversal",opening:"ledgerOpening" };
function useContext(owner: boolean) {
  const a = useOwnerContext();
  const b = usePartnerContext();
  const { business, user } = owner ? a : b;
  return { business, user, allowed:owner || b.permissions.includes("inventory:view"), base:owner ? "/owner" : "/partner" };
}
function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(Array.from(new FormData(event.currentTarget), ([k,v]) => [k,String(v).trim()]).filter(([,v]) => v));
}
async function get<T>(url: string) {
  const { data } = await apiRequest<T>(url);
  if (!data) throw Error("Missing goods ledger response");
  return data;
}
function Heading({ children }: {children:ReactNode}) {
  return <header className="entry-panel flex items-center gap-2 px-4 py-3">
    <BookOpen className="size-5 text-[#2675C5]" aria-hidden /><h1 className="text-xl font-semibold">{children}</h1><HelpIcon topic="goodsLedger" />
  </header>;
}
function Table({ rows, columns, pending, failed }: {rows:Row[];columns:Column[];pending?:boolean;failed?:boolean}) {
  const { t } = useLanguage();
  return <div className="invoice-scroll entry-panel min-w-0" tabIndex={0} role="region" aria-label={t("goodsLedger")}>
    <table className="invoice-grid goods-ledger-grid w-full whitespace-nowrap">
      <thead><tr>{columns.map((col,i) => <th key={i} scope="col" className={col.numeric ? "text-right" : "text-left"}>
        <span className="inline-flex items-center gap-1">{t(col.label)}{col.help && <HelpIcon topic={col.help}/>}</span>
      </th>)}</tr></thead>
      <tbody>{rows.map((row,i) => <tr key={String(row.eventId ?? row.id ?? row.partyId ?? i)+i}>{columns.map((col,j) =>
        <td key={j} className={col.numeric ? "text-right tabular-nums" : undefined}>{col.cell(row)}</td>)}</tr>)}
        {!rows.length && <tr><td className="p-6 text-center" colSpan={columns.length}>{t(pending ? "ledgerLoading" : failed ? "ledgerLoadError" : "ledgerEmpty")}</td></tr>}
      </tbody>
    </table>
  </div>;
}
function Pager({ data, page, go }: {data?:Directory;page:number;go:(value:number)=>void}) {
  const { t } = useLanguage();
  if (!data) return null;
  const last = Math.max(1, Math.ceil(data.count / data.pageSize));
  return <div className="flex flex-wrap items-center gap-2 text-xs print:hidden">
    <span className="mr-auto">{t("ledgerRecordCount")} · {data.count}</span>
    <button type="button" className="entry-button" disabled={page <= 1} onClick={()=>go(page-1)}>{t("previous")}</button>
    <span>{page} / {last}</span>
    <button type="button" className="entry-button" disabled={page >= last} onClick={()=>go(page+1)}>{t("next")}</button>
  </div>;
}
const column = (label:Message,key:string,format:(value:Value)=>ReactNode = value=>value ?? dash,numeric=false,help?:HelpTopic):Column =>
  ({ label, cell:row=>format(row[key]), numeric, help });
const quantity = (label:Message,key:string,help?:HelpTopic) => column(label,key,num,true,help);
const amount = (label:Message,key:string,help?:HelpTopic) => column(label,key,money,true,help);

export function GoodsLedgerDirectory({ owner }: {owner:boolean}) {
  const { t } = useLanguage();
  const { business,user,allowed,base } = useContext(owner);
  const [filters,setFilters] = useState<Record<string,string>>({});
  const [page,setPage] = useState(1);
  const result = useQuery({staleTime:0,enabled:allowed && Boolean(business?.id),queryKey:["goods-directory",business?.id,user?.id,filters,page],
    queryFn:()=>get<Directory>("/goods-ledger?"+new URLSearchParams({...filters,page:String(page)}))});
  if (!allowed) return <p className="p-5">{t("masterDenied")}</p>;
  return <main className="mx-auto w-full min-w-0 max-w-screen-2xl space-y-3 p-3 sm:p-5">
    <Heading>{t("goodsLedger")}</Heading>
    <form className="entry-panel flex flex-wrap items-end gap-2 p-3" onSubmit={event=>{setFilters(formValues(event));setPage(1);}}>
      <label className="min-w-36 flex-1 text-xs">{t("ledgerSearch")}<SuggestionInput scope="goods" name="search" className="entry-control" /></label>
      <label className="text-xs">{t("ledgerStock")}<select className="entry-control" name="stock">
        <option value="all">{t("ledgerAllStock")}</option><option value="available">{t("ledgerAvailable")}</option><option value="depleted">{t("ledgerNoStock")}</option>
      </select></label>
      <label className="text-xs">{t("ledgerSort")}<select className="entry-control" name="sort">
        <option value="name">{t("goodsName")}</option><option value="serial">{t("serial")}</option>
      </select></label>
      <button className="entry-button entry-button-primary">{t("ledgerApply")}</button>
    </form>
    <Table rows={result.data?.rows ?? []} pending={result.isLoading || !business} failed={result.isError} columns={[
      column("serial","serial"),{label:"goodsName",cell:r=><Link className={linkStyle} href={base+"/goods-ledger/"+r.id}>{r.name}</Link>},
      column("unitType","unit",u=>u==="CRATE" ? t("CRATE") : u==="BOX" ? t("BOX") : u ?? dash),quantity("ledgerPurchased","purchased"),quantity("ledgerSold","sold"),quantity("ledgerWasted","wasted"),
      quantity("ledgerAvailable","available","ledgerAvailable"),quantity("ledgerAvailableWeight","availableWeight","ledgerAvailable"),
      {label:"ledgerActions",cell:r=><Link className={linkStyle} href={base+"/goods-ledger/"+r.id} aria-label={t("ledgerOpen")+" "+r.name}>{t("ledgerOpen")}</Link>},
    ]}/>
    <Pager data={result.data} page={page} go={setPage}/>
  </main>;
}

export function GoodsLedgerProfile({ owner }: {owner:boolean}) {
  const { t,language } = useLanguage();
  const { id } = useParams<{id:string}>();
  const { business,user,allowed,base } = useContext(owner);
  const [tab,setTab] = useState<Tab>("overview");
  const [page,setPage] = useState(1);
  const [filters,setFilters] = useState<Record<string,string>>({});
  const [exportStatus,setExportStatus] = useState<Message>();
  const [busy,setBusy] = useState(false);
  const [printReport,setPrintReport] = useState<Ledger>();
  const query = (section:Tab, extra:Record<string,string>) => "/goods-ledger/"+encodeURIComponent(id)+"?"+
    new URLSearchParams({...filters,section:section==="flow" ? "overview" : section,...extra});
  const result = useQuery({staleTime:0,enabled:allowed && Boolean(business?.id),queryKey:["goods-ledger",business?.id,user?.id,id,tab,filters,page],
    queryFn:()=>get<Ledger>(query(tab,{page:String(page)}))});
  const data = result.data;
  const error = result.error instanceof ApiError ? result.error.statusCode : undefined;
  const locale = language === "gu" ? "gu-IN" : language === "hi" ? "hi-IN" : "en-IN";
  const date = (value:Value,weekday=false) => value ? new Intl.DateTimeFormat(locale,{...(weekday ? {weekday:"long"} : {dateStyle:"medium"}),timeZone:"UTC"}).format(new Date(value)) : dash;
  const reference = (href:string | false | undefined, text:Value) => href && text ? <Link className={linkStyle} href={href}>{text}</Link> : text ?? dash;
  const party = (row:Row, name:Value=row.party, partyId:Value=row.partyId) => reference(Boolean(data?.links.party && partyId) && base+"/party-ledger/"+partyId,name);
  const invoice = (row:Row, sale=String(row.kind).toLowerCase().includes("sale")) => reference(Boolean(row.invoiceId && data?.links[sale?"sale":"purchase"]) && base+(sale?"/sales/entries/":"/purchases/entries/")+row.invoiceId,row.serial == null ? null : "#"+row.serial);
  const lot = (id:Value) => reference(Boolean(id) && base+"/goods-flow?lot="+id,id ? String(id).slice(0,8) : null);
  const status = (value:Value) => t(value === "CANCELLED" ? "cancelled" : value === "DRAFT" ? "draft" : "completed");
  const profit = (row:Row) => row.cost == null ? null : Number(row.amount)-Number(row.cost);
  const dateCol = column("date","day",date);
  const invoiceCol = {label:"ledgerInvoice" as const,cell:(r:Row)=>invoice(r)};
  const partyCol = {label:"ledgerParty" as const,cell:(r:Row)=>party(r)};
  const supplierCol = {...partyCol,label:"SUPPLIER" as const};
  const buyerCol = {...partyCol,label:"CUSTOMER" as const};
  const lotCol = {label:"stockLot" as const,help:"stockLot" as const,cell:(r:Row)=>lot(r.lotId)};
  const typeCol = {label:"ledgerTransaction" as const,cell:(r:Row)=>t(kinds[String(r.kind)])};
  const directions = ["Qty","Weight"] as const;
  function runningColumns(): Column[] {
    return [dateCol,{label:"day",cell:r=>date(r.day,true)},typeCol,invoiceCol,partyCol,
      ...directions.flatMap((field,i)=> ["In","Out"].map(direction => ({
        label:("ledger"+field+direction) as Message,numeric:true,
        cell:(r:Row)=>{const delta=Number(r[i===0?"deltaQ":"deltaW"]);return (direction==="In" ? delta>0 : delta<0) ? num(Math.abs(delta)) : dash;},
      }))),amount("rate","rate","rate"),amount("amount","amount","amount"),
      quantity("ledgerBalanceQty","balanceQty","ledgerBalanceQty"),quantity("ledgerBalanceWeight","balanceWeight","ledgerBalanceWeight"),lotCol,
      {label:"ledgerActions",cell:r=>String(r.kind).startsWith("waste") ? reference(data?.links.waste && base+"/balance-items?id="+r.relatedId,t("ledgerOpen")) : invoice(r)},
    ];
  }
  const columns: Record<Exclude<Tab,"flow">,Column[]> = {
    overview:runningColumns(),
    purchase:[dateCol,invoiceCol,supplierCol,column("ledgerMobile","mobile"),column("carateGiven","given"),column("carateReceived","received"),
      quantity("quantity","qty"),quantity("weight","kg"),amount("purchaseRate","rate","purchaseRate"),column("per","basis"),
      amount("ledgerPurchaseAmount","amount"),column("note","note"),column("ledgerStatus","status",status),lotCol],
    sale:[dateCol,invoiceCol,buyerCol,column("ledgerMobile","mobile"),quantity("quantity","qty"),quantity("weight","kg"),
      amount("purchaseCost","cost","purchaseCost"),amount("saleRate","rate","saleRate"),column("per","basis"),amount("amount","amount"),
      {label:"grossProfit",help:"grossProfit",numeric:true,cell:r=>money(profit(r))},lotCol,column("ledgerStatus","status",status)],
    waste:[dateCol,typeCol,invoiceCol,supplierCol,lotCol,quantity("quantity","qty"),quantity("weight","kg"),
      amount("purchaseRate","rate"),amount("wastageLoss","amount","wastageLoss"),column("ledgerReason","note"),
      {label:"ledgerActions",cell:r=>reference(data?.links.waste && base+"/balance-items?id="+r.relatedId,t("ledgerOpen"))}],
    lots:[{label:"stockLot",cell:r=>lot(r.id)},column("date","purchaseDate",date),
      {label:"ledgerParty",cell:r=>party(r,(r as Lot).purchaseLine.customerName,r.supplierId)},
      {label:"ledgerInvoice",cell:r=>invoice({...r,serial:(r as Lot).purchaseInvoice.serialNumber,invoiceId:r.purchaseInvoiceId},false)},
      quantity("ledgerPurchased","originalQuantity"),quantity("ledgerPurchasedWeight","originalWeight"),
      ...(["allocations","balanceItems"] as const).flatMap((key)=> (["quantity","weight"] as const).map((field):Column=>({
        label:key==="allocations" ? (field==="quantity"?"ledgerSold":"ledgerSoldWeight") : (field==="quantity"?"ledgerWasted":"ledgerWastedWeight"),numeric:true,
        cell:r=>num((r as Lot)[key].reduce((sum,x)=>sum+Number(x[field]),0)),
      }))),
      quantity("ledgerAvailable","remainingQuantity"),quantity("ledgerAvailableWeight","remainingWeight"),
      amount("purchaseRate","purchaseRate","purchaseRate"),column("purchaseBasis","per"),amount("plannedRate","sellingRate","plannedRate"),column("sellingBasis","sellingPer"),amount("inventoryValue","remainingCost","inventoryValue"),
      {label:"ledgerStatus",cell:r=>t(r.reversedAt ? "ledgerReversed" : Number(r.remainingQuantity)||Number(r.remainingWeight) ? "ledgerAvailable" : "ledgerNoStock")}],
    suppliers:[supplierCol,amount("ledgerPurchaseAmount","amount"),quantity("quantity","qty"),quantity("weight","kg"),amount("ledgerAverage","rate","ledgerAverage"),column("per","basis")],
    customers:[buyerCol,amount("amount","amount"),quantity("quantity","qty"),quantity("weight","kg"),amount("ledgerAverage","rate","ledgerAverage"),column("per","basis")],
  };
  async function statement(print:boolean) {
    setBusy(true);
    setExportStatus(undefined);
    try {
      const report = await get<Ledger>(query("overview",{page:"1",limit:"1000"}));
      if (report.count > report.rows.length) { setExportStatus("partyExportLimit"); return; }
      if (print) { setPrintReport(report); requestAnimationFrame(()=>requestAnimationFrame(()=>window.print())); return; }
      const keys = ["day","kind","serial","party","deltaQ","deltaW","rate","amount","cost","balanceQty","balanceWeight","note","invoiceId","lotId"];
      const headers:Message[] = ["date","ledgerTransaction","ledgerInvoice","ledgerParty","quantity","weight","rate","amount","purchaseCost","ledgerBalanceQty","ledgerBalanceWeight","note","ledgerInvoiceId","stockLot"];
      const quote = (value:Value) => {
        let str = String(value ?? "");
        if (/^[\s]*[=+\-@\t\r\n]/.test(str) && !/^-?\d+(?:\.\d+)?$/.test(str)) str = "'"+str;
        return '"'+str.replaceAll('"','""')+'"';
      };
      const summaryRows = [
        [t("ledgerStatement"),business?.name ?? "", report.good.name],
        [t("ledgerFrom"),filters.from ?? dash,t("ledgerTo"),filters.to ?? dash],
        [t("ledgerOpening"),report.balances.openingQty,report.balances.openingWeight],
        [t("ledgerClosing"),report.balances.closingQty,report.balances.closingWeight],
        [t("inventoryValue"),report.stock.remainingCost],
        [t("ledgerPurchaseAmount"),report.summary.purchaseCost],
        [t("ledgerRevenue"),report.summary.revenue],
        [t("purchaseCost"),report.summary.soldCost],
        [t("grossProfit"),report.summary.grossProfit],
        [t("wastageLoss"),report.summary.wasteLoss],[],
      ];
      const contents = [...summaryRows,headers.map(t),...report.rows.map(r=>keys.map(key=>key==="kind"? t(kinds[String(r.kind)]) : key==="day" ? String(r.day).slice(0,10) : r[key]))]
        .map(row=>row.map(quote).join(",")).join("\r\n");
      const url=URL.createObjectURL(new Blob(["\uFEFF",contents],{type:"text/csv;charset=utf-8;"}));
      const anchor=document.createElement("a");
      anchor.href=url;
      anchor.download="goods-ledger-"+report.good.serialNumber+".csv";
      anchor.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch { setExportStatus("ledgerLoadError"); }
    finally { setBusy(false); }
  }
  if (!allowed) return <p className="p-5">{t("masterDenied")}</p>;
  const metrics: [Message,Value,boolean?,HelpTopic?][] = data ? [
    ["ledgerPurchased",data.summary.purchased],["ledgerPurchasedWeight",data.summary.purchasedWeight],
    ["ledgerSold",data.summary.sold],["ledgerSoldWeight",data.summary.soldWeight],
    ["ledgerWasted",data.summary.wasted],["ledgerWastedWeight",data.summary.wastedWeight],
    ["ledgerAvailable",data.stock.remainingQuantity,false,"ledgerAvailable"],["ledgerAvailableWeight",data.stock.remainingWeight,false,"ledgerAvailable"],
    ["inventoryValue",data.stock.remainingCost,true,"inventoryValue"],["ledgerPurchaseAmount",data.summary.purchaseCost,true],
    ["ledgerRevenue",data.summary.revenue,true],["purchaseCost",data.summary.soldCost,true,"purchaseCost"],
    ["grossProfit",data.summary.grossProfit,true,"grossProfit"],["wastageLoss",data.summary.wasteLoss,true,"wastageLoss"],
  ] : [];
  return <main className="goods-ledger-print mx-auto w-full min-w-0 max-w-screen-2xl space-y-3 p-3 sm:p-5">
    <div className="print:hidden"><Link className={linkStyle+" text-xs"} href={base+"/goods-ledger"}>{t("goodsLedger")}</Link></div>
    <Heading>{data?.good.name ?? t("goodsLedger")}</Heading>
    <div className="space-y-3 print:hidden">
      {error && <p role="alert" className="text-sm text-red-700">{t(error===400 ? "partyBadDates" : error===404 ? "ledgerGoodsNotFound" : "ledgerLoadError")}</p>}
      {data && <section className="entry-panel flex flex-wrap gap-x-6 gap-y-1 p-3 text-xs">
        <span>{t("serial")} <b>#{data.good.serialNumber}</b></span><span>{t("unitType")} <b>{data.good.unit==="CRATE" ? t("CRATE") : data.good.unit==="BOX" ? t("BOX") : data.good.unit ?? dash}</b></span>
        <span>{t("note")} <b>{data.good.note ?? dash}</b></span>
        <span>{t("ledgerFirstPurchase")} <b>{date(data.summary.firstPurchase)}</b></span>
        <span>{t("ledgerLastPurchase")} <b>{date(data.summary.lastPurchase)}</b></span>
        <span>{t("ledgerLastSale")} <b>{date(data.summary.lastSale)}</b></span>
        {data.links.sale && <Link className={linkStyle} href={base+"/carates?goodId="+id}>{t("carateManagement")}</Link>}
      </section>}
      <form className="entry-panel grid grid-cols-2 items-end gap-2 p-3 text-xs sm:grid-cols-4 xl:grid-cols-9" onSubmit={event=>{setFilters(formValues(event));setPage(1);}}>
        <SearchMonth from="from" to="to"/>
        <label className="min-w-0">{t("ledgerFrom")}<input name="from" type="date" className="entry-control"/></label>
        <label className="min-w-0">{t("ledgerTo")}<input name="to" type="date" className="entry-control"/></label>
        <label className="min-w-0">{t("SUPPLIER")}<SuggestionInput scope="supplier" name="supplier" className="entry-control"/></label>
        <label className="min-w-0">{t("CUSTOMER")}<SuggestionInput scope="customer" name="customer" className="entry-control"/></label>
        <label className="min-w-0">{t("ledgerInvoice")}<SuggestionInput scope="ledger" name="invoice" className="entry-control"/></label>
        <label className="min-w-0">{t("ledgerTransaction")}<select name="kind" className="entry-control">
          <option value="">{t("ledgerAllTransactions")}</option>{Object.entries(movementFilter).map(([value,label])=><option value={value} key={value}>{t(label)}</option>)}
        </select></label>
        <label className="min-w-0">{t("ledgerSort")}<select name="sort" className="entry-control"><option value="newest">{t("ledgerNewest")}</option><option value="oldest">{t("ledgerOldest")}</option></select></label>
        <div className="flex items-center gap-1"><button className="entry-button entry-button-primary">{t("ledgerApply")}</button><HelpIcon topic="helpDateFilters"/></div>
      </form>
      {tab==="overview" && data && <>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {metrics.map(([label,value,isMoney,topic])=><div className="entry-panel p-2" key={label}>
            <div className="flex items-center gap-1 text-xs text-[#486884]">{t(label)}{topic&&<HelpIcon topic={topic}/>}</div>
            <div className="text-sm font-semibold tabular-nums">{isMoney?money(value ?? 0):num(value ?? 0)}</div>
          </div>)}
        </div>
        <div className="entry-panel flex flex-wrap gap-x-4 gap-y-1 p-3 text-xs">
          <span>{t("ledgerOpening")} <b>{num(data.balances.openingQty)} / {num(data.balances.openingWeight)}</b></span>
          <span>{t("ledgerClosing")} <b>{num(data.balances.closingQty)} / {num(data.balances.closingWeight)}</b></span>
          <HelpIcon topic="ledgerBalanceQty"/><p>{t("ledgerBalanceHint")}</p>
        </div>
        {Number(data.summary.legacySales)>0 && <p className="text-xs text-[#486884]">{t("ledgerLegacyProfit")}</p>}
      </>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav className="flex flex-wrap gap-1" aria-label={t("goodsLedger")}>
          {(Object.entries(tabs) as [Tab,Message][]).map(([key,label])=><button className={"entry-button "+(tab===key?"entry-button-primary":"")} type="button" key={key}
            aria-pressed={tab===key} onClick={()=>{setTab(key);setPage(1);}}>{t(label)}</button>)}
        </nav>
        <div className="flex flex-wrap gap-2">
          <button className="entry-button" disabled={!data||busy} onClick={()=>void statement(false)}><Download size={14}/>{t("partyExport")}</button>
          <button className="entry-button" disabled={!data||busy} onClick={()=>void statement(true)}><Printer size={14}/>{t("ledgerPrint")}</button>
        </div>
      </div>
      {exportStatus && <p role="alert" className="text-sm text-red-700">{t(exportStatus)}</p>}
      {tab==="flow" ? <section className="entry-panel space-y-3 p-3">
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">{t("SUPPLIER")} → {t("ledgerPurchases")} → {t("stockLot")} → {t("ledgerSales")} / {t("ledgerWastage")}
          <HelpIcon topic="fifo"/>
        </div>
        <GoodsFlowPage owner={owner} goodId={id}/>
      </section> : <>
        <Table rows={data?.rows ?? []} columns={columns[tab]} pending={result.isLoading||!business} failed={result.isError}/>
        <Pager data={data} page={page} go={setPage}/>
      </>}
    </div>
    <section className="hidden print:block" data-goods-statement>
      {printReport && <>
        <BrandLogo variant="icon" className="h-9 w-9"/>
        <h2 className="font-semibold">{business?.name} · {t("ledgerStatement")}</h2>
        <p>{t("ledgerFrom")} {filters.from ?? dash} · {t("ledgerTo")} {filters.to ?? dash}</p>
        <p>{t("ledgerOpening")} {num(printReport.balances.openingQty)} Q / {num(printReport.balances.openingWeight)} W · {t("ledgerClosing")} {num(printReport.balances.closingQty)} Q / {num(printReport.balances.closingWeight)} W</p>
        <p>{t("inventoryValue")} {money(printReport.stock.remainingCost)} · {t("ledgerPurchaseAmount")} {money(printReport.summary.purchaseCost)} · {t("ledgerRevenue")} {money(printReport.summary.revenue)} · {t("purchaseCost")} {money(printReport.summary.soldCost)} · {t("grossProfit")} {money(printReport.summary.grossProfit)} · {t("wastageLoss")} {money(printReport.summary.wasteLoss)}</p>
        <Table rows={printReport.rows} columns={runningColumns().slice(0,-2)}/>
      </>}
    </section>
  </main>;
}

