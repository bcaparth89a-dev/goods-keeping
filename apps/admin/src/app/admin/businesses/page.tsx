"use client";

import { AdminHelp } from "@/components/help-icon";
import { AdminSuggestionInput } from "@/components/search-suggestions";

import { useEffect, useState, useCallback, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { apiRequest } from "@/lib/api-client";
import {
  Building2,
  Plus,
  ArrowLeft,
  Search,
  ShieldCheck,
  RefreshCw,
  Edit,
  Trash2,
  X,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  MoreVertical,
  ExternalLink,
} from "lucide-react";

interface BusinessItem {
  id: string;
  name: string;
  code: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  status: "ACTIVE" | "SUSPENDED" | "INACTIVE";
  isActive: boolean;
  createdAt: string;
  createdAtIST?: string;
  deactivatedAt?: string | null;
  deactivatedBy?: string | null;
  deactivationReason?: string | null;
  activatedAt?: string | null;
  activatedBy?: string | null;
  counts: {
    totalOwners: number;
    totalPartners: number;
    activeUsers: number;
    inactiveUsers: number;
    totalUsers: number;
    auditLogs: number;
  };
}

function BusinessListContent() {
  const params=useSearchParams();
  const initialStatus=params.get("status");
  const [businesses, setBusinesses] = useState<BusinessItem[]>([]);
  const [search, setSearch] = useState(params.get("q")??"");
  const [statusFilter, setStatusFilter] = useState<"all" | "ACTIVE" | "INACTIVE">(initialStatus==="ACTIVE"||initialStatus==="INACTIVE"?initialStatus:"all");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError,setLoadError]=useState(false);
  const [summary,setSummary]=useState({total:0,totalRegistered:0,activeCount:0});
  const [sort,setSort]=useState("newest");
  const generation=useRef(0);
  const invalidate=useCallback(()=>{generation.current++;},[]);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Deactivate Modal state (MANDATORY REASON, min 3 chars)
  const [deactivatingBusiness, setDeactivatingBusiness] = useState<BusinessItem | null>(null);
  const [deactivationReason, setDeactivationReason] = useState("");
  const [deactivationError, setDeactivationError] = useState<string | null>(null);
  const [isSubmittingDeactivation, setIsSubmittingDeactivation] = useState(false);

  // Activate Confirmation Modal state
  const [activatingBusiness, setActivatingBusiness] = useState<BusinessItem | null>(null);
  const [isSubmittingActivation, setIsSubmittingActivation] = useState(false);

  // Edit Business Modal state
  const [editingBusiness, setEditingBusiness] = useState<BusinessItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete Confirmation Modal state
  const [deletingBusiness, setDeletingBusiness] = useState<BusinessItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Active Dropdown Menu
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const loadBusinesses = useCallback(async () => {
    const current=++generation.current;
    setIsLoading(true);setLoadError(false);
    const query=new URLSearchParams({search,status:statusFilter,sort,page:String(currentPage),limit:String(pageSize)});
    try{
      const response=await apiRequest<{items:BusinessItem[];total:number;totalRegistered:number;activeCount:number}>("/admin/businesses?"+query);
      if(!response.data||current!==generation.current)return;
      const {items,...next}=response.data;
      if(currentPage>1&&!items.length&&next.total<=(currentPage-1)*pageSize){
        setCurrentPage(Math.max(1,Math.ceil(next.total/pageSize)));return;
      }
      setBusinesses(items);setSummary(next);
    }catch{if(current===generation.current){setLoadError(true);setBusinesses([]);}}
    finally{if(current===generation.current)setIsLoading(false);}
  },[statusFilter,search,sort,currentPage,pageSize]);

  useEffect(()=>{
    const timer=setTimeout(()=>void loadBusinesses(),200);
    return ()=>{clearTimeout(timer);invalidate();};
  },[loadBusinesses,invalidate]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = () => setOpenMenuId(null);
    window.addEventListener("click", handleOutsideClick);
    return () => window.removeEventListener("click", handleOutsideClick);
  }, []);

  const totalItems=loadError?0:summary.total;
  const totalPages=Math.max(1,Math.ceil(totalItems/pageSize));
  const paginatedItems=businesses;

  // Open Deactivate Dialog
  const openDeactivateModal = (b: BusinessItem) => {
    setDeactivatingBusiness(b);
    setDeactivationReason("");
    setDeactivationError(null);
  };

  // Submit Business Deactivation with Mandatory Reason
  const handleConfirmDeactivation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deactivatingBusiness) return;

    const trimmedReason = deactivationReason.trim();
    if (trimmedReason.length < 3) {
      setDeactivationError("A mandatory deactivation reason of at least 3 characters is required.");
      return;
    }

    setIsSubmittingDeactivation(true);
    setDeactivationError(null);

    try {
      const res = await apiRequest(`/admin/businesses/${deactivatingBusiness.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          status: "INACTIVE",
          reason: trimmedReason,
        }),
      });

      if (res.success) {
        setDeactivatingBusiness(null);
        await loadBusinesses();
      } else {
        setDeactivationError(res.error || res.message || "Failed to deactivate business.");
      }
    } catch (err: unknown) {
      setDeactivationError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setIsSubmittingDeactivation(false);
    }
  };

  // Submit Business Activation
  const handleConfirmActivation = async () => {
    if (!activatingBusiness) return;

    setIsSubmittingActivation(true);
    try {
      const res = await apiRequest(`/admin/businesses/${activatingBusiness.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          status: "ACTIVE",
        }),
      });

      if (res.success) {
        setActivatingBusiness(null);
        await loadBusinesses();
      } else {
        alert(res.error || res.message || "Failed to activate business.");
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Network error.");
    } finally {
      setIsSubmittingActivation(false);
    }
  };

  // Open Edit Modal
  const openEditModal = (b: BusinessItem) => {
    setEditingBusiness(b);
    setEditName(b.name);
    setEditEmail(b.email || "");
    setEditPhone(b.phone || "");
    setEditAddress(b.address || "");
    setEditError(null);
  };

  // Submit Edit Form
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBusiness) return;

    setIsSubmittingEdit(true);
    setEditError(null);

    try {
      const res = await apiRequest(`/admin/businesses/${editingBusiness.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: editName.trim(),
          email: editEmail.trim() || undefined,
          phone: editPhone.trim() || undefined,
          address: editAddress.trim() || undefined,
        }),
      });

      if (res.success) {
        setEditingBusiness(null);
        await loadBusinesses();
      } else {
        setEditError(res.error || res.message || "Failed to update business.");
      }
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  // Execute Soft Delete
  const handleConfirmDelete = async () => {
    if (!deletingBusiness) return;

    setIsDeleting(true);
    setDeleteError(null);

    try {
      const res = await apiRequest(`/admin/businesses/${deletingBusiness.id}`, {
        method: "DELETE",
      });

      if (res.success) {
        setDeletingBusiness(null);
        await loadBusinesses();
      } else {
        setDeleteError(res.error || res.message || "Failed to delete business.");
      }
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setIsDeleting(false);
    }
  };

  const totalRegistered = summary.totalRegistered;
  const activeCount = summary.activeCount;
  const deactivatedCount = totalRegistered-activeCount;

  return (
    <div className="max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {loadError&&<p role="alert" className="rounded-lg border border-red-100 bg-white p-3 text-sm text-red-700">Could not load businesses. <button className="underline" onClick={()=>void loadBusinesses()}>Try again</button></p>}
      <div className="flex flex-wrap justify-end gap-2"><Link className="gk-action" href="/admin/reports?kind=registrations">Business registration report</Link></div>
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
              <Building2 className="h-5 w-5 text-[#2675C5]" />
              Business Directory &amp; Management
             <AdminHelp topic="business"/></h1>
            <p className="text-xs text-[#5A738E]">
              Activate, deactivate, edit, and safely archive tenant business organizations
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <button
            type="button"
            onClick={loadBusinesses}
            disabled={isLoading}
            title="Refresh Directory"
            className="p-2.5 rounded-xl border border-[#E0EBF7] bg-white hover:bg-[#F5F9FD] text-[#5A738E] transition-colors"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>

          <Link
            href="/admin/businesses/new"
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white font-semibold text-xs shadow-md shadow-[#2675C5]/20 transition-all"
          >
            <Plus className="h-4 w-4" />
            <span>Register Business</span>
          </Link>
        </div>
      </div>

      {/* 2. Status Metric Filter Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => {setCurrentPage(1);setStatusFilter("all");}}
          className={`p-4 rounded-2xl border text-left transition-all ${
            statusFilter === "all"
              ? "border-[#2675C5] bg-[#EDF6FD] shadow-xs"
              : "border-[#E0EBF7] bg-white hover:border-slate-300"
          }`}
        >
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#5A738E] block">
            All Registered Businesses
          </span>
          <span className="text-2xl font-bold text-[#123D63] font-mono mt-1 block">
            {totalRegistered}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {setCurrentPage(1);setStatusFilter("ACTIVE");}}
          className={`p-4 rounded-2xl border text-left transition-all ${
            statusFilter === "ACTIVE"
              ? "border-emerald-500 bg-emerald-50 shadow-xs"
              : "border-[#E0EBF7] bg-white hover:border-slate-300"
          }`}
        >
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 block">
            Active Businesses
          </span>
          <span className="text-2xl font-bold text-emerald-600 font-mono mt-1 block">
            {activeCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {setCurrentPage(1);setStatusFilter("INACTIVE");}}
          className={`p-4 rounded-2xl border text-left transition-all ${
            statusFilter === "INACTIVE"
              ? "border-red-500 bg-red-50 shadow-xs"
              : "border-[#E0EBF7] bg-white hover:border-slate-300"
          }`}
        >
          <span className="text-[11px] font-bold uppercase tracking-wider text-red-700 block">
            Deactivated / Inactive
          </span>
          <span className="text-2xl font-bold text-red-600 font-mono mt-1 block">
            {deactivatedCount}
          </span>
        </button>
      </div>

      {/* 3. Search & Page Size Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-[#E0EBF7] shadow-[0_2px_12px_rgba(18,61,99,0.04)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
          <AdminSuggestionInput scope="business"
            type="text"
            placeholder="Search by business name, code, email, phone, or reason..."
            value={search}
            onChange={(e) => {setCurrentPage(1);setSearch(e.target.value);}}
            className="w-full pl-9 pr-4 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-xs text-[#123D63] placeholder-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
          />
        </div>

        <div className="flex items-center gap-3 self-end sm:self-auto text-xs text-[#5A738E]">
          <span>Show:</span>
          <select aria-label="Sort businesses" value={sort} onChange={event=>{setCurrentPage(1);setSort(event.target.value);}}
            className="rounded-lg border border-blue-100 bg-white px-2 py-2 text-xs">
            <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name</option>
          </select>
          <select
            value={pageSize}
            onChange={(e) => {setCurrentPage(1);setPageSize(Number(e.target.value));}}
            aria-label="Items per page"
            className="px-2.5 py-1.5 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-xs text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
          >
            <option value={10}>10 per page</option>
            <option value={25}>25 per page</option>
            <option value={50}>50 per page</option>
          </select>
        </div>
      </div>

      {/* 4. Businesses Table */}
      <div className="bg-white rounded-2xl border border-[#E0EBF7] shadow-[0_2px_12px_rgba(18,61,99,0.04)] overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-[#5A738E] text-xs">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#2675C5] mx-auto mb-2" />
            Loading business organizations...
          </div>
        ) : paginatedItems.length === 0 ? (
          <div className="p-12 text-center text-[#5A738E] text-xs space-y-2">
            <p>No business organizations match your search or filter criteria.</p>
            <Link
              href="/admin/businesses/new"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2675C5] text-white text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Register Business</span>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F9FD] border-b border-[#E0EBF7] text-[#5A738E] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-4">Business &amp; Code <AdminHelp topic="code"/></th>
                  <th className="py-3 px-4">Status <AdminHelp topic="status"/></th>
                  <th className="py-3 px-4">User Accounts</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Registration Date (IST)</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedItems.map((b) => {
                  const isActive = b.isActive;
                  const isMenuOpen = openMenuId === b.id;

                  return (
                    <tr key={b.id} className="hover:bg-[#F5F9FD]/60 transition-colors">
                      {/* Name & Code */}
                      <td className="py-3.5 px-4">
                        <Link
                          href={`/admin/businesses/${b.id}`}
                          className="font-bold text-[#123D63] hover:text-[#2675C5] transition-colors text-sm block"
                        >
                          {b.name}
                        </Link>
                        <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 border border-slate-200">
                          {b.code}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider ${
                            isActive
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-red-50 text-red-700 border border-red-200"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isActive ? "bg-emerald-500" : "bg-red-500"
                            }`}
                          />
                          {isActive ? "ACTIVE" : "DEACTIVATED"}
                        </span>

                        {!isActive && b.deactivationReason && (
                          <div className="mt-1 text-[11px] text-red-600 max-w-xs truncate" title={b.deactivationReason}>
                            Reason: {b.deactivationReason}
                          </div>
                        )}
                      </td>

                      {/* User Accounts */}
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-[#123D63]">
                          {b.counts?.totalOwners ?? 0} Owners • {b.counts?.totalPartners ?? 0} Partners
                        </div>
                        <span className="text-[11px] text-[#5A738E]">
                          {b.counts?.activeUsers ?? 0} Active / {b.counts?.inactiveUsers ?? 0} Inactive
                        </span>
                      </td>

                      {/* Contact */}
                      <td className="py-3.5 px-4 text-[#5A738E]">
                        <div>{b.email || "No email"}</div>
                        <div className="text-[11px] font-mono">{b.phone || "—"}</div>
                      </td>

                      {/* Registration Date */}
                      <td className="py-3.5 px-4 text-[#5A738E] font-mono">
                        {b.createdAtIST || new Date(b.createdAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Quick Toggle Status Button */}
                          {isActive ? (
                            <button
                              type="button"
                              onClick={() => openDeactivateModal(b)}
                              className="px-2.5 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 text-xs font-semibold transition-colors"
                              title="Deactivate Business"
                            >
                              Deactivate
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setActivatingBusiness(b)}
                              className="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition-colors"
                              title="Activate Business"
                            >
                              Activate
                            </button>
                          )}

                          {/* Overflow Menu */}
                          <div className="relative inline-block text-left">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuId(isMenuOpen ? null : b.id);
                              }}
                              className="p-1.5 rounded-lg border border-[#E0EBF7] hover:bg-[#F5F9FD] text-[#5A738E] transition-colors"
                            >
                              <MoreVertical className="h-4 w-4" />
                            </button>

                            {isMenuOpen && (
                              <div className="absolute right-0 mt-1 w-48 bg-white rounded-xl border border-[#D4E2F0] shadow-xl py-1 z-50 animate-in fade-in duration-100 text-left">
                                <Link
                                  href={`/admin/businesses/${b.id}`}
                                  className="flex items-center gap-2 px-3 py-2 text-xs text-[#123D63] hover:bg-[#F5F9FD]"
                                >
                                  <ExternalLink className="h-3.5 w-3.5 text-[#2675C5]" />
                                  <span>Manage Details</span>
                                </Link>

                                <button
                                  type="button"
                                  onClick={() => openEditModal(b)}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[#123D63] hover:bg-[#F5F9FD]"
                                >
                                  <Edit className="h-3.5 w-3.5 text-[#2675C5]" />
                                  <span>Edit Business</span>
                                </button>

                                <div className="border-t border-slate-100 my-1" />

                                <button
                                  type="button"
                                  onClick={() => setDeletingBusiness(b)}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-600 hover:bg-red-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Delete (Soft)</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        <div className="p-4 bg-[#F5F9FD] border-t border-[#E0EBF7] flex items-center justify-between text-xs text-[#5A738E]">
          <span>
            Showing {Math.min((currentPage - 1) * pageSize + 1, totalItems)} to{" "}
            {Math.min(currentPage * pageSize, totalItems)} of {totalItems} businesses
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-[#E0EBF7] bg-white hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span>
              Page {currentPage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-[#E0EBF7] bg-white hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 5. DEACTIVATE BUSINESS MODAL (Mandatory Reason min 3 characters) */}
      {deactivatingBusiness && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-100">
          <div className="bg-white w-full max-w-lg rounded-2xl border border-red-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 text-red-600 font-bold text-sm">
                <AlertTriangle className="h-5 w-5" />
                <span>Deactivate Business: {deactivatingBusiness.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setDeactivatingBusiness(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-[#5A738E] leading-relaxed">
              Deactivating this business will <strong>immediately terminate all active user sessions</strong> and block Owners and Accounting Partners from logging in. A clear mandatory explanation is required.
            </p>

            {deactivationError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {deactivationError}
              </div>
            )}

            <form onSubmit={handleConfirmDeactivation} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-[#123D63] mb-1.5">
                  Deactivation Reason * <span className="text-red-500 text-[10px]">(Mandatory, min 3 characters)</span>
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="e.g. Compliance review requested"
                  value={deactivationReason}
                  onChange={(e) => setDeactivationReason(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-red-500"
                />
                <span className="text-[11px] text-[#5A738E]">
                  {deactivationReason.trim().length}/3 characters minimum
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeactivatingBusiness(null)}
                  className="px-4 py-2 rounded-xl border border-[#E0EBF7] text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingDeactivation || deactivationReason.trim().length < 3}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold shadow-xs"
                >
                  {isSubmittingDeactivation ? "Deactivating..." : "Confirm Deactivation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. ACTIVATE BUSINESS CONFIRMATION MODAL */}
      {activatingBusiness && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-100">
          <div className="bg-white w-full max-w-md rounded-2xl border border-emerald-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-[#123D63] text-sm">
                  Reactivate Business Organization
                </h3>
                <span className="text-xs text-slate-500">{activatingBusiness.name}</span>
              </div>
            </div>

            <p className="text-xs text-[#5A738E] leading-relaxed">
              Reactivating this business will restore login access for Owners and Accounting Partners immediately. All data, journals, and history remain intact.
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActivatingBusiness(null)}
                className="px-4 py-2 rounded-xl border border-[#E0EBF7] text-slate-600 hover:bg-slate-50 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmActivation}
                disabled={isSubmittingActivation}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs shadow-xs"
              >
                {isSubmittingActivation ? "Activating..." : "Confirm Reactivation"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. EDIT BUSINESS MODAL */}
      {editingBusiness && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-100">
          <div className="bg-white w-full max-w-lg rounded-2xl border border-[#D4E2F0] shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-[#123D63] text-sm">
                  Edit Business: {editingBusiness.name}
                </h3>
                <span className="font-mono text-[10px] text-slate-500">
                  Code: {editingBusiness.code}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEditingBusiness(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {editError}
              </div>
            )}

            <form onSubmit={handleEditSubmit} className="space-y-3 text-xs">
              <div>
                <div className="flex items-center gap-1"><label className="block font-semibold text-[#123D63] mb-1">
                  Business Name *
                </label><AdminHelp topic="registration"/></div>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#123D63] mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#123D63] mb-1">
                  Phone Number
                </label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#123D63] mb-1">
                  Address
                </label>
                <textarea
                  rows={2}
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingBusiness(null)}
                  className="px-4 py-2 rounded-xl border border-[#E0EBF7] text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingEdit}
                  className="px-5 py-2 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white font-semibold shadow-xs"
                >
                  {isSubmittingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 8. SOFT DELETE CONFIRMATION MODAL */}
      {deletingBusiness && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-100">
          <div className="bg-white w-full max-w-md rounded-2xl border border-red-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-[#123D63] text-sm">
                  Deactivate &amp; Soft Delete Business
                </h3>
                <span className="text-xs text-slate-500">{deletingBusiness.name}</span>
              </div>
            </div>

            <p className="text-xs text-[#5A738E] leading-relaxed">
              This organization will be soft deleted and set to INACTIVE. Financial records, journals, and audit history are safely preserved in accordance with accounting compliance standards.
            </p>

            {deleteError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {deleteError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingBusiness(null)}
                className="px-4 py-2 rounded-xl border border-[#E0EBF7] text-slate-600 hover:bg-slate-50 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-xs shadow-xs"
              >
                {isDeleting ? "Deleting..." : "Confirm Soft Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Page(){return <Suspense><BusinessListContent/></Suspense>;}
