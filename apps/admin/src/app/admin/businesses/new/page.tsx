"use client";


import { AdminHelp } from "@/components/help-icon";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest, ApiError } from "@/lib/api-client";
import {
  Building2,
  User,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Users2,
} from "lucide-react";

interface UserFormEntry {
  name: string;
  email: string;
  loginId?: string;
  password: string;
  phone?: string;
  showPassword?: boolean;
}

export default function RegisterBusinessPage() {
  const router = useRouter();

  // Business Profile Fields
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");

  // Dynamic Owners List (At least 1 required)
  const [owners, setOwners] = useState<UserFormEntry[]>([
    { name: "", email: "", password: "", phone: "", showPassword: false },
  ]);

  // Dynamic Accounting Partners List (Optional, can be 0 or more)
  const [partners, setPartners] = useState<UserFormEntry[]>([]);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Owner List Handlers
  const handleAddOwner = () => {
    setOwners((prev) => [
      ...prev,
      { name: "", email: "", password: "", phone: "", showPassword: false },
    ]);
  };

  const handleRemoveOwner = (index: number) => {
    if (owners.length <= 1) {
      alert("At least one Business Owner is required.");
      return;
    }
    setOwners((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpdateOwner = (index: number, field: keyof UserFormEntry, value: string | boolean) => {
    setOwners((prev) =>
      prev.map((o, i) => (i === index ? { ...o, [field]: value } : o))
    );
    if (fieldErrors[`owner_${index}_${field}`] || fieldErrors[`owners.${index}.${field}`]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[`owner_${index}_${field}`];
        delete next[`owners.${index}.${field}`];
        return next;
      });
    }
  };

  // Partner List Handlers
  const handleAddPartner = () => {
    setPartners((prev) => [
      ...prev,
      { name: "", email: "", password: "", phone: "", showPassword: false },
    ]);
  };

  const handleRemovePartner = (index: number) => {
    setPartners((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpdatePartner = (index: number, field: keyof UserFormEntry, value: string | boolean) => {
    setPartners((prev) =>
      prev.map((p, i) => (i === index ? { ...p, [field]: value } : p))
    );
    if (fieldErrors[`partner_${index}_${field}`] || fieldErrors[`accountingPartners.${index}.${field}`]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[`partner_${index}_${field}`];
        delete next[`accountingPartners.${index}.${field}`];
        return next;
      });
    }
  };

  // Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage(null);
    setFieldErrors({});

    // Client-side validations
    const errors: Record<string, string> = {};
    if (!name.trim()) errors.name = "Business name is required.";
    if (!code.trim()) errors.code = "Business code is required.";

    owners.forEach((o, i) => {
      if (!o.name.trim()) errors[`owner_${i}_name`] = "Owner name is required.";
      if (!o.email.trim()) errors[`owner_${i}_email`] = "Owner email is required.";
      if (!o.password || o.password.length < 6) {
        errors[`owner_${i}_password`] = "Password must be at least 6 characters.";
      }
    });

    partners.forEach((p, i) => {
      if (!p.name.trim()) errors[`partner_${i}_name`] = "Partner name is required.";
      if (!p.email.trim()) errors[`partner_${i}_email`] = "Partner email is required.";
      if (!p.password || p.password.length < 6) {
        errors[`partner_${i}_password`] = "Password must be at least 6 characters.";
      }
    });

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setErrorMessage("Please complete all required fields highlighted below.");
      setIsLoading(false);
      return;
    }

    const payload = {
      name: name.trim(),
      code: code.trim().toUpperCase(),
      email: email.trim() || undefined,
      phone: phone.trim() || undefined,
      address: address.trim() || undefined,
      owners: owners.map((o) => ({
        name: o.name.trim(),
        email: o.email.trim(),
        loginId: o.email.trim(),
        password: o.password,
        phone: o.phone?.trim() || undefined,
      })),
      accountingPartners:
        partners.length > 0
          ? partners.map((p) => ({
              name: p.name.trim(),
              email: p.email.trim(),
              loginId: p.email.trim(),
              password: p.password,
              phone: p.phone?.trim() || undefined,
            }))
          : undefined,
    };

    try {
      const res = await apiRequest<{ id: string }>("/admin/businesses", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (res.success && res.data) {
        router.push(`/admin/businesses/${res.data.id}`);
      } else {
        setErrorMessage(res.error || res.message || "Failed to register business.");
      }
    } catch (err: unknown) {
      if (err instanceof ApiError && err.statusCode === 422) {
        setErrorMessage("Validation error: please check required fields.");
      } else {
        setErrorMessage(err instanceof Error ? err.message : "Failed to register business.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* 1. Header Bar */}
      <div className="flex items-center gap-3 pb-4 border-b border-[#E0EBF7]">
        <Link
          href="/admin/businesses"
          className="p-2 rounded-xl text-[#5A738E] hover:text-[#123D63] hover:bg-[#D9EEFF]/60 transition-colors"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#123D63] flex items-center gap-2">
            <Building2 className="h-5 w-5 text-[#2675C5]" />
            Register New Business Organization
           <AdminHelp topic="registration"/></h1>
          <p className="text-xs text-[#5A738E]">
            Provision tenant isolated business profile with unlimited Owners &amp; Accounting Partners
          </p>
        </div>
      </div>

      {errorMessage && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-start gap-3 text-xs">
          <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Step 1: Organization Details Card */}
        <div className="bg-white rounded-2xl border border-[#E0EBF7] p-6 sm:p-8 shadow-[0_2px_12px_rgba(18,61,99,0.04)] space-y-5">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="h-8 w-8 rounded-lg bg-[#D9EEFF] text-[#2675C5] flex items-center justify-center font-bold text-xs">
              1
            </div>
            <div>
              <h2 className="font-bold text-[#123D63] text-sm">Organization Information</h2>
              <p className="text-[11px] text-[#5A738E]">Basic profile &amp; unique tenant identifier code</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <div className="flex items-center gap-1"><label className="block font-semibold text-[#123D63] mb-1.5">
                Business Name *
              </label><AdminHelp topic="registration"/></div>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Pronix Fruit Trading Co."
                className="w-full px-3.5 py-2.5 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
              />
              {fieldErrors.name && (
                <span className="text-[11px] text-red-600 mt-1 block">{fieldErrors.name}</span>
              )}
            </div>

            <div>
              <div className="flex items-center gap-1"><label className="block font-semibold text-[#123D63] mb-1.5">
                Business Code * (Unique)
              </label><AdminHelp topic="code"/></div>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. PRONIX_MANDI"
                className="w-full px-3.5 py-2.5 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
              />
              {fieldErrors.code && (
                <span className="text-[11px] text-red-600 mt-1 block">{fieldErrors.code}</span>
              )}
            </div>

            <div>
              <div className="flex items-center gap-1"><label className="block font-semibold text-[#123D63] mb-1.5">
                Business Email
              </label><AdminHelp topic="businessContact"/></div>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="contact@pronix.com"
                className="w-full px-3.5 py-2.5 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
              />
            </div>

            <div>
              <div className="flex items-center gap-1"><label className="block font-semibold text-[#123D63] mb-1.5">
                Business Phone
              </label><AdminHelp topic="businessContact"/></div>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 9876543210"
                className="w-full px-3.5 py-2.5 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center gap-1"><label className="block font-semibold text-[#123D63] mb-1.5">
                Mandi / Business Address
              </label><AdminHelp topic="businessContact"/></div>
              <textarea
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Mandi Yard Stall No. 42, Market Yard..."
                className="w-full px-3.5 py-2.5 bg-[#F5F9FD] border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
              />
            </div>
          </div>
        </div>

        {/* Step 2: Business Owners (Multiple) */}
        <div className="bg-white rounded-2xl border border-[#E0EBF7] p-6 sm:p-8 shadow-[0_2px_12px_rgba(18,61,99,0.04)] space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-[#D9EEFF] text-[#2675C5] flex items-center justify-center font-bold text-xs">
                2
              </div>
              <div>
                <h2 className="font-bold text-[#123D63] text-sm">Business Owners</h2>
                <p className="text-[11px] text-[#5A738E]">
                  Full administrative &amp; financial permissions (At least 1 required)
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAddOwner}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#2675C5]/30 bg-[#EDF6FD] hover:bg-[#D9EEFF] text-[#2675C5] font-semibold text-xs transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Another Owner</span>
            </button>
          </div>

          <div className="space-y-4">
            {owners.map((owner, idx) => (
              <div
                key={idx}
                className="p-4 rounded-xl border border-[#E0EBF7] bg-[#F5F9FD]/60 space-y-3 relative group"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#123D63] flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5 text-[#2675C5]" />
                    Owner #{idx + 1}
                  </span>
                  {owners.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveOwner(idx)}
                      className="p-1 rounded-lg text-slate-400 hover:text-red-600 transition-colors"
                      title="Remove owner"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#5A738E] mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={owner.name}
                      onChange={(e) => handleUpdateOwner(idx, "name", e.target.value)}
                      placeholder="e.g. Shivam Pawar"
                      className="w-full px-3 py-2 bg-white border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center gap-1"><label className="block text-[11px] font-semibold text-[#5A738E] mb-1">
                      Email Address (Login ID) *
                    </label><AdminHelp topic="loginId"/></div>
                    <input
                      type="email"
                      required
                      value={owner.email}
                      onChange={(e) => handleUpdateOwner(idx, "email", e.target.value)}
                      placeholder="owner@pronix.com"
                      className="w-full px-3 py-2 bg-white border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center gap-1"><label className="block text-[11px] font-semibold text-[#5A738E] mb-1">
                      Password *
                    </label><AdminHelp topic="registrationPassword"/></div>
                    <div className="relative">
                      <input
                        type={owner.showPassword ? "text" : "password"}
                        required
                        value={owner.password}
                        onChange={(e) => handleUpdateOwner(idx, "password", e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3 py-2 pr-9 bg-white border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                      />
                      <button
                        type="button"
                        onClick={() => handleUpdateOwner(idx, "showPassword", !owner.showPassword)}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                      >
                        {owner.showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#5A738E] mb-1">
                      Phone Number (Optional)
                    </label>
                    <input
                      type="text"
                      value={owner.phone}
                      onChange={(e) => handleUpdateOwner(idx, "phone", e.target.value)}
                      placeholder="+91 9876543210"
                      className="w-full px-3 py-2 bg-white border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Step 3: Accounting Partners (Multiple, Optional) */}
        <div className="bg-white rounded-2xl border border-[#E0EBF7] p-6 sm:p-8 shadow-[0_2px_12px_rgba(18,61,99,0.04)] space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-[#D9EEFF] text-[#2675C5] flex items-center justify-center font-bold text-xs">
                3
              </div>
              <div>
                <h2 className="font-bold text-[#123D63] text-sm">Accounting Partners (Optional)</h2>
                <p className="text-[11px] text-[#5A738E]">
                  Accountants, bookkeepers &amp; mandi Munshis governed by permissions
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAddPartner}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E0EBF7] bg-[#F5F9FD] hover:bg-[#D9EEFF]/40 text-[#123D63] font-semibold text-xs transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Accounting Partner</span>
            </button>
          </div>

          {partners.length === 0 ? (
            <div className="text-center py-6 text-xs text-[#5A738E]">
              No accounting partners added yet. You can add them now or create them later from the Business Details page.
            </div>
          ) : (
            <div className="space-y-4">
              {partners.map((partner, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl border border-[#E0EBF7] bg-[#F5F9FD]/60 space-y-3 relative group"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#123D63] flex items-center gap-1.5">
                      <Users2 className="h-3.5 w-3.5 text-purple-600" />
                      Partner #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemovePartner(idx)}
                      className="p-1 rounded-lg text-slate-400 hover:text-red-600 transition-colors"
                      title="Remove partner"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#5A738E] mb-1">
                        Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={partner.name}
                        onChange={(e) => handleUpdatePartner(idx, "name", e.target.value)}
                        placeholder="e.g. Umesh Pawar"
                        className="w-full px-3 py-2 bg-white border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center gap-1"><label className="block text-[11px] font-semibold text-[#5A738E] mb-1">
                        Email Address (Login ID) *
                      </label><AdminHelp topic="loginId"/></div>
                      <input
                        type="email"
                        required
                        value={partner.email}
                        onChange={(e) => handleUpdatePartner(idx, "email", e.target.value)}
                        placeholder="partner@pronix.com"
                        className="w-full px-3 py-2 bg-white border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center gap-1"><label className="block text-[11px] font-semibold text-[#5A738E] mb-1">
                        Password *
                      </label><AdminHelp topic="registrationPassword"/></div>
                      <div className="relative">
                        <input
                          type={partner.showPassword ? "text" : "password"}
                          required
                          value={partner.password}
                          onChange={(e) => handleUpdatePartner(idx, "password", e.target.value)}
                          placeholder="••••••••"
                          className="w-full px-3 py-2 pr-9 bg-white border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                        />
                        <button
                          type="button"
                          onClick={() => handleUpdatePartner(idx, "showPassword", !partner.showPassword)}
                          className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                        >
                          {partner.showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#5A738E] mb-1">
                        Phone Number (Optional)
                      </label>
                      <input
                        type="text"
                        value={partner.phone}
                        onChange={(e) => handleUpdatePartner(idx, "phone", e.target.value)}
                        placeholder="+91 9876543210"
                        className="w-full px-3 py-2 bg-white border border-[#E0EBF7] rounded-xl text-[#123D63] focus:outline-none focus:ring-2 focus:ring-[#2675C5]"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Submit Actions Bar */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Link
            href="/admin/businesses"
            className="px-5 py-2.5 rounded-xl border border-[#E0EBF7] bg-white hover:bg-slate-50 text-slate-600 font-semibold text-xs transition-colors"
          >
            Cancel
          </Link>

          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white font-semibold text-xs shadow-md shadow-[#2675C5]/20 transition-all disabled:opacity-50"
          >
            {isLoading ? (
              <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            <span>{isLoading ? "Provisioning..." : "Create Organization & Accounts"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
