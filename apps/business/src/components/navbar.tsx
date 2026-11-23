"use client";
import { ArrowNavigationHelp } from "@/shared/arrow-navigation-help";
import { GlobalSearch } from "@/components/search-suggestions";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Search,
  Bell,
  ChevronDown,
  Menu,
  X,
  Activity,
  Shield,
  FileSpreadsheet,
  Receipt,
  Workflow,
  Boxes,
  PackagePlus,
  Users,
} from "lucide-react";
import { usePartnerContext } from "@/context/partner-context";
import { copy } from "@/lib/i18n";
import { LanguageSelector, useLanguage } from "@/components/language-selector";
import { LogoutButton } from "@/components/logout-button";

interface NavbarProps {
  user?: {
    id: string;
    name: string;
    email?: string | null;
    role: string;
  } | null;
  business?: {
    id: string;
    name: string;
    code: string;
  } | null;
}

export function BusinessNavbar({ user, business }: NavbarProps) {
  const pathname = usePathname();
  const { t, language } = useLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const profileRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileDropdownOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Keyboard shortcut Ctrl+K / Cmd+K for search
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        setProfileDropdownOpen(false);
        setNotificationsOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const partner = usePartnerContext();
  const isOwner = user?.role === "OWNER";
  const roleName = user ? t(isOwner ? "owner" : "partner") : "";
  const dashboardHref = isOwner ? "/owner/dashboard" : "/partner/dashboard";
  const entryHref = isOwner ? "/owner/purchases/entries/new" : "/partner/purchases/entries/new";
  const salesHref = isOwner ? "/owner/sales/entries/new" : "/partner/sales/entries/new";
  const base = isOwner ? "/owner" : "/partner";
  const invoiceTabs = [
    { href: salesHref, match: "/sales/entries", label: "sale", help: "salesTabHelp", Icon: Receipt },
    { href: entryHref, match: "/purchases/entries", label: "purchaseProduct", help: "purchaseTabHelp", Icon: FileSpreadsheet },
    { href: base + "/goods", match: "/goods", label: "addGoods", help: "masterGoodsHelp", Icon: PackagePlus, permission: "inventory:view" },
    { href: base + "/contacts", match: "/contacts", label: "contactsMaster", help: "masterContactHelp", Icon: Users, permission: "contacts:view" },
    { href: base + "/inventory", match: "/inventory", label: "inventoryDashboard", help: "remainingStock", Icon: Boxes, permission: "inventory:view" },
    { href: base + "/edit-entries", match: "/edit-entries", label: "editEntries", help: "editEntriesHelp", Icon: FileSpreadsheet },
    { href: base + "/party-ledger", match: "/party-ledger", label: "partyLedger", help: "partyLedgerHelp", Icon: FileSpreadsheet, permission: "contacts:view" },
    { href: base + "/balance-items", match: "/balance-items", label: "balanceItems", help: "wasteHelp", Icon: Boxes, permission: "inventory:view" },
    { href: base + "/goods-ledger", match: "/goods-ledger", label: "goodsLedger", help: "goodsLedgerHelp", Icon: FileSpreadsheet, permission: "inventory:view" },
    { href: base + "/carates", match: "/carates", label: "carateManagement", help: "carateManagementHelp", Icon: Boxes, permission: "sales:view" },
    { href: base + "/aavak", match: "/aavak", label: "finIn", help: "finReceived", Icon: Receipt, permission: "accounting:view" },
    { href: base + "/javak", match: "/javak", label: "finOut", help: "finPaid", Icon: Receipt, permission: "accounting:view" },
    { href: base + "/aavak-report", match: "/aavak-report", label: "finInReport", help: "finReceived", Icon: FileSpreadsheet, permission: "accounting:view" },
    { href: base + "/javak-report", match: "/javak-report", label: "finOutReport", help: "finPaid", Icon: FileSpreadsheet, permission: "accounting:view" },
    { href: base + "/reports", match: "/reports", label: "finReports", help: "finSummary", Icon: FileSpreadsheet, permission: "accounting:view" },
    { href: base + "/goods-flow", match: "/goods-flow", label: "goodsFlow", help: "flowHelp", Icon: Workflow, permission: "inventory:view" },
  ] as const;
  const ownerTabs = [
    {href:base+"/partners",match:"/partners",label:"teamPartners",help:"teamPartners",Icon:Users},
    {href:base+"/activities",match:"/activities",label:"teamActivity",help:"teamActivity",Icon:FileSpreadsheet},
    {href:base+"/setup",match:"/setup",label:"businessSetup",help:"businessSetup",Icon:Boxes},
    {href:base+"/backup",match:"/backup",label:"businessBackup",help:"businessBackup",Icon:FileSpreadsheet},
    {href:base+"/permissions",match:"/permissions",label:"teamTabs",help:"teamTabs",Icon:Users},
  ] as const;
  const profileTab = {href:base+"/profile",match:"/profile",label:"teamProfile",help:"teamProfile",Icon:Users} as const;
  const dashboardTab = {href:dashboardHref,match:"/dashboard",label:"teamDashboard",help:"teamDashboard",Icon:Boxes} as const;
  const visibleTabs = [...(isOwner||partner.tabs?.includes("dashboard")?[dashboardTab]:[]),...invoiceTabs.filter(tab=>isOwner||partner.tabs?.includes(tab.match.split("/")[1])),
    ...(isOwner?ownerTabs:[]), profileTab];

  return (
    <>
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 w-full bg-white border-b border-[#E0EBF7] shadow-[0_2px_12px_rgba(18,61,99,0.04)]">
        <div className="max-w-[1536px] mx-auto px-2 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-1 sm:gap-4 xl:grid xl:h-auto xl:grid-cols-[minmax(0,1fr)_auto] xl:grid-rows-[4rem_auto] xl:gap-y-0">
          
          {/* LEFT: Goods Keeping logo & business name */}
          <div className="flex min-w-0 items-center gap-1 sm:gap-3 shrink-0 xl:col-start-1 xl:row-start-1">
            {/* Mobile Hamburger Button */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="xl:hidden p-1.5 sm:p-2 rounded-lg text-[#123D63] hover:bg-[#D9EEFF]/60 transition-colors"
              aria-label={t("toggleNav")} aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <Link href={dashboardHref} className="flex items-center gap-3 group">
              <div className="flex size-9 items-center justify-center rounded-xl sm:size-10 bg-[#123D63] text-white font-bold text-lg shadow-md shadow-[#2675C5]/20 group-hover:scale-105 transition-transform">
                GK
              </div>
              <div className="hidden sm:block">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[#123D63] text-base tracking-tight group-hover:text-[#2675C5] transition-colors">
                    Goods Keeping
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-[#5A738E]">
                  <span className="font-semibold text-[#123D63] truncate max-w-[180px]">
                    {business?.name || t("business")}
                  </span>
                  {business?.code && (
                    <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 border border-slate-200">
                      {business.code}
                    </span>
                  )}
                </div>
              </div>
            </Link>
          </div>

          <nav aria-label={t("entries")} className="hidden min-w-0 flex-wrap items-center justify-center gap-1 pb-1 xl:col-span-2 xl:row-start-2 xl:flex">
            {visibleTabs.map(({ href, match, label, help, Icon }, index) => {
              const active = pathname === base + match || pathname.startsWith(base + match + "/");
              return (
                <div key={href} className="group relative">
                  <Link href={href} aria-current={active ? "page" : undefined} aria-describedby={help} className={"nav-tab inline-flex items-center gap-2 rounded-md px-2 py-2 text-xs font-semibold text-[#123D63] hover:bg-[#EAF4FC] " + (active ? "active bg-[#EAF4FC]" : "")}>
                    <Icon aria-hidden className="size-4" />{t(label)}
                  </Link>
                  <div id={help} role="tooltip" className={"pointer-events-none absolute top-full z-50 invisible w-max max-w-60 pt-1 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 " + (index < 2 ? "left-0" : index >= visibleTabs.length - 2 ? "right-0" : "left-1/2 -translate-x-1/2")}>
                    <div className="rounded-md border border-[#E2EAF2] bg-white px-3 py-2 text-xs leading-relaxed text-[#123D63] shadow-md">
                      <p>{t(help)}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </nav>

          {/* RIGHT: Search, Notifications, Profile & Logout controls */}
          <div className="flex items-center gap-0.5 shrink-0 sm:gap-2 xl:col-start-2 xl:row-start-1 xl:justify-self-end">
            <GlobalSearch base={base} pages={visibleTabs.map(tab=>({href:tab.href,label:t(tab.label)}))} canViewGoodsLedger={visibleTabs.some(tab => tab.label === "goodsLedger")} canViewHistory={visibleTabs.some(tab => tab.label === "editEntries")} />
            <LanguageSelector />
            <ArrowNavigationHelp language={language}/>
            {/* Quick Search Button */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label={t("search")}
              className="flex items-center gap-2 px-2 py-1.5 rounded-lg border border-[#E0EBF7] md:px-3 bg-[#F5F9FD] hover:bg-[#D9EEFF]/40 text-[#5A738E] hover:text-[#123D63] text-xs transition-colors shadow-2xs"
            >
              <Search className="h-3.5 w-3.5 text-[#2675C5]" />
              <span className="hidden md:inline font-medium">{t("search")}</span>
              <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-slate-500 bg-white border border-slate-200 rounded">
                ⇧⌘K
              </kbd>
            </button>

            {/* Notifications Bell */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotificationsOpen((prev) => !prev)}
                className="relative p-2 rounded-lg text-[#123D63] hover:bg-[#D9EEFF]/60 hover:text-[#2675C5] transition-colors"
                aria-label={t("notifications")} aria-expanded={notificationsOpen}
              >
                <Bell className="h-4 w-4" />
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#2675C5] ring-2 ring-white animate-pulse" />
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-2rem))] bg-white rounded-2xl border border-[#D4E2F0] shadow-2xl p-4 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100 mb-3">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#123D63]">
                      {t("notifications")}
                    </span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#F5F9FD] border border-slate-100 flex items-start gap-2.5">
                      <div className="h-2 w-2 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                      <div>
                        <span className="font-semibold text-[#123D63] block">{t("session")}</span>
                        <span className="text-[11px] text-[#64748B]">{roleName}</span>
                      </div>
                    </div>
                  </div>
                  <div className="pt-3 mt-3 border-t border-slate-100 text-center">
                    <Link
                      href={isOwner ? "/owner/activities" : "/partner/profile"}
                      onClick={() => setNotificationsOpen(false)}
                      className="text-xs font-semibold text-[#2675C5] hover:underline"
                    >
                      {t(isOwner?"teamActivity":"teamProfile")} →
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <div className="h-5 w-px bg-slate-200 hidden sm:block" />

            {/* Profile Avatar & Dropdown */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileDropdownOpen((prev) => !prev)}
                aria-label={user?.name || t("user")}
                aria-expanded={profileDropdownOpen}
                className="flex items-center gap-2 p-1 pl-2 rounded-xl border border-[#E0EBF7] bg-white hover:bg-[#F5F9FD] transition-colors shadow-2xs"
              >
                <div className="h-7 w-7 rounded-lg bg-[#123D63] text-white flex items-center justify-center font-bold text-xs shadow-xs">
                  {user?.name ? user.name.charAt(0).toUpperCase() : "U"}
                </div>
                <div className="text-left hidden xl:block">
                  <span className="block text-xs font-semibold text-[#123D63] leading-none">
                    {user?.name || t("user")}
                  </span>
                  <span className="text-[10px] uppercase font-bold text-[#2675C5] tracking-wider">
                    {roleName}
                  </span>
                </div>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#64748B] transition-transform duration-200 max-[360px]:hidden ${
                    profileDropdownOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {profileDropdownOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl border border-[#D4E2F0] shadow-2xl p-4 z-50 animate-in fade-in slide-in-from-top-2 duration-150 space-y-3">
                  <div className="pb-3 border-b border-slate-100">
                    <span className="block text-xs font-bold text-[#123D63]">{user?.name}</span>
                    <span className="block text-[11px] text-[#64748B] truncate">{user?.email || user?.id}</span>
                    <div className="flex items-center gap-1.5 mt-2">
                      <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-[#D9EEFF] text-[#2675C5]">
                        {roleName}
                      </span>
                      {business?.code && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          {business.code}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1 text-xs">
                    {isOwner && (
                      <Link
                        href="/owner/permissions"
                        onClick={() => setProfileDropdownOpen(false)}
                        className="flex items-center gap-2 p-2 rounded-xl text-[#123D63] hover:bg-[#F5F9FD] hover:text-[#2675C5] transition-colors"
                      >
                        <Shield className="h-4 w-4 text-[#2675C5]" />
                        <span>{t("permissions")}</span>
                      </Link>
                    )}
                    <Link
                      href={isOwner ? "/owner/activities" : "/partner/profile"}
                      onClick={() => setProfileDropdownOpen(false)}
                      className="flex items-center gap-2 p-2 rounded-xl text-[#123D63] hover:bg-[#F5F9FD] hover:text-[#2675C5] transition-colors"
                    >
                      <Activity className="h-4 w-4 text-emerald-600" />
                      <span>{t(isOwner?"teamActivity":"teamProfile")}</span>
                    </Link>
                  </div>

                  <div className="pt-2 border-t border-slate-100">
                    <LogoutButton
                      showText={true}
                      className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-xs font-semibold transition-colors"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Responsive Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="xl:hidden border-t border-[#E0EBF7] bg-white px-4 py-4 space-y-3 max-h-[calc(100vh-4rem)] overflow-y-auto animate-in fade-in slide-in-from-top-2 duration-150 shadow-xl">
            <div className="pb-3 border-b border-slate-100 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-[#123D63] block">{business?.name || t("business")}</span>
                {business?.code && <span className="text-[11px] text-[#64748B]">{t("code")} · {business.code}</span>}
              </div>
              <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-[#D9EEFF] text-[#2675C5]">
                {roleName}
              </span>
            </div>

            <nav aria-label={t("entries")} className="space-y-1">
              {visibleTabs.map(({ href, match, label, Icon }) => {
                const active = pathname === base + match || pathname.startsWith(base + match + "/");
                return (
                  <Link key={href} href={href} onClick={() => setMobileMenuOpen(false)} aria-current={active ? "page" : undefined} className={"flex items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold " + (active ? "bg-[#EAF4FC] text-[#1E60A3]" : "text-[#123D63] hover:bg-[#F5F9FD]")}>
                    <Icon aria-hidden className="size-4" />{t(label)}
                  </Link>
                );
              })}
            </nav>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-[#64748B]">{user?.name}</span>
              <LogoutButton
                showText={true}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-semibold"
              />
            </div>
          </div>
        )}
      </header>

      {/* Global Quick Search Modal (Ctrl + K) */}
      {searchOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-start justify-center pt-20 p-4 animate-in fade-in duration-100">
          <div className="bg-white w-full max-w-xl rounded-2xl border border-[#D4E2F0] shadow-2xl p-4 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 text-[#123D63] font-bold text-sm">
                <Search className="h-4 w-4 text-[#2675C5]" />
                <span>{t("search")}</span>
              </div>
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-[#64748B]" />
              <input
                type="text"
                autoFocus
                aria-label={t("search")} placeholder={t("search")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-xs text-[#123D63] placeholder-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
              />
            </div>
            <div className="space-y-1 max-h-60 overflow-y-auto">
              {visibleTabs.filter(({ label }) => !searchQuery.trim() || copy[label].some((name) => name.toLocaleLowerCase().includes(searchQuery.trim().toLocaleLowerCase()))).map(({ href, label, Icon }) => (
                <Link key={href} href={href} onClick={() => setSearchOpen(false)} className="flex items-center gap-2 rounded-md p-2.5 text-sm font-semibold text-[#123D63] hover:bg-[#F5F9FD]">
                  <Icon aria-hidden className="size-4 text-[#2675C5]" />{t(label)}
                </Link>
              ))}
          </div>
          </div>
        </div>
      )}
    </>
  );
}


