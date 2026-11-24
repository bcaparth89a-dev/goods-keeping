"use client";
import { BrandLogo } from "@/shared/brand-logo";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Activity, BarChart3, Boxes, CalendarDays, CircleDollarSign, Filter, Printer, RefreshCw, TrendingUp } from "lucide-react";
import Link from "next/link";
import { analyticsWorkbook } from "@/lib/analytics-workbook";
import { financialTone } from "@/lib/final-accounts";
import { apiRequest } from "@/lib/api-client";
import { useLanguage } from "@/components/language-selector";
import { useOwnerContext } from "@/context/owner-context";
import { usePartnerContext } from "@/context/partner-context";
import { countDatasets, dimensionLabel, metricLabel, sections, views } from "@/lib/business-analytics";
import type { ChartSpec, Dataset, Dimension, Entry, Metric, Point, Records, Report } from "@/lib/business-analytics";
import { AnalyticsChart } from "./analytics-chart";
import { download } from "@/lib/report-download";

type Range = { from: string; to: string };
type Filters = Record<"party"|"goods"|"actor"|"document"|"mode"|"category",string>;
type Drill = { spec: ChartSpec; point?: Point };
const cleanFilters: Filters = {party:"",goods:"",actor:"",document:"",mode:"",category:""};
const indiaDay = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"});
const presets = ["Today","Yesterday","This week","Last week","This month","Previous month","This year","Previous year","Custom"] as const;
type Preset = typeof presets[number];
const dateKey = (value: Date) => value.toISOString().slice(0,10);
const stockLike: Dataset[] = ["stock","customers","suppliers","catalog"];
const refresh = { staleTime:15000, refetchInterval:30000, refetchOnWindowFocus:true } as const;

function period(preset: Preset, today: string): Range {
  const to = new Date(today+"T00:00:00Z");
  const from = new Date(to);
  switch(preset) {
    case "Yesterday": from.setUTCDate(from.getUTCDate()-1);to.setUTCDate(to.getUTCDate()-1);break;
    case "This week":
    case "Last week": {
      from.setUTCDate(from.getUTCDate()-(from.getUTCDay()+6)%7);
      if(preset==="Last week"){to.setTime(from.getTime());to.setUTCDate(to.getUTCDate()-1);from.setUTCDate(from.getUTCDate()-7);}
      break;
    }
    case "This month":from.setUTCDate(1);break;
    case "Previous month":
      to.setUTCDate(0);from.setTime(to.getTime());from.setUTCDate(1);break;
    case "This year":from.setUTCMonth(0,1);break;
    case "Previous year":
      from.setUTCFullYear(from.getUTCFullYear()-1,0,1);to.setUTCFullYear(to.getUTCFullYear()-1,11,31);break;
  }
  return {from:dateKey(from),to:dateKey(to)};
}

function supported(dataset: Dataset, filters: Filters): Filters {
  const view = views[dataset];
  return {
    party:view.dimensions.includes("party")?filters.party:"",
    goods:view.dimensions.includes("goods")?filters.goods:"",
    actor:view.dimensions.includes("actor")?filters.actor:"",
    document:view.dimensions.includes("document")?filters.document:"",
    mode:view.dimensions.includes("mode")?filters.mode:"",
    category:view.dimensions.includes("category")?filters.category:"",
  };
}

function params(dataset: Dataset, range: Range, filters: Filters) {
  return new URLSearchParams({dataset,...range,...Object.fromEntries(Object.entries(supported(dataset,filters)).filter(([,value])=>value))});
}
async function fetchData<T>(path: string): Promise<T> {
  const { data } = await apiRequest<T>(path,{timeoutMs:25000});
  if(!data) throw Error("No analytics response");
  return data;
}
function loadReport(dataset: Dataset, range: Range, filters: Filters, specs: ChartSpec[]) {
  const query = params(dataset,range,filters);
  if(specs.length) query.set("breakdown",specs.map(spec=>[spec.dimension,spec.metric,
    spec.lowest?"lowest":spec.style==="rank"?"highest":"chronological"].join(":")).join(","));
  return fetchData<Report>("/analytics?"+query);
}

