"use client";


import { PasswordAccount } from "@help/password-account";
import { AdminHelp } from "@/components/help-icon";
import { useEffect, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api-client";
import {
  UserCheck,
  ArrowLeft,
  Shield,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
} from "lucide-react";

interface AdminProfile {
  id: string;
  name: string;
  email: string;
  loginId: string;
  phone: string | null;
  role: string;
  createdAt: string;
  createdAtIST?: string;
}

export default function AdminProfilePage() {
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Profile Edit State
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Change Password State
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const fetchProfile = async () => {
    try {
      setIsLoading(true);
      const res = await apiRequest<AdminProfile>("/admin/profile");
      if (res.success && res.data) {
        setProfile(res.data);
        setName(res.data.name);
        setEmail(res.data.email);
        setPhone(res.data.phone || "");
      }
    } catch (err) {
      console.warn("Failed to load admin profile:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
  }, []);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsUpdatingProfile(true);
    setProfileSuccess(null);
    setProfileError(null);

    try {
      const res = await apiRequest("/admin/profile", {
        method: "PUT",
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
        }),
      });

      if (res.success) {
        setProfileSuccess("Admin profile updated successfully.");
        await fetchProfile();
      } else {
        setProfileError(res.error || res.message || "Failed to update profile.");
      }
    } catch (err: unknown) {
      setProfileError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setIsUpdatingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isChangingPassword) return;
    const form = e.currentTarget;
    const values = new FormData(form);
    const currentPassword = String(values.get("currentPassword") ?? "");
    const newPassword = String(values.get("newPassword") ?? "");
    const confirmPassword = String(values.get("confirmPassword") ?? "");
    setPasswordSuccess(null);
    setPasswordError(null);

    if (newPassword.length < 6) {
      setPasswordError("New password must be at least 6 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirm password do not match.");
      return;
    }

    setIsChangingPassword(true);

    try {
      const res = await apiRequest("/admin/profile/change-password", {
        method: "POST",
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });

      if (res.success) {
        setPasswordSuccess("Password changed successfully. Please remember your new password.");
        form.reset();
        setShowNewPassword(false);
      } else {
        setPasswordError(res.error || res.message || "Failed to update password.");
      }
    } catch (err: unknown) {
      setPasswordError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setIsChangingPassword(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center bg-[#F5F9FD]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#2675C5]" />
      </div>
    );
  }

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* 1. Header */}
      <div className="flex items-center justify-between pb-4 border-b border-[#E0EBF7]">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/dashboard"
            className="p-2 rounded-xl text-[#5A738E] hover:text-[#123D63] hover:bg-[#D9EEFF]/60 transition-colors"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#123D63] flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-[#2675C5]" />
              Platform Administrator Profile
             <AdminHelp topic="profile"/></h1>
            <p className="text-xs text-[#5A738E]">
              Manage your personal credentials, contact info, and security preferences
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchProfile}
          title="Refresh Profile"
          className="p-2.5 rounded-xl border border-[#E0EBF7] bg-white hover:bg-[#F5F9FD] text-[#5A738E] transition-colors"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {/* 2. Overview Banner */}
      <div className="bg-white border border-[#E0EBF7] rounded-2xl p-6 shadow-[0_2px_12px_rgba(18,61,99,0.04)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-tr from-[#2675C5] to-[#123D63] text-white flex items-center justify-center font-bold text-2xl shadow-md">
            {profile?.name ? profile.name.charAt(0).toUpperCase() : "A"}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-[#123D63]">{profile?.name}</h2>
              <span className="px-2 py-0.5 rounded-full bg-[#D9EEFF] text-[#2675C5] text-[10px] font-bold uppercase tracking-wider border border-[#2675C5]/20">
                PLATFORM_ADMIN
              </span>
            </div>
            <p className="text-xs text-[#5A738E] font-mono mt-0.5">{profile?.email}</p>
            <p className="text-[11px] text-slate-400 mt-1">
              Registered on: {profile?.createdAtIST || (profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString("en-IN") : "—")}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* 3. Profile Information Form */}
        <div className="bg-white border border-[#E0EBF7] rounded-2xl p-6 shadow-[0_2px_12px_rgba(18,61,99,0.04)] space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <Shield className="h-4 w-4 text-[#2675C5]" />
            <h3 className="font-bold text-sm text-[#123D63]">Profile Details <AdminHelp topic="profile"/></h3>
          </div>

          {profileSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{profileSuccess}</span>
            </div>
          )}

          {profileError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{profileError}</span>
            </div>
          )}

          <form onSubmit={handleUpdateProfile} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-[#123D63] mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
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
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#123D63] mb-1">
                Phone Number
              </label>
              <input
                type="text"
                placeholder="e.g. +91 98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isUpdatingProfile}
                className="w-full px-5 py-2.5 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white font-semibold shadow-xs disabled:opacity-50"
              >
                {isUpdatingProfile ? "Saving Profile..." : "Save Profile Changes"}
              </button>
            </div>
          </form>
        </div>

        {/* 4. Change Password Form */}
        <div className="bg-white border border-[#E0EBF7] rounded-2xl p-6 shadow-[0_2px_12px_rgba(18,61,99,0.04)] space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <KeyRound className="h-4 w-4 text-[#2675C5]" />
            <h3 className="font-bold text-sm text-[#123D63]">Change Password <AdminHelp topic="password"/></h3>
          </div>

          {passwordSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{passwordSuccess}</span>
            </div>
          )}

          {passwordError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{passwordError}</span>
            </div>
          )}

          <form method="post" onSubmit={handleChangePassword} className="space-y-4 text-xs">
            <PasswordAccount loginId={profile?.loginId || profile?.email}/>
            {[
              ["currentPassword", "Current Password", "current-password"],
              ["newPassword", "New Password", "new-password"],
              ["confirmPassword", "Confirm New Password", "new-password"],
            ].map(([name, label, autocomplete]) => (
              <label key={name} className="block font-semibold text-[#123D63]">
                {label} *
                {name === "newPassword" && <span className="text-[10px] text-slate-500"> (min 6 chars)</span>}
                <input
                  name={name}
                  type={showNewPassword && autocomplete === "new-password" ? "text" : "password"}
                  autoComplete={autocomplete}
                  required
                  minLength={autocomplete === "new-password" ? 6 : undefined}
                  className="mt-1 w-full px-3 py-2 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                />
              </label>
            ))}
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={showNewPassword} onChange={event => setShowNewPassword(event.target.checked)}/>
              Show new passwords
            </label>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isChangingPassword}
                className="w-full px-5 py-2.5 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white font-semibold shadow-xs disabled:opacity-50"
              >
                {isChangingPassword ? "Updating Password..." : "Change Password"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
