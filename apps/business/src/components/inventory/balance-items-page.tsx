"use client";

import { SmartField } from "@/shared/smart-field";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PackageMinus, Plus, Save, X } from "lucide-react";
import { useEditVerification } from "@/components/edit-verification";
import { SearchMonth, SuggestionInput } from "@/components/search-suggestions";
import { HelpIcon } from "@/components/help-icon";
import { useLanguage } from "@/components/language-selector";
import { useOwnerContext } from "@/context/owner-context";
import { usePartnerContext } from "@/context/partner-context";
import type { Message } from "@/lib/i18n";
import { ApiError, apiRequest } from "@/lib/api-client";

type Source = { purchaseLine: { customerName: string; itemName: string }; purchaseInvoice: { id: string; serialNumber: number } };
type Lot = Source & { id: string; per: "Q" | "W"; purchaseRate: string; purchaseDate: string; reconciledAt?: string; remainingQuantity: string; remainingWeight: string };
type RecordRow = Source & {
  id: string; lotId: string; serialNumber: number; revision: number; per: "Q" | "W"; rate: string; quantity: string;
  weight: string; loss: string; inventoryCost: string; reason: string; recordedDate: string; cancelledAt: string | null;
  originalQuantity: string; originalWeight: string; createdAt: string;
};
type Detail = RecordRow & {
  createdBy: { name: string }; lot: Pick<Lot, "remainingQuantity" | "remainingWeight" | "purchaseDate">;
  movements: Array<Pick<RecordRow, "revision" | "quantity" | "weight" | "loss" | "reason" | "createdAt" | "recordedDate"> & { id: string; kind: string; actor: { name: string } }>;
};
type Results = {
  records: RecordRow[]; count: number; pageSize: number;
  active: { _count: number; _sum: { quantity: string | null; weight: string | null; loss: string | null } };
};
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const money = (value: string | number | null) => inr.format(Number(value));
const indianDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const linkStyle = "font-medium text-[#1E60A3] underline";

function useSettledValue(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value.trim()), 200);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

function SourceSearch({ kind, value, change, scope, label, hideLabel }: {
  kind: "goods" | "supplier"; value: string; change: (value: string) => void; scope: string; label?: Message; hideLabel?: boolean;
}) {
  const { t } = useLanguage();
  const search = useSettledValue(value);
  const [focused, setFocused] = useState(false);
  const options = useQuery({
    enabled: focused, queryKey: ["balance-options", scope, kind, search],
    queryFn: async () => (await apiRequest<string[]>("/balance-items/options?" + new URLSearchParams({ kind, search }))).data ?? [],
  });
  return <label className="min-w-0 space-y-1 text-xs font-medium">
    <span className={hideLabel ? "sr-only" : undefined}>{t(label ?? (kind === "goods" ? "goodsName" : "SUPPLIER"))}</span>
    <SmartField className="entry-control" placeholder={hideLabel && label ? t(label) : undefined} value={value} maxLength={160}
      labels={{title:t(label??(kind==="goods"?"goodsName":"SUPPLIER")),loading:t("masterLoading"),empty:t("ledgerEmpty"),error:t("ledgerLoadError")}}
      options={search===value?(options.data??[]).map(value=>({value})):[]} loading={options.isFetching||search!==value} failed={options.isError}
      onActive={setFocused} onText={()=>undefined} onChange={event => change(event.target.value)} />
  </label>;
}

const wastageColumns = ["invoiceSerialNumber", "invoiceSupplierName", "wasteFruitName", "wasteBalanceProduct", "rate", "amount", "wasteReason"] as const;
const dash = "—";
const stockKeys = ["entry-history", "balance-items", "balance-detail", "balance-lots", "balance-options", "inventory-overview", "goods-flow", "sale-stock", "master-options"];

const wastageHelp = ["serial", "purchaseSource", "itemName", "wasteBalanceProduct", "purchaseRate", "wastageLoss", "wasteReason"] as const;

function WastageHeader() {
  const { t } = useLanguage();
  return <thead><tr>{wastageColumns.map((column, index) =>
    <th scope="col" key={column} className={index >= 3 && index <= 5 ? "text-end" : "text-start"}>{t(column)} <HelpIcon topic={wastageHelp[index]}/></th>
  )}</tr></thead>;
}

