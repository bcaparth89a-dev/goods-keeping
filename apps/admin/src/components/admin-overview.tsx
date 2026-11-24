"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, Building2, CirclePlus, RefreshCw, ShieldCheck, Users } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAdminContext } from "@/context/admin-context";
import { defaultPeriod, number, PeriodControls, time, type Grain } from "./admin-period";

type Point={period:string;count:number};
type Insights={
  businessSeries:Point[]; userSeries:Point[]; activitySeries:Point[]; activeUsers:number;
  newBusinesses:number;previousBusinesses:number;newUsers:number;previousUsers:number;
  mostActive:{id:string;name:string;count:number}[]; noRecentActivity:number;systemAlerts:number;updatedAt:string;
};
type Stats={
  totalBusinesses:number;activeBusinesses:number;deactivatedBusinesses:number;totalUsers:number;totalPartners:number;
  recentBusinesses:{id:string;name:string;code:string;status:string;isActive:boolean;createdAt:string}[];
  recentActivities:{id:string;action:string;description:string;actorName:string;businessName:string;createdAt:string}[];
};
type Snapshot={insights:Insights;stats:Stats;healthy:boolean};

function Chart({title,description,points,loading}:{title:string;description:string;points:Point[];loading:boolean}){
  const [selected,setSelected]=useState<string>();
  const current=points.find(point=>point.period===selected);
  const max=Math.max(1,...points.map(point=>point.count));
  return <section className="admin-panel admin-pad">
    <h2>{title}</h2><p className="admin-subtext">{description}</p>
    {loading?<div role="status" aria-label="Loading chart" className="admin-loading mt-3"/>:points.length?<>
      <div className="admin-chart-layout"><div className="admin-chart-scale" aria-hidden><span>{number.format(max)}</span><span>{number.format(Math.floor(max/2))}</span><span>0</span></div>
      <div className="admin-chart" aria-label={title}>
        {points.map(({period,count})=><button key={period} type="button" aria-pressed={period===selected}
          aria-label={period+": "+number.format(count)} title={period+": "+number.format(count)} onClick={()=>setSelected(period)}>
          <span style={{height:(count/max*100)+"%"}}/>
        </button>)}
      </div></div>
      <div className="admin-chart-range"><span>{points[0].period}</span><span>{points.at(-1)?.period}</span></div>
      <p className="admin-subtext" aria-live="polite">{current?current.period+" · "+number.format(current.count):"Select a bar for its count."}</p>
    </>:<p className="admin-empty">No records in this period.</p>}
  </section>;
}

function comparison(current:number,previous:number){
  if(!previous)return current?number.format(current)+" new · 0 in previous period":"0 in both periods";
  const percentage=(current-previous)/previous*100;
  return new Intl.NumberFormat("en-IN",{signDisplay:"exceptZero",maximumFractionDigits:1}).format(percentage)+"% vs previous period";
}

