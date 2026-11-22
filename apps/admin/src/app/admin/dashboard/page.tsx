"use client";


import { AdminHelp } from "@/components/help-icon";
import { useEffect, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api-client";
import { useAdminContext } from "@/context/admin-context";
import {
  Building2,
  Users,
  ShieldCheck,
  Plus,
  ArrowRight,
  Activity,
  UserCheck,
  Briefcase,
  AlertOctagon,
  RefreshCw,
} from "lucide-react";

interface AdminStats {
  totalBusinesses?: number;
  activeBusinesses?: number;
  deactivatedBusinesses?: number;
  totalUsers?: number;
  totalOwners?: number;
  totalPartners?: number;
  metrics?: {
    totalBusinesses: number;
    activeBusinesses: number;
    deactivatedBusinesses: number;
    totalUsers: number;
    totalOwners: number;
    totalPartners: number;
  };
  recentActivities: Array<{
    id: string;
    action: string;
    module: string;
    description: string;
    actorName: string;
    actorRole: string;
    businessName: string;
    businessCode: string;
    createdAt: string;
    timestampIST: string;
  }>;
}

export default function AdminDashboardPage() {
  const context = useAdminContext();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const adminName = context?.user?.name || "Platform Admin";

  const fetchStats = async () => {
    try {
      setIsLoading(true);
      const res = await apiRequest<AdminStats>("/admin/stats");
      if (res.success && res.data) {
        setStats(res.data);
      }
    } catch (err) {
      console.warn("Could not load platform stats:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const metrics = {
    totalBusinesses: stats?.metrics?.totalBusinesses ?? stats?.totalBusinesses ?? 0,
    activeBusinesses: stats?.metrics?.activeBusinesses ?? stats?.activeBusinesses ?? 0,
    deactivatedBusinesses: stats?.metrics?.deactivatedBusinesses ?? stats?.deactivatedBusinesses ?? 0,
    totalUsers: stats?.metrics?.totalUsers ?? stats?.totalUsers ?? 0,
    totalOwners: stats?.metrics?.totalOwners ?? stats?.totalOwners ?? 0,
    totalPartners: stats?.metrics?.totalPartners ?? stats?.totalPartners ?? 0,
  };

  const activities = stats?.recentActivities || [];

  return (
    <div className="max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* 1. Executive Welcome Banner */}
      <div className="bg-white border border-[#E0EBF7] rounded-2xl p-6 sm:p-8 shadow-[0_2px_12px_rgba(18,61,99,0.04)] flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold text-[#123D63] tracking-tight">
              Platform Administration
             <AdminHelp topic="dashboard"/></h1>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D9EEFF] text-[#2675C5] text-xs font-semibold border border-[#2675C5]/20">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Isolated Multi-Tenant
            </span>
          </div>
          <p className="text-sm text-[#5A738E]">
            Welcome, <span className="font-semibold text-[#123D63]">{adminName}</span> • Real-time overview of business tenants, owners, and platform activity
          </p>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <button
            type="button"
            onClick={fetchStats}
            disabled={isLoading}
            title="Refresh Metrics"
            className="p-2.5 rounded-xl border border-[#E0EBF7] bg-white hover:bg-[#F5F9FD] text-[#5A738E] transition-colors"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>

          <Link
            href="/admin/businesses/new"
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white font-semibold text-xs transition-colors shadow-md shadow-[#2675C5]/20"
          >
            <Plus className="h-4 w-4" />
            <span>Register Business</span>
          </Link>

          <Link
            href="/admin/users?action=new"
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#2675C5] bg-[#EDF6FD] hover:bg-[#D9EEFF] text-[#2675C5] font-semibold text-xs transition-colors"
          >
            <Plus className="h-4 w-4" />
            <span>Create User</span>
          </Link>
        </div>
      </div>

      {/* 2. Platform 6 KPI Cards */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="h-2 w-2 rounded-full bg-[#2675C5]" />
            <h2 className="text-xs font-bold text-[#123D63] uppercase tracking-wider">
              Platform Key Performance Indicators
            </h2>
          </div>
          <span className="text-xs text-[#5A738E]">
            Real-time multi-tenant counts
          </span>
        </div>

        <div data-arrow-actions className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          {/* 1. Total Businesses */}
          <Link
            href="/admin/businesses"
            className="bg-white p-5 rounded-2xl border border-[#E0EBF7] shadow-[0_2px_12px_rgba(18,61,99,0.04)] hover:border-[#2675C5] hover:shadow-md transition-all group"
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-[#5A738E] uppercase tracking-wider">
              <span>Total Businesses</span>
              <div className="h-7 w-7 rounded-lg bg-[#D9EEFF] text-[#2675C5] flex items-center justify-center group-hover:scale-110 transition-transform">
                <Building2 className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-[#123D63] font-mono">
              {metrics.totalBusinesses}
            </div>
            <p className="mt-1 text-[11px] text-[#5A738E]">
              Registered tenants
            </p>
          </Link>

          {/* 2. Active Businesses */}
          <Link
            href="/admin/businesses?status=ACTIVE"
            className="bg-white p-5 rounded-2xl border border-[#E0EBF7] shadow-[0_2px_12px_rgba(18,61,99,0.04)] hover:border-emerald-500 hover:shadow-md transition-all group"
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-[#5A738E] uppercase tracking-wider">
              <span>Active</span>
              <div className="h-7 w-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                <ShieldCheck className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-emerald-600 font-mono">
              {metrics.activeBusinesses}
            </div>
            <p className="mt-1 text-[11px] text-emerald-700">
              Operating normally
            </p>
          </Link>

          {/* 3. Deactivated Businesses */}
          <Link
            href="/admin/businesses?status=INACTIVE"
            className="bg-white p-5 rounded-2xl border border-[#E0EBF7] shadow-[0_2px_12px_rgba(18,61,99,0.04)] hover:border-red-500 hover:shadow-md transition-all group"
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-[#5A738E] uppercase tracking-wider">
              <span>Deactivated</span>
              <div className="h-7 w-7 rounded-lg bg-red-50 text-red-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                <AlertOctagon className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-red-600 font-mono">
              {metrics.deactivatedBusinesses}
            </div>
            <p className="mt-1 text-[11px] text-red-700">
              Access suspended
            </p>
          </Link>

          {/* 4. Total Users */}
          <Link
            href="/admin/users"
            className="bg-white p-5 rounded-2xl border border-[#E0EBF7] shadow-[0_2px_12px_rgba(18,61,99,0.04)] hover:border-blue-500 hover:shadow-md transition-all group"
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-[#5A738E] uppercase tracking-wider">
              <span>Total Users</span>
              <div className="h-7 w-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                <Users className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-[#123D63] font-mono">
              {metrics.totalUsers}
            </div>
            <p className="mt-1 text-[11px] text-[#5A738E]">
              Across all tenants
            </p>
          </Link>

          {/* 5. Total Owners */}
          <Link
            href="/admin/users?role=OWNER"
            className="bg-white p-5 rounded-2xl border border-[#E0EBF7] shadow-[0_2px_12px_rgba(18,61,99,0.04)] hover:border-amber-500 hover:shadow-md transition-all group"
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-[#5A738E] uppercase tracking-wider">
              <span>Total Owners</span>
              <div className="h-7 w-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                <UserCheck className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-[#123D63] font-mono">
              {metrics.totalOwners}
            </div>
            <p className="mt-1 text-[11px] text-[#5A738E]">
              Business owners
            </p>
          </Link>

          {/* 6. Total Accounting Partners */}
          <Link
            href="/admin/users?role=ACCOUNTING_PARTNER"
            className="bg-white p-5 rounded-2xl border border-[#E0EBF7] shadow-[0_2px_12px_rgba(18,61,99,0.04)] hover:border-purple-500 hover:shadow-md transition-all group"
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-[#5A738E] uppercase tracking-wider">
              <span>Partners</span>
              <div className="h-7 w-7 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                <Briefcase className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-[#123D63] font-mono">
              {metrics.totalPartners}
            </div>
            <p className="mt-1 text-[11px] text-[#5A738E]">
              Accounting partners
            </p>
          </Link>
        </div>
      </div>

      {/* 3. Recent Administrative Activity Table */}
      <div className="bg-white rounded-2xl border border-[#E0EBF7] shadow-[0_2px_12px_rgba(18,61,99,0.04)] p-6 space-y-4">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#2675C5]" />
            <div>
              <h3 className="font-bold text-[#123D63] text-sm">Recent Administrative Activity</h3>
              <p className="text-xs text-[#5A738E]">
                Audit log trail of business provisioning, deactivation, and user management events
              </p>
            </div>
          </div>

          <Link
            href="/admin/businesses"
            className="text-xs font-semibold text-[#2675C5] hover:underline flex items-center gap-1"
          >
            <span>Manage Businesses</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {activities.length === 0 ? (
          <div className="text-center py-10 text-xs text-[#5A738E]">
            No administrative activities recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F9FD] border-b border-[#E0EBF7] text-[#5A738E] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-4">Timestamp (IST)</th>
                  <th className="py-3 px-4">Action <AdminHelp topic="audit"/></th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Actor <AdminHelp topic="audit"/></th>
                  <th className="py-3 px-4">Target Business</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activities.map((act) => (
                  <tr key={act.id} className="hover:bg-[#F5F9FD]/60 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-[#5A738E] whitespace-nowrap">
                      {act.timestampIST}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#D9EEFF] text-[#2675C5] border border-[#2675C5]/20 font-mono">
                        {act.action}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-[#123D63] max-w-md truncate">
                      {act.description}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-[#123D63]">{act.actorName}</span>
                      <span className="text-[10px] block text-[#5A738E]">{act.actorRole}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-[#123D63] block">{act.businessName}</span>
                      <span className="font-mono text-[10px] text-[#5A738E]">{act.businessCode}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
