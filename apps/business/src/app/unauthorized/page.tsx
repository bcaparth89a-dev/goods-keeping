import Link from "next/link";
import { ShieldAlert, ArrowLeft } from "lucide-react";

export default function UnauthorizedPage() {
  return (
    <div className="min-h-screen bg-[#F5F9FD] flex flex-col items-center justify-center p-6 text-[#123D63]">
      <div className="max-w-md w-full bg-white border border-[#E0EBF7] rounded-3xl shadow-[0_4px_24px_rgba(18,61,99,0.06)] p-8 text-center space-y-5">
        <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 border border-amber-200">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold text-[#123D63]">Access Restricted</h1>
        <p className="text-xs text-[#5A738E] leading-relaxed">
          You do not have the required role or page-level permission to access this resource. Please contact your business owner to request permission.
        </p>
        <div className="pt-2">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#2675C5] hover:bg-[#1E60A3] rounded-xl shadow-md shadow-[#2675C5]/20 transition-all"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
