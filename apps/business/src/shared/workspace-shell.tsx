"use client";

import { useEffect,useRef,type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown,Menu,X,type LucideIcon } from "lucide-react";
import { BrandLogo } from "./brand-logo";
import "./workspace-shell.css";

export type WorkspaceItem={href:string;match?:string;label:string;icon:LucideIcon};
export type WorkspaceGroup={id:string;label:string;items:WorkspaceItem[]};

export function WorkspaceShell({groups,workspace,businessCode,controls,children,labels}:{
  groups:WorkspaceGroup[];workspace:string;businessCode?:string;controls:ReactNode;children:ReactNode;
  labels:{menu:string;close:string;skip:string};
}){
  const path=usePathname();
  const drawer=useRef<HTMLDialogElement>(null);
  const nav=useRef<HTMLElement>(null);
  const visible=groups.filter(group=>group.items.length);
  const current=visible.flatMap(group=>group.items).filter(item=>{
    const key=item.match??item.href;
    return path===key||path.startsWith(key+"/");
  }).sort((a,b)=>(b.match??b.href).length-(a.match??a.href).length)[0];
  function closeMenus(){nav.current?.querySelectorAll("details[open]").forEach(item=>item.removeAttribute("open"));}
  useEffect(()=>{
    function dismiss(event:PointerEvent){if(!nav.current?.contains(event.target as Node))closeMenus();}
    function escape(event:KeyboardEvent){if(event.key==="Escape")closeMenus();}
    function toggle(event:Event){
      const active=event.target;
      if(active instanceof HTMLDetailsElement&&active.open){
        nav.current?.querySelectorAll("details[open]").forEach(menu=>{if(menu!==active)menu.removeAttribute("open");});
      }
    }
    const element=nav.current;
    element?.addEventListener("toggle",toggle,true);
    document.addEventListener("pointerdown",dismiss);
    document.addEventListener("keydown",escape);
    return ()=>{
      element?.removeEventListener("toggle",toggle,true);
      document.removeEventListener("pointerdown",dismiss);
      document.removeEventListener("keydown",escape);
    };
  },[]);
  useEffect(()=>{closeMenus();drawer.current?.close();},[path]);

  function item(entry:WorkspaceItem){
    return <Link key={entry.href} href={entry.href} aria-current={entry.href===current?.href?"page":undefined}
      className="gk-top-link" onClick={()=>{closeMenus();drawer.current?.close();}}>
      <entry.icon size={17} aria-hidden/><span>{entry.label}</span>
    </Link>;
  }
  return <div className="gk-workspace gk-top-workspace">
    <a className="gk-skip" href="#workspace-content">{labels.skip}</a>
    <header className="gk-business-header">
      <div className="gk-topbar">
        <button type="button" className="gk-icon-button gk-mobile-toggle" aria-label={labels.menu} aria-haspopup="dialog" onClick={()=>drawer.current?.showModal()}><Menu size={20}/></button>
        <BrandLogo variant="icon" className="gk-header-brand"/>
        <div className="gk-location"><strong title={workspace}>{workspace}</strong><span title={businessCode}>{businessCode??current?.label}</span></div>
        <div className="gk-topbar-actions">{controls}</div>
      </div>
      <nav ref={nav} className="gk-centered-nav" aria-label={labels.menu}>
        {visible.map(group=>group.items.length===1?item(group.items[0]):<details key={group.id} className="gk-top-group">
          <summary className="gk-top-link" data-active={group.items.some(entry=>entry.href===current?.href)}>
            <span>{group.label}</span><ChevronDown size={15} aria-hidden/>
          </summary>
          <div className="gk-top-dropdown">{group.items.map(item)}</div>
        </details>)}
      </nav>
    </header>
    <div className="gk-content" id="workspace-content" tabIndex={-1}>{children}</div>
    <dialog ref={drawer} className="gk-drawer" aria-label={labels.menu} onClick={event=>{if(event.target===event.currentTarget)drawer.current?.close();}}>
      <div className="gk-drawer-inner">
        <div className="gk-drawer-head"><BrandLogo className="h-20 w-24"/><button type="button" className="gk-icon-button" aria-label={labels.close} onClick={()=>drawer.current?.close()}><X size={20}/></button></div>
        <nav className="gk-mobile-groups" aria-label={labels.menu}>{visible.map(group=>
          <details key={group.id} open={group.items.some(entry=>entry.href===current?.href)||group.items.length===1}>
            <summary>{group.label}</summary>{group.items.map(item)}
          </details>)}</nav>
      </div>
    </dialog>
  </div>;
}
