"use client";


import { AdminLocalSearchInput } from "@/components/search-suggestions";
import { AdminHelp } from "@/components/help-icon";
import { useEffect, useState, use, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api-client";
import {
  Users,
  Shield,
  Briefcase,
  ArrowLeft,
  Plus,
  KeyRound,
  Edit,
  Power,
  Calendar,
  Phone,
  Mail,
  MapPin,
  Clock,
  Activity,
  Trash2,
  X,
} from "lucide-react";

interface UserItem {
  id: string;
  name: string;
  loginId: string;
  email: string | null;
  phone: string | null;
  role: "OWNER" | "ACCOUNTING_PARTNER";
  isActive: boolean;
  createdAt: string;
}

interface AuditItem {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  module: string;
  description: string;
  createdAt: string;
}

interface BusinessDetail {
  id: string;
  name: string;
  code: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  status: "ACTIVE" | "SUSPENDED" | "INACTIVE";
  isActive: boolean;
  createdAt: string;
  stats: {
    totalOwners: number;
    totalPartners: number;
    activeUsers: number;
    inactiveUsers: number;
    totalUsers: number;
  };
  owners: UserItem[];
  partners: UserItem[];
  users: UserItem[];
  auditLogs: AuditItem[];
}

export default function BusinessDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const resolvedParams = use(params);
  const [business, setBusiness] = useState<BusinessDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"owners" | "partners" | "audits">("owners");

  const [tableQuery, setTableQuery] = useState("");

  const matches = (...values: (string | null)[]) => values.some(value =>
    value?.toLowerCase().includes(tableQuery.trim().toLowerCase()));
  const matchesAccount = (user: UserItem) => matches(user.name, user.email, user.loginId, user.phone, user.isActive ? "active" : "inactive");

  // Add User Modal State
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [addUserRole, setAddUserRole] = useState<"OWNER" | "ACCOUNTING_PARTNER">("OWNER");
  const [addName, setAddName] = useState("");
  const [addLoginId, setAddLoginId] = useState("");
  const [addEmail, setAddEmail] = useState("");
  const [addPhone, setAddPhone] = useState("");
  const [addPassword, setAddPassword] = useState("");

  // Edit User Modal State
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");

  // Reset Password Modal State
  const [resettingUser, setResettingUser] = useState<UserItem | null>(null);
  const [showResetPassword, setShowResetPassword] = useState(false);

  // Edit Business Profile Modal State
  const [showEditBusinessModal, setShowEditBusinessModal] = useState(false);
  const [bizName, setBizName] = useState("");
  const [bizEmail, setBizEmail] = useState("");
  const [bizPhone, setBizPhone] = useState("");
  const [bizAddress, setBizAddress] = useState("");

  // Common UI State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalSuccess, setModalSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await apiRequest<BusinessDetail>(`/admin/businesses/${resolvedParams.id}`);
      if (res.success && res.data) {
        setBusiness(res.data);
        setBizName(res.data.name);
        setBizEmail(res.data.email || "");
        setBizPhone(res.data.phone || "");
        setBizAddress(res.data.address || "");
      } else {
        router.push("/admin/businesses");
      }
    } catch {
      router.push("/admin/businesses");
    } finally {
      setIsLoading(false);
    }
  }, [resolvedParams.id, router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Add User Submit
  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setModalError(null);

    const emailToUse = addEmail.trim() || addLoginId.trim();
    if (!emailToUse) {
      setModalError("A valid email address is required.");
      setIsSubmitting(false);
      return;
    }

    try {
      const res = await apiRequest(`/admin/businesses/${resolvedParams.id}/users`, {
        method: "POST",
        body: JSON.stringify({
          name: addName.trim(),
          loginId: emailToUse,
          email: emailToUse,
          phone: addPhone.trim() || undefined,
          password: addPassword,
          role: addUserRole,
        }),
      });

      if (res.success) {
        setShowAddUserModal(false);
        setAddName("");
        setAddLoginId("");
        setAddEmail("");
        setAddPhone("");
        setAddPassword("");
        await loadData();
      } else {
        setModalError(res.error || res.message || "Failed to create user account.");
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : "Failed to submit request.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Edit User
  const openEditUser = (user: UserItem) => {
    setEditingUser(user);
    setEditName(user.name);
    setEditEmail(user.email || "");
    setEditPhone(user.phone || "");
    setModalError(null);
  };

  // Submit Edit User
  const handleEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    setIsSubmitting(true);
    setModalError(null);

    try {
      const res = await apiRequest(`/admin/businesses/${resolvedParams.id}/users/${editingUser.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: editName,
          email: editEmail || undefined,
          phone: editPhone || undefined,
        }),
      });

      if (res.success) {
        setEditingUser(null);
        await loadData();
      } else {
        setModalError(res.error || res.message || "Failed to update user.");
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : "Failed to submit request.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Toggle User Active Status
  const handleToggleUserStatus = async (user: UserItem) => {
    const action = user.isActive ? "deactivate" : "activate";
    if (!window.confirm(`Are you sure you want to ${action} user '${user.name}' (${user.loginId})?`)) {
      return;
    }

    try {
      const res = await apiRequest(`/admin/businesses/${resolvedParams.id}/users/${user.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !user.isActive }),
      });

      if (res.success) {
        await loadData();
      } else {
        alert(res.error || `Failed to ${action} user.`);
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Network error.");
    }
  };

  // Open Reset Password Modal
  const openResetPassword = (user: UserItem) => {
    setResettingUser(user);
    setShowResetPassword(false);
    setModalError(null);
    setModalSuccess(null);
  };

  // Submit Reset Password
  const handleResetPassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    if (!resettingUser) return;

    const newPassword = String(values.get("newPassword") ?? "");
    if (newPassword !== values.get("confirmPassword")) {
      setModalError("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    setModalError(null);

    try {
      const res = await apiRequest(`/admin/businesses/${resolvedParams.id}/users/${resettingUser.id}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ newPassword }),
      });

      if (res.success) {
        setModalSuccess(`Password for '${resettingUser.name}' reset successfully.`);
        setTimeout(() => {
          setResettingUser(null);
          setModalSuccess(null);
        }, 1500);
      } else {
        setModalError(res.error || res.message || "Failed to reset password.");
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : "Failed to reset password.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit Edit Business
  const handleEditBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setModalError(null);

    try {
      const res = await apiRequest(`/admin/businesses/${resolvedParams.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: bizName,
          email: bizEmail || undefined,
          phone: bizPhone || undefined,
          address: bizAddress || undefined,
        }),
      });

      if (res.success) {
        setShowEditBusinessModal(false);
        await loadData();
      } else {
        setModalError(res.error || res.message || "Failed to update business details.");
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : "Failed to submit request.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Toggle Business Status (ACTIVE / SUSPENDED)
  const handleToggleBusinessStatus = async () => {
    if (!business) return;
    const isCurrentlyActive = business.status === "ACTIVE";
    let reason: string | undefined = undefined;

    if (isCurrentlyActive) {
      const enteredReason = window.prompt(
        `Are you sure you want to deactivate '${business.name}'?\n\nAll Owners and Accounting Partners will be immediately blocked from signing in.\n\nPlease enter the mandatory deactivation reason (minimum 3 characters):`
      );
      if (enteredReason === null) return; // User cancelled
      if (enteredReason.trim().length < 3) {
        alert("A mandatory deactivation reason of at least 3 characters is required.");
        return;
      }
      reason = enteredReason.trim();
    } else {
      if (!window.confirm(`Reactivate business '${business.name}'? Users will be allowed to log in.`)) {
        return;
      }
    }

    try {
      const res = await apiRequest(`/admin/businesses/${business.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          status: isCurrentlyActive ? "INACTIVE" : "ACTIVE",
          reason: isCurrentlyActive ? reason : undefined,
        }),
      });

      if (res.success) {
        await loadData();
      } else {
        alert(res.error || "Failed to change business status.");
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Network error.");
    }
  };

  // Soft-Delete Business
  const handleDeleteBusiness = async () => {
    if (!business) return;
    if (
      !window.confirm(
        `Are you sure you want to deactivate and soft-delete business '${business.name}' [${business.code}]? All associated user accounts will be deactivated and active sessions revoked.`
      )
    ) {
      return;
    }

    try {
      const res = await apiRequest(`/admin/businesses/${business.id}`, {
        method: "DELETE",
      });

      if (res.success) {
        alert(`Business '${business.name}' has been soft-deleted and deactivated.`);
        router.push("/admin/businesses");
      } else {
        alert(res.error || "Failed to delete business.");
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Network error.");
    }
  };

  if (isLoading && !business) {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center bg-[#F5F9FD]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#2675C5]" />
      </div>
    );
  }

  if (!business) return null;

  return (
    <div className="max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* 1. Header & Actions Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[#E0EBF7]">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/businesses"
            className="p-2 rounded-xl text-[#5A738E] hover:text-[#123D63] hover:bg-[#D9EEFF]/60 transition-colors"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold text-[#123D63]">{business.name} <AdminHelp topic="business"/></h1>
              <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-[#EDF6FD] text-[#2675C5] font-bold border border-[#2675C5]/20">
                {business.code}
              </span>
              <span
                className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
                  business.status === "ACTIVE"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : "bg-amber-50 text-amber-700 border border-amber-200"
                }`}
              >
                {business.status}
              </span>
            </div>
            <p className="text-xs text-[#5A738E] mt-0.5">
              Organization Multi-User &amp; Governance Console
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link className="gk-action" href={"/admin/maintenance?business="+business.id}>Annual maintenance</Link>
          <Link
            href={`/admin/activities?businessId=${business.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl border border-[#E0EBF7] bg-white hover:bg-[#F5F9FD] text-[#123D63] transition-colors"
          >
            <Activity className="h-3.5 w-3.5 text-emerald-600" />
            <span>Activities</span>
          </Link>

          <button
            type="button"
            onClick={() => setShowEditBusinessModal(true)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl border border-[#E0EBF7] bg-white hover:bg-[#F5F9FD] text-[#123D63] transition-colors"
          >
            <Edit className="h-3.5 w-3.5 text-[#2675C5]" />
            <span>Edit Profile</span>
          </button>

          <button
            type="button"
            onClick={handleToggleBusinessStatus}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl transition-colors border ${
              business.status === "ACTIVE"
                ? "bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800"
                : "bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800"
            }`}
          >
            <Power className="h-3.5 w-3.5" />
            <span>{business.status === "ACTIVE" ? "Suspend Business" : "Reactivate Business"}</span>
          </button>

          <button
            type="button"
            onClick={handleDeleteBusiness}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 transition-colors"
            title="Soft-delete business and disable all accounts"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete Business</span>
          </button>
        </div>
      </div>

      {/* 2. Metric Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E0EBF7] rounded-2xl p-4 shadow-[0_2px_12px_rgba(18,61,99,0.04)] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-[#5A738E] uppercase tracking-wider">Total Owners</p>
            <h3 className="text-2xl font-bold text-[#123D63] font-mono mt-1">{business.stats.totalOwners}</h3>
          </div>
          <div className="p-2.5 bg-emerald-50 rounded-xl text-emerald-600">
            <Shield className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white border border-[#E0EBF7] rounded-2xl p-4 shadow-[0_2px_12px_rgba(18,61,99,0.04)] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-[#5A738E] uppercase tracking-wider">Total Partners</p>
            <h3 className="text-2xl font-bold text-purple-600 font-mono mt-1">{business.stats.totalPartners}</h3>
          </div>
          <div className="p-2.5 bg-purple-50 rounded-xl text-purple-600">
            <Briefcase className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white border border-[#E0EBF7] rounded-2xl p-4 shadow-[0_2px_12px_rgba(18,61,99,0.04)] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-[#5A738E] uppercase tracking-wider">Active Users</p>
            <h3 className="text-2xl font-bold text-[#2675C5] font-mono mt-1">{business.stats.activeUsers}</h3>
          </div>
          <div className="p-2.5 bg-[#D9EEFF] rounded-xl text-[#2675C5]">
            <Users className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white border border-[#E0EBF7] rounded-2xl p-4 shadow-[0_2px_12px_rgba(18,61,99,0.04)] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-[#5A738E] uppercase tracking-wider">Inactive Users</p>
            <h3 className="text-2xl font-bold text-slate-400 font-mono mt-1">{business.stats.inactiveUsers}</h3>
          </div>
          <div className="p-2.5 bg-slate-100 rounded-xl text-slate-500">
            <Power className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* 3. Business Profile Box */}
      <div className="bg-white border border-[#E0EBF7] rounded-2xl p-6 shadow-[0_2px_12px_rgba(18,61,99,0.04)] space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 className="text-xs font-bold text-[#123D63] uppercase tracking-wider">
            Organization Profile &amp; Contact Information
          </h2>
          <span className="text-[11px] text-[#5A738E] flex items-center gap-1 font-mono">
            <Calendar className="h-3.5 w-3.5" /> Created on {new Date(business.createdAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
          <div className="flex items-start gap-3">
            <div className="h-8 w-8 rounded-lg bg-[#D9EEFF] text-[#2675C5] flex items-center justify-center shrink-0">
              <Mail className="h-4 w-4" />
            </div>
            <div>
              <span className="text-[#5A738E] font-semibold block text-[10px] uppercase tracking-wider">Official Email</span>
              <p className="text-[#123D63] font-medium mt-0.5">{business.email || "—"}</p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Phone className="h-4 w-4" />
            </div>
            <div>
              <span className="text-[#5A738E] font-semibold block text-[10px] uppercase tracking-wider">Contact Phone</span>
              <p className="text-[#123D63] font-medium mt-0.5">{business.phone || "—"}</p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="h-8 w-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <MapPin className="h-4 w-4" />
            </div>
            <div>
              <span className="text-[#5A738E] font-semibold block text-[10px] uppercase tracking-wider">Mandi Address</span>
              <p className="text-[#123D63] font-medium mt-0.5">{business.address || "—"}</p>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Tabbed User Management Interface */}
      <div className="bg-white border border-[#E0EBF7] rounded-2xl shadow-[0_2px_12px_rgba(18,61,99,0.04)] overflow-hidden">
        {/* Tab Headers */}
        <div className="border-b border-[#E0EBF7] px-6 pt-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-[#F5F9FD]/60">
          <div data-arrow-actions className="flex gap-4">
            <button
              type="button"
              onClick={() => setActiveTab("owners")}
              className={`pb-3 text-xs font-bold transition-colors border-b-2 flex items-center gap-2 ${
                activeTab === "owners"
                  ? "border-[#2675C5] text-[#2675C5]"
                  : "border-transparent text-[#5A738E] hover:text-[#123D63]"
              }`}
            >
              <Shield className="h-3.5 w-3.5" />
              <span>Business Owners ({business.owners.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("partners")}
              className={`pb-3 text-xs font-bold transition-colors border-b-2 flex items-center gap-2 ${
                activeTab === "partners"
                  ? "border-[#2675C5] text-[#2675C5]"
                  : "border-transparent text-[#5A738E] hover:text-[#123D63]"
              }`}
            >
              <Briefcase className="h-3.5 w-3.5" />
              <span>Accounting Partners ({business.partners.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("audits")}
              className={`pb-3 text-xs font-bold transition-colors border-b-2 flex items-center gap-2 ${
                activeTab === "audits"
                  ? "border-[#2675C5] text-[#2675C5]"
                  : "border-transparent text-[#5A738E] hover:text-[#123D63]"
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Audit History ({business.auditLogs.length})</span>
            </button>
          </div>

          {activeTab !== "audits" && (
            <button
              type="button"
              onClick={() => {
                setAddUserRole(activeTab === "owners" ? "OWNER" : "ACCOUNTING_PARTNER");
                setAddName("");
                setAddLoginId("");
                setAddEmail("");
                setAddPhone("");
                setAddPassword("");
                setModalError(null);
                setShowAddUserModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white text-xs font-semibold shadow-xs transition-colors self-end sm:self-auto mb-2 sm:mb-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{activeTab === "owners" ? "Add Business Owner" : "Add Accounting Partner"}</span>
            </button>
          )}
        </div>

        <div className="border-b border-blue-100 p-3">
          <AdminLocalSearchInput query={tableQuery} onQuery={setTableQuery}
            label={activeTab === "audits" ? "Search loaded activity" : "Search accounts"}
            values={activeTab === "audits"
              ? business.auditLogs.flatMap(log => [log.actorName, log.action, log.module])
              : business[activeTab].flatMap(user => [user.name, user.email || user.loginId])}/>
        </div>

        {/* Tab 1: Owners Table */}
        {activeTab === "owners" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F9FD] border-b border-[#E0EBF7] text-[#5A738E] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-4">Owner Name</th>
                  <th className="py-3 px-4">Login ID / Email</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4">Status <AdminHelp topic="status"/></th>
                  <th className="py-3 px-4">Created Date</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {business.owners.filter(matchesAccount).map((u) => (
                  <tr key={u.id} className="hover:bg-[#F5F9FD]/60 transition-colors">
                    <td className="py-3.5 px-4 font-semibold text-[#123D63]">{u.name}</td>
                    <td className="py-3.5 px-4 font-mono text-[#5A738E]">{u.email || u.loginId}</td>
                    <td className="py-3.5 px-4 font-mono text-[#5A738E]">{u.phone || "—"}</td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                          u.isActive
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-red-50 text-red-700 border border-red-200"
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${u.isActive ? "bg-emerald-500" : "bg-red-500"}`} />
                        {u.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-[#5A738E] font-mono">
                      {new Date(u.createdAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditUser(u)}
                          className="p-1.5 rounded-lg border border-[#E0EBF7] text-[#5A738E] hover:text-[#2675C5] hover:bg-[#F5F9FD]"
                          title="Edit User"
                        >
                          <Edit className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openResetPassword(u)}
                          className="p-1.5 rounded-lg border border-[#E0EBF7] text-[#5A738E] hover:text-amber-600 hover:bg-[#F5F9FD]"
                          title="Reset Password"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleUserStatus(u)}
                          className={`p-1.5 rounded-lg border border-[#E0EBF7] hover:bg-[#F5F9FD] ${
                            u.isActive ? "text-amber-600" : "text-emerald-600"
                          }`}
                          title={u.isActive ? "Deactivate User" : "Activate User"}
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: Accounting Partners Table */}
        {activeTab === "partners" && (
          <div className="overflow-x-auto">
            {business.partners.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#5A738E] space-y-2">
                <p>No accounting partners added to this business yet.</p>
                <button
                  type="button"
                  onClick={() => {
                    setAddUserRole("ACCOUNTING_PARTNER");
                    setShowAddUserModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2675C5] text-white text-xs font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add First Accounting Partner</span>
                </button>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F5F9FD] border-b border-[#E0EBF7] text-[#5A738E] uppercase tracking-wider font-semibold">
                  <tr>
                    <th className="py-3 px-4">Partner Name</th>
                    <th className="py-3 px-4">Login ID / Email</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4">Status <AdminHelp topic="status"/></th>
                    <th className="py-3 px-4">Created Date</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {business.partners.filter(matchesAccount).map((u) => (
                    <tr key={u.id} className="hover:bg-[#F5F9FD]/60 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-[#123D63]">{u.name}</td>
                      <td className="py-3.5 px-4 font-mono text-[#5A738E]">{u.email || u.loginId}</td>
                      <td className="py-3.5 px-4 font-mono text-[#5A738E]">{u.phone || "—"}</td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                            u.isActive
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-red-50 text-red-700 border border-red-200"
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${u.isActive ? "bg-emerald-500" : "bg-red-500"}`} />
                          {u.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-[#5A738E] font-mono">
                        {new Date(u.createdAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditUser(u)}
                            className="p-1.5 rounded-lg border border-[#E0EBF7] text-[#5A738E] hover:text-[#2675C5] hover:bg-[#F5F9FD]"
                            title="Edit User"
                          >
                            <Edit className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openResetPassword(u)}
                            className="p-1.5 rounded-lg border border-[#E0EBF7] text-[#5A738E] hover:text-amber-600 hover:bg-[#F5F9FD]"
                            title="Reset Password"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleUserStatus(u)}
                            className={`p-1.5 rounded-lg border border-[#E0EBF7] hover:bg-[#F5F9FD] ${
                              u.isActive ? "text-amber-600" : "text-emerald-600"
                            }`}
                            title={u.isActive ? "Deactivate User" : "Activate User"}
                          >
                            <Power className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Tab 3: Audits */}
        {activeTab === "audits" && (
          <div className="overflow-x-auto">
            {business.auditLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5A738E]">
                No audit activities recorded for this business yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F5F9FD] border-b border-[#E0EBF7] text-[#5A738E] uppercase tracking-wider font-semibold">
                  <tr>
                    <th className="py-3 px-4">Timestamp (IST)</th>
                    <th className="py-3 px-4">Actor <AdminHelp topic="audit"/></th>
                    <th className="py-3 px-4">Module</th>
                    <th className="py-3 px-4">Action <AdminHelp topic="audit"/></th>
                    <th className="py-3 px-4">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {business.auditLogs.filter(a => matches(a.actorName, a.actorRole, a.module, a.action, a.description, a.createdAt)).map((a) => (
                    <tr key={a.id} className="hover:bg-[#F5F9FD]/60">
                      <td className="py-3 px-4 font-mono text-[#5A738E]">
                        {new Date(a.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-[#123D63] block">{a.actorName}</span>
                        <span className="text-[10px] uppercase font-bold text-[#2675C5]">{a.actorRole}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[#2675C5] font-semibold">{a.module}</td>
                      <td className="py-3 px-4 font-semibold text-[#123D63]">{a.action}</td>
                      <td className="py-3 px-4 text-[#5A738E]">{a.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Add User Modal */}
      {showAddUserModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl border border-[#D4E2F0] shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-[#123D63] text-sm">
                Add {addUserRole === "OWNER" ? "Business Owner" : "Accounting Partner"}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddUserModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {modalError}
              </div>
            )}

            <form onSubmit={handleAddUser} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#123D63] mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#123D63] mb-1">Email / Login ID *</label>
                <input
                  type="email"
                  required
                  value={addEmail}
                  onChange={(e) => {
                    setAddEmail(e.target.value);
                    setAddLoginId(e.target.value);
                  }}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#123D63] mb-1">Phone Number</label>
                <input
                  type="text"
                  value={addPhone}
                  onChange={(e) => setAddPhone(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <div>
                <div className="flex items-center gap-1"><label className="block font-semibold text-[#123D63] mb-1">Password *</label><AdminHelp topic="registrationPassword"/></div>
                <input
                  type="password"
                  required
                  value={addPassword}
                  onChange={(e) => setAddPassword(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddUserModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#E0EBF7] text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white font-semibold shadow-xs"
                >
                  {isSubmitting ? "Creating..." : "Create User"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl border border-[#D4E2F0] shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-[#123D63] text-sm">Edit User: {editingUser.name}</h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {modalError}
              </div>
            )}

            <form onSubmit={handleEditUser} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#123D63] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#123D63] mb-1">Email Address</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#123D63] mb-1">Phone Number</label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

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
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white font-semibold shadow-xs"
                >
                  {isSubmitting ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resettingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl border border-[#D4E2F0] shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-[#123D63] text-sm">
                Reset Password: {resettingUser.name}
              </h3>
              <button
                type="button"
                onClick={() => setResettingUser(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {modalError}
              </div>
            )}

            {modalSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">
                {modalSuccess}
              </div>
            )}

            <form method="post" onSubmit={handleResetPassword} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#123D63] mb-1">New Password *</label>
                <input
                  type={showResetPassword ? "text" : "password"}
                  required
                  name="newPassword"
                  autoComplete="new-password"
                  placeholder="Minimum 6 characters..."
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#123D63] mb-1">Confirm New Password *</label>
                <input
                  type={showResetPassword ? "text" : "password"}
                  required
                  name="confirmPassword"
                  autoComplete="new-password"
                  placeholder="Re-enter password..."
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={showResetPassword} onChange={event => setShowResetPassword(event.target.checked)}/>
                Show new passwords
              </label>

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
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white font-semibold shadow-xs"
                >
                  {isSubmitting ? "Updating..." : "Update Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Business Profile Modal */}
      {showEditBusinessModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl border border-[#D4E2F0] shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-[#123D63] text-sm">Edit Business Profile</h3>
              <button
                type="button"
                onClick={() => setShowEditBusinessModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {modalError}
              </div>
            )}

            <form onSubmit={handleEditBusiness} className="space-y-3 text-xs">
              <div>
                <div className="flex items-center gap-1"><label className="block font-semibold text-[#123D63] mb-1">Business Name *</label><AdminHelp topic="registration"/></div>
                <input
                  type="text"
                  required
                  value={bizName}
                  onChange={(e) => setBizName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#123D63] mb-1">Email</label>
                <input
                  type="email"
                  value={bizEmail}
                  onChange={(e) => setBizEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#123D63] mb-1">Phone</label>
                <input
                  type="text"
                  value={bizPhone}
                  onChange={(e) => setBizPhone(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#123D63] mb-1">Address</label>
                <textarea
                  rows={2}
                  value={bizAddress}
                  onChange={(e) => setBizAddress(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditBusinessModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#E0EBF7] text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white font-semibold shadow-xs"
                >
                  {isSubmitting ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
