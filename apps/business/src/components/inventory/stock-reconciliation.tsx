"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLanguage } from "@/components/language-selector";
import { apiRequest } from "@/lib/api-client";
import type { MasterOptions } from "@/lib/master-data";
import type { Message } from "@/lib/i18n";

type LegacyLine = { id: string; itemName: string; customerName: string; goodId: string | null; contactId: string | null;
  quantity: string; weight: string; purchaseInvoice: { serialNumber: number; invoiceDate: string } };
type LegacyPage = { lines: LegacyLine[]; total: number; pageSize: number };

function StockForm({ path, action, line, children, done }: {
  path: string; action: Message; line?: LegacyLine; children?: ReactNode; done?: () => void;
}) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"ok" | "failed" | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setResult(null);
    try {
      await apiRequest(path, { method: "POST", body: JSON.stringify({
        sellingRate: Number(fields.get("sellingRate")), sellingPer: fields.get("sellingPer"),
        ...(line ? {
          goodId: fields.get("goodId"), supplierId: fields.get("supplierId"),
          quantity: Number(fields.get("quantity")), weight: Number(fields.get("weight")),
        } : {}),
      }) });
      setResult("ok");
      for (const key of ["inventory-overview", "legacy-stock", "goods-flow", "sale-stock", "master-options"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      done?.();
    } catch {
      setResult("failed");
    } finally {
      setBusy(false);
    }
  }
  return <form onSubmit={submit} className="space-y-2">
    <fieldset disabled={busy} className="grid min-w-0 gap-2 sm:grid-cols-2">
      {children}
      {line && (["quantity", "weight"] as const).map(key =>
        <label key={key} className="text-xs">{t(key)} · ≤ {line[key]}<input className="entry-control" name={key} type="number" min="0" max={line[key]} step=".01" required /></label>
      )}
      <label className="text-xs">{t("plannedRate")}<input className="entry-control" name="sellingRate" type="number" min=".01" max="9999999999.99" step=".01" required /></label>
      <label className="text-xs">{t("sellingBasis")}<select className="entry-control" name="sellingPer"><option value="Q">Q · {t("quantity")}</option><option value="W">W · {t("weight")}</option></select></label>
    </fieldset>
    <button type="submit" disabled={busy} className="entry-button entry-button-primary">{t(busy ? "saving" : action)}</button>
    {result && <p role={result === "ok" ? "status" : "alert"} className={"text-xs " + (result === "ok" ? "text-green-800" : "text-red-700")}>{t(result === "ok" ? "masterSaved" : "masterFailure")}</p>}
  </form>;
}

export function LotPriceApproval({ id }: { id: string }) {
  const { t } = useLanguage();
  return <details className="min-w-52">
    <summary className="cursor-pointer font-medium text-[#1E60A3]">{t("approveLotPrice")}</summary>
    <div className="pt-2"><StockForm path={"/inventory/lots/" + id + "/approve-price"} action="approveLotPrice" /></div>
  </details>;
}

export function LegacyStock({ scope }: { scope: string }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState("");
  const [page, setPage] = useState(1);
  const records = useQuery({
    queryKey: ["legacy-stock", scope, page], enabled: open,
    queryFn: async () => {
      const result = await apiRequest<LegacyPage>("/inventory/unreconciled?page=" + page);
      if (!result.data) throw Error("Missing legacy lines");
      return result.data;
    },
  });
  const options = useQuery({
    queryKey: ["master-options", "legacy-stock", scope], enabled: open && Boolean(selection),
    queryFn: async () => {
      const result = await apiRequest<MasterOptions>("/purchases/master-options");
      if (!result.data) throw Error("Missing master options");
      return result.data;
    },
  });
  const selected = records.data?.lines.find(line => line.id === selection);

  return <details className="entry-panel px-4 py-3" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold text-[#123D63]">{t("stockReconcile")}</summary>
    {open && <div className="mt-3 max-w-2xl space-y-3">
      <p className="text-sm text-slate-600">{t("stockReconcileHelp")}</p>
      {records.isPending && <p role="status" className="text-sm">{t("masterLoading")}</p>}
      {records.isError && <p role="alert" className="text-sm text-red-700">{t("masterFailure")}</p>}
      {records.data && <label className="block text-xs">{t("stockOriginalLine")}
        <select className="entry-control" value={selection} onChange={event => setSelection(event.target.value)}>
          <option value="">{t("masterEmpty")}</option>
          {records.data.lines.map(line => <option key={line.id} value={line.id}>
            #{line.purchaseInvoice.serialNumber} · {line.purchaseInvoice.invoiceDate.slice(0, 10)} · {line.itemName} · {line.customerName} · {line.quantity} Q / {line.weight} W
          </option>)}
        </select>
      </label>}
      {records.data && records.data.total > records.data.pageSize && <div className="flex gap-2">
        <button type="button" className="entry-button" disabled={page === 1} onClick={() => { setPage(page - 1); setSelection(""); }}>{t("previous")}</button>
        <button type="button" className="entry-button" disabled={page * records.data.pageSize >= records.data.total} onClick={() => { setPage(page + 1); setSelection(""); }}>{t("next")}</button>
      </div>}
      {selected && options.isPending && <p role="status" className="text-sm">{t("masterLoading")}</p>}
      {selected && options.isError && <p role="alert" className="text-sm text-red-700">{t("masterFailure")}</p>}
      {selected && options.data && <StockForm key={selected.id} path={"/inventory/unreconciled/" + selected.id + "/reconcile"} action="stockReconcile" line={selected} done={() => setSelection("")}>
        <label className="text-xs">{t("goodsName")}<select name="goodId" className="entry-control" defaultValue={selected.goodId ?? ""} required>
          <option value="" disabled>—</option>
          {options.data.goods.filter(good => !selected.goodId || selected.goodId === good.id).map(good => <option key={good.id} value={good.id}>{good.name}</option>)}
        </select></label>
        <label className="text-xs">{t("SUPPLIER")}<select name="supplierId" className="entry-control" defaultValue={selected.contactId ?? ""} required>
          <option value="" disabled>—</option>
          {options.data.contacts.filter(contact => !selected.contactId || selected.contactId === contact.id).map(contact => <option key={contact.id} value={contact.id}>{contact.name}</option>)}
        </select></label>
      </StockForm>}
    </div>}
  </details>;
}
