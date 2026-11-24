"use client";

import { useState } from "react";
import Link from "next/link";
import { BookOpen,Search } from "lucide-react";
import { useLanguage } from "@/components/language-selector";
import { usePartnerContext } from "@/context/partner-context";
import { businessModules } from "@/lib/business-modules";
import { guideKey,guides,priorityInstructions } from "@/lib/business-guide";
import type { Message } from "@/lib/i18n";

export function InstructionsPage({owner}:{owner:boolean}){
  const {t,language}=useLanguage();
  const {tabs,permissions}=usePartnerContext();
  const [search,setSearch]=useState("");
  const base=owner?"/owner":"/partner";
  const landing=!owner&&!tabs?.includes("dashboard")?base+"/profile":base+"/dashboard";
  const extra:{path:string;label:Message;tab:string}[]=[
    {path:"/transfers",label:"finTransfer",tab:"reports"},
    {path:"/opening-balance",label:"partyOpening",tab:"reports"},
  ];
  const modules=[...businessModules(owner,tabs,permissions),...extra.filter(item=>owner||tabs?.includes(item.tab))];
  const query=search.trim().toLocaleLowerCase();
  const sections=modules.flatMap(module=>{
    const key=guideKey(module.path);
    if(!key)return [];
    const guide=guides[key],detail=priorityInstructions[key];
    const title=t(module.label);
    const text=[title,module.path,...guide,...(detail?[...detail.steps,...detail.rules,detail.example]:[])].join(" ").toLocaleLowerCase();
    if(query&&!query.split(/\s+/).every(word=>text.includes(word)))return [];
    return [{id:key.slice(1).replaceAll("/","-"),guide,detail,title,path:module.path}];
  }).sort((a,b)=>Number(Boolean(b.detail))-Number(Boolean(a.detail)));
  return <main className="mx-auto grid w-full max-w-6xl gap-4 p-3 sm:p-5">
    <header className="entry-panel flex flex-wrap items-center justify-between gap-3 p-4 sm:p-6">
      <div><h1 className="flex items-center gap-2 text-xl font-bold sm:text-2xl"><BookOpen size={21} aria-hidden/>{t("instructionsTitle")}</h1>
        <p className="mt-1 text-sm text-slate-600">Step-by-step guidance for the tabs you can access.</p>
        {language!=="en"&&<p className="mt-1 text-sm text-slate-600" lang="en">Detailed usage rules are currently available in English.</p>}
      </div>
      <Link href={landing} className="entry-button">{t("instructionsBack")}</Link>
    </header>
    <section className="entry-panel space-y-3 p-4" aria-labelledby="instructions-contents">
      <h2 id="instructions-contents" className="font-semibold">Contents</h2>
      <label className="relative block max-w-md text-sm">
        <span className="sr-only">{t("instructionsSearch")}</span>
        <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-slate-500" aria-hidden/>
        <input className="entry-control !pl-9" type="search" placeholder={t("instructionsSearch")} value={search} onChange={e=>setSearch(e.target.value)}/>
      </label>
      <nav aria-label="Instruction sections"><ul className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {sections.map(section=><li key={section.id}><a className="font-medium text-blue-800 underline underline-offset-2" href={"#"+section.id}>{section.title}</a></li>)}
      </ul></nav>
      {sections.length===0&&<p role="status" className="text-sm text-slate-600">No instructions match your search.</p>}
    </section>
    {sections.map(({id,title,guide,detail,path})=><section key={id} id={id} className="entry-panel scroll-mt-36 space-y-3 p-4 sm:p-6" aria-labelledby={id+"-heading"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id+"-heading"} className="text-lg font-semibold">{title}</h2>
        <Link className="entry-button" href={base+path}>{title}</Link>
      </div>
      <p>{guide[0]}</p>
      <dl className="space-y-2 text-sm">
        <div><dt className="font-semibold">What you need</dt><dd>{guide[1]}</dd></div>
        <div><dt className="font-semibold">What happens after saving or viewing</dt><dd>{guide[3]}</dd></div>
        <div><dt className="font-semibold">Common mistake to avoid</dt><dd>{guide[4]}</dd></div>
      </dl>
      <h3 className="font-semibold">How to use it</h3>
      <ol className="list-decimal space-y-1 pl-5 text-sm">{(detail?.steps??[guide[2]]).map(step=><li key={step}>{step}</li>)}</ol>
      <h3 className="font-semibold">Usage rules</h3>
      <ul className="list-disc space-y-1 pl-5 text-sm">{(detail?.rules??[guide[4]]).map(rule=><li key={rule}>{rule}</li>)}</ul>
      {detail&&<p className="rounded-lg bg-blue-50 p-3 text-sm">{detail.example}</p>}
    </section>)}
  </main>;
}