function WastageTotals({ quantity, weight, loss }: { quantity: number | string; weight: number | string; loss: number | string }) {
  const { t } = useLanguage();
  return <tfoot><tr>
    <th scope="row">{t("invoiceTotal")}</th><td>{dash}</td><td>{dash}</td>
    <td>{quantity} Q / {weight} W</td><td>{dash}</td><td>{money(loss)}</td><td>{dash}</td>
  </tr></tfoot>;
}

type Draft = { id: string; fruit: string; lot?: Lot; quantity: string; weight: string; reason: string };

function createDraft(record?: Detail): Draft {
  return {
    id: record?.id ?? crypto.randomUUID(),
    fruit: record?.purchaseLine.itemName ?? "",
    quantity: record?.quantity ?? "",
    weight: record?.weight ?? "",
    reason: record?.reason ?? "",
  };
}

function cents(value: number | string) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= 9_999_999_999.99 ? Math.round(number * 100) : 0;
}

function lossCents(row: Draft, rate: string, per?: "Q" | "W") {
  const measure = cents(per === "W" ? row.weight : row.quantity);
  return per ? Number((BigInt(measure) * BigInt(cents(rate)) + BigInt(50)) / BigInt(100)) : 0;
}

function EntryRow({ row, index, record, scope, available, update, remove }: {
  row: Draft; index: number; record?: Detail; scope: string; available: { quantity: number; weight: number };
  update: (patch: Partial<Draft>) => void; remove?: () => void;
}) {
  const { t } = useLanguage();
  const fruit = useSettledValue(row.fruit);
  const lots = useQuery({
    enabled: !record && !!fruit, queryKey: ["balance-lots", scope, fruit],
    queryFn: async () => (await apiRequest<Lot[]>("/balance-items/lots?" + new URLSearchParams({ goods: fruit }))).data ?? [],
  });
  const rowLabel = " · " + t("row") + " " + (index + 1);
  const per = record?.per ?? row.lot?.per;
  const rate = record?.rate ?? row.lot?.purchaseRate;
  const source = record ?? row.lot;

  return <tr className="invoice-item">
    <th scope="row">
      <div className="flex items-center justify-between gap-1">
        <span title={record ? undefined : t("autoAssigned")} className="tabular-nums">{record?.serialNumber ?? index + 1}</span>
        {remove && <button className="invoice-icon invoice-delete" type="button" aria-label={t("remove") + rowLabel} onClick={remove}><X className="size-4" aria-hidden /></button>}
      </div>
    </th>
    <td className="break-words font-medium text-[#123D63]">{source?.purchaseLine.customerName ?? dash}</td>
    <td>{record ? record.purchaseLine.itemName : <div className="grid grid-cols-2 gap-1.5">
      <SourceSearch kind="goods" value={row.fruit} change={value => update({ fruit: value, lot: undefined })} scope={scope} label="wasteFruitName" hideLabel />
      <select className="entry-control" aria-label={t("stockLot") + rowLabel} required value={row.lot?.id ?? ""}
        onChange={event => update({ lot: lots.data?.find(lot => lot.id === event.target.value) })}>
        <option value="">{t(lots.isFetching ? "masterLoading" : lots.isError ? "masterFailure" : fruit && !lots.data?.length ? "wasteNoLots" : "wasteSelectLot")}</option>
        {lots.data?.map(lot => <option key={lot.id} value={lot.id}>
          {lot.purchaseLine.itemName} · {lot.purchaseLine.customerName} · #{lot.purchaseInvoice.serialNumber} · {lot.id.slice(0, 8)} · {lot.purchaseDate.slice(0, 10)} · {lot.remainingQuantity} Q / {lot.remainingWeight} W · {money(lot.purchaseRate)}/{lot.per}
        </option>)}
      </select>
    </div>}</td>
    <td>
      <div className="grid grid-cols-2 gap-1.5">
        {(["quantity", "weight"] as const).map(field => {
          const invalid = !!source && cents(row[field]) > available[field];
          const label = field === "quantity" ? "wasteQuantity" : "wasteWeight";
          return <div key={field}>
            <input className="entry-control invoice-number" type="number" inputMode="decimal" min="0" max="9999999999.99" step="0.01"
              aria-label={t(label) + rowLabel} placeholder={field === "quantity" ? "Q" : "W"} value={row[field]}
              aria-invalid={invalid || undefined} onChange={event => update({ [field]: event.target.value })} />
          </div>;
        })}
      </div>
      {source && <p className="pt-0.5 text-end text-[11px] text-slate-600">{t("stockAvailable")} {available.quantity / 100} Q / {available.weight / 100} W</p>}
    </td>
    <td className="invoice-money">{rate ? money(rate) + "/" + per : dash}</td>
    <td className="invoice-money">{rate ? money(lossCents(row, rate, per) / 100) : dash}</td>
    <td><input className="entry-control" aria-label={t("wasteReason") + rowLabel} required maxLength={500}
      value={row.reason} onChange={event => update({ reason: event.target.value })} /></td>
  </tr>;
}

