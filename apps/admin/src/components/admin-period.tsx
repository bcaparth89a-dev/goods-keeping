"use client";

import { useState } from "react";

export type Grain="day"|"week"|"month"|"year";
export type Period={from:string;to:string};
export const choices=[
  ["today","Today"],["week","Last 7 days"],["days","Last 30 days"],["month","This month"],
  ["previous","Previous month"],["quarter","This quarter"],["year","This year"],["financial","This financial year (India)"],["custom","Custom range"],
] as const;
type Preset=typeof choices[number][0];

export const todayIST=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const day=(date:Date)=>date.toISOString().slice(0,10);
export function defaultPeriod(preset:Preset="days"):Period {
  const to=todayIST();
  const [year,month]=to.split("-").map(Number);
  const first=(m:number)=>day(new Date(Date.UTC(year,m,1)));
  const relative=(n:number)=>day(new Date(Date.parse(to)+n*86400000));
  if(preset==="previous")return {from:first(month-2),to:day(new Date(Date.UTC(year,month-1,0)))};
  const start={
    today:to,week:relative(-6),days:relative(-29),month:first(month-1),quarter:first(Math.floor((month-1)/3)*3),
    year:first(0),financial:month>=4?first(3):first(-9),custom:relative(-29),
  };
  return {from:start[preset],to};
}
export const number=new Intl.NumberFormat("en-IN");
export const time=new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"});

export function PeriodControls({value,onChange,initial="days"}:{value:Period;onChange:(period:Period)=>void;initial?:Preset}){
  const [preset,setPreset]=useState<Preset>(initial);
  return <>
    <label>Reporting period <select value={preset} onChange={event=>{
      const next=event.target.value as Preset;
      setPreset(next);
      if(next!=="custom")onChange(defaultPeriod(next));
    }}>{choices.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    {preset==="custom"&&<>
      <label>From <input type="date" aria-label="From date" required value={value.from} max={value.to||todayIST()} onChange={e=>onChange({...value,from:e.target.value})}/></label>
      <label>To <input type="date" aria-label="To date" required value={value.to} min={value.from} max={todayIST()} onChange={e=>onChange({...value,to:e.target.value})}/></label>
    </>}
  </>;
}
