"use client";

import { AdminHelp } from "@/components/help-icon";
import { AdminSuggestionInput } from "@/components/search-suggestions";

import { useEffect, useState, useCallback, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { apiRequest } from "@/lib/api-client";
import {
  Users,
  Plus,
  ArrowLeft,
  Search,
  Shield,
  KeyRound,
  Edit,
  Power,
  Trash2,
  RefreshCw,
  X,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  MoreVertical,
  CheckCircle2,
  Eye,
  EyeOff,
  UserCheck,
  Briefcase,
} from "lucide-react";

interface UserItem {
  id: string;
  name: string;
  loginId: string;
  email: string | null;
  phone: string | null;
  role: "PLATFORM_ADMIN" | "OWNER" | "ACCOUNTING_PARTNER";
  businessId: string | null;
  businessName: string;
  businessCode: string;
  businessStatus: string | null;
  isActive: boolean;
  createdAt: string;
  createdAtIST?: string;
}

interface BusinessOption {
  id: string;
  name: string;
  code: string;
  status: string;
}

function UsersContent({partnersOnly}:{partnersOnly:boolean}) {
  const searchParams = useSearchParams();
  const initialRole = partnersOnly?"ACCOUNTING_PARTNER":searchParams.get("role")||"all";
  const initialAction = searchParams.get("action");

  const [users, setUsers] = useState<UserItem[]>([]);
  const [businesses, setBusinesses] = useState<BusinessOption[]>([]);
  const [search, setSearch] = useState("");
  useEffect(() => { const value = new URLSearchParams(window.location.search).get("q"); if(value) setSearch(value); }, []);
  const [roleFilter, setRoleFilter] = useState<string>(initialRole);
  const [statusFilter, setStatusFilter] = useState<string>(searchParams.get("status")??"all");
  const [businessFilter, setBusinessFilter] = useState<string>("all");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError,setLoadError]=useState(false);
  const [totalItems,setTotalItems]=useState(0);
  const [summary,setSummary]=useState<{active:number;inactive:number;newAccounts:number;platformAdmins:number;businessOwners:number;accountingPartners:number}>();
  const generation=useRef(0);
  const invalidate=useCallback(()=>{generation.current++;},[]);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sort,setSort]=useState("newest");

  // Overflow menu
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Create User Modal
  const [showCreateModal, setShowCreateModal] = useState(initialAction === "new");
  const [createRole, setCreateRole] = useState<"PLATFORM_ADMIN" | "OWNER" | "ACCOUNTING_PARTNER">(partnersOnly?"ACCOUNTING_PARTNER":"OWNER");
  const [createBusinessId, setCreateBusinessId] = useState("");
  const [createName, setCreateName] = useState("");
  const [createLoginId, setCreateLoginId] = useState("");
  const [createEmail, setCreateEmail] = useState("");
  const [createPhone, setCreatePhone] = useState("");
  const [createActive,setCreateActive]=useState(true);
  const [createPassword, setCreatePassword] = useState("");
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isSubmittingCreate, setIsSubmittingCreate] = useState(false);

  // Edit User Modal
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editRole, setEditRole] = useState<"PLATFORM_ADMIN" | "OWNER" | "ACCOUNTING_PARTNER">("OWNER");
  const [editBusinessId, setEditBusinessId] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);

  // Reset Password Modal
  const [resettingUser, setResettingUser] = useState<UserItem | null>(null);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [isSubmittingReset, setIsSubmittingReset] = useState(false);
  const [resetSuccessMessage, setResetSuccessMessage] = useState<string | null>(null);

  // Delete User Modal
  const [deletingUser, setDeletingUser] = useState<UserItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isSubmittingDelete, setIsSubmittingDelete] = useState(false);

  // Status Toggle Modal
  const [togglingUser, setTogglingUser] = useState<UserItem | null>(null);
  const [isSubmittingToggle, setIsSubmittingToggle] = useState(false);

  const loadData = useCallback(async () => {
    const current=++generation.current;
    setIsLoading(true);setLoadError(false);
    const params=new URLSearchParams({search,sort,role:roleFilter,status:statusFilter,businessId:businessFilter,page:String(currentPage),limit:String(pageSize)});
    try {
      const response=await apiRequest<{items:UserItem[];businesses:BusinessOption[];pagination:{total:number};summary:NonNullable<typeof summary>}>("/admin/users?"+params);
      if(current!==generation.current||!response.data)return;
      const {items,businesses,pagination}=response.data;
      if(!items.length&&currentPage>1&&pagination.total <= (currentPage-1)*pageSize){
        setCurrentPage(Math.max(1,Math.ceil(pagination.total/pageSize)));
        return;
      }
      setUsers(items);setBusinesses(businesses);setTotalItems(pagination.total);setSummary(response.data.summary);
      setCreateBusinessId(previous=>previous||businesses[0]?.id||"");
    } catch {
      if(current===generation.current){setUsers([]);setTotalItems(0);setLoadError(true);}
    } finally {
      if(current===generation.current)setIsLoading(false);
    }
  },[search,sort,roleFilter,statusFilter,businessFilter,currentPage,pageSize]);

  useEffect(()=>{
    const timeout=setTimeout(()=>void loadData(),200);
    return ()=>{clearTimeout(timeout);invalidate();};
  },[loadData,invalidate]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = () => setOpenMenuId(null);
    window.addEventListener("click", handleOutsideClick);
    return () => window.removeEventListener("click", handleOutsideClick);
  }, []);

  const totalPages = Math.max(1,Math.ceil(totalItems/pageSize));
  const paginatedItems = users;


  // Generate secure random password
  const generateRandomPassword = () => {
    const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*";
    let pass = "";
    for (let i = 0; i < 12; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return pass;
  };

  // CREATE USER SUBMIT
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingCreate(true);
    setCreateError(null);

    const emailToUse = createEmail.trim() || createLoginId.trim();

    try {
      const payload: Record<string, unknown> = {
        name: createName.trim(),
        loginId: emailToUse,
        email: emailToUse,
        phone: createPhone.trim() || undefined,
        password: createPassword,
        isActive:createActive,
        role: createRole,
      };

      if (createRole !== "PLATFORM_ADMIN") {
        if (!createBusinessId) {
          setCreateError("Please select a target business organization.");
          setIsSubmittingCreate(false);
          return;
        }
        payload.businessId = createBusinessId;
      }

      const res = await apiRequest("/admin/users", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (res.success) {
        setShowCreateModal(false);
        setCreateName("");
        setCreateLoginId("");
        setCreateEmail("");
        setCreatePhone("");
        setCreatePassword("");
        setCreateActive(true);
        await loadData();
      } else {
        setCreateError(res.error || res.message || "Failed to create user.");
      }
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setIsSubmittingCreate(false);
    }
  };

  // EDIT USER OPEN
  const openEditModal = (u: UserItem) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditEmail(u.email || "");
    setEditPhone(u.phone || "");
    setEditRole(u.role);
    setEditBusinessId(u.businessId || "");
    setEditError(null);
  };

  // EDIT USER SUBMIT
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    setIsSubmittingEdit(true);
    setEditError(null);

    try {
      const res = await apiRequest(`/admin/users/${editingUser.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: editName.trim(),
          email: editEmail.trim() || undefined,
          phone: editPhone.trim() || undefined,
          role: editRole,
          businessId: editRole === "PLATFORM_ADMIN" ? null : editBusinessId,
        }),
      });

      if (res.success) {
        setEditingUser(null);
        await loadData();
      } else {
        setEditError(res.error || res.message || "Failed to update user.");
      }
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  // TOGGLE STATUS SUBMIT
  const handleToggleStatus = async () => {
    if (!togglingUser) return;

    setIsSubmittingToggle(true);
    try {
      const res = await apiRequest(`/admin/users/${togglingUser.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !togglingUser.isActive }),
      });

      if (res.success) {
        setTogglingUser(null);
        await loadData();
      } else {
        alert(res.error || res.message || "Failed to change user status.");
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Network error.");
    } finally {
      setIsSubmittingToggle(false);
    }
  };

  // RESET PASSWORD SUBMIT
  const handleResetPasswordSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!resettingUser) return;

    const newPassword = String(new FormData(e.currentTarget).get("newPassword") ?? "");
    if (newPassword.length < 6) {
      setResetError("Password must be at least 6 characters.");
      return;
    }

    setIsSubmittingReset(true);
    setResetError(null);
    setResetSuccessMessage(null);

    try {
      const res = await apiRequest(`/admin/users/${resettingUser.id}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ newPassword }),
      });

      if (res.success) {
        setResetSuccessMessage(`Password updated successfully for ${resettingUser.name}.`);
        setTimeout(() => {
          setResettingUser(null);
          setResetSuccessMessage(null);
        }, 1500);
      } else {
        setResetError(res.error || res.message || "Failed to reset password.");
      }
    } catch (err: unknown) {
      setResetError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setIsSubmittingReset(false);
    }
  };

  // DELETE USER SUBMIT
  const handleDeleteSubmit = async () => {
    if (!deletingUser) return;

    setIsSubmittingDelete(true);
    setDeleteError(null);

    try {
      const res = await apiRequest(`/admin/users/${deletingUser.id}`, {
        method: "DELETE",
      });

      if (res.success) {
        setDeletingUser(null);
        await loadData();
      } else {
        setDeleteError(res.error || res.message || "Failed to delete user.");
      }
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setIsSubmittingDelete(false);
    }
  };

  return (
    <div className="max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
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
              <Users className="h-5 w-5 text-[#2675C5]" />
              {partnersOnly?"Accounting Partners":"User Management"}
             <AdminHelp topic="users"/></h1>
            <p className="text-xs text-[#5A738E]">
              {partnersOnly?"Register partners and manage access across businesses.":"Manage accounts, roles, and access across businesses."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            title="Refresh Users"
            className="p-2.5 rounded-xl border border-[#E0EBF7] bg-white hover:bg-[#F5F9FD] text-[#5A738E] transition-colors"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>

          <button
            type="button"
            onClick={() => {
              setShowCreateModal(true);
              setCreateError(null);
            }}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white font-semibold text-xs shadow-md shadow-[#2675C5]/20 transition-all"
          >
            <Plus className="h-4 w-4" />
            <span>{partnersOnly?"Register partner":"Create user"}</span>
          </button>
        </div>
      </div>

      {summary&&<section className="gk-admin-metrics" aria-label={partnersOnly?"Accounting partner totals":"User account totals"}>
        {[
          [partnersOnly?"Total partners":"Total accounts",summary.active+summary.inactive],
          ["Active",summary.active],["Inactive",summary.inactive],["Added in the last 30 days",summary.newAccounts],
          ...(partnersOnly?[]:[["Platform admins",summary.platformAdmins],["Business owners",summary.businessOwners],["Accounting partners",summary.accountingPartners]] as const),
        ].map(([label,value])=><div className="admin-panel admin-stat" key={label}><span className="text-sm font-semibold">{label}</span><strong>{Number(value).toLocaleString("en-IN")}</strong></div>)}
      </section>}
      {loadError&&<p role="alert" className="rounded-lg border border-red-100 bg-white p-3 text-sm text-red-700">Could not load accounts. <button className="underline" onClick={()=>void loadData()}>Try again</button></p>}
      {/* 2. Filters & Search Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-[#E0EBF7] shadow-[0_2px_12px_rgba(18,61,99,0.04)] flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
          <AdminSuggestionInput scope="users"
            type="text"
            placeholder="Search by name, login ID, email, business..."
            value={search}
            onChange={(e) => {setCurrentPage(1);setSearch(e.target.value);}}
            className="w-full pl-9 pr-4 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-xs text-[#123D63] placeholder-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
          />
        </div>

        {/* Filter Dropdowns */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Role Filter */}
          <select disabled={partnersOnly}
            value={roleFilter}
            onChange={(e) => {setCurrentPage(1);setRoleFilter(e.target.value);}}
            aria-label="Filter by role"
            className="px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-xs text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
          >
            <option value="all">All Roles</option>
            <option value="PLATFORM_ADMIN">Platform Admin</option>
            <option value="OWNER">Business Owner</option>
            <option value="ACCOUNTING_PARTNER">Accounting Partner</option>
          </select>

          <select aria-label="Sort users" value={sort} onChange={event=>{setCurrentPage(1);setSort(event.target.value);}}
            className="rounded-lg border border-blue-100 bg-white px-2 py-2 text-xs">
            <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name</option>
          </select>
          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => {setCurrentPage(1);setStatusFilter(e.target.value);}}
            aria-label="Filter by status"
            className="px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-xs text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>

          {/* Business Filter */}
          <select
            value={businessFilter}
            onChange={(e) => {setCurrentPage(1);setBusinessFilter(e.target.value);}}
            aria-label="Filter by business"
            className="px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-xs text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5] max-w-[180px] truncate"
          >
            <option value="all">All Businesses</option>
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.code})
              </option>
            ))}
          </select>

          {/* Page Size */}
          <select
            value={pageSize}
            onChange={(e) => {setCurrentPage(1);setPageSize(Number(e.target.value));}}
            aria-label="Items per page"
            className="px-2.5 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-xs text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
          >
            <option value={10}>10</option>
            <option value={25}>25</option>
            <option value={50}>50</option>
          </select>
        </div>
      </div>

      {/* 3. User Accounts Table */}
      <div className="bg-white rounded-2xl border border-[#E0EBF7] shadow-[0_2px_12px_rgba(18,61,99,0.04)] overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-[#5A738E] text-xs">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#2675C5] mx-auto mb-2" />
            Loading user accounts...
          </div>
        ) : paginatedItems.length === 0 ? (
          <div className="p-12 text-center text-[#5A738E] text-xs space-y-2">
            <p>No user accounts match the current filter or search criteria.</p>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setRoleFilter(partnersOnly?"ACCOUNTING_PARTNER":"all");
                setCurrentPage(1);
                setStatusFilter("all");
                setBusinessFilter("all");
              }}
              className="text-xs font-semibold text-[#2675C5] hover:underline"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F9FD] border-b border-[#E0EBF7] text-[#5A738E] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-4">User &amp; Login ID <AdminHelp topic="users"/></th>
                  <th className="py-3 px-4">Role <AdminHelp topic="role"/></th>
                  <th className="py-3 px-4">Organization</th>
                  <th className="py-3 px-4">Status <AdminHelp topic="status"/></th>
                  <th className="py-3 px-4">Created Date (IST)</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedItems.map((u) => {
                  const isMenuOpen = openMenuId === u.id;
                  const isPlatformAdmin = u.role === "PLATFORM_ADMIN";

                  return (
                    <tr key={u.id} className="hover:bg-[#F5F9FD]/60 transition-colors">
                      {/* Name & Login ID */}
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-[#123D63] text-sm">
                          {u.name}
                        </div>
                        <div className="font-mono text-[11px] text-[#5A738E]">
                          {u.loginId}
                        </div>
                        {u.phone && (
                          <div className="text-[10px] text-slate-400">
                            {u.phone}
                          </div>
                        )}
                      </td>

                      {/* Role Badge */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            u.role === "PLATFORM_ADMIN"
                              ? "bg-purple-50 text-purple-700 border border-purple-200"
                              : u.role === "OWNER"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-blue-50 text-blue-700 border border-blue-200"
                          }`}
                        >
                          {u.role === "PLATFORM_ADMIN" && <Shield className="h-3 w-3" />}
                          {u.role === "OWNER" && <UserCheck className="h-3 w-3" />}
                          {u.role === "ACCOUNTING_PARTNER" && <Briefcase className="h-3 w-3" />}
                          {u.role.replace("_", " ")}
                        </span>
                      </td>

                      {/* Organization */}
                      <td className="py-3.5 px-4">
                        {isPlatformAdmin ? (
                          <span className="text-[#5A738E] italic">
                            Platform-wide
                          </span>
                        ) : (
                          <div>
                            <span className="font-semibold text-[#123D63] block">
                              {u.businessName}
                            </span>
                            <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 border border-slate-200">
                              {u.businessCode}
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider ${
                            u.isActive
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-red-50 text-red-700 border border-red-200"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              u.isActive ? "bg-emerald-500" : "bg-red-500"
                            }`}
                          />
                          {u.isActive ? "ACTIVE" : "INACTIVE"}
                        </span>
                      </td>

                      {/* Created Date */}
                      <td className="py-3.5 px-4 text-[#5A738E] font-mono whitespace-nowrap">
                        {u.createdAtIST || new Date(u.createdAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {u.role==="ACCOUNTING_PARTNER"&&u.businessId&&<Link className="rounded-lg border border-blue-100 px-2 py-1 text-xs"
                            href={"/admin/permissions/manage?business="+u.businessId+"&partner="+u.id}>Tab access</Link>}
                          <Link className="rounded-lg border border-blue-100 px-2 py-1 text-xs"
                            href={"/admin/activities?targetUserId="+u.id}>Activity</Link>
                          {/* Reset Password Button */}
                          <button
                            type="button"
                            onClick={() => {
                              setResettingUser(u);
                              setShowNewPassword(false);
                              setResetError(null);
                              setResetSuccessMessage(null);
                            }}
                            className="p-1.5 rounded-lg border border-[#E0EBF7] bg-white hover:bg-[#F5F9FD] text-[#2675C5] transition-colors"
                            title="Reset Password"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>

                          {/* Quick Toggle Status */}
                          <button
                            type="button"
                            onClick={() => setTogglingUser(u)}
                            className={`p-1.5 rounded-lg border transition-colors ${
                              u.isActive
                                ? "border-red-200 bg-red-50 text-red-600 hover:bg-red-100"
                                : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            }`}
                            title={u.isActive ? "Deactivate User" : "Activate User"}
                          >
                            <Power className="h-3.5 w-3.5" />
                          </button>

                          {/* Overflow Menu */}
                          <div className="relative inline-block text-left">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuId(isMenuOpen ? null : u.id);
                              }}
                              className="p-1.5 rounded-lg border border-[#E0EBF7] hover:bg-[#F5F9FD] text-[#5A738E] transition-colors"
                            >
                              <MoreVertical className="h-3.5 w-3.5" />
                            </button>

                            {isMenuOpen && (
                              <div className="absolute right-0 mt-1 w-44 bg-white rounded-xl border border-[#D4E2F0] shadow-xl py-1 z-50 animate-in fade-in duration-100 text-left">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(u)}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[#123D63] hover:bg-[#F5F9FD]"
                                >
                                  <Edit className="h-3.5 w-3.5 text-[#2675C5]" />
                                  <span>Edit User Profile</span>
                                </button>

                                <div className="border-t border-slate-100 my-1" />

                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeletingUser(u);
                                    setDeleteError(null);
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-600 hover:bg-red-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Archive / Delete</span>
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
            {Math.min(currentPage * pageSize, totalItems)} of {totalItems} users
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

      {/* 4. CREATE USER MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-100">
          <div className="bg-white w-full max-w-lg rounded-2xl border border-[#D4E2F0] shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 font-bold text-[#123D63] text-sm">
                <Users className="h-4 w-4 text-[#2675C5]" />
                <span>Create New User Account</span>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="space-y-3.5 text-xs">
              {/* Role Picker */}
              <div>
                <div className="flex items-center gap-1"><label className="block font-semibold text-[#123D63] mb-1">
                  System Role *
                </label><AdminHelp topic="role"/></div>
                <select
                  disabled={partnersOnly} value={createRole}
                  onChange={(e) => setCreateRole(e.target.value as "PLATFORM_ADMIN" | "OWNER" | "ACCOUNTING_PARTNER")}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                >
                  <option value="OWNER">Business Owner</option>
                  <option value="ACCOUNTING_PARTNER">Accounting Partner</option>
                  <option value="PLATFORM_ADMIN">Platform Super Administrator</option>
                </select>
              </div>

              {/* Target Business Picker (if not platform admin) */}
              {createRole !== "PLATFORM_ADMIN" && (
                <div>
                  <div className="flex items-center gap-1"><label className="block font-semibold text-[#123D63] mb-1">
                    Assign Business Organization *
                  </label><AdminHelp topic="userBusiness"/></div>
                  <select
                    required
                    value={createBusinessId}
                    onChange={(e) => setCreateBusinessId(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                  >
                    <option value="">Select target business...</option>
                    {businesses.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code}) — {b.status}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Name */}
              <div>
                <label className="block font-semibold text-[#123D63] mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Rahul Sharma"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              {/* Email / Login ID */}
              <div>
                <label className="block font-semibold text-[#123D63] mb-1">
                  Email Address / Login ID *
                </label>
                <input
                  type="email"
                  required
                  placeholder="e.g. rahul@example.com"
                  value={createEmail}
                  onChange={(e) => {
                    setCreateEmail(e.target.value);
                    setCreateLoginId(e.target.value);
                  }}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              {/* Phone */}
              <div>
                <label className="block font-semibold text-[#123D63] mb-1">
                  Phone Number
                </label>
                <input
                  type="text"
                  placeholder="e.g. +91 98765 43210"
                  value={createPhone}
                  onChange={(e) => setCreatePhone(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={createActive} onChange={event=>setCreateActive(event.target.checked)}/>
                Activate account upon registration
              </label>
              {/* Password */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-[#123D63]">
                    Password * <span className="text-[10px] text-slate-500">(min 6 chars)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const p = generateRandomPassword();
                      setCreatePassword(p);
                      setShowCreatePassword(true);
                    }}
                    className="text-[10px] font-semibold text-[#2675C5] hover:underline"
                  >
                    Generate Random
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showCreatePassword ? "text" : "password"}
                    required
                    minLength={6}
                    value={createPassword}
                    onChange={(e) => setCreatePassword(e.target.value)}
                    className="w-full pr-10 pl-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePassword((prev) => !prev)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showCreatePassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#E0EBF7] text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCreate}
                  className="px-5 py-2 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white font-semibold shadow-xs"
                >
                  {isSubmittingCreate ? "Creating..." : "Create User"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. EDIT USER MODAL */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-100">
          <div className="bg-white w-full max-w-lg rounded-2xl border border-[#D4E2F0] shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 font-bold text-[#123D63] text-sm">
                <Edit className="h-4 w-4 text-[#2675C5]" />
                <span>Edit User Profile: {editingUser.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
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

            <form onSubmit={handleEditSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-[#123D63] mb-1">
                  Full Name *
                </label>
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
                  Email Address *
                </label>
                <input
                  type="email"
                  required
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
                <div className="flex items-center gap-1"><label className="block font-semibold text-[#123D63] mb-1">
                  Role
                </label><AdminHelp topic="role"/></div>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as "PLATFORM_ADMIN" | "OWNER" | "ACCOUNTING_PARTNER")}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                >
                  <option value="OWNER">Business Owner</option>
                  <option value="ACCOUNTING_PARTNER">Accounting Partner</option>
                  <option value="PLATFORM_ADMIN">Platform Super Administrator</option>
                </select>
              </div>

              {editRole !== "PLATFORM_ADMIN" && (
                <div>
                  <div className="flex items-center gap-1"><label className="block font-semibold text-[#123D63] mb-1">
                    Assigned Business
                  </label><AdminHelp topic="userBusiness"/></div>
                  <select
                    value={editBusinessId}
                    onChange={(e) => setEditBusinessId(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                  >
                    {businesses.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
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

      {/* 6. RESET PASSWORD MODAL */}
      {resettingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-100">
          <div className="bg-white w-full max-w-md rounded-2xl border border-[#D4E2F0] shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-[#123D63] text-sm">
                  Reset Password: {resettingUser.name}
                </h3>
                <span className="text-xs text-slate-500 font-mono">{resettingUser.loginId}</span>
              </div>
            </div>

            <p className="text-xs text-[#5A738E] leading-relaxed">
              Resetting this password will revoke all existing sessions for this user. The user will be required to log in with the new password.
            </p>

            {resetError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {resetError}
              </div>
            )}

            {resetSuccessMessage && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                <span>{resetSuccessMessage}</span>
              </div>
            )}

            <form method="post" onSubmit={handleResetPasswordSubmit} className="space-y-3.5 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-[#123D63]">
                    New Password * <span className="text-[10px] text-slate-500">(min 6 chars)</span>
                  </label>
                  <button
                    type="button"
                    onClick={event => {
                      const field = event.currentTarget.form?.elements.namedItem("newPassword");
                      if (field instanceof HTMLInputElement) field.value = generateRandomPassword();
                      setShowNewPassword(true);
                    }}
                    className="text-[10px] font-semibold text-[#2675C5] hover:underline"
                  >
                    Generate Random
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showNewPassword ? "text" : "password"}
                    required
                    minLength={6}
                    name="newPassword"
                    autoComplete="new-password"
                    className="w-full pr-10 pl-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                  />
                  <button
                    type="button"
                    aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResettingUser(null)}
                  className="px-4 py-2 rounded-xl border border-[#E0EBF7] text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingReset}
                  className="px-5 py-2 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white font-semibold shadow-xs disabled:opacity-50"
                >
                  {isSubmittingReset ? "Resetting..." : "Apply New Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. TOGGLE STATUS MODAL */}
      {togglingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-100">
          <div className="bg-white w-full max-w-md rounded-2xl border border-amber-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Power className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-[#123D63] text-sm">
                  {togglingUser.isActive ? "Deactivate" : "Activate"} User Access
                </h3>
                <span className="text-xs text-slate-500">{togglingUser.name} ({togglingUser.loginId})</span>
              </div>
            </div>

            <p className="text-xs text-[#5A738E] leading-relaxed">
              {togglingUser.isActive
                ? "Deactivating this account will immediately revoke all active sessions and block the user from signing in."
                : "Activating this account will allow the user to sign in to their business portal."}
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTogglingUser(null)}
                className="px-4 py-2 rounded-xl border border-[#E0EBF7] text-slate-600 hover:bg-slate-50 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleToggleStatus}
                disabled={isSubmittingToggle}
                className={`px-5 py-2 rounded-xl font-semibold text-xs text-white shadow-xs ${
                  togglingUser.isActive
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-emerald-600 hover:bg-emerald-700"
                }`}
              >
                {isSubmittingToggle
                  ? "Processing..."
                  : togglingUser.isActive
                  ? "Confirm Deactivation"
                  : "Confirm Activation"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. DELETE USER MODAL */}
      {deletingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-100">
          <div className="bg-white w-full max-w-md rounded-2xl border border-red-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-[#123D63] text-sm">
                  Archive / Delete User
                </h3>
                <span className="text-xs text-slate-500">{deletingUser.name}</span>
              </div>
            </div>

            <p className="text-xs text-[#5A738E] leading-relaxed">
              This user account will be soft-deleted and removed from active user listings. Audit records and historical transactions remain intact for financial compliance.
            </p>

            {deleteError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {deleteError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingUser(null)}
                className="px-4 py-2 rounded-xl border border-[#E0EBF7] text-slate-600 hover:bg-slate-50 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteSubmit}
                disabled={isSubmittingDelete}
                className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-xs shadow-xs"
              >
                {isSubmittingDelete ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminUsers({partnersOnly=false}:{partnersOnly?:boolean}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center bg-[#F5F9FD]">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#2675C5]" />
        </div>
      }
    >
      <UsersContent partnersOnly={partnersOnly}/>
    </Suspense>
  );
}
