"use client";

import { useEditVerification } from "@/components/edit-verification";
import { useLanguage } from "@/components/language-selector";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPurchaseInvoiceById } from "@/lib/purchase-entry-api";
import Link from "next/link";
import { Lock, ArrowLeft } from "lucide-react";
import { useOwnerContext } from "@/context/owner-context";
import type { InvoiceModule } from "@/types/purchase";
import { usePartnerContext } from "@/context/partner-context";
import { PurchaseEntryForm } from "@/components/purchases/purchase-entry-form";

export function InvoiceEntryPage({ role, module }: { role: "owner" | "partner"; module: InvoiceModule }) {
  const { t } = useLanguage();
  const owner = useOwnerContext();
  const partner = usePartnerContext();
  const context = role === "owner" ? owner : partner;
  const isSale = module === "sales";
  const base = "/" + role + "/" + module + "/entries";
  const business = context?.business;
  const user = context?.user;
  const canCreate = role === "owner" || partner?.permissions.includes(module + ":create");

  const [replaceId, setReplaceId] = useState<string | null | undefined>(undefined);
  useEffect(() => setReplaceId(new URLSearchParams(window.location.search).get("replace")), []);
  const canReplace = role === "owner" || (partner.permissions.includes(module + ":edit") && partner.permissions.includes(module + ":view"));
  const { verify, prompt } = useEditVerification();
  const [unlocked, setUnlocked] = useState(false);
  useEffect(() => {
    if (replaceId && canCreate && canReplace) void verify(() => setUnlocked(true));
  }, [replaceId, canCreate, canReplace, verify]);
  const original = useQuery({
    queryKey: ["replacement-invoice", business?.id, user?.id, module, replaceId],
    enabled: Boolean(replaceId && canCreate && canReplace && unlocked),
    queryFn: async () => {
      const { data } = await getPurchaseInvoiceById(replaceId!, module);
      if (!data || data.status !== "COMPLETED" || !(data._count?.inventoryLots || data._count?.inventoryAllocations)) throw Error("Invoice is not replaceable");
      return data;
    },
  });

  if (!canCreate || (replaceId && !canReplace)) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="h-14 w-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto shadow-xs border border-amber-200">
          <Lock className="h-7 w-7" />
        </div>
        <h2 className="text-xl font-bold text-[#123D63]">
          {t(isSale ? "salesDenied" : "denied")}
        </h2>
        <p className="text-xs text-[#5A738E] leading-relaxed max-w-md mx-auto">
          {t(isSale ? "salesDeniedDetail" : "deniedDetail")}
        </p>
        <div className="pt-2">
          <Link
            href="/partner/dashboard"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2675C5] text-white text-xs font-semibold shadow-xs"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t("dashboard")}</span>
          </Link>
        </div>
      </div>
    );
  }

  if (!business?.id || !user?.id || replaceId === undefined) return null;
  if (replaceId && !unlocked) return <section className="entry-panel mx-auto mt-6 max-w-xl space-y-2 p-4">
    {prompt}
    <p>{t("editVerifyPrompt")}</p>
    <button type="button" className="entry-button entry-button-primary" onClick={() => void verify(() => setUnlocked(true))}>{t("editVerify")}</button>
  </section>;
  if (replaceId && original.isPending) return <p className="p-6">{t("masterLoading")}</p>;
  if (replaceId && original.isError) return <p role="alert" className="p-6">{t("invoiceError")}</p>;
  const draftKey = "gk:invoice-draft:v1:" + business.id + ":" + user.id + ":" + module + (replaceId ? ":" + replaceId + (!isSale ? ":" + original.data?.updatedAt : "") : "");

  return (
    <div className="invoice-page mx-auto max-w-[1536px] px-3 py-3 sm:px-5 sm:py-5 lg:px-6">
      <PurchaseEntryForm
        key={draftKey}
        draftKey={draftKey}
        replacesId={replaceId ?? undefined}
        originalInvoiceDate={original.data?.invoiceDate}
        originalSerialNumber={original.data?.serialNumber}
        originalInvoiceNumber={original.data?.invoiceNumber}
        originalUpdatedAt={original.data?.updatedAt}
        initialRows={original.data?.lines.map((line) => ({
          ...line,
          carateDetails: line.carateDetails ?? undefined,
          note: line.note ?? "",
          amount: Number(line.amount),
          plannedRate: line.inventoryLot?.sellingRate ?? line.sellingRate ?? undefined,
          plannedPer: line.inventoryLot?.sellingPer ?? line.sellingPer ?? undefined,
          overrideRate: isSale && Boolean(line.inventoryAllocations?.[0]?.overrideReason) && (role === "owner" || partner.permissions.includes("sales:price_override")),
          overrideReason: line.inventoryAllocations?.[0]?.overrideReason ?? undefined,
        }))}
        canViewInvoice={role === "owner" || partner.permissions.includes(module + ":view")}
        canOverrideSaleRate={role === "owner" || partner?.permissions.includes("sales:price_override")}
        module={module}
        businessName={business?.name}
        businessCode={business?.code}
        viewInvoiceUrlPrefix={base}
      />
    </div>
  );
}

