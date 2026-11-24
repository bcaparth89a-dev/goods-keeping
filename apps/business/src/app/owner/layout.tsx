"use client";
import { InstructionsGate } from "@/components/instructions-gate";
import { BrandLogo } from "@/shared/brand-logo";

import { MaintenanceNotice } from "@/components/maintenance-notice";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiRequest, ApiError } from "@/lib/api-client";
import { BusinessNavbar } from "@/components/navbar";
import { AlertCircle, RefreshCw, LogIn } from "lucide-react";
import { OwnerContext, type UserProfile, type BusinessProfile } from "@/context/owner-context";

export default function OwnerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [business, setBusiness] = useState<BusinessProfile | null>(null);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function verifyOwnerAuth() {
      try {
        setIsChecking(true);
        setErrorMessage(null);

        const res = await apiRequest<{
          user: UserProfile;
          business: BusinessProfile;
        }>("/auth/me");

        if (!isMounted) return;

        if (!res.success || !res.data) {
          setIsAuthorized(false);
          window.location.href = "/login?reason=session_expired";
          return;
        }

        const { user: userData, business: businessData } = res.data;

        const isUserDeactivated = userData.isActive === false;
        const isBusinessDeactivated =
          !businessData ||
          businessData.isActive === false ||
          businessData.status === "SUSPENDED" ||
          businessData.status === "INACTIVE";

        if (isUserDeactivated || isBusinessDeactivated) {
          setIsAuthorized(false);
          router.replace("/account-disabled");
          return;
        }

        if (userData.role === "OWNER") {
          setUser(userData);
          setBusiness(businessData);
          setIsAuthorized(true);
        } else if (userData.role === "ACCOUNTING_PARTNER") {
          setIsAuthorized(false);
          router.replace("/partner/dashboard");
        } else {
          setIsAuthorized(false);
          router.replace("/unauthorized");
        }
      } catch (err: unknown) {
        if (!isMounted) return;
        setIsAuthorized(false);

        if (err instanceof ApiError && (err.statusCode === 401 || err.statusCode === 403)) {
          window.location.href = "/login?reason=session_expired";
        } else {
          setErrorMessage(
            err instanceof Error ? err.message : "Unable to establish secure connection with Goods Keeping backend."
          );
        }
      } finally {
        if (isMounted) {
          setIsChecking(false);
        }
      }
    }

    verifyOwnerAuth();

    // Prevent BFCache from revealing protected content on browser Back
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        window.location.reload();
      }
    };
    window.addEventListener("pageshow", handlePageShow);

    return () => {
      isMounted = false;
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [router]);

  // Network / server connection error fallback (never leaves user stuck)
  if (errorMessage && !isAuthorized) {
    return (
      <div className="min-h-screen bg-[#F5F9FD] flex flex-col items-center justify-center p-6 text-center text-[#123D63] space-y-4">
        <div className="h-12 w-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center shadow-sm">
          <AlertCircle className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-bold">Session Verification Interrupted</h2>
          <p className="text-xs text-[#5A738E] max-w-md">{errorMessage}</p>
        </div>
        <div className="flex items-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white text-xs font-semibold shadow-sm transition-all"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry Connection
          </button>
          <button
            type="button"
            onClick={() => {
              window.location.href = "/login?loggedOut=true";
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#D4E2F0] hover:bg-slate-50 text-[#123D63] text-xs font-semibold transition-all"
          >
            <LogIn className="h-3.5 w-3.5" />
            Sign In Again
          </button>
        </div>
      </div>
    );
  }

  if (isChecking || !isAuthorized) {
    return (
      <div className="min-h-screen bg-[#F5F9FD] flex flex-col items-center justify-center text-[#123D63] space-y-4">
        <BrandLogo variant="icon" className="h-16 w-16 rounded-xl bg-white" />
        <p className="text-xs text-[#5A738E] font-mono tracking-wider uppercase">
          Verifying Business Owner Session...
        </p>
      </div>
    );
  }

  return (
    <OwnerContext.Provider value={{ user, business }}>
      <InstructionsGate key={user?.id+"."+business?.id} owner={true}>
      <BusinessNavbar user={user} business={business}>
        {business&&user&&<MaintenanceNotice key={business.id+"."+user.id} business={business.id} user={user.id}/>}
        {children}
      </BusinessNavbar>
      </InstructionsGate>
    </OwnerContext.Provider>
  );
}
