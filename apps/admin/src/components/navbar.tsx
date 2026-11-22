"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Building2,
  Users,
  UserCheck,
  Menu,
  X,
} from "lucide-react";
import { AdminArrowNavigationHelp } from "@/components/help-icon";
import { AdminGlobalSearch } from "@/components/search-suggestions";
import { LogoutButton } from "@/components/logout-button";

interface AdminNavbarProps {
  user?: {
    name: string;
    role: string;
    email?: string | null;
  } | null;
}

export function AdminNavbar({ user }: AdminNavbarProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navLinks = [
    {
      name: "Dashboard",
      href: "/admin/dashboard",
      icon: LayoutDashboard,
      isActive: pathname === "/admin/dashboard",
    },
    {
      name: "Businesses",
      href: "/admin/businesses",
      icon: Building2,
      isActive: pathname.startsWith("/admin/businesses"),
    },
    {
      name: "Users",
      href: "/admin/users",
      icon: Users,
      isActive: pathname.startsWith("/admin/users"),
    },
    {
      name: "Profile",
      href: "/admin/profile",
      icon: UserCheck,
      isActive: pathname.startsWith("/admin/profile"),
    },
  ];

  return (
    <header className="sticky top-0 z-40 w-full bg-white border-b border-[#E0EBF7] shadow-[0_2px_12px_rgba(18,61,99,0.04)]">
      <div className="max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* LEFT: Logo & Platform Admin Context */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="lg:hidden p-2 rounded-lg text-[#123D63] hover:bg-[#D9EEFF]/60 transition-colors"
            aria-label="Toggle Navigation"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <Link href="/admin/dashboard" className="flex items-center gap-3 group">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#2675C5] to-[#123D63] text-white font-bold text-lg shadow-md shadow-[#2675C5]/20 group-hover:scale-105 transition-transform">
              GK
            </div>
            <div className="hidden sm:block">
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#123D63] text-base tracking-tight group-hover:text-[#2675C5] transition-colors">
                  Goods Keeping
                </span>
                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-[#D9EEFF] text-[#2675C5] border border-[#2675C5]/20">
                  Admin
                </span>
              </div>
              <span className="text-xs text-[#5A738E] block">
                Multi-Tenant Administration
              </span>
            </div>
          </Link>
        </div>

        {/* CENTER: Dedicated 4 Core Modules */}
        <nav className="hidden lg:flex items-center justify-center gap-1.5 flex-1 max-w-xl">
          {navLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-4 py-2 text-xs font-semibold rounded-xl transition-all flex items-center gap-2 ${
                  item.isActive
                    ? "text-[#2675C5] bg-[#EDF6FD] shadow-2xs font-bold border border-[#D9EEFF]"
                    : "text-[#123D63] hover:text-[#2675C5] hover:bg-[#F5F9FD]"
                }`}
              >
                <Icon className={`h-4 w-4 ${item.isActive ? "text-[#2675C5]" : "text-[#5A738E]"}`} />
                <span>{item.name}</span>
              </Link>
            );
          })}
        </nav>

        {/* RIGHT: Admin Badge & Logout */}
        <div className="flex items-center gap-3 shrink-0">
          <AdminGlobalSearch />
          <AdminArrowNavigationHelp/>
          <Link
            href="/admin/profile"
            className="hidden sm:flex items-center gap-2.5 px-3 py-1.5 rounded-xl border border-[#E0EBF7] bg-[#F5F9FD] hover:bg-[#D9EEFF]/40 transition-colors"
          >
            <div className="h-7 w-7 rounded-lg bg-gradient-to-tr from-[#2675C5] to-[#123D63] text-white flex items-center justify-center font-bold text-xs shadow-2xs">
              {user?.name ? user.name.charAt(0).toUpperCase() : "A"}
            </div>
            <div className="text-left">
              <span className="block text-xs font-semibold text-[#123D63] leading-none">
                {user?.name || "Platform Admin"}
              </span>
              <span className="text-[10px] uppercase font-bold text-[#2675C5] tracking-wider">
                Platform Admin
              </span>
            </div>
          </Link>

          <LogoutButton
            showText={true}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 text-xs font-semibold transition-colors shadow-2xs"
          />
        </div>
      </div>

      {/* MOBILE EXPANDABLE MENU: Exactly 5 items */}
      {mobileMenuOpen && (
        <div data-arrow-actions className="lg:hidden border-t border-[#E0EBF7] bg-white px-4 py-4 space-y-2 animate-in fade-in duration-150 shadow-xl">
          {navLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 p-2.5 rounded-xl text-xs font-semibold transition-colors ${
                  item.isActive
                    ? "bg-[#EDF6FD] text-[#2675C5] font-bold"
                    : "text-[#123D63] hover:bg-[#F5F9FD]"
                }`}
              >
                <Icon className="h-4 w-4 text-[#2675C5]" />
                <span>{item.name}</span>
              </Link>
            );
          })}

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs text-[#5A738E] font-medium truncate max-w-[180px]">
              {user?.name || "Platform Admin"}
            </span>
            <LogoutButton
              showText={true}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-semibold"
            />
          </div>
        </div>
      )}
    </header>
  );
}
