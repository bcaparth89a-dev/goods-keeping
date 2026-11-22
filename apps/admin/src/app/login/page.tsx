"use client";

import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { apiRequest } from "@/lib/api-client";
import { Lock, User, AlertCircle, ArrowRight, ShieldCheck, CheckCircle2 } from "lucide-react";

function AdminLoginForm() {
  const searchParams = useSearchParams();

  const isLoggedOut = searchParams.get("loggedOut") === "true";
  const isExpired =
    searchParams.get("reason") === "session_expired" ||
    searchParams.get("expired") === "true";
  const returnFrom = searchParams.get("from");

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const credentials = new FormData(e.currentTarget);
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const res = await apiRequest<{
        redirectUrl: string;
        user: { name: string; role: string };
      }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          loginId: String(credentials.get("username") ?? "").trim(),
          password: String(credentials.get("password") ?? ""),
          portal: "admin",
        }),
      });

      if (res.success && res.data) {
        if (res.data.user.role !== "PLATFORM_ADMIN") {
          setErrorMessage("Access denied: Platform Administrator role required.");
          return;
        }
        const targetUrl =
          returnFrom && returnFrom.startsWith("/admin")
            ? returnFrom
            : "/admin/dashboard";
        window.location.href = targetUrl;
      } else {
        setErrorMessage(res.error || res.message || "Invalid email or password.");
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to connect to the authentication server.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F9FD] flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 text-[#123D63]">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2675C5] to-[#123D63] text-white font-bold text-xl shadow-lg shadow-[#2675C5]/25 mb-4">
          GK
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#123D63]">
          Platform Administration
        </h1>
        <p className="mt-1 text-xs text-[#5A738E]">
          Goods Keeping Central Management Console • Super Admin Gate
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-6 sm:px-10 shadow-[0_4px_20px_rgba(18,61,99,0.06)] border border-[#E0EBF7] rounded-3xl space-y-6">
          {isLoggedOut && !errorMessage && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>You have been safely signed out of Platform Administration.</span>
            </div>
          )}

          {isExpired && !errorMessage && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-800">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>Your admin session has expired. Please enter your credentials to continue.</span>
            </div>
          )}

          {errorMessage && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form method="post" className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="block text-xs font-semibold text-[#123D63] uppercase tracking-wider mb-1.5">
                Admin Email / Login ID
              </label>
              <div className="relative rounded-xl shadow-2xs">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#5A738E]">
                  <User className="h-4 w-4" />
                </div>
                <input
                  type="text"
                  required
                  name="username"
                  autoComplete="username"
                  placeholder="admin"
                  className="block w-full pl-10 pr-3.5 py-2.5 text-xs bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] placeholder-[#5A738E] focus:outline-none focus:ring-2 focus:ring-[#2675C5] focus:bg-white transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#123D63] uppercase tracking-wider mb-1.5">
                Password
              </label>
              <div className="relative rounded-xl shadow-2xs">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#5A738E]">
                  <Lock className="h-4 w-4" />
                </div>
                <input
                  type="password"
                  required
                  name="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="block w-full pl-10 pr-3.5 py-2.5 text-xs bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] placeholder-[#5A738E] focus:outline-none focus:ring-2 focus:ring-[#2675C5] focus:bg-white transition-all"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isLoading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white font-semibold text-xs shadow-md shadow-[#2675C5]/20 transition-all disabled:opacity-50 cursor-pointer"
              >
                {isLoading ? (
                  <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
                ) : (
                  <>
                    <span>Sign In to Admin Console</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-center gap-1.5 text-xs text-[#5A738E]">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>Platform Super Administrator Access Only</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F5F9FD] flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#2675C5]" />
        </div>
      }
    >
      <AdminLoginForm />
    </Suspense>
  );
}
