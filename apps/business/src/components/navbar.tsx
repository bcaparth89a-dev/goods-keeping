"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Bell,ChevronDown } from "lucide-react";
import { TabGuide } from "@/components/tab-guide";
import { WorkspaceShell } from "@/shared/workspace-shell";
import { ArrowNavigationHelp } from "@/shared/arrow-navigation-help";
import { GlobalSearch } from "@/components/search-suggestions";
import { LanguageSelector, useLanguage } from "@/components/language-selector";
import { LogoutButton } from "@/components/logout-button";
import { usePartnerContext } from "@/context/partner-context";
import { businessModules,headings } from "@/lib/business-modules";

export function BusinessNavbar({ user, business, children }: {
  user?: {id:string;name:string;email?:string|null;role:string}|null;
  business?: {id:string;name:string;code:string}|null;
  children: React.ReactNode;
}) {
  const {t,language}=useLanguage();
  const partner=usePartnerContext();
  const owner=user?.role==="OWNER";
  const base=owner?"/owner":"/partner";
  const role=t(owner?"owner":"partner");
  const profile=useRef<HTMLDetailsElement>(null);
  const notifications=useRef<HTMLDetailsElement>(null);
  const actions=useRef<HTMLDivElement>(null);
  const visible=businessModules(owner,partner.tabs,partner.permissions);
  const groups=(Object.keys(headings) as (keyof typeof headings)[]).map(id=>({id,label:t(headings[id]),items:visible.filter(item=>item.group===id).map(item=>({
    href:base+item.path,match:item.path.endsWith("/new")?base+item.path.slice(0,-4):undefined,
    label:t(item.label),icon:item.icon,
  }))}));

  useEffect(()=>{
    function closeOutside(event: PointerEvent){
      for(const node of [profile.current,notifications.current])if(node&&!node.contains(event.target as Node))node.open=false;
    }
    function shortcuts(event: KeyboardEvent){
      if(event.key==="Escape"){
        if(profile.current)profile.current.open=false;
        if(notifications.current)notifications.current.open=false;
      }
      if(!event.defaultPrevented&&(event.ctrlKey||event.metaKey)&&event.shiftKey&&event.key.toLowerCase()==="k"&&!document.querySelector("dialog[open]")){
        event.preventDefault();
        actions.current?.querySelector<HTMLButtonElement>("[data-global-search]")?.click();
      }
    }
    document.addEventListener("pointerdown",closeOutside);
    window.addEventListener("keydown",shortcuts);
    return ()=>{document.removeEventListener("pointerdown",closeOutside);window.removeEventListener("keydown",shortcuts);};
  },[]);

  return <WorkspaceShell groups={groups} workspace={business?.name??t("business")} businessCode={business?.code}
    labels={{menu:t("workspaceNavigation"),close:t("close"),skip:t("workspaceSkip")}}
    controls={<div className="gk-topbar-actions" ref={actions}>
      <GlobalSearch base={base} pages={groups.flatMap(group=>group.items.map(item=>({href:item.href,label:item.label})))}
        canViewGoodsLedger={visible.some(item=>item.tab==="goods-ledger")} canViewHistory={visible.some(item=>item.tab==="edit-entries")}/>
      <LanguageSelector/>
      <div className="gk-secondary-control"><ArrowNavigationHelp language={language}/></div>
      <details ref={notifications} className="gk-menu">
        <summary className="gk-icon-button" aria-label={t("notifications")} title={t("notifications")}><Bell size={17} aria-hidden/></summary>
        <div className="gk-menu-panel">
          <strong>{t("notifications")}</strong>
          <p>{t("session")} · {role}</p>
          {owner&&<Link href="/owner/activities" onClick={()=>{if(notifications.current)notifications.current.open=false;}}>{t("teamActivity")}</Link>}
        </div>
      </details>
      <details ref={profile} className="gk-menu">
        <summary className="gk-profile-button" aria-label={user?.name??t("user")}>
          <span aria-hidden>{user?.name.charAt(0).toUpperCase()??"U"}</span>
          <strong>{user?.name}</strong><ChevronDown size={14} aria-hidden/>
        </summary>
        <div className="gk-menu-panel">
          <strong>{user?.name}</strong>
          <p>{role}{business?.code&&" · "+business.code}</p>
          <Link href={base+"/profile"} onClick={()=>{if(profile.current)profile.current.open=false;}}>{t("teamProfile")}</Link>
          <Link href={base+"/instructions"} onClick={()=>{if(profile.current)profile.current.open=false;}}>{t("instructionsTitle")}</Link>
          <LogoutButton showText className="entry-button w-full"/>
        </div>
      </details>
    </div>}><div className="flex justify-end px-3 pt-2 print:hidden sm:px-5"><TabGuide/></div>{children}</WorkspaceShell>;
}
