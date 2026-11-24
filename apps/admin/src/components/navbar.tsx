"use client";
import { BrandLogo } from "@help/brand-logo";

import { useEffect,useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Bell, Building2, ChartNoAxesCombined, ChevronDown, ClipboardList, DatabaseBackup, CalendarClock, Network, LayoutDashboard, Menu, Settings, ShieldCheck, UserRound, Users, Workflow } from "lucide-react";
import { AdminArrowNavigationHelp, AdminHelpLanguage } from "@/components/help-icon";
import { AdminGlobalSearch } from "@/components/search-suggestions";
import { LogoutButton } from "@/components/logout-button";
import "@help/workspace-shell.css";

const sections = [
  {href:"/admin/dashboard",label:"Dashboard",icon:LayoutDashboard},
  {href:"/admin/businesses",label:"Businesses",icon:Building2},
  {href:"/admin/users",label:"Users",icon:Users},
  {href:"/admin/partners",label:"Accounting Partners",icon:UserRound},
  {href:"/admin/analytics",label:"Business Analytics",icon:ChartNoAxesCombined},
  {href:"/admin/reports",label:"Reports",icon:ClipboardList},
  {href:"/admin/activities",label:"Activity Logs",icon:Activity},
];
const businessTools = [
  {href:"/admin/hierarchy",label:"Business Hierarchy",icon:Network},
  {href:"/admin/maintenance",label:"Annual Maintenance",icon:CalendarClock},
];
const operations = [
  {href:"/admin/setup",label:"Business Setup & Migration",icon:Workflow},
  {href:"/admin/backup",label:"Backup & Restore",icon:DatabaseBackup},
  {href:"/admin/permissions",label:"Tab Permissions",icon:ShieldCheck},
  {href:"/admin/profile",label:"Admin Profile & Settings",icon:Settings},
];
const notifications = {href:"/admin/notifications",label:"Notifications",icon:Bell};

export function AdminNavbar({user,children}: {
  user?:{name:string;role:string;email?:string|null}|null; children:React.ReactNode;
}) {
  const path=usePathname();
  const header=useRef<HTMLElement>(null);
  const name=user?.name??"Platform Admin";
  const active=(href:string)=>path===href||path.startsWith(href+"/");
  const current=[...sections,...businessTools,...operations,notifications].find(item=>active(item.href));
  function closeMenus(){header.current?.querySelectorAll("details[open]").forEach(menu=>menu.removeAttribute("open"));}
  useEffect(()=>{
    function dismiss(event:PointerEvent){if(!header.current?.contains(event.target as Node))closeMenus();}
    function escape(event:KeyboardEvent){if(event.key==="Escape")closeMenus();}
    document.addEventListener("pointerdown",dismiss);
    document.addEventListener("keydown",escape);
    return ()=>{document.removeEventListener("pointerdown",dismiss);document.removeEventListener("keydown",escape);};
  },[]);
  const item=(entry:typeof sections[number])=><Link key={entry.href} href={entry.href} onClick={closeMenus}
    aria-current={active(entry.href)?"page":undefined}><entry.icon size={16} aria-hidden/>{entry.label}</Link>;
  return <div className="gk-workspace admin-workspace">
    <a href="#admin-content" className="sr-only focus:not-sr-only">Skip to content</a>
    <header ref={header} className="admin-header">
      <div className="admin-top">
        <Link href="/admin/dashboard" className="admin-brand" onClick={closeMenus}>
          <BrandLogo variant="icon" className="h-10 w-10 shrink-0 rounded-lg bg-white" decorative/><div><strong>Goods Keeping</strong><small>Platform administration</small></div>
        </Link>
        <div className="admin-actions">
          <AdminGlobalSearch/>
          <Link href={notifications.href} aria-label="Notifications" title="Notifications" className="gk-icon-button" aria-current={active(notifications.href)?"page":undefined}><Bell size={17}/></Link>
          <div className="admin-help"><AdminHelpLanguage/><AdminArrowNavigationHelp/></div>
          <details className="gk-menu">
            <summary className="gk-profile-button admin-profile" aria-label={name}><span aria-hidden>{name[0]?.toUpperCase()??"A"}</span>
              <strong>{name}</strong><ChevronDown size={14} aria-hidden/></summary>
            <div className="gk-menu-panel">
              <strong>{name}</strong><p>Platform Admin</p>
              <Link href="/admin/profile" onClick={closeMenus}>Profile & settings</Link>
              <LogoutButton showText className="gk-icon-button w-full text-sm"/>
            </div>
          </details>
          <details className="admin-mobile">
            <summary className="gk-icon-button" aria-label="Open navigation"><Menu size={20}/></summary>
            <nav aria-label="Mobile navigation" className="admin-mobile-links">{[...sections,...businessTools,...operations,notifications].map(item)}</nav>
          </details>
        </div>
      </div>
      <nav aria-label="Main navigation" className="admin-nav">
        {sections.map(item)}
        <div className="admin-feature-tabs">{businessTools.map(item)}</div>
        <details className="admin-more">
          <summary data-active={operations.some(entry=>active(entry.href))}>Operations <ChevronDown size={14}/></summary>
          <div>{operations.map(item)}</div>
        </details>
      </nav>
      <nav className="admin-compact-tabs" aria-label="Business tools">{businessTools.map(item)}</nav>
    </header>
    <div id="admin-content" className="admin-content-frame">
      {current&&<nav aria-label="Breadcrumb" className="admin-breadcrumb"><Link href="/admin/dashboard">Admin</Link><span aria-hidden>/</span><span>{current.label}</span></nav>}
      {children}
    </div>
  </div>;
}