export function AdminOverview({analytics=false}:{analytics?:boolean}){
  const {user}=useAdminContext();
  const [period,setPeriod]=useState(()=>defaultPeriod());
  const [grain,setGrain]=useState<Grain>("week");
  const [refresh,setRefresh]=useState(0);
  const [result,setResult]=useState<{key:string;data?:Snapshot;error?:string}>();
  const valid=period.from&&period.to&&period.from<=period.to;
  const query=new URLSearchParams({...period,grain});
  const key=query.toString()+":"+refresh;
  useEffect(()=>{
    if(!valid)return;
    const controller=new AbortController();
    const options={signal:controller.signal,timeoutMs:20000};
    Promise.all([
      apiRequest<Insights>("/admin/insights?"+key.slice(0,key.lastIndexOf(":")),options),
      apiRequest<Stats>("/admin/stats",options),
      apiRequest("/health",options).then(()=>true,()=>false),
    ]).then(([insights,stats,healthy])=>{
      if(!controller.signal.aborted&&insights.data&&stats.data)setResult({key,data:{insights:insights.data,stats:stats.data,healthy}});
    }).catch(error=>{
      if(!controller.signal.aborted)setResult({key,error:error instanceof Error?error.message:"Dashboard data is unavailable."});
    });
    return ()=>controller.abort();
  },[key,valid]);
  const loading=Boolean(valid&&result?.key!==key);
  const data=result?.key===key?result.data:undefined;
  const stats=data?.stats, insight=data?.insights;
  const share=stats?.totalBusinesses?stats.activeBusinesses/stats.totalBusinesses:0;
  const percent=new Intl.NumberFormat("en-IN",{style:"percent",maximumFractionDigits:1}).format(share);
  const metrics=[
    ["Total businesses",stats?.totalBusinesses,"/admin/businesses","Current platform total"],
    ["Active businesses",stats?.activeBusinesses,"/admin/businesses?status=ACTIVE","Current account status"],
    ["Inactive businesses",stats?.deactivatedBusinesses,"/admin/businesses?status=INACTIVE","Includes suspended businesses"],
    ["Total users",stats?.totalUsers,"/admin/users","Current platform total"],
    ["Active users",insight?.activeUsers,"/admin/users?status=active","Accounts enabled"],
    ["Accounting partners",stats?.totalPartners,"/admin/partners","Current platform total"],
  ] as const;
  return <div className="admin-page">
    <header className="admin-intro">
      <div><h1>{analytics?"Business analytics":"Platform dashboard"}</h1>
        <p>{analytics?"Business registrations, user growth and recorded platform activity.":"Welcome, "+(user?.name??"Platform Admin")+". "+time.format(new Date())+" IST"}</p>
        {insight&&<p>Last updated {time.format(new Date(insight.updatedAt))} IST</p>}
      </div>
      <div className="admin-toolrow">
        <button type="button" className="gk-action" onClick={()=>setRefresh(value=>value+1)} disabled={loading}><RefreshCw size={15}/>Refresh</button>
        {!analytics&&<Link className="gk-action gk-action-primary" href="/admin/businesses/new"><CirclePlus size={16}/>Register business</Link>}
        {analytics&&<Link className="gk-action gk-action-primary" href="/admin/reports">Open reports</Link>}
      </div>
    </header>
    <div className="admin-panel admin-pad admin-toolrow">
      <PeriodControls value={period} onChange={setPeriod}/>
      <label>Group charts by <select value={grain} onChange={e=>setGrain(e.target.value as Grain)}>
        <option value="day">Day</option><option value="week">Week</option><option value="month">Month</option><option value="year">Year</option>
      </select></label>
      <p className="admin-subtext">{period.from} to {period.to} (IST)</p>
    </div>
    {!valid&&<p role="alert">Select a valid date range.</p>}
    {result?.key===key&&result.error&&<p role="alert" className="admin-panel admin-pad text-red-700">{result.error} <button className="underline" onClick={()=>setRefresh(value=>value+1)}>Try again</button></p>}
    <section className="gk-admin-metrics" aria-label="Platform totals" aria-busy={loading}>
      {metrics.map(([title,value,href,sub],index)=>{
        const Icon=index<3?Building2:Users;
        return <Link className="admin-panel admin-stat" href={href} key={title}><span className="flex items-center gap-2 text-sm font-semibold"><Icon size={16}/>{title}</span>
          <strong>{value===undefined?"—":number.format(value)}</strong><small>{sub}</small></Link>;
      })}
    </section>
    <div className="admin-charts">
      <Chart title="Business registration growth" description={insight?comparison(insight.newBusinesses,insight.previousBusinesses):"Registered businesses by period"} points={insight?.businessSeries??[]} loading={loading}/>
      <Chart title="User registration growth" description={insight?comparison(insight.newUsers,insight.previousUsers):"Registered users by period"} points={insight?.userSeries??[]} loading={loading}/>
      <Chart title="Recorded platform activity" description="Audit events grouped by the selected interval" points={insight?.activitySeries??[]} loading={loading}/>
      <section className="admin-panel admin-pad">
        <h2>Business account status</h2><p className="admin-subtext">Current status across all registered businesses</p>
        {stats?.totalBusinesses?<div className="mt-4 flex flex-wrap items-center gap-4">
          <div className="admin-donut" role="img" aria-label={percent+" active"} style={{background:"conic-gradient(#237363 "+share*360+"deg,#dae7f5 0deg)"}}><span>{percent}</span></div>
          <div className="grid gap-2 text-sm">
            <Link className="underline" href="/admin/businesses?status=ACTIVE">{number.format(stats.activeBusinesses)} active</Link>
            <Link className="underline" href="/admin/businesses?status=INACTIVE">{number.format(stats.deactivatedBusinesses)} inactive or suspended</Link>
          </div>
        </div>:<p className="admin-empty">{loading?"Loading business status…":"No business status data."}</p>}
      </section>
    </div>
    <div className="admin-charts">
      <section className="admin-panel admin-pad">
        <h2>Most active businesses</h2><p className="admin-subtext">Ranked by recorded events in this period</p>
        <ul className="mt-3 divide-y divide-slate-100">{insight?.mostActive.map(row=><li key={row.id} className="flex justify-between gap-3 py-2 text-sm">
          <Link href={"/admin/businesses/"+row.id} className="font-semibold underline">{row.name}</Link><span>{number.format(row.count)} events</span>
        </li>)}</ul>
        {!insight?.mostActive.length&&<p className="admin-empty">{loading?"Loading activity…":"No business activity found."}</p>}
      </section>
      <section className="admin-panel admin-pad">
        <h2>Platform alerts</h2>
        {data?<ul className="mt-3 divide-y divide-slate-100 text-sm">
          <li className="flex items-center gap-2 py-2"><ShieldCheck size={17}/>{data.healthy?"API and database operational":"API readiness could not be confirmed"}</li>
          <li className="py-2"><Link className="underline" href="/admin/notifications">{number.format(insight!.systemAlerts)} security or backup events in the selected period</Link></li>
          <li className="py-2"><Link className="underline" href="/admin/reports?kind=businessActivity">{number.format(insight!.noRecentActivity)} businesses registered over 30 days ago with no recorded activity in the last 30 days</Link></li>
        </ul>:<p className="admin-empty">{loading?"Loading alerts…":"Alert data unavailable."}</p>}
      </section>
    </div>
    <section className="admin-panel">
      <header className="admin-pad flex flex-wrap justify-between gap-2"><h2>Recently registered businesses</h2><Link className="gk-action" href="/admin/businesses">View businesses</Link></header>
      <div className="gk-table-scroll" role="region" aria-label="Recent registrations" tabIndex={0}>
        <table className="gk-data-table"><thead><tr>{["Business","Code","Status","Registered (IST)"].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{stats?.recentBusinesses.map(row=><tr key={row.id}><td><Link className="font-semibold underline" href={"/admin/businesses/"+row.id}>{row.name}</Link></td>
            <td>{row.code}</td><td>{row.isActive&&row.status==="ACTIVE"?"Active":row.status==="SUSPENDED"?"Suspended":"Inactive"}</td><td>{time.format(new Date(row.createdAt))}</td></tr>)}
            {!stats?.recentBusinesses.length&&<tr><td colSpan={4}>{loading?"Loading registrations…":"No registrations available."}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
    <section className="admin-panel">
      <header className="admin-pad flex flex-wrap justify-between gap-2"><h2 className="flex items-center gap-2"><Activity size={17}/>Recent activity</h2><Link className="gk-action" href="/admin/activities">View activity logs</Link></header>
      <div className="gk-table-scroll" role="region" aria-label="Recent platform activity" tabIndex={0}>
        <table className="gk-data-table"><thead><tr>{["Time (IST)","Action","Description","Actor","Business"].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{stats?.recentActivities.map(row=><tr key={row.id}><td>{time.format(new Date(row.createdAt))}</td><td>{row.action.replaceAll("_"," ")}</td><td>{row.description}</td><td>{row.actorName}</td><td>{row.businessName}</td></tr>)}
            {!stats?.recentActivities.length&&<tr><td colSpan={5}>{loading?"Loading activity…":"No activity available."}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  </div>;
}