const moneyMetrics: Metric[] = ["amount","discount","cost","average","profit","grossProfit","quantityRate","weightRate","balance"];
function formatMetric(dataset: Dataset, metric: Metric, value: string | number | null | undefined, locale: string) {
  if(value===null||value===undefined)return "—";
  const monetary=moneyMetrics.includes(metric)&&!(metric==="amount"&&countDatasets.includes(dataset));
  return new Intl.NumberFormat(locale,monetary?{style:"currency",currency:"INR",maximumFractionDigits:2}:{maximumFractionDigits:2}).format(Number(value));
}
type Stat = { label:string; value:string|number|null|undefined; metric?:Metric; note?:string };
function statColor(dataset:Dataset,stat?:Stat){
  const label=stat?.label??"";
  const tone=label.includes("Gross profit")||label==="Recorded profit"||label==="Net movement"?"result":
    ["Net sales","Net sales from repeat customers","Money received","Other recorded income","Inflow"].includes(label)?"incoming":
    ["Money paid","Operating expenses","Recorded wastage value","Outflow","Settlement discounts"].includes(label)||dataset==="expenses"?"outgoing":"neutral";
  return financialTone(Number(stat?.value??0),tone);
}
function stats(dataset: Dataset, report: Report): Stat[] {
  const s=report.summary;
  const qty: Stat={label:"Quantity",value:s.quantity,metric:"quantity"};
  const weight: Stat={label:"Weight",value:s.weight,metric:"weight"};
  const amount: Stat={label:"Amount",value:s.amount};
  const count: Stat={label:"Records",value:s.records,metric:"count"};
  const docs: Stat={label:"Invoices",value:s.documents,metric:"documents"};
  switch(dataset){
    case "sales":return [{...amount,label:"Net sales"},docs,qty,weight,{label:"Line discounts",value:s.discount},{label:"Unique customers",value:s.parties,metric:"parties"}];
    case "repeatSales":return [{...amount,label:"Net sales from repeat customers"},docs,qty,weight,{label:"Repeat customers",value:s.parties,metric:"parties"}];
    case "purchases":return [{...amount,label:"Net purchases"},docs,qty,weight,{label:"Deductions",value:s.discount},{label:"Unique suppliers",value:s.parties,metric:"parties"}];
    case "stock":return [{...amount,label:"Current inventory cost"},{...count,label:"Available lots"},qty,weight,{label:"Goods in stock",value:s.goods,metric:"count"}];
    case "catalog":return [{...count,label:"Goods in directory"},{...amount,label:"Current inventory cost"},qty,weight];
    case "stockMovement":return [{...amount,label:"Net stock cost movement"},{...qty,label:"Net quantity"},{...weight,label:"Net weight"},count];
    case "customers":
    case "suppliers":return [{...count,label:dataset==="customers"?"Current customers":"Current suppliers"},
      {label:"Active in period",value:s.activeParties,metric:"count"},{label:"No invoices in period",value:s.records-s.activeParties,metric:"count"}];
    case "received":
    case "expenses":
    case "paid":return [{...amount,label:dataset==="received"?"Money received":dataset==="expenses"?"Operating expenses":"Money paid"},{...docs,label:"Vouchers"},
      {label:"Average voucher",value:s.documents?Number(s.amount)/s.documents:null},count];
    case "cash":
    case "bank":return [{label:"Opening balance",value:report.balance?.opening},{label:"Closing balance",value:report.balance?.closing},
      {label:"Net movement",value:s.amount},{label:"Inflow",value:s.inflow},{label:"Outflow",value:s.outflow}];
    case "profit": {
      const revenue=Number(s.revenue??0);
      const complete=Number(s.missingCost??0)===0;
      const gross=complete?revenue-Number(s.cost??0):null;
      return [{label:"Recorded sales revenue",value:s.revenue??0},{label:"Cost of goods sold",value:complete?(s.cost??0):null},
        {label:"Gross profit",value:gross,note:gross!==null&&revenue?(100*gross/revenue).toFixed(1)+"% gross margin":undefined},
        {label:"Operating expenses",value:s.expenses??0,note:revenue?(100*Number(s.expenses??0)/revenue).toFixed(1)+"% of sales":undefined},
        {label:"Other recorded income",value:s.otherIncome??0},
        {label:"Settlement discounts",value:s.settlementDiscounts??0},
        {label:"Recorded profit",value:complete?Number(s.amount)-Number(s.cost??0):null,
          note:complete?"Based on recorded revenue and expenses":String(s.missingCost)+" sales lines lack verified costs"}];
    }
    case "discounts":return [{...amount,label:"Total discounts"},{...count,label:"Discount records"},{...docs,label:"Linked invoices / vouchers"}];
    case "wastage":return [{...amount,label:"Recorded wastage value"},{label:"Inventory cost written off",value:s.cost??0},qty,weight,count];
    case "china":
    case "marka":return [{...amount,label:"Net carates given"},{label:"Given",value:s.inflow??0,metric:"quantity"},
      {label:"Received",value:s.outflow??0,metric:"quantity"},{...count,label:"Carate movements"}];
    case "receivables":
    case "payables":return [{...amount,label:dataset==="receivables"?"Current outstanding":"Current payables"},
      {label:"Original invoice-party value",value:s.cost??0},{label:"Settled",value:Number(s.cost??0)-Number(s.amount)},
      {...count,label:"Invoice-party records"},{label:"Parties",value:s.parties,metric:"parties"}];
    case "activity":return [{...count,label:"Activity events"}];
    default:return [docs,{...amount,label:"Recorded invoice value"}];
  }
}

