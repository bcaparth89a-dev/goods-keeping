"use client";

import { useId, useRef } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download } from "lucide-react";
import type { ChartSpec, Point } from "@/lib/business-analytics";

const palette=["#1768bd","#087f83","#5665cf","#a65d15","#b45b83","#527c47"];

import { download } from "@/lib/report-download";

export function AnalyticsChart({ spec, points, format, range, active, onSelect }: {
  spec: ChartSpec; points: Point[]; format: (value: number) => string; range: string;
  active?: string; onSelect: (point: Point) => void;
}) {
  const id = useId().replaceAll(":", "");
  const node = useRef<HTMLDivElement>(null);
  const data = points.map((point,index) => ({ ...point, numeric: point.value === null ? null : Number(point.value),
    fill:palette[index%palette.length] }));
  const max = Math.max(1, ...data.map(point => Math.abs(point.numeric ?? 0)));
  const labels = new Map(data.map(point=>[point.groupKey,point.label]));
  const meaningful = data.some(point => point.numeric !== null);
  const selectAt = (label: unknown) => {
    const point = data.find(row => row.groupKey === String(label));
    if (point) onSelect(point);
  };
  const chart = spec.style === "area" || spec.style === "line";
  const distribution=spec.style==="donut"&&data.every(point=>Number(point.numeric)>=0)&&data.some(point=>Number(point.numeric)>0);
  const color = spec.style === "rank" ? "#087f83" : chart ? "#1768bd" : "#5665cf";
  const tooltip = <Tooltip labelFormatter={key=>labels.get(String(key))??String(key)}
    formatter={value=>[format(Number(value)),spec.title]}
    contentStyle={{ borderColor:"#d6e2ef",borderRadius:8,color:"#17344f",fontSize:13 }} />;
  const xAxis = <XAxis dataKey="groupKey" tickFormatter={key=>{
    const label=labels.get(String(key))??String(key);
    return label.length>14?label.slice(0,12)+"…":label;
  }} tick={{fontSize:11,fill:"#526a80"}} tickLine={false} axisLine={false} minTickGap={16} />;
  const yAxis = <YAxis width={64} allowDecimals={!["count","documents","parties"].includes(spec.metric)}
    tickFormatter={value=>new Intl.NumberFormat("en-IN",{notation:"compact",maximumFractionDigits:1}).format(Number(value))}
    tick={{fontSize:11,fill:"#526a80"}} axisLine={false} tickLine={false} />;
  return <section className="analytics-panel min-w-0">
    <header className="flex items-start justify-between gap-3 px-4 pt-4">
      <div><h3 className="font-semibold text-[#163c60]">{spec.title}</h3><p className="text-sm text-slate-600">{range}</p></div>
      {meaningful&&spec.style!=="rank"&&<button type="button" aria-label={"Download "+spec.title} title="Download chart"
        className="entry-button px-2" onClick={()=>{
          const svg=node.current?.querySelector("svg.recharts-surface");
          if(svg)download(spec.title+".svg",new XMLSerializer().serializeToString(svg),"image/svg+xml;charset=utf-8");
        }}><Download size={16} aria-hidden /></button>}
      {meaningful&&spec.style==="rank"&&<button type="button" aria-label={"Download "+spec.title} title="Download chart data"
        className="entry-button px-2" onClick={()=>download(spec.title+".csv",
          ["Group,Value",...data.map(point=>'"'+(/^[=+\-@\t\r]/.test(point.label)?"'"+point.label:point.label).replaceAll('"','""')+'",'+(point.value??""))].join("\r\n"),
          "text/csv;charset=utf-8")}><Download size={16} aria-hidden /></button>}
    </header>
    {!meaningful ? <p className="flex min-h-40 items-center justify-center px-4 text-sm text-slate-600">
      {points.length?"Required source data is unavailable.":"No records in this selection."}
    </p> : spec.style==="rank" ? <ol className="space-y-1 p-4">
      {data.map(point=><li key={point.groupKey}>
        <button type="button" className="analytics-rank" aria-pressed={active===point.groupKey} onClick={()=>onSelect(point)}>
          <span className="relative z-[1] truncate" title={point.label}>{point.label}</span>
          <strong className="relative z-[1] tabular-nums">{point.numeric===null?"—":format(point.numeric)}</strong>
          <span aria-hidden className="analytics-rank-bar" style={{width:(Math.abs(point.numeric??0)/max)*100+"%",background:point.numeric!==null&&point.numeric<0?"#fbe1d9":"#dcf1ee"}} />
        </button>
      </li>)}
    </ol> : <div ref={node} className="h-64 min-w-0 px-2 pb-3 pt-3">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        {distribution?<PieChart accessibilityLayer>
          <Pie data={data} dataKey="numeric" nameKey="label" innerRadius="48%" outerRadius="76%" paddingAngle={2}
            isAnimationActive={false} onClick={(_,index)=>{const point=data[index];if(point)onSelect(point);}}/>
          <Tooltip formatter={value=>format(Number(value))} />
        </PieChart>:chart?<AreaChart accessibilityLayer data={data} onClick={event=>selectAt(event.activeLabel)} margin={{top:8,right:18,bottom:4,left:4}}>
          <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.26}/><stop offset="100%" stopColor={color} stopOpacity={0.03}/></linearGradient></defs>
          <CartesianGrid vertical={false} stroke="#e2ebf3" strokeDasharray="3 4" />{xAxis}{yAxis}{tooltip}
          <Area type="linear" dataKey="numeric" stroke={color} strokeWidth={2} fill={spec.style==="line"?"none":"url(#"+id+")"}
            dot={data.length<12} connectNulls={false} isAnimationActive={false} />
        </AreaChart>:<BarChart accessibilityLayer data={data} onClick={event=>selectAt(event.activeLabel)} margin={{top:8,right:18,bottom:4,left:4}}>
          <CartesianGrid vertical={false} stroke="#e2ebf3" strokeDasharray="3 4" />{xAxis}{yAxis}{tooltip}
          <Bar dataKey="numeric" fill={color} radius={[5,5,0,0]} maxBarSize={46} isAnimationActive={false}/>
        </BarChart>}
      </ResponsiveContainer>
    </div>}
    {meaningful&&distribution&&<ul className="flex flex-wrap gap-2 px-4 pb-3">
      {data.map(point=><li key={point.groupKey}><button type="button" className="analytics-pill flex items-center gap-2"
        aria-pressed={active===point.groupKey} onClick={()=>onSelect(point)}>
        <span aria-hidden className="size-2.5 rounded-full" style={{background:point.fill}}/>{point.label} · {format(Number(point.numeric))}
      </button></li>)}
    </ul>}
    {meaningful&&spec.style!=="rank"&&<details className="px-4 pb-4 text-sm">
      <summary className="cursor-pointer text-[#15588f]">Inspect chart values</summary>
      <ul className="mt-2 max-h-44 overflow-auto">
        {data.map(point=><li key={point.groupKey}><button type="button" className="flex w-full justify-between gap-3 rounded px-2 py-1 text-left hover:bg-slate-100"
          aria-pressed={active===point.groupKey} onClick={()=>onSelect(point)}>
          <span>{point.label}</span><b>{point.numeric===null?"—":format(point.numeric)}</b>
        </button></li>)}
      </ul>
    </details>}
  </section>;
}
