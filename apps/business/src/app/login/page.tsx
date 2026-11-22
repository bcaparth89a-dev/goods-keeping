"use client";

import { useRef, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { apiRequest } from "@/lib/api-client";
import { Lock, User, AlertCircle, ArrowRight, ShieldCheck, KeyRound, CheckCircle2, X } from "lucide-react";

function LoginForm() {
  const searchParams = useSearchParams();

  const isLoggedOut = searchParams.get("loggedOut") === "true";
  const isExpired =
    searchParams.get("reason") === "session_expired" ||
    searchParams.get("expired") === "true";
  const returnFrom = searchParams.get("from");

  const loginPassword = useRef<HTMLInputElement>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Forgot password modal state
  const [showForgot, setShowForgot] = useState(false);
  const [forgotLoginId, setForgotLoginId] = useState("");
  const [forgotStatus, setForgotStatus] = useState<string | null>(null);
  const [devResetToken, setDevResetToken] = useState<string | null>(null);

  // Reset password state
  const [showReset, setShowReset] = useState(false);
  const [resetToken, setResetToken] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetStatus, setResetStatus] = useState<string | null>(null);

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
          portal: "business",
        }),
      });

      if (res.success && res.data) {
        // Direct browser navigation ensures cookie transmission to server components
        const targetUrl =
          returnFrom && (returnFrom.startsWith("/owner") || returnFrom.startsWith("/partner") || returnFrom.startsWith("/activities"))
            ? returnFrom
            : res.data.redirectUrl;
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

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotStatus(null);

    try {
      const res = await apiRequest<{ requested: boolean; devToken?: string }>("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ loginId: forgotLoginId.trim() }),
      });

      if (res.success) {
        setForgotStatus("Password reset instructions recorded.");
        if (res.data?.devToken) {
          setDevResetToken(res.data.devToken);
        }
      }
    } catch (err: unknown) {
      setForgotStatus(err instanceof Error ? err.message : "Failed to process request.");
    }
  };

  const handleResetPassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    setResetStatus(null);

    try {
      const res = await apiRequest("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token: resetToken.trim(), newPassword: String(values.get("newPassword") ?? "") }),
      });

      if (res.success) {
        setResetStatus("Password successfully reset. You may now log in.");
        setTimeout(() => {
          setShowReset(false);
          setShowForgot(false);
          if (loginPassword.current) loginPassword.current.value = "";
          setShowResetPassword(false);
        }, 2000);
      } else {
        setResetStatus(res.error || "Invalid or expired token.");
      }
    } catch (err: unknown) {
      setResetStatus(err instanceof Error ? err.message : "Failed to reset password.");
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F9FD] flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 text-[#123D63]">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2675C5] to-[#123D63] text-white font-bold text-xl shadow-lg shadow-[#2675C5]/25 mb-4">
          GK
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#123D63]">
          Sign in to Business Portal
        </h1>
        <p className="mt-1 text-xs text-[#5A738E]">
          Goods Keeping • Double-Entry Mandi Accounting Engine
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-6 sm:px-10 shadow-[0_4px_20px_rgba(18,61,99,0.06)] border border-[#E0EBF7] rounded-3xl space-y-6">
          {/* Notification Banners */}
          {isLoggedOut && !errorMessage && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>You have been safely signed out. Please sign in to resume your session.</span>
            </div>
          )}

          {isExpired && !errorMessage && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-800">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>Your session has expired. Please enter your credentials to continue.</span>
            </div>
          )}

          {errorMessage && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form className="space-y-4" method="post" onSubmit={handleSubmit}>
            <div>
              <label className="block text-xs font-semibold text-[#123D63] uppercase tracking-wider mb-1.5">
                Email / Login ID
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
                  placeholder="name@business.com"
                  className="block w-full pl-10 pr-3.5 py-2.5 text-xs bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] placeholder-[#5A738E] focus:outline-none focus:ring-2 focus:ring-[#2675C5] focus:bg-white transition-all"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-[#123D63] uppercase tracking-wider">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgot(true)}
                  className="text-xs font-medium text-[#2675C5] hover:text-[#1E60A3]"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative rounded-xl shadow-2xs">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#5A738E]">
                  <Lock className="h-4 w-4" />
                </div>
                <input
                  type="password"
                  required
                  name="password"
                  autoComplete="current-password"
                  ref={loginPassword}
                  placeholder="••••••••"
                  className="block w-full pl-10 pr-3.5 py-2.5 text-xs bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] placeholder-[#5A738E] focus:outline-none focus:ring-2 focus:ring-[#2675C5] focus:bg-white transition-all"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-white font-semibold text-xs bg-[#2675C5] hover:bg-[#1E60A3] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#2675C5] shadow-md shadow-[#2675C5]/20 disabled:opacity-50 transition-all cursor-pointer"
            >
              {isLoading ? (
                <span>Authenticating...</span>
              ) : (
                <>
                  <span>Sign In to Business Portal</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <div className="border-t border-slate-100 pt-4">
            <div className="flex items-center justify-center gap-2 text-xs text-[#5A738E]">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Multi-Tenant Enterprise Isolation Protected</span>
            </div>
          </div>
        </div>
      </div>

      {/* Forgot Password Modal */}
      {showForgot && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-[#D4E2F0]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#123D63] flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#2675C5]" />
                Password Recovery
              </h3>
              <button
                onClick={() => setShowForgot(false)}
                className="text-[#5A738E] hover:text-[#123D63] p-1 rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-[#5A738E]">
              Enter your registered login ID to request password reset instructions.
            </p>

            {forgotStatus && (
              <div className="p-3 bg-blue-50 border border-blue-200 text-blue-800 text-xs rounded-xl">
                {forgotStatus}
              </div>
            )}

            {devResetToken && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
                <p className="text-xs font-semibold text-amber-800">
                  Development Mode Reset Token:
                </p>
                <code className="block p-2 bg-white rounded border border-amber-300 text-[10px] break-all text-slate-800 font-mono">
                  {devResetToken}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    setResetToken(devResetToken);
                    setShowReset(true);
                  }}
                  className="w-full py-1.5 px-3 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold"
                >
                  Use Token to Reset Password Now
                </button>
              </div>
            )}

            <form onSubmit={handleForgotPassword} className="space-y-3">
              <input
                type="text"
                required
                value={forgotLoginId}
                onChange={(e) => setForgotLoginId(e.target.value)}
                placeholder="Login ID or Email"
                className="w-full px-3.5 py-2 text-xs bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-[#2675C5] text-white rounded-xl text-xs font-semibold hover:bg-[#1E60A3]"
              >
                Request Instructions
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {showReset && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-[#D4E2F0]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#123D63] flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#2675C5]" />
                Set New Password
              </h3>
              <button
                onClick={() => setShowReset(false)}
                className="text-[#5A738E] hover:text-[#123D63] p-1 rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {resetStatus && (
              <div className="p-3 bg-blue-50 border border-blue-200 text-blue-800 text-xs rounded-xl">
                {resetStatus}
              </div>
            )}

            <form method="post" onSubmit={handleResetPassword} className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-[#5A738E] mb-1">
                  Reset Token
                </label>
                <input
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste reset token"
                  className="w-full px-3.5 py-2 text-xs bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#5A738E] mb-1">
                  New Password (min 6 characters)
                </label>
                <input
                  type={showResetPassword ? "text" : "password"}
                  required
                  minLength={6}
                  name="newPassword"
                  autoComplete="new-password"
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2 text-xs bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl"
                />
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={showResetPassword} onChange={event => setShowResetPassword(event.target.checked)} />
                Show new password
              </label>

              <button
                type="submit"
                className="w-full py-2.5 bg-[#2675C5] text-white rounded-xl text-xs font-semibold hover:bg-[#1E60A3]"
              >
                Update Password
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function BusinessLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F5F9FD] flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#2675C5]" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