const detailFields: { key:keyof Entry; label:string; metric?:Metric }[] = [
  {key:"day",label:"Date (IST)"},{key:"document",label:"Invoice / voucher"},{key:"party",label:"Party"},
  {key:"goods",label:"Goods"},{key:"category",label:"Category"},{key:"mode",label:"Payment mode"},
  {key:"quantity",label:"Quantity",metric:"quantity"},{key:"weight",label:"Weight",metric:"weight"},
  {key:"rate",label:"Rate",metric:"quantityRate"},{key:"unit",label:"Rate basis"},
  {key:"discount",label:"Discount",metric:"discount"},{key:"amount",label:"Amount",metric:"amount"},
  {key:"cost",label:"Recorded cost / invoice value",metric:"cost"},{key:"actor",label:"User"},
  {key:"reference",label:"Reference / action"},{key:"detail",label:"Details"},
];
function fields(dataset: Dataset) {
  const base = ["day","document","party","category","amount"];
  const selected = {
    sales:["day","document","party","goods","quantity","weight","rate","unit","discount","amount","cost","actor"],
    repeatSales:["day","document","party","goods","quantity","weight","rate","unit","discount","amount","actor"],
    purchases:["day","document","party","goods","quantity","weight","rate","unit","discount","amount","actor"],
    stock:["day","document","party","goods","category","quantity","weight","amount"],
    catalog:["goods","category","quantity","weight","amount"],
    stockMovement:["day","document","party","goods","category","quantity","weight","amount","reference"],
    customers:["day","party","category"],suppliers:["day","party","category"],
    activity:["day","actor","category","reference","detail"],
    china:["day","document","party","goods","category","quantity"],marka:["day","document","party","goods","category","quantity"],
    wastage:["day","document","party","goods","quantity","weight","amount","cost","reference","detail","actor"],
    discounts:["day","document","party","goods","category","amount","actor"],
    profit:["day","document","party","goods","category","amount","cost","detail"],
    received:[...base,"mode","reference","detail","actor"],paid:[...base,"mode","reference","detail","actor"],
    expenses:[...base,"mode","reference","detail","actor"],
    cash:[...base,"mode","reference","detail"],bank:[...base,"mode","reference","detail"],
    receivables:[...base,"cost","discount","detail"],payables:[...base,"cost","discount","detail"],
    saleStatus:[...base,"actor"],purchaseStatus:[...base,"actor"],
  } satisfies Record<Dataset,string[]>;
  return selected[dataset].flatMap(key=>detailFields.filter(field=>field.key===key));
}

function exportRecords(format:"csv"|"excel", dataset:Dataset, data:Records, business:string, range:string, selected:Drill) {
  const columns=fields(dataset);
  const prefix=[
    [business,views[dataset].title],[range,selected.point?.label??"All filtered records"],
    ["Generated (IST)",new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date())],
    [metricLabel[selected.spec.metric],data.total.value===null?"Unavailable":Number(data.total.value)],["Records",data.total.count],
  ];
  const rows=[...prefix,[],columns.map(column=>column.label),...data.rows.map(row=>columns.map(column=>
    row[column.key]===null?"":column.metric?Number(row[column.key]):String(row[column.key]).replace(/T00:00:00.000Z$/,"")))];
  if(format==="csv"){
    const cell=(value:string|number)=>typeof value==="number"?String(value):'"'+
      (/^[=+\-@\t\r]/.test(value)?"'"+value:value).replaceAll('"','""')+'"';
    download(dataset+"-analytics.csv","\uFEFF"+rows.map(row=>row.map(cell).join(",")).join("\r\n"),"text/csv;charset=utf-8");
  }else{
    download(dataset+"-analytics.xlsx",analyticsWorkbook(rows,prefix.length+1),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  }
}

function recordLink(base:string, entry:Entry) {
  const id=encodeURIComponent(entry.entityId??"");
  if(!id)return null;
  switch(entry.entityType){
    case "sales":
    case "purchases":return base+"/"+entry.entityType+"/entries/"+id;
    case "party":return base+"/party-ledger/"+id;
    case "goods":return base+"/goods-ledger/"+id;
    case "received":
    case "paid":return base+(entry.entityType==="received"?"/aavak-report":"/javak-report")+"?q="+encodeURIComponent(entry.document??"");
    case "wastage":return base+"/balance-items?id="+id;
    case "transfer":return base+"/reports";
    case "opening":return base+"/reports";
    default:return null;
  }
}

