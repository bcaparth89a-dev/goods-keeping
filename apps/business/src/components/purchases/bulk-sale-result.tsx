"use client";

import { useEffect, useState, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest, getBaseUrl } from "@/lib/api-client";
import { useLanguage } from "@/components/language-selector";
import { SaleInvoiceActions } from "./sale-invoice-actions";
import { CheckCircle2, AlertTriangle, Search, FileText, Download, Printer } from "lucide-react";

export type BulkSale = {
  id: string;
  status: "PENDING" | "RUNNING" | "COMPLETE";
  rows: number;
  customers: number;
  processed: number;
  successful: number;
  failed: number;
  results: { contactId: string; customer: string; id?: string; invoiceNumber?: string | null; error?: string }[];
};

export function BulkSaleResult({ id, canView, invoicePrefix }: { id: string; canView: boolean; invoicePrefix: string }) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [showInvoices, setShowInvoices] = useState(true);
  const [searchFilter, setSearchFilter] = useState("");
  const [printError, setPrintError] = useState(false);
  const path = "/sales/bulk/" + encodeURIComponent(id);

  const query = useQuery({
    queryKey: ["bulk-sale", id],
    queryFn: async () => {
      const response = await apiRequest<BulkSale>(path);
      if (!response.data) throw new Error("Missing bulk sale");
      return response.data;
    },
    refetchInterval: (q) => (q.state.data?.status === "COMPLETE" ? false : 1500),
  });

  const retry = useMutation({
    mutationFn: () => apiRequest<BulkSale>(path + "/retry", { method: "POST", body: "{}" }),
    onSuccess: () => void query.refetch(),
  });

  const data = query.data;

  useEffect(() => {
    if (!data?.successful) return;
    for (const key of ["entry-history", "sale-stock", "goods-flow", "inventory-overview", "carates"]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  }, [data?.successful, queryClient]);

  async function print() {
    setPrintError(false);
    try {
      const response = await fetch(getBaseUrl() + path + "/print", {
        credentials: "include",
        headers: { "x-portal": "business" },
      });
      if (!response.ok) throw new Error("Bulk print unavailable");
      const url = URL.createObjectURL(await response.blob());
      const frame = document.createElement("iframe");
      frame.title = t("bulkPrint");
      frame.className = "fixed bottom-0 right-0 size-px border-0 opacity-0 pointer-events-none";
      frame.setAttribute("aria-hidden", "true");
      const remove = () => {
        frame.remove();
        URL.revokeObjectURL(url);
      };
      frame.onload = () => {
        frame.contentWindow?.addEventListener("afterprint", remove, { once: true });
        frame.contentWindow?.print();
      };
      frame.src = url;
      document.body.appendChild(frame);
      window.setTimeout(remove, 300000);
    } catch {
      setPrintError(true);
    }
  }

  const filteredResults = useMemo(() => {
    if (!data?.results) return [];
    if (!searchFilter.trim()) return data.results;
    const term = searchFilter.trim().toLowerCase();
    return data.results.filter(
      (r) =>
        r.customer.toLowerCase().includes(term) ||
        (r.invoiceNumber && r.invoiceNumber.toLowerCase().includes(term))
    );
  }, [data?.results, searchFilter]);

  if (!data) return <p role="status">{t(query.isError ? "bulkLoadError" : "bulkProcessing")}</p>;
  const complete = data.status === "COMPLETE";

  return (
    <section className="entry-panel mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs" aria-label={t("bulkResults")}>
      <div className="flex items-center gap-2">
        {complete ? (
          data.failed > 0 ? (
            <AlertTriangle className="size-5 text-amber-600" />
          ) : (
            <CheckCircle2 className="size-5 text-emerald-600" />
          )
        ) : null}
        <h2 className="text-lg font-bold text-[#123D63]" role="status">
          {t(complete ? (data.failed ? "bulkPartial" : "bulkSaved") : "bulkProcessing")}
        </h2>
      </div>

      {/* 5-Metric Summary Cards */}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-sm">
        <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3">
          <dt className="text-xs font-medium text-slate-500">{t("bulkTotalRows")}</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums text-slate-800">{data.rows}</dd>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3">
          <dt className="text-xs font-medium text-slate-500">{t("bulkCustomers")}</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums text-[#1E60A3]">{data.customers}</dd>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3">
          <dt className="text-xs font-medium text-slate-500">{t("bulkInvoicesGenerated")}</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums text-indigo-700">{data.successful}</dd>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 p-3">
          <dt className="text-xs font-medium text-emerald-700">{t("bulkSuccessfulInvoices")}</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums text-emerald-800">{data.successful}</dd>
        </div>
        <div className={`rounded-lg border p-3 ${data.failed > 0 ? "border-red-200 bg-red-50/80 text-red-800" : "border-slate-200 bg-slate-50/80 text-slate-800"}`}>
          <dt className={`text-xs font-medium ${data.failed > 0 ? "text-red-700" : "text-slate-500"}`}>{t("bulkFailed")}</dt>
          <dd className={`mt-1 text-2xl font-bold tabular-nums ${data.failed > 0 ? "text-red-800" : "text-slate-800"}`}>{data.failed}</dd>
        </div>
      </dl>

      {!complete && (
        <div className="space-y-1">
          <div className="flex justify-between text-xs text-slate-500">
            <span>{t("bulkProcessing")}</span>
            <span>{data.processed} / {data.customers}</span>
          </div>
          <progress className="block h-2 w-full rounded-full overflow-hidden" value={data.processed} max={data.customers} aria-label={t("bulkProcessing")} />
        </div>
      )}

      {complete && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {canView && data.successful > 0 && (
              <>
                <button
                  type="button"
                  className="entry-button"
                  aria-expanded={showInvoices}
                  onClick={() => setShowInvoices((value) => !value)}
                >
                  <FileText className="size-4" />
                  {t(showInvoices ? "bulkHide" : "bulkView")}
                </button>
                <a className="entry-button" href={getBaseUrl() + path + "/zip"}>
                  <Download className="size-4" />
                  {t("bulkDownload")}
                </a>
                <button type="button" className="entry-button" onClick={() => void print()}>
                  <Printer className="size-4" />
                  {t("bulkPrint")}
                </button>
              </>
            )}
            {data.failed > 0 && (
              <button
                type="button"
                className="entry-button border-red-300 bg-red-50 text-red-700 hover:bg-red-100"
                disabled={retry.isPending}
                onClick={() => retry.mutate()}
              >
                {t("bulkRetry")}
              </button>
            )}
          </div>

          {showInvoices && data.results.length > 5 && (
            <div className="relative min-w-56">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-slate-400" />
              <input
                type="text"
                placeholder={t("bulkSearchPlaceholder")}
                className="entry-control pl-8 text-xs"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
              />
            </div>
          )}
        </div>
      )}

      {(retry.isError || printError) && <p role="alert" className="text-xs text-red-600">{t("bulkLoadError")}</p>}

      {complete && showInvoices && (
        <div className="mt-3 overflow-hidden rounded-lg border border-slate-200">
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 bg-white text-sm">
            {filteredResults.length === 0 ? (
              <p className="p-4 text-center text-xs text-slate-500">No matching invoices found.</p>
            ) : (
              filteredResults.map((row) => (
                <div
                  key={row.contactId}
                  className="flex flex-wrap items-center justify-between gap-3 p-3 transition-colors hover:bg-slate-50/80"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800">{row.customer}</p>
                    {row.invoiceNumber && (
                      <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-xs font-mono font-medium text-slate-700">
                        {row.invoiceNumber}
                      </span>
                    )}
                    {row.error && <p className="mt-0.5 text-xs text-red-600">{row.error}</p>}
                  </div>
                  {row.id && canView && (
                    <SaleInvoiceActions id={row.id} number={row.invoiceNumber} href={invoicePrefix + "/" + row.id} />
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}
