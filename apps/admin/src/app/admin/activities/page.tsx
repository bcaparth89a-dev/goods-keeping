"use client";

import { AdminHelp } from "@/components/help-icon";
import { AdminSuggestionInput } from "@/components/search-suggestions";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api-client";
import {
  ArrowLeft,
  Search,
  X,
  RefreshCw,
  Activity,
  ChevronLeft,
  ChevronRight,
  Info,
} from "lucide-react";

interface ActivityItem {
  id: string;
  businessId: string | null;
  businessName: string;
  businessCode: string;
  userId: string | null;
  actorName: string;
  actorEmail: string | null;
  actorLoginId: string | null;
  actorRole: string;
  action: string;
  module: string;
  description: string;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
  timestampIST: string;
  dateIST: string;
  timeIST: string;
  yearIST: number;
}

interface BusinessOption {
  id: string;
  name: string;
  code: string;
}

interface ActivitiesResponse {
  items: ActivityItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  businesses: BusinessOption[];
}

export default function AdminActivitiesPage() {
  const [loadError,setLoadError]=useState(false);
  const [targetUser,setTargetUser]=useState("");
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [businesses, setBusinesses] = useState<BusinessOption[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [selectedBusiness, setSelectedBusiness] = useState("all");
  const [selectedModule, setSelectedModule] = useState("all");
  const [selectedAction, setSelectedAction] = useState("all");
  const [search, setSearch] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Inspect Modal
  const [inspectItem, setInspectItem] = useState<ActivityItem | null>(null);

  // Check URL query param on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      const urlParams = new URLSearchParams(window.location.search);
      const bId = urlParams.get("businessId");
      const userId=urlParams.get("targetUserId");
      if(userId)setTargetUser(userId);
      if (bId) {
        setSelectedBusiness(bId);
      }
    }
  }, []);

  const fetchActivities = useCallback(async (targetPage = 1) => {
    try {
      setIsLoading(true);setLoadError(false);
      const params = new URLSearchParams({
        page: targetPage.toString(),
        limit: "25",
      });

      if(targetUser)params.append("targetUserId",targetUser);
      if (selectedBusiness !== "all") params.append("businessId", selectedBusiness);
      if (selectedModule !== "all") params.append("module", selectedModule);
      if (selectedAction !== "all") params.append("action", selectedAction);
      if (search.trim()) params.append("search", search.trim());
      if (startDate) params.append("startDate", startDate);
      if (endDate) params.append("endDate", endDate);

      const res = await apiRequest<ActivitiesResponse>(`/admin/activities?${params.toString()}`);

      if (res.success && res.data) {
        setActivities(res.data.items);
        setPagination(res.data.pagination);
        if (res.data.businesses && res.data.businesses.length > 0) {
          setBusinesses(res.data.businesses);
        }
      }
    } catch {
      setActivities([]);setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, [selectedBusiness, selectedModule, selectedAction, search, startDate, endDate,targetUser]);

  useEffect(() => {
    fetchActivities(1);
  }, [fetchActivities]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchActivities(1);
  };

  const handleClearFilters = () => {
    setTargetUser("");
    setSelectedBusiness("all");
    setSelectedModule("all");
    setSelectedAction("all");
    setSearch("");
    setStartDate("");
    setEndDate("");
  };

  return (
    <div className="max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {loadError&&<p role="alert" className="admin-panel admin-pad text-sm text-red-700">Could not load activity logs. <button className="underline" onClick={()=>void fetchActivities(1)}>Try again</button></p>}
      {targetUser&&<p className="admin-panel admin-pad text-sm">Showing activity for the selected account. <button className="underline" onClick={()=>setTargetUser("")}>Clear account filter</button></p>}
      {/* 1. Header Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[#E0EBF7]">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/dashboard"
            className="p-2 rounded-xl text-[#5A738E] hover:text-[#123D63] hover:bg-[#D9EEFF]/60 transition-colors"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#123D63] flex items-center gap-2">
              <Activity className="h-5 w-5 text-[#2675C5]" />
              Platform Cross-Tenant Activity Logs
             <AdminHelp topic="audit"/></h1>
            <p className="text-xs text-[#5A738E]">
              Audited system activity, business provisioning, user logins, and administrative actions (IST)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchActivities(pagination.page)}
            disabled={isLoading}
            className="p-2.5 rounded-xl border border-[#E0EBF7] bg-white hover:bg-[#F5F9FD] text-[#5A738E] transition-colors"
            title="Refresh logs"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* 2. Filter Toolbar */}
      <div className="bg-white p-5 rounded-2xl border border-[#E0EBF7] shadow-[0_2px_12px_rgba(18,61,99,0.04)] space-y-3">
        <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <div className="flex items-center gap-1"><label className="block font-semibold text-[#5A738E] mb-1">Filter by Business</label><AdminHelp topic="auditFilter"/></div>
            <select
              value={selectedBusiness}
              onChange={(e) => setSelectedBusiness(e.target.value)}
              aria-label="Filter by business"
              className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
            >
              <option value="all">All Businesses</option>
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#5A738E] mb-1">Module</label>
            <select
              value={selectedModule}
              onChange={(e) => setSelectedModule(e.target.value)}
              aria-label="Filter by module"
              className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
            >
              <option value="all">All Modules</option>
              <option value="auth">auth</option>
              <option value="business">business</option>
              <option value="user">user</option>
              <option value="permissions">permissions</option>
              <option value="accounting">accounting</option>
            </select>
          </div>

          <div>
            <div className="flex items-center gap-1"><label className="block font-semibold text-[#5A738E] mb-1">Search Keywords</label><AdminHelp topic="auditFilter"/></div>
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <AdminSuggestionInput scope="activities"
                type="text"
                placeholder="Actor, action, description..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
              />
            </div>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="flex-1 py-2 px-4 bg-[#2675C5] hover:bg-[#1E60A3] text-white font-semibold rounded-xl transition-colors shadow-2xs"
            >
              Apply Filter
            </button>
            <button
              type="button"
              onClick={handleClearFilters}
              className="py-2 px-3 border border-[#E0EBF7] text-slate-600 hover:bg-slate-50 font-semibold rounded-xl"
            >
              Reset
            </button>
          </div>
        </form>
      </div>

      {/* 3. Activity Logs Table */}
      <div className="bg-white rounded-2xl border border-[#E0EBF7] shadow-[0_2px_12px_rgba(18,61,99,0.04)] overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-[#5A738E] text-xs">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#2675C5] mx-auto mb-2" />
            Loading cross-tenant activities...
          </div>
        ) : activities.length === 0 ? (
          <div className="p-12 text-center text-[#5A738E] text-xs">
            No audit activities match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F9FD] border-b border-[#E0EBF7] text-[#5A738E] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-4">Timestamp (IST)</th>
                  <th className="py-3 px-4">Business</th>
                  <th className="py-3 px-4">Actor <AdminHelp topic="audit"/></th>
                  <th className="py-3 px-4">Module</th>
                  <th className="py-3 px-4">Action <AdminHelp topic="audit"/></th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activities.map((a) => (
                  <tr key={a.id} className="hover:bg-[#F5F9FD]/60 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-[#5A738E] whitespace-nowrap">
                      {a.timestampIST || new Date(a.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                    </td>

                    <td className="py-3.5 px-4">
                      {a.businessName !== "Platform" ? (
                        <div>
                          <span className="font-semibold text-[#123D63] block">{a.businessName}</span>
                          <span className="font-mono text-[10px] text-[#2675C5]">{a.businessCode}</span>
                        </div>
                      ) : (
                        <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                          Platform
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-[#123D63] block">{a.actorName}</span>
                      <span className="text-[10px] uppercase font-bold text-[#2675C5]">{a.actorRole}</span>
                    </td>

                    <td className="py-3.5 px-4">
                      <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#D9EEFF] text-[#2675C5] border border-[#2675C5]/20">
                        {a.module}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 font-semibold text-[#123D63]">{a.action}</td>
                    <td className="py-3.5 px-4 text-[#5A738E] max-w-sm truncate">{a.description}</td>

                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setInspectItem(a)}
                        className="px-2.5 py-1 rounded-lg border border-[#E0EBF7] bg-white hover:bg-[#D9EEFF]/40 text-[#2675C5] font-semibold text-[11px]"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        <div className="p-4 bg-[#F5F9FD] border-t border-[#E0EBF7] flex items-center justify-between text-xs text-[#5A738E]">
          <span>
            Total: {pagination.total} activities recorded
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => fetchActivities(pagination.page - 1)}
              className="p-1.5 rounded-lg border border-[#E0EBF7] bg-white hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span>
              Page {pagination.page} of {pagination.totalPages || 1}
            </span>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => fetchActivities(pagination.page + 1)}
              className="p-1.5 rounded-lg border border-[#E0EBF7] bg-white hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 4. Inspect Modal */}
      {inspectItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl border border-[#D4E2F0] shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-[#2675C5]" />
                <h3 className="font-bold text-[#123D63] text-sm">Audit Record Detail <AdminHelp topic="audit"/></h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectItem(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-[#5A738E]">Action:</span>
                <span className="font-bold text-[#123D63]">{inspectItem.action}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-[#5A738E]">Business:</span>
                <span className="font-semibold text-[#123D63]">
                  {inspectItem.businessName} ({inspectItem.businessCode})
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-[#5A738E]">Actor:</span>
                <span className="font-semibold text-[#123D63]">
                  {inspectItem.actorName} ({inspectItem.actorRole})
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-[#5A738E]">Timestamp:</span>
                <span className="font-mono text-slate-700">{inspectItem.timestampIST}</span>
              </div>
              <div className="py-1.5 border-b border-slate-100">
                <span className="text-[#5A738E] block mb-1">Description:</span>
                <span className="text-[#123D63] font-medium block">{inspectItem.description}</span>
              </div>
              {inspectItem.metadata && (
                <div className="py-1.5">
                  <span className="text-[#5A738E] block mb-1">Metadata:</span>
                  <pre className="p-3 rounded-xl bg-[#F5F9FD] border border-[#E0EBF7] text-[11px] font-mono text-slate-700 overflow-x-auto max-h-40">
                    {JSON.stringify(inspectItem.metadata, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            <div className="pt-2 text-right">
              <button
                type="button"
                onClick={() => setInspectItem(null)}
                className="px-4 py-2 bg-[#2675C5] text-white text-xs font-semibold rounded-xl hover:bg-[#1E60A3]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