function RecordTable({dataset,range,filters,selection,scope,locale,business,base}: {
  dataset:Dataset;range:Range;filters:Filters;selection:Drill;scope:string;locale:string;business:string;base:string;
}) {
  const [page,setPage]=useState(1);
  const [exporting,setExporting]=useState(false);
  const [error,setError]=useState("");
  const query=params(dataset,range,filters);
  query.set("metric",selection.spec.metric);
  query.set("dimension",selection.spec.dimension);
  if(selection.point)query.set("drill",selection.point.groupKey);
  const records=useQuery({queryKey:["analytics-records",scope,query.toString(),page],queryFn:()=>
    fetchData<Records>("/analytics?"+query+"&records=true&page="+page),...refresh});
  const rangeLabel=selection.spec.metric==="balance"
    ?"All postings through "+(selection.point?.groupKey??range.to)
    :stockLike.includes(dataset)&&!selection.point?"Current snapshot":range.from+" to "+range.to;
  const columns=fields(dataset);
  const total=records.data?.total;
  const pages=Math.ceil((total?.count??0)/(records.data?.pageSize??25));
  async function save(format:"csv"|"excel"){
    setError("");setExporting(true);
    try{exportRecords(format,dataset,await fetchData<Records>("/analytics?"+query+"&records=export"),business,rangeLabel,selection);}
    catch(error){setError(error instanceof Error?error.message:"Export failed");}
    finally{setExporting(false);}
  }
  return <section className="analytics-panel scroll-mt-40">
    <header className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div><h2 className="text-lg font-semibold text-[#163c60]">{selection.point?selection.spec.title+" · "+selection.point.label:"Underlying records"}</h2>
        <p className="text-sm text-slate-600">{rangeLabel}</p></div>
      <div className="analytics-actions flex flex-wrap gap-2">
        <button type="button" className="entry-button" disabled={exporting||!total?.count} onClick={()=>void save("excel")}>Export Excel</button>
        <button type="button" className="entry-button" disabled={exporting||!total?.count} onClick={()=>void save("csv")}>Export CSV</button>
      </div>
    </header>
    {error&&<p className="px-4 text-red-700" role="alert">{error}</p>}
    <div className="analytics-table-wrap" tabIndex={0} role="region" aria-label="Underlying records">
      <table className="analytics-table">
        <thead><tr>{columns.map(column=><th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
        <tbody>{records.data?.rows.map(row=><tr key={row.id}>
          {columns.map(column=>{
            const value=row[column.key];
            const href=column.key==="document"||(column.key==="party"&&row.entityType==="party")||
              (column.key==="goods"&&row.entityType==="goods")?recordLink(base,row):null;
            return <td key={column.key} className={column.metric?"text-end tabular-nums":""}>
              {href?<Link className="font-medium text-[#15588f] underline" href={href}>{value??"Open record"}</Link>
                :column.key==="day"?String(value).slice(0,10):column.metric?formatMetric(dataset,column.metric,value,locale):value??"—"}
            </td>;
          })}
        </tr>)}
        {!records.data?.rows.length&&<tr><td colSpan={columns.length} role="status">{records.isError?"Records couldn’t be loaded.":records.isPending?"Loading records…":"No matching records."}</td></tr>}
        </tbody>
      </table>
    </div>
    <footer className="flex flex-wrap items-center justify-between gap-3 p-4">
      <span className="text-sm">{total?total.count.toLocaleString(locale)+" records · "+metricLabel[selection.spec.metric]+" "+formatMetric(dataset,selection.spec.metric,total.value,locale):""}</span>
      {(page>1||pages>1)&&<div className="analytics-actions flex items-center gap-2 text-sm">
        <button type="button" className="entry-button" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button>
        <span>{page} / {Math.max(page,pages)}</span>
        <button type="button" className="entry-button" disabled={page>=pages} onClick={()=>setPage(page+1)}>Next</button>
      </div>}
    </footer>
  </section>;
}

function DatasetPanel({dataset,scope,locale,range,filters,business,base,initialDrill}:{
  dataset:Dataset;scope:string;locale:string;range:Range;filters:Filters;business:string;base:string;initialDrill?:Drill;
}) {
  const view=views[dataset];
  const [dimension,setDimension]=useState<Dimension>(view.dimensions[0]);
  const [metric,setMetric]=useState<Metric>(view.metrics[0]);
  const [lowest,setLowest]=useState(false);
  const [selection,setSelection]=useState<Drill|undefined>(initialDrill);
  const recordsAnchor=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(initialDrill)recordsAnchor.current?.scrollIntoView({block:"start"});
  },[initialDrill]);
  const timeGrain=["day","hour","week","month","year"].includes(dimension);
  const explorer:ChartSpec={title:metricLabel[metric]+" · "+dimensionLabel[dimension],dimension,metric,
    style:timeGrain?"line":"rank",lowest};
  const specs=useMemo(()=>view.charts.map((spec,index)=>{
    const duration=(Date.parse(range.to)-Date.parse(range.from))/86400000;
    return index===0&&spec.dimension==="day"&&duration>75?{...spec,dimension:"month" as const}:spec;
  }),[view,range]);
  const query=useQuery({queryKey:["analytics",scope,dataset,range,filters,specs],queryFn:()=>loadReport(dataset,range,filters,specs),...refresh});
  const custom=useQuery({queryKey:["analytics-explorer",scope,dataset,range,filters,dimension,metric,lowest],
    queryFn:()=>loadReport(dataset,range,filters,[explorer]),...refresh});
  const rangeText=stockLike.includes(dataset)?"Current snapshot":range.from+" to "+range.to;
  const choose=(spec:ChartSpec,point:Point)=>{
    setSelection({spec,point});
    requestAnimationFrame(()=>recordsAnchor.current?.scrollIntoView({block:"start",behavior:"smooth"}));
  };
  const render=(spec:ChartSpec,points:Point[])=>{
    const stockContactTrend=(dataset==="customers"||dataset==="suppliers")&&["day","week","month","year"].includes(spec.dimension);
    return <AnalyticsChart key={spec.title} spec={spec} points={points} range={stockContactTrend?range.from+" to "+range.to:rangeText}
      active={selection?.spec.title===spec.title?selection.point?.groupKey:undefined} onSelect={point=>choose(spec,point)}
      format={value=>formatMetric(dataset,spec.metric,value,locale)}/>;
  };
  const drill:Drill=selection??{spec:explorer};
  const primaryPoints=query.data?.charts[0]??[];
  const highest=primaryPoints.reduce<Point|undefined>((best,point)=>
    point.value!==null&&(!best||Number(point.value)>Number(best.value))?point:best,undefined);
  return <div className="space-y-4">
    <header><h2 className="text-xl font-bold text-[#163c60]">{view.title}</h2><p className="mt-1 max-w-4xl text-sm text-slate-600">{view.description}</p></header>
    {query.data&&<div className="analytics-kpis">{stats(dataset,query.data).map(stat=><div className="analytics-kpi" key={stat.label}>
      <span>{stat.label}</span><strong className={statColor(dataset,stat)}>{formatMetric(dataset,stat.metric??"amount",stat.value,locale)}</strong>
      {stat.note&&<small>{stat.note}</small>}
    </div>)}</div>}
    {highest&&primaryPoints.length>1&&<p className="analytics-panel px-4 py-3 text-sm">
      <strong>Highest in {specs[0].title.toLowerCase()}</strong>
      {" · "+highest.label+" · "+formatMetric(dataset,specs[0].metric,highest.value,locale)}
    </p>}
    {query.isPending&&<p className="analytics-panel p-5" role="status">Loading business records…</p>}
    {query.isError&&<p className="analytics-panel p-5 text-red-700" role="alert">Analytics couldn’t be loaded. <button className="underline" onClick={()=>void query.refetch()}>Retry</button></p>}
    {query.data&&<div className="grid gap-4 xl:grid-cols-2">{specs.map((spec,i)=>render(spec,query.data!.charts[i]??[]))}</div>}
    <section className="analytics-panel analytics-actions flex flex-wrap items-end gap-3 p-4">
      <div className="me-auto"><h2 className="font-semibold text-[#163c60]">Explore a metric</h2>
        <p className="text-sm text-slate-600">Choose a measure and compare it across dates, parties, or goods.</p></div>
      <label className="text-sm">Measure<select className="entry-control" value={metric} onChange={event=>{setMetric(event.target.value as Metric);setSelection(undefined);}}>
        {view.metrics.map(value=><option key={value} value={value}>{metricLabel[value]}</option>)}</select></label>
      <label className="text-sm">Group by<select className="entry-control" value={dimension} onChange={event=>{setDimension(event.target.value as Dimension);setSelection(undefined);}}>
        {view.dimensions.map(value=><option key={value} value={value}>{dimensionLabel[value]}</option>)}</select></label>
      {!timeGrain&&<label className="text-sm">Ranking<select className="entry-control" value={lowest?"low":"high"} onChange={event=>setLowest(event.target.value==="low")}>
        <option value="high">Highest first</option><option value="low">Lowest first</option></select></label>}
    </section>
    {custom.data?render(explorer,custom.data.charts[0]??[]):<p className="analytics-panel p-4 text-sm" role="status">{custom.isError?"Unable to load this comparison.":"Loading comparison…"}</p>}
    <div ref={recordsAnchor} className="scroll-mt-40">
      {selection&&<button type="button" className="analytics-actions entry-button mb-2" onClick={()=>setSelection(undefined)}>Clear chart selection</button>}
      <RecordTable key={JSON.stringify([drill,range,filters])} dataset={dataset} range={range} filters={filters} selection={drill}
        locale={locale} scope={scope} business={business} base={base}/>
    </div>
  </div>;
}