function EntryEditor({ record, scope, finish }: { record?: Detail; scope: string; finish: (id?: string) => void }) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [date, setDate] = useState(() => record?.recordedDate.slice(0, 10) ?? indianDay());
  const [rows, setRows] = useState(() => [createDraft(record)]);
  const [retry, setRetry] = useState(false);
  const remaining = new Map<string, { quantity: number; weight: number }>();
  const availability = rows.map(row => {
    const source = record?.lot ?? row.lot;
    if (!source) return { quantity: 0, weight: 0 };
    const lotId = record?.lotId ?? row.lot!.id;
    const available = remaining.get(lotId) ?? {
      quantity: cents(source.remainingQuantity) + cents(record?.quantity ?? 0),
      weight: cents(source.remainingWeight) + cents(record?.weight ?? 0),
    };
    remaining.set(lotId, {
      quantity: Math.max(0, available.quantity - cents(row.quantity)),
      weight: Math.max(0, available.weight - cents(row.weight)),
    });
    return available;
  });
  const totals = rows.reduce((sum, row) => ({
    quantity: sum.quantity + cents(row.quantity),
    weight: sum.weight + cents(row.weight),
    loss: sum.loss + lossCents(row, record?.rate ?? row.lot?.purchaseRate ?? "0", record?.per ?? row.lot?.per),
  }), { quantity: 0, weight: 0, loss: 0 });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    if (!retry) for (const [index, row] of rows.entries()) {
      const per = record?.per ?? row.lot?.per;
      const available = availability[index];
      let message = "";
      if (!per || !cents(per === "W" ? row.weight : row.quantity)) message = t("wasteMeasureRequired");
      else if (cents(row.quantity) > available.quantity || cents(row.weight) > available.weight) {
        message = t("wasteInsufficient") + " " + available.quantity / 100 + " Q / " + available.weight / 100 + " W";
      } else if (!row.reason.trim()) message = t("wasteReasonRequired");
      if (message) { setError(t("row") + " " + (index + 1) + " · " + message); return; }
    }
    busy.current = true;
    setPending(true);
    setError("");
    const items = rows.map(row => ({
      id: row.id, lotId: row.lot?.id, quantity: String(Number(row.quantity)), weight: String(Number(row.weight)),
      reason: row.reason.trim(), recordedDate: date,
    }));
    try {
      if (record) {
        const { quantity, weight, reason, recordedDate } = items[0];
        await apiRequest<RecordRow>("/balance-items/" + record.id, {
          method: "PATCH", body: JSON.stringify({ quantity, weight, reason, recordedDate, revision: record.revision }),
        });
      } else {
        await apiRequest<RecordRow[]>("/balance-items/batch", { method: "POST", body: JSON.stringify(items) });
      }
      for (const key of stockKeys) void queryClient.invalidateQueries({ queryKey: [key] });
      finish(record?.id ?? items[0].id);
    } catch (err) {
      const api = err instanceof ApiError ? err : null;
      const info = api?.data as { code?: string; data?: { quantity?: string; weight?: string; goods?: string } } | undefined;
      const uncertain = !api || api.statusCode === 0 || api.statusCode === 408 || api.statusCode >= 500;
      setRetry(!record && uncertain);
      setError(uncertain && !record ? t("wasteRetrySame") : info?.code === "INSUFFICIENT_STOCK" && info.data
        ? t("wasteInsufficient") + " " + info.data.goods + " · " + info.data.quantity + " Q / " + info.data.weight + " W"
        : err instanceof Error ? err.message : t("masterFailure"));
      if (info?.code === "INSUFFICIENT_STOCK") void queryClient.invalidateQueries({ queryKey: ["balance-lots"] });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return <form className="entry-panel invoice-sheet" onSubmit={submit} aria-labelledby="balance-entry">
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
      <h2 id="balance-entry" className="text-sm font-semibold text-[#123D63]">{t(record ? "wasteEdit" : "wasteNew")}</h2>
      {record && <input type="date" className="entry-control w-auto" aria-label={t("date")} required max={indianDay()} disabled={pending} value={date} onChange={event => setDate(event.target.value)} />}
      <div className="flex flex-wrap gap-2">
        {!record && <button type="button" className="entry-button" disabled={pending || retry || rows.length >= 30}
          onClick={() => setRows(current => [...current, createDraft()])}><Plus className="size-4" aria-hidden />{t("invoiceAddItem")}</button>}
        <button type="button" className="entry-button" disabled={pending || retry} onClick={() => finish()}>{t("cancel")}</button>
        <button type="submit" className="entry-button entry-button-primary" disabled={pending}><Save className="size-4" aria-hidden />{t(pending ? "saving" : retry ? "masterRetry" : "save")}</button><HelpIcon topic="helpStockReduction"/>
      </div>
    </div>
    {error && <p role="alert" className="px-3 pb-2 text-sm text-red-700">{error}</p>}
    <fieldset disabled={pending || retry} className="min-w-0">
      <div className="invoice-scroll" role="region" tabIndex={0} aria-labelledby="balance-entry">
        <table className="invoice-grid min-w-[1080px]">
          <colgroup><col className="w-28" /><col className="w-36" /><col className="w-72" /><col className="w-44" /><col className="w-24" /><col className="w-28" /><col /></colgroup>
          <WastageHeader />
          <tbody>{rows.map((row, index) => <EntryRow key={row.id} row={row} index={index} record={record} scope={scope} available={availability[index]}
            update={patch => setRows(current => current.map(item => item.id === row.id ? { ...item, ...patch } : item))}
            remove={rows.length > 1 ? () => setRows(current => current.filter(item => item.id !== row.id)) : undefined} />)}</tbody>
          <WastageTotals quantity={totals.quantity / 100} weight={totals.weight / 100} loss={totals.loss / 100} />
        </table>
      </div>
    </fieldset>
  </form>;
}

