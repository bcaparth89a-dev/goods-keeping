"use client";
import { BrandLogo } from "@/shared/brand-logo";

import { SaleInvoiceActions } from "./sale-invoice-actions";
import { HelpIcon } from "@/components/help-icon";
import { useLanguage } from "@/components/language-selector";
import { useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { useEffect, useState } from "react";
import { useEditVerification } from "@/components/edit-verification";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  Printer,
  ArrowLeft,
  PlusCircle,
  AlertCircle,
  Loader2,
  Lock,
} from "lucide-react";
import { usePartnerContext } from "@/context/partner-context";
import type { InvoiceModule } from "@/types/purchase";
import { getPurchaseInvoiceById } from "@/lib/purchase-entry-api";
import { PurchaseInvoice } from "@/types/purchase";
import { formatINR, formatDateIST, formatTimeIST } from "@/lib/purchase-calculations";

export function InvoiceDetailPage({ role, module }: { role: "owner" | "partner"; module: InvoiceModule }) {
  const queryClient = useQueryClient();
  const { verify, prompt } = useEditVerification();
  const router = useRouter();
  const partner = usePartnerContext();
  const canView = role === "owner" || Boolean(partner?.permissions.includes(module + ":view"));
  const isSale = module === "sales";
  const entryHref = "/" + role + "/" + module + "/entries/new";
  const { language, t } = useLanguage();
  const params = useParams();
  const invoiceId = params?.id as string;

  const [updated, setUpdated] = useState(false);
  useEffect(() => setUpdated(new URLSearchParams(window.location.search).get("updated") === "1"), [invoiceId]);
  const [invoice, setInvoice] = useState<PurchaseInvoice | null>(null);
  const [reversing, setReversing] = useState(false);
  const [reversalError, setReversalError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadInvoice() {
      if (!invoiceId || !canView) return;
      try {
        setLoading(true);
        setError(null);
        const res = await getPurchaseInvoiceById(invoiceId, module);
        if (!isMounted) return;

        if (res.success && res.data) {
          setInvoice(res.data);
        } else {
          setError(res.message || "Failed to load purchase invoice.");
        }
      } catch (err: unknown) {
        if (!isMounted) return;
        setError(
          err instanceof Error ? err.message : "Unable to fetch purchase invoice details."
        );
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadInvoice();

    return () => {
      isMounted = false;
    };
  }, [invoiceId, canView, module]);

  useEffect(() => {
    if (!invoice || !window.location.hash.startsWith("#sale-line-")) return;
    const line = document.getElementById(window.location.hash.slice(1));
    line?.scrollIntoView({block:"center"});
    line?.focus({preventScroll:true});
  }, [invoice]);

  const tracked = Boolean(invoice?._count?.inventoryLots || invoice?._count?.inventoryAllocations);
  const canEdit = role === "owner" || (partner.permissions.includes(module + ":create") && partner.permissions.includes(module + ":edit"));
  const canCancel = role === "owner" || partner.permissions.includes(module + ":delete");

  async function reverse() {
    if (reversing || !window.confirm(t("stockCancelConfirm"))) return;
    setReversing(true);
    setReversalError("");
    try {
      await apiRequest("/" + module + "/" + encodeURIComponent(invoiceId) + "/cancel", { method: "POST" });
      setInvoice(previous => previous ? { ...previous, status: "CANCELLED" } : previous);
      for (const key of ["entry-history", "sale-stock", "goods-flow", "master-options", "inventory-overview"]) void queryClient.invalidateQueries({ queryKey: [key] });
    } catch (err) {
      setReversalError(err instanceof Error ? err.message : t("masterFailure"));
    } finally {
      setReversing(false);
    }
  }

  if (!canView) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="h-14 w-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto shadow-xs border border-amber-200">
          <Lock className="h-7 w-7" />
        </div>
        <h2 className="text-xl font-bold text-[#123D63]">
          {t("viewDenied")}
        </h2>
        <p className="text-xs text-[#5A738E] leading-relaxed max-w-md mx-auto">
          {t("viewDeniedDetail")}
        </p>
        <Link
          href="/partner/dashboard"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2675C5] text-white text-xs font-semibold"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t("dashboard")}</span>
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8 py-20 flex flex-col items-center justify-center text-center space-y-4">
        <Loader2 className="h-10 w-10 text-[#2675C5] animate-spin" />
        <p className="text-xs text-[#5A738E] font-mono tracking-wider uppercase">
          {t("loadingInvoice")} #{invoiceId}
        </p>
      </div>
    );
  }

  if (error || !invoice) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="h-12 w-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto shadow-xs">
          <AlertCircle className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-bold text-[#123D63]">{t("unavailableInvoice")}</h2>
        <p className="text-xs text-[#5A738E]">{t("invoiceError")}{error && <span lang="en" className="block">{error}</span>}</p>
        <Link
          href={role === "owner" ? entryHref : "/partner/dashboard"}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2675C5] text-white text-xs font-semibold"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t(role === "partner" ? "dashboard" : isSale ? "backToSales" : "backToPurchase")}</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {prompt}
      {updated && <p role="status" className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-800 print:hidden">{t("purchaseUpdateSuccess")}</p>}
      {!!invoice.costAdjustments?.length && <section className="entry-panel space-y-2 p-3 print:hidden" aria-labelledby="purchase-cost-audit">
        <h2 id="purchase-cost-audit" className="font-semibold text-[#123D63]">{t("purchaseCostAudit")}</h2>
        <p className="text-sm text-slate-600">{t("purchaseCostAuditExplanation")}</p>
        <div className="overflow-x-auto">
          <table className="entry-data-table min-w-[670px]">
            <thead><tr>{(["date", "row", "purchaseRate", "purchaseCostAuditDelta", "inventorySoldCost", "inventoryWastageCost", "purchaseCostAuditVariance"] as const)
              .map(label => <th key={label} scope="col">{t(label)}</th>)}</tr></thead>
            <tbody>{invoice.costAdjustments.map((adjustment, index) => {
              const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
              return <tr key={adjustment.createdAt + "-" + index} className="tabular-nums">
                <td>{formatDateIST(new Date(adjustment.createdAt))} · {adjustment.actorName}</td>
                <td>{adjustment.row}</td><td>{money.format(Number(adjustment.beforeRate))} → {money.format(Number(adjustment.afterRate))}</td>
                {[adjustment.inventoryDelta, adjustment.saleCost, adjustment.wastageCost, adjustment.invoiceVariance]
                  .map((value, cell) => <td key={cell}>{money.format(Number(value))}</td>)}
              </tr>;
            })}</tbody>
          </table>
        </div>
      </section>}
      {isSale && <div className="entry-panel flex flex-wrap gap-4 p-3 text-xs">
        {(["CHINA","MARKA"] as const).map(type=>{
          const total = (direction:"given"|"received") => invoice.lines.reduce((sum,line)=>{
            const detail = line.carateDetails?.[direction];
            return sum + (detail?.type === type ? detail.quantity : 0);
          },0);
          return <p key={type}><strong>{t(`carate${type}`)}</strong> · {t("carateGivenTotal")} {total("given")} · {t("carateReceivedTotal")} {total("received")}</p>;
        })}
      </div>}
      {(isSale || invoice.replacesId || invoice.replacedBy) && <div className="flex flex-wrap gap-2 print:hidden">
        {isSale && <Link className="entry-button" href={"/"+role+"/carates?invoiceId="+invoice.id}>{t("carateManagement")}</Link>}
        {invoice.replacesId && <Link className="entry-button" href={entryHref.replace(/new$/, invoice.replacesId)}>{t("editOriginal")}</Link>}{invoice.replacesId && <HelpIcon topic="editOriginal"/>}
        {invoice.replacedBy && <Link className="entry-button" href={entryHref.replace(/new$/, invoice.replacedBy.id)}>{t("editCorrected")}</Link>}{invoice.replacedBy && <HelpIcon topic="editCorrected"/>}
      </div>}
      {/* Top Action Bar (Hidden during printing) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3">
          <Link
            href={entryHref}
            className="p-2 rounded-xl border border-[#D4E2F0] hover:bg-white text-[#123D63] transition-colors"
            aria-label={t(isSale ? "backToSales" : "backToPurchase")}
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-[#123D63] flex items-center gap-2">
              <span>{t(isSale ? "salesInvoice" : "purchaseInvoice")} {invoice.invoiceNumber ?? "#" + invoice.serialNumber}</span>
              <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                {invoice.status === "COMPLETED" ? t("completed") : invoice.status === "DRAFT" ? t("draft") : invoice.status === "CANCELLED" ? t("cancelled") : invoice.status}
              </span>
            </h1>
            <p className="text-xs text-[#5A738E] font-mono truncate max-w-md">
              {t("invoiceId")} · {invoice.id}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isSale && tracked && (role === "owner" || partner.permissions.includes("inventory:view")) && <Link className="entry-button"
            href={"/" + role + "/balance-items?invoice=" + invoice.id}>{t("balanceItems")}</Link>}
          {tracked && invoice.status === "COMPLETED" && canEdit && <button type="button" className="entry-button" onClick={() => void verify(() => router.push(entryHref + "?replace=" + invoice.id))}>{t("stockEditInvoice")}</button>}
          {tracked && invoice.status === "COMPLETED" && canCancel && <button type="button" className="entry-button" disabled={reversing} onClick={() => void verify(() => { void reverse(); })}>{t("stockCancel")}</button>}
          {isSale ? <SaleInvoiceActions id={invoice.id} number={invoice.invoiceNumber} /> : <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2675C5] hover:bg-[#1E60A3] text-white text-xs font-bold shadow-md shadow-[#2675C5]/20 transition-all cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            <span>{t("printInvoice")}</span>
          </button>}

          <Link
            href={entryHref}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#2675C5]/30 bg-[#EDF6FD] hover:bg-[#D9EEFF] text-[#2675C5] text-xs font-semibold transition-colors"
          >
            <PlusCircle className="h-4 w-4" />
            <span>{t("newEntry")}</span>
          </Link>
        </div>
      </div>

      {reversalError && <p role="alert" className="text-sm text-red-700 print:hidden">{reversalError}</p>}

      {/* Printable Invoice Container */}
      <div className="bg-white border border-[#E0EBF7] rounded-2xl p-6 sm:p-8 shadow-[0_2px_12px_rgba(18,61,99,0.04)] print:border-none print:shadow-none print:p-0 space-y-6">
        
        <div className="flex items-center justify-end gap-2 text-xs text-slate-600"><BrandLogo variant="icon" className="h-8 w-8" decorative/>Generated with Goods Keeping</div>
        {/* Header: Business & Invoice Details */}
        <div className="flex flex-col sm:flex-row items-start justify-between gap-6 pb-6 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">

              <div>
                <h2 className="text-xl font-bold text-[#123D63]">
                  {invoice.business?.name || t("business")}
                </h2>
                <div className="flex items-center gap-2 text-xs text-[#5A738E]">
                  <span>{t("code")} · {invoice.business?.code}</span>
                  {invoice.business?.phone && <span>· {t("phone")} {invoice.business.phone}</span>}
                </div>
              </div>
            </div>
            {invoice.business?.address && (
              <p className="text-xs text-[#5A738E] pt-1 max-w-md">{invoice.business.address}</p>
            )}
          </div>

          <div className="bg-[#F5F9FD] p-4 rounded-xl border border-[#E0EBF7] space-y-1 text-xs min-w-[220px]">
            <div className="flex justify-between">
              <span className="text-[#5A738E]">{t("serial")}</span>
              <span className="font-bold font-mono text-[#123D63]">{invoice.invoiceNumber ?? "#" + invoice.serialNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5A738E]">{t("date")}</span>
              <span className="font-mono font-semibold text-[#123D63]">
                {formatDateIST(new Date(invoice.invoiceDate))}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5A738E]">{t("day")}</span>
              <span className="font-semibold text-[#123D63]">{language === "en" ? invoice.dayName : new Intl.DateTimeFormat(language, { weekday: "long", timeZone: "Asia/Kolkata" }).format(new Date(invoice.invoiceDate))}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5A738E]">{t("recorded")}</span>
              <span className="font-mono text-[#5A738E]">
                {formatTimeIST(new Date(invoice.createdTimestamp ?? invoice.createdAt))}
              </span>
            </div>
          </div>
        </div>

        {/* 12-Column Invoice Lines Table */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] border-collapse text-xs">
            <thead>
              <tr className="bg-[#123D63] text-white uppercase text-[10px] font-semibold tracking-wider text-center">
                <th className="py-2.5 px-2 w-10 border-r border-[#1e4e79]">{t("row")}</th>
                <th className="py-2.5 px-3 text-left border-r border-[#1e4e79]">{t("customerName")}</th>
                <th className="py-2.5 px-2 w-20 border-r border-[#1e4e79]">{t("carateGiven")}</th>
                <th className="py-2.5 px-3 text-left border-r border-[#1e4e79]">{t("itemName")}</th>
                <th className="py-2.5 px-3 text-left border-r border-[#1e4e79]">{t("note")}</th>
                <th className="py-2.5 px-2 w-20 text-right border-r border-[#1e4e79]">{t("quantity")}</th>
                <th className="py-2.5 px-2 w-20 border-r border-[#1e4e79]">{t("carateReceived")}</th>
                <th className="py-2.5 px-2 w-20 text-right border-r border-[#1e4e79]">{t("weight")}</th>
                <th className="py-2.5 px-2 w-20 text-right border-r border-[#1e4e79]">{t("rate")}</th>
                <th className="py-2.5 px-2 w-16 border-r border-[#1e4e79]">{t("per")}</th>
                <th className="py-2.5 px-3 w-28 text-right border-r border-[#1e4e79]">{t("amount")}</th>
                <th className="py-2.5 px-2 w-24 text-right">{t("less")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E0EBF7] bg-white">
              {invoice.lines.map((line) => (
                <tr key={line.id} id={isSale ? "sale-line-"+line.id : undefined} tabIndex={isSale ? -1 : undefined} className="hover:bg-[#F5F9FD]/40 target:bg-blue-100 focus-visible:bg-blue-100">
                  <td className="py-2 px-2 text-center font-mono font-bold text-[#123D63] border-r border-[#E0EBF7]">
                    {line.rowNumber}
                  </td>
                  <td className="py-2 px-3 font-semibold text-[#123D63] border-r border-[#E0EBF7]">
                    {line.customerName}
                  </td>
                  <td className="py-2 px-2 text-center border-r border-[#E0EBF7]">
                    <span
                      className={`inline-block px-2 py-0.5 rounded font-mono font-bold text-[10px] ${
                        line.carateGiven === "Y"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {isSale && line.carateDetails?.given?.type ? t(`carate${line.carateDetails.given.type}`) + " · " + line.carateDetails.given.quantity : line.carateGiven}
                      {isSale && line.carateGiven==="Y" && !line.carateDetails?.given && <small className="block">{t("carateLegacy")}</small>}
                    </span>
                  </td>
                  <td className="py-2 px-3 font-medium text-[#123D63] border-r border-[#E0EBF7]">
                    {line.itemName}{(line.goodsUnit === "CRATE" || line.goodsUnit === "BOX") && <span className="block text-xs font-normal text-slate-600">{t(line.goodsUnit)}</span>}
                  </td>
                  <td className="py-2 px-3 text-slate-600 border-r border-[#E0EBF7]">
                    {line.note || "—"}
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-[#123D63] border-r border-[#E0EBF7]">
                    {Number(line.quantity).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-2 px-2 text-center border-r border-[#E0EBF7]">
                    <span
                      className={`inline-block px-2 py-0.5 rounded font-mono font-bold text-[10px] ${
                        line.carateReceived === "Y"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {isSale && line.carateDetails?.received?.type ? t(`carate${line.carateDetails.received.type}`) + " · " + line.carateDetails.received.quantity : line.carateReceived}
                      {isSale && line.carateReceived==="Y" && !line.carateDetails?.received && <small className="block">{t("carateLegacy")}</small>}
                    </span>
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-[#123D63] border-r border-[#E0EBF7]">
                    {Number(line.weight).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-[#123D63] border-r border-[#E0EBF7]">
                    {Number(line.rate).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-2 px-2 text-center font-bold text-[#2675C5] border-r border-[#E0EBF7]">
                    {line.per}
                  </td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-[#123D63] border-r border-[#E0EBF7] bg-[#F5F9FD]/50">
                    {formatINR(Number(line.amount))}
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-amber-700">
                    {formatINR(Number(line.less))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals Breakdown */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 pt-4 border-t border-slate-100">
          <div className="p-3 rounded-xl bg-[#F5F9FD] border border-[#E0EBF7]">
            <span className="text-[10px] text-[#5A738E] block">{t("totalQuantity")}</span>
            <span className="text-base font-bold font-mono text-[#123D63]">
              {Number(invoice.totalQuantity).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[#F5F9FD] border border-[#E0EBF7]">
            <span className="text-[10px] text-[#5A738E] block">{t("totalWeight")}</span>
            <span className="text-base font-bold font-mono text-[#123D63]">
              {Number(invoice.totalWeight).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[#F5F9FD] border border-[#E0EBF7]">
            <span className="text-[10px] text-[#5A738E] block">{t("carateGiven")}</span>
            <span className="text-xs font-mono font-bold text-[#123D63]">
              Y = {invoice.totalCarateGivenY} | N = {invoice.totalCarateGivenN}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[#F5F9FD] border border-[#E0EBF7]">
            <span className="text-[10px] text-[#5A738E] block">{t("carateReceived")}</span>
            <span className="text-xs font-mono font-bold text-[#123D63]">
              Y = {invoice.totalCarateReceivedY} | N = {invoice.totalCarateReceivedN}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[#F5F9FD] border border-[#E0EBF7]">
            <span className="text-[10px] text-[#5A738E] block">{t("gross")}</span>
            <span className="text-base font-bold font-mono text-[#123D63]">
              {formatINR(Number(invoice.totalAmount))}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[#F5F9FD] border border-[#E0EBF7]">
            <span className="text-[10px] text-[#5A738E] block">{t("totalLess")}</span>
            <span className="text-base font-bold font-mono text-amber-700">
              {formatINR(Number(invoice.totalLess))}
            </span>
          </div>
        </div>

        {/* Net Amount Banner */}
        <div className="p-4 rounded-xl bg-[#123D63] text-white flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#D9EEFF] block">
              {t(isSale ? "netReceivable" : "net")}
            </span>
            <span className="text-[11px] text-[#D9EEFF]/80">
              {t("totalEntries")} · {invoice.totalEntries}
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold font-mono">
            {Number(invoice.netAmount).toLocaleString("en-IN", { style: "currency", currency: "INR" })}
          </div>
        </div>

        {isSale && invoice.status === "COMPLETED" && invoice.balanceDue !== undefined && (
          <dl className="ml-auto max-w-sm divide-y divide-slate-200 text-sm">
            <div className="flex justify-between gap-3 py-2"><dt>{t("finReceived")}</dt><dd>{formatINR(Number(invoice.received ?? 0))}</dd></div>
            {Number(invoice.settlementCredits) > 0 && <div className="flex justify-between gap-3 py-2"><dt>{t("finCredits")}</dt><dd>−{formatINR(Number(invoice.settlementCredits))}</dd></div>}
            <div className="flex justify-between gap-3 py-2 font-semibold"><dt>{t("finOutstanding")}</dt><dd>{formatINR(Number(invoice.balanceDue))}</dd></div>
          </dl>
        )}
        {/* Signatures & Footer (for print) */}
        {role === "owner" && <div className="pt-8 grid grid-cols-2 gap-8 text-xs text-[#5A738E] border-t border-slate-100">
          <div>
            <div className="h-12 border-b border-dashed border-slate-300 w-full max-w-48 mb-1" />
            <span>{t("prepared")} · {invoice.createdByUser?.name || t("operator")}</span>
          </div>
          <div className="text-right">
            <div className="h-12 border-b border-dashed border-slate-300 w-48 ml-auto mb-1" />
            <span>{t("signatory")}</span>
          </div>
        </div>}
      </div>
    </div>
  );
}


