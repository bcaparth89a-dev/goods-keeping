"use client";

import { useState } from "react";
import { LogOut, Loader2 } from "lucide-react";
import { languagePreferenceKey, useLanguage } from "./language-selector";
import { purchaseTourPreferenceKey, salesTourPreferenceKey } from "./guided-tour";
import { apiRequest } from "@/lib/api-client";

interface LogoutButtonProps {
  className?: string;
  showText?: boolean;
}

export function LogoutButton({ className, showText = false }: LogoutButtonProps) {
  const { t } = useLanguage();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (isLoggingOut) return; // Prevent duplicate logout requests
    setIsLoggingOut(true);

    try {
      // 1. Immediately call the backend logout API with credentials: 'include'
      await apiRequest("/auth/logout", {
        method: "POST",
      });
    } catch (err) {
      console.warn("Backend logout request encountered an error:", err);
    } finally {
      // 2. Clear client-side authentication state and cached user data
      try {
        const preferences = [languagePreferenceKey, purchaseTourPreferenceKey, salesTourPreferenceKey, "goods-keeping-goods-tour", "goods-keeping-contacts-tour", "goods-keeping-flow-tour"].map((key) => [key, localStorage.getItem(key)] as const);
        localStorage.clear();
        for (const [key, value] of preferences) {
          if (value !== null) localStorage.setItem(key, value);
        }
        sessionStorage.clear();
      } catch {
        // Fallback if browser sandbox blocks storage
      }

      // 3. Clear non-httpOnly cookies just in case
      document.cookie = "gk_business_session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0";
      document.cookie = "gk_admin_session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0";

      // 4. Hard redirect to login page with loggedOut flag and timestamp to bust BFCache
      window.location.replace(`/login?loggedOut=true&t=${Date.now()}`);
    }
  };

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={isLoggingOut}
      aria-label={t("logout")}
      className={
        className ||
        "inline-flex items-center gap-1.5 p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors disabled:opacity-50"
      }
    >
      {isLoggingOut ? (
        <Loader2 className="h-4 w-4 animate-spin text-red-500" />
      ) : (
        <LogOut className="h-4 w-4" />
      )}
      {showText && (
        <span className="text-xs font-semibold">
          {t(isLoggingOut ? "loggingOut" : "logout")}
        </span>
      )}
    </button>
  );
}