export function BalanceItemsPage({ owner }: { owner: boolean }) {
  const { t } = useLanguage();
  const ownerContext = useOwnerContext();
  const partner = usePartnerContext();
  const context = owner ? ownerContext : partner;
  const allowed = owner || partner.permissions.includes("inventory:view");
  const canCreate = owner || partner.permissions.includes("inventory:create");
  const canEdit = owner || partner.permissions.includes("inventory:edit");
  const canCancel = owner || partner.permissions.includes("inventory:delete");
  const base = owner ? "/owner" : "/partner";
  const scope = context.business?.id + ":" + context.user?.id;
  const enabled = Boolean(context.business?.id && allowed);
  const client = useQueryClient();
  const [invoiceFilter, setInvoiceFilter] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [supplier, setSupplier] = useState("");
  const [goods, setGoods] = useState("");
  const [page, setPage] = useState(1);
  const { verify, prompt } = useEditVerification();
  const [editRequested, setEditRequested] = useState(false);
  const [selected, setSelected] = useState("");
  const [editing, setEditing] = useState<"new" | "edit" | null>(null);
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setSelected(params.get("id") ?? "");
    setEditRequested(params.get("edit") === "1");
    const invoice = params.get("invoice");
    if (invoice) {
      setInvoiceFilter(invoice);
      setFilters({ invoice });
    }
  }, []);
  const query = useQuery({
    enabled, queryKey: ["balance-items", scope, filters, page],
    queryFn: async () => (await apiRequest<Results>("/balance-items?" + new URLSearchParams({ ...filters, page: String(page) }))).data!,
  });
  const detail = useQuery({
    enabled: enabled && !!selected, queryKey: ["balance-detail", scope, selected],
    queryFn: async () => (await apiRequest<Detail>("/balance-items/" + encodeURIComponent(selected))).data!,
  });
  const data = detail.data;
  useEffect(() => {
    if (editRequested && data && canEdit && !data.cancelledAt) {
      setEditRequested(false); void verify(() => setEditing("edit"));
    }
  }, [editRequested, data, canEdit, verify]);
  const summary = query.data?.active;
  function open(id: string) {
    setEditing(null); setError(""); setCancelConfirm(false); setSelected(id);
  }
  async function cancel() {
    if (!data || cancelling) return;
    setCancelling(true); setError("");
    try {
      await apiRequest("/balance-items/" + data.id + "/cancel", { method: "POST", body: JSON.stringify({ revision: data.revision }) });
      for (const key of stockKeys) {
        void client.invalidateQueries({ queryKey: [key] });
      }
      setCancelConfirm(false);
    } catch (err) { setError(err instanceof Error ? err.message : t("masterFailure")); }
    finally { setCancelling(false); }
  }

  if (!allowed) return <p className="p-6">{t("masterDenied")}</p>;
  return <main className="mx-auto max-w-[1536px] space-y-3 px-3 py-4 text-slate-700 sm:px-5">
    <header className="entry-panel entry-heading flex flex-wrap items-center justify-between gap-2 px-4 py-3">
      <h1 className="flex items-center gap-2 text-xl font-semibold text-[#123D63]"><PackageMinus aria-hidden className="size-5" />{t("balanceItems")}</h1>
      {canCreate && editing !== "new" && <button type="button" className="entry-button entry-button-primary" onClick={() => { open(""); setEditing("new"); }}><Plus aria-hidden className="size-4" />{t("wasteNew")}</button>}
    </header>
    {prompt}
    {editing && <EntryEditor key={editing + selected} record={editing === "edit" ? data : undefined} scope={scope}
      finish={id => { setEditing(null); if (id) open(id); }} />}
    {selected && !editing && <section className="entry-panel space-y-2 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-[#123D63]">{t("wasteHistory")}{data && " · #" + data.serialNumber}</h2>
        <button type="button" className="entry-button" onClick={() => open("")}>{t("close")}</button>
      </div>
      {detail.isPending && <p role="status">{t("masterLoading")}</p>}
      {detail.isError && <p role="alert">{t("masterFailure")}</p>}
      {data && <>
        <p className="text-sm">{data.purchaseLine.customerName} · {data.purchaseLine.itemName} · <Link className={linkStyle}
          href={base + "/purchases/entries/" + data.purchaseInvoice.id}>{t("purchaseSource")} #{data.purchaseInvoice.serialNumber}</Link></p>
        <p className="break-words text-xs">{t("stockLot")} {data.lotId} · {t("stockOriginalQuantity")} {data.originalQuantity} Q / {data.originalWeight} W · {t("purchaseRate")} {money(data.rate)}/{data.per}</p>
        <p className="text-xs">{data.createdBy.name} · {new Date(data.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} · {t(data.cancelledAt ? "cancelled" : "wasteActive")}</p>
        <ol className="divide-y divide-blue-100 rounded-md bg-[#F5F9FD] px-3 text-sm">{data.movements.map(move =>
          <li key={move.id} className="break-words py-2"><strong>{t(move.kind === "REVERSAL" ? "wasteReversal" : "balanceItems")}</strong> · {move.actor.name} · {new Date(move.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
            {" · "}{move.recordedDate.slice(0, 10)} · {move.quantity} Q / {move.weight} W · {money(move.loss)} · {move.reason}</li>)}</ol>
        <div className="flex flex-wrap gap-2">
          {canEdit && !data.cancelledAt && <button type="button" className="entry-button" onClick={() => void verify(() => setEditing("edit"))}>{t("wasteEdit")}</button>}
          {canCancel && !data.cancelledAt && <button type="button" className="entry-button" onClick={() => void verify(() => setCancelConfirm(true))}>{t("wasteCancel")}</button>}
        </div>
        {cancelConfirm && <div className="flex flex-wrap items-center gap-2 rounded-md border border-blue-100 p-2 text-sm">
          {t("wasteConfirm")} <button type="button" className="entry-button" disabled={cancelling} onClick={() => setCancelConfirm(false)}>{t("close")}</button>
          <button type="button" className="entry-button entry-button-primary" disabled={cancelling} onClick={() => void cancel()}>{t("wasteCancel")}</button>
        </div>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </>}
    </section>}
    <section className="entry-panel invoice-sheet min-w-0" aria-labelledby="balance-list">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
        <h2 id="balance-list" className="text-sm font-semibold text-[#123D63]">{t("wasteRecords")}{summary ? " · " + summary._count : ""}</h2>
      </div>
      <details className="px-3 pb-2">
        <summary className="cursor-pointer text-xs font-medium text-[#1E60A3]">{t("stockApply")}</summary>
      <form className="grid gap-2 border-b border-blue-100 p-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={event => {
        event.preventDefault();
        const fields = Array.from(new FormData(event.currentTarget)).map(([key, value]) => [key, String(value).trim()] as const);
        setFilters(Object.fromEntries([...fields, ["goods", goods.trim()], ["supplier", supplier.trim()]].filter(([, value]) => value)));
        setPage(1);
      }}>
        <SourceSearch kind="goods" value={goods} change={setGoods} scope={scope} />
        <SourceSearch kind="supplier" value={supplier} change={setSupplier} scope={scope} />
        {([["search", "search", "search"], ["reason", "wasteReason", "search"], ["invoice", "invoiceNumber", "search"],
          ["lot", "stockLot", "search"], ["from", "wasteFrom", "date"], ["to", "wasteTo", "date"]] as const).map(([name, label, type]) =>
          <label key={name} className="space-y-1 text-xs font-medium"><span>{t(label)}</span>
            {type === "date" ? <input name={name} type="date" className="entry-control" /> : <SuggestionInput scope={name === "lot" ? "lot" : name === "invoice" ? "purchases" : "inventory"} name={name} type="search" maxLength={160} className="entry-control" {...(name === "invoice" ? { value: invoiceFilter, onChange: (event: ChangeEvent<HTMLInputElement>) => setInvoiceFilter(event.target.value) } : {})} />}</label>)}
        <SearchMonth from="from" to="to" />
        <label className="space-y-1 text-xs font-medium"><span>{t("masterSort")}</span><select name="sort" className="entry-control">
          <option value="newest">{t("stockNewest")}</option><option value="oldest">{t("stockOldest")}</option><option value="loss">{t("wasteHighest")}</option>
        </select></label>
        <div className="flex items-end"><button type="submit" className="entry-button">{t("stockApply")}</button></div>
      </form>

      </details>
      {query.isPending && <p role="status" className="p-3">{t("masterLoading")}</p>}
      {query.isError && <p role="alert" className="p-3 text-red-700">{query.error.message}</p>}
      <div className="invoice-scroll" tabIndex={0} role="region" aria-labelledby="balance-list">
        <table className="invoice-grid min-w-[820px]">
          <colgroup><col className="w-28" /><col /><col /><col className="w-36" /><col className="w-24" /><col className="w-28" /><col /></colgroup>
          <WastageHeader />
          <tbody>{query.data?.records.map(row => <tr key={row.id} className="invoice-item tabular-nums">
            <th scope="row"><button type="button" className={linkStyle} aria-label={t("wasteHistory") + " #" + row.serialNumber}
              onClick={() => open(row.id)}>#{row.serialNumber}</button></th>
            <td>{row.purchaseLine.customerName}</td><td>{row.purchaseLine.itemName}</td>
            <td className="text-end">{row.quantity} Q / {row.weight} W</td>
            <td className="invoice-money">{money(row.rate)}/{row.per}</td><td className="invoice-money">{money(row.loss)}</td>
            <td className="break-words">{row.reason}{row.cancelledAt && <span className="block text-xs text-slate-500">{t("cancelled")}</span>}</td>
          </tr>)}</tbody>
          {summary && <WastageTotals quantity={summary._sum.quantity ?? "0"} weight={summary._sum.weight ?? "0"} loss={summary._sum.loss ?? "0"} />}
        </table>
      </div>
      {query.data?.records.length === 0 && <p className="p-4 text-sm text-slate-600">{t("wasteEmpty")}</p>}
      {query.data && (page > 1 || query.data.count > query.data.pageSize) && <div className="flex justify-end gap-2 p-3">
        <button type="button" className="entry-button" disabled={page === 1} onClick={() => setPage(page - 1)}>{t("previous")}</button>
        <span className="self-center text-sm">{page} / {Math.max(1, Math.ceil(query.data.count / query.data.pageSize))}</span>
        <button type="button" className="entry-button" disabled={page * query.data.pageSize >= query.data.count} onClick={() => setPage(page + 1)}>{t("next")}</button>
      </div>}
    </section>
  </main>;
}