const overviewMetrics: { dataset:Dataset; section:number; icon:typeof Activity }[]=[
  {dataset:"sales",section:1,icon:TrendingUp},{dataset:"purchases",section:2,icon:Boxes},
  {dataset:"received",section:6,icon:CircleDollarSign},{dataset:"paid",section:7,icon:CircleDollarSign},
  {dataset:"receivables",section:13,icon:TrendingUp},{dataset:"payables",section:13,icon:CircleDollarSign},
  {dataset:"stock",section:5,icon:Boxes},{dataset:"profit",section:9,icon:Activity},
  {dataset:"cash",section:8,icon:CircleDollarSign},{dataset:"bank",section:8,icon:CircleDollarSign},
];
const noCharts: ChartSpec[]=[];
function RecentTransactions({allowed,range,filters,scope,locale,base}:{
  allowed:Dataset[];range:Range;filters:Filters;scope:string;locale:string;base:string;
}){
  const datasets=(["sales","purchases","received","paid"] as const).filter(dataset=>allowed.includes(dataset));
  const queries=useQueries({queries:datasets.map(dataset=>{
    const query=params(dataset,range,filters);
    query.set("records","true");
    query.set("limit","8");
    return {queryKey:["analytics-recent",scope,query.toString()],queryFn:()=>fetchData<Records>("/analytics?"+query),...refresh};
  })});
  if(!datasets.length)return null;
  const pending=queries.some(query=>query.isPending);
  const failed=queries.some(query=>query.isError);
  const rows=queries.flatMap((query,index)=>(query.data?.rows??[]).map(row=>({dataset:datasets[index],row})))
    .sort((a,b)=>b.row.day.localeCompare(a.row.day)).slice(0,8);
  return <section className="analytics-panel" aria-labelledby="dashboard-recent">
    <div className="p-4"><h2 id="dashboard-recent" className="text-lg font-semibold">Recent transaction entries</h2>
      <p className="text-sm text-slate-600">{range.from} to {range.to} · IST</p></div>
    {failed&&<p className="px-4 pb-2 text-sm text-red-700" role="alert">Some entries are temporarily unavailable.</p>}
    <div className="analytics-table-wrap" tabIndex={0} role="region" aria-labelledby="dashboard-recent">
      <table className="analytics-table"><thead><tr>{["Date","Module","Invoice / voucher","Party","Line amount"].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{rows.map(({dataset,row})=>{
          const href=recordLink(base,row);
          return <tr key={dataset+row.id}>
            <td>{row.day.slice(0,10)}</td><td>{views[dataset].title}</td>
            <td>{href?<Link href={href} className="font-medium text-[#15588f] underline">{row.document??"Open entry"}</Link>:row.document??"—"}</td>
            <td>{row.party??"—"}</td><td className="text-end tabular-nums">{formatMetric(dataset,"amount",row.amount,locale)}</td>
          </tr>;
        })}
        {!rows.length&&<tr><td colSpan={5}>{pending?"Loading recent entries…":failed?"No entries could be loaded.":"No transactions in this selection."}</td></tr>}
        </tbody></table>
    </div>
  </section>;
}

function Overview({allowed,range,filters,scope,locale,open,base}:{
  allowed:Dataset[];range:Range;filters:Filters;scope:string;locale:string;
  open:(section:number,dataset:Dataset,drill?:Drill)=>void;base:string;
}) {
  const entries=overviewMetrics.filter(entry=>allowed.includes(entry.dataset));
  const grain=Date.parse(range.to)-Date.parse(range.from)>75*86400000?"month":"day";
  const charts: ChartSpec[] = [
    {title:"Sales",dimension:grain,metric:"amount",style:"area"},
    {title:"Purchases",dimension:grain,metric:"amount",style:"area"},
    {title:"Money received",dimension:grain,metric:"amount",style:"area"},
    {title:"Money paid",dimension:grain,metric:"amount",style:"area"},
  ];
  const queries=useQueries({queries:entries.map(entry=>{
    const spec=charts.find(chart=>chart.title===({sales:"Sales",purchases:"Purchases",received:"Money received",paid:"Money paid"} as Partial<Record<Dataset,string>>)[entry.dataset]);
    const requested=spec?[spec]:noCharts;
    return {queryKey:["analytics-overview",scope,entry.dataset,range,filters,requested],
      queryFn:async()=>({report:await loadReport(entry.dataset,range,filters,requested),spec}),...refresh};
  })});
  return <div className="space-y-5">
    <div>
      <h2 className="text-xl font-bold text-[#163c60]">Business at a glance</h2>
      <div className="analytics-kpis mt-3">
        {entries.map(({dataset,section,icon:Icon},index)=>{
          const query=queries[index];
          const data=query.data?.report;
          const stat=data?(dataset==="cash"||dataset==="bank"?{label:dataset==="cash"?"Cash balance":"Bank balance",value:data.balance?.closing,
            note:"Through "+range.to,metric:"amount" as const}:dataset==="profit"?stats(dataset,data).at(-1):stats(dataset,data)[0]):undefined;
          return <button className="analytics-kpi analytics-kpi-button" key={dataset} type="button" onClick={()=>open(section,dataset)}>
            <span className="flex items-center justify-between gap-2">{stat?.label??views[dataset].title}
              <Icon size={16} className="text-[#2266a0]" aria-hidden /></span>
            <strong className={statColor(dataset,stat)}>{formatMetric(dataset,stat?.metric??"amount",stat?.value,locale)}</strong>
            <small>{query.isError?"Unavailable · open section to retry":query.isPending?"Loading…":stat?.note??(dataset==="stock"?"Current snapshot":"Selected period")}</small>
          </button>;
        })}
      </div>
      {!entries.length&&<p className="analytics-panel mt-3 p-4 text-sm">Your dashboard has no assigned analytics datasets.</p>}
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      {entries.flatMap(({dataset,section},index)=>{
        const data=queries[index].data;
        return data?.spec?[<AnalyticsChart key={dataset} spec={data.spec} points={data.report.charts[0]??[]} range={range.from+" to "+range.to}
          format={value=>formatMetric(dataset,"amount",value,locale)} onSelect={point=>open(section,dataset,{spec:data.spec!,point})}/>]:[];
      })}
    </div>
    <RecentTransactions allowed={allowed} range={range} filters={filters} scope={scope} locale={locale} base={base}/>
  </div>;
}

const fieldLabels: Record<keyof Filters,string>={party:"Customer / supplier / account",goods:"Goods",actor:"User",
  document:"Invoice / voucher number",mode:"Payment mode",category:"Transaction type"};
const paymentModes=[["cash","Cash"],["bankTransfer","Bank transfer"],["upi","UPI"],["cheque","Cheque"],["other","Other"]];
export function BusinessDashboard({owner,initialReport}: {owner:boolean;initialReport?:"sales"|"purchases"}) {
  const ownerContext=useOwnerContext();
  const partner=usePartnerContext();
  const {business,user}=owner?ownerContext:partner;
  const {language}=useLanguage();
  const locale=language+"-IN";
  const today=indiaDay.format(new Date());
  const [preset,setPreset]=useState<Preset>("This month");
  const [range,setRange]=useState<Range>(()=>period("This month",today));
  const [filters,setFilters]=useState<Filters>(cleanFilters);
  const [section,setSection]=useState(initialReport==="sales"?1:initialReport==="purchases"?2:0);
  const [dataset,setDataset]=useState<Dataset>();
  const [initialDrill,setInitialDrill]=useState<Drill>();
  const [filterIssue,setFilterIssue]=useState("");
  const [revision,setRevision]=useState(0);
  const access=useQuery({queryKey:["analytics-access",business?.id,user?.id],
    enabled:Boolean(business?.id&&user?.id),queryFn:()=>fetchData<Dataset[]>("/analytics/access")});
  const allowed=access.data??[];
  const reportDenied=Boolean(initialReport&&access.data&&!allowed.includes(initialReport));
  const visible=sections[section].datasets.filter(value=>allowed.includes(value));
  const active=dataset&&visible.includes(dataset)?dataset:visible[0];
  const scope=(business?.id??"")+":"+(user?.id??"")+":"+revision;
  const base=owner?"/owner":"/partner";
  function open(index:number,next?:Dataset,drill?:Drill) {
    setSection(index);setDataset(next);setInitialDrill(drill);
  }
  function apply(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values=new FormData(event.currentTarget);
    const next=preset==="Custom"?{from:String(values.get("from")??""),to:String(values.get("to")??"")}:range;
    if(!next.from||!next.to||next.from>next.to||next.to>today||Date.parse(next.to)-Date.parse(next.from)>731*86400000){
      setFilterIssue("Choose a valid range of up to two years ending on or before today.");return;
    }
    const nextFilters={...filters};
    for(const field of Object.keys(fieldLabels) as (keyof Filters)[])if(values.has(field))nextFilters[field]=String(values.get(field)).trim();
    setRange(next);setFilters(nextFilters);setFilterIssue("");setInitialDrill(undefined);
  }
  if(!business?.id||!user?.id)return null;
  return <main className="analytics-dashboard mx-auto max-w-[1600px] space-y-5 px-3 py-5 sm:px-6">
    <header className="analytics-hero">
      <div className="analytics-hero-icon"><BarChart3 size={26} aria-hidden /></div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-[#a5d5ff]">{business.name} · {new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"Asia/Kolkata"}).format(new Date())}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Business analytics</h1>
        <p className="mt-2 flex items-center gap-2 text-sm text-blue-100"><CalendarDays size={15} aria-hidden />{range.from} to {range.to} · IST</p>
      </div>
      <div className="analytics-actions flex flex-wrap gap-2">
        <button type="button" className="entry-button" onClick={()=>{setRevision(value=>value+1);void access.refetch();}}><RefreshCw size={15} aria-hidden /> Refresh</button>
        <button type="button" className="entry-button" onClick={()=>window.print()}><Printer size={15} aria-hidden /> Print / PDF</button>
      </div>
    </header>
    <section className="analytics-panel analytics-actions px-4 py-3" aria-label="Analytics filters">
      <div className="flex flex-wrap items-center gap-2">
        {presets.map(choice=><button className="analytics-pill" type="button" key={choice} aria-pressed={choice===preset}
          onClick={()=>{setPreset(choice);setFilterIssue("");setInitialDrill(undefined);if(choice!=="Custom")setRange(period(choice,today));}}>
          {choice}
        </button>)}
      </div>
      <form onSubmit={apply} key={JSON.stringify([range,filters,active,preset])}>
        {preset==="Custom"&&<div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-sm">From<input type="date" name="from" required max={today} defaultValue={range.from} className="entry-control"/></label>
          <label className="text-sm">To<input type="date" name="to" required max={today} defaultValue={range.to} className="entry-control"/></label>
          <button type="submit" className="entry-button">Apply dates</button>
        </div>}
        <details className="mt-3">
          <summary className="flex w-fit cursor-pointer items-center gap-2 text-sm font-semibold text-[#15588f]"><Filter size={15} aria-hidden />
            Filters {Object.values(filters).some(Boolean)&&<span className="font-normal">· {Object.values(filters).filter(Boolean).length} active</span>}
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {(Object.keys(fieldLabels) as (keyof Filters)[]).map(field=><label key={field} className="text-sm">
              {fieldLabels[field]}
              {field==="mode"?<select name={field} className="entry-control" defaultValue={filters[field]}>
                <option value="">All modes</option>{paymentModes.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
                :<input name={field} className="entry-control" maxLength={160} defaultValue={filters[field]} />}
            </label>)}
          </div>
          <div className="mt-3 flex gap-2">
            <button type="submit" className="entry-button entry-button-primary">Apply filters</button>
            <button type="button" className="entry-button" onClick={()=>{setFilters({...cleanFilters});setInitialDrill(undefined);}}>Clear filters</button>
          </div>
        </details>
        {filterIssue&&<p className="mt-2 text-sm text-red-700" role="alert">{filterIssue}</p>}
      </form>
    </section>
    {access.isPending&&<p className="analytics-panel p-4" role="status">Loading dashboard…</p>}
    {access.isError&&<p className="analytics-panel p-4 text-red-700" role="alert">Couldn’t load dashboard access. <button type="button" className="underline" onClick={()=>void access.refetch()}>Retry</button></p>}
    {reportDenied&&<p className="entry-panel p-4" role="alert">You don’t have access to this report.</p>}
    {access.data&&!reportDenied&&<>
      <nav className="analytics-panel analytics-actions flex flex-wrap gap-2 p-3" aria-label="Analytics sections">
        {sections.map((item,index)=>(!index||item.datasets.some(value=>allowed.includes(value)))&&
          <button type="button" className="analytics-pill" aria-current={index===section?"page":undefined} key={item.title} onClick={()=>open(index)}>
            {item.title}
          </button>)}
      </nav>
      {section===0?<Overview allowed={allowed} range={range} filters={filters} scope={scope} locale={locale} open={open} base={base}/>:
        active?<>
          {visible.length>1&&<nav className="analytics-actions flex flex-wrap gap-2" aria-label="Analytics reports">
            {visible.map(value=><button key={value} type="button" className="analytics-pill" aria-pressed={value===active}
              onClick={()=>{setDataset(value);setInitialDrill(undefined);}}>{views[value].title}</button>)}
          </nav>}
          <DatasetPanel key={JSON.stringify([section,active,range,filters,initialDrill])} dataset={active} scope={scope} locale={locale}
            range={range} filters={filters} base={base} business={business.name} initialDrill={initialDrill}/>
        </>:<p className="entry-panel p-4" role="alert">You don’t have access to this report.</p>}
    </>}
    <footer className="analytics-print-footer text-sm"><BrandLogo variant="icon" className="inline-block h-8 w-8 align-middle"/>{" "}Generated {new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date())} IST</footer>
  </main>;
}
