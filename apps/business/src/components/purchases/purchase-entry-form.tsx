"use client";

import { useQueryClient } from "@tanstack/react-query";
import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { MasterCombobox } from "@/components/masters/master-combobox";
import type { MasterOption } from "@/lib/master-data";
import { GuidedTour } from "@/components/guided-tour";
import { HelpIcon } from "@/components/help-icon";
import { useLanguage } from "@/components/language-selector";
import { BulkSaleResult, type BulkSale } from "./bulk-sale-result";
import { ApiError, apiRequest } from "@/lib/api-client";
import type { Message } from "@/lib/i18n";
import { useRouter } from "next/navigation";
import { AlertCircle, FilePlus2, FileText, Save, Send } from "lucide-react";
import { InvoiceModule, PurchaseEntryRow, PurchaseInvoice } from "@/types/purchase";
import {
  getDayOfYear,
  formatDateIST,
  formatTimeIST,
  getDayNameIST,
  safeParseDecimal,
} from "@/lib/purchase-calculations";
import { createPurchaseInvoice } from "@/lib/purchase-entry-api";
import { useSaleStock } from "./sale-stock-preview";
import { SaleInvoiceActions } from "./sale-invoice-actions";
import { PurchaseEntryTable } from "./purchase-entry-table";

const purchaseUpdateMessages: Partial<Record<string, Message>> = {
  PURCHASE_NOT_FOUND: "purchaseNotFound",
  PURCHASE_SAVE_CONFLICT: "purchaseStale",
  PURCHASE_STALE: "purchaseStale",
  PURCHASE_NOT_COMPLETED: "purchaseNotCompleted",
  PURCHASE_FUTURE_DATE: "purchaseFutureDate",
  PURCHASE_BAD_LINES: "purchaseBadLines",
  PURCHASE_KEEP_LINES: "purchaseKeepLines",
  PURCHASE_RECONCILE_LOT: "purchaseReconcileLot",
  PURCHASE_OPENING_BALANCE: "purchaseOpeningBalance",
  PURCHASE_UNVERIFIED_LINE: "purchaseUnverifiedLine",
  PURCHASE_LINKED_GOODS: "purchaseLinkedGoods",
  PURCHASE_LINKED_SUPPLIER: "purchaseLinkedSupplier",
  PURCHASE_LINKED_BASIS: "purchaseLinkedBasis",
  PURCHASE_LINKED_SELLING_BASIS: "purchaseLinkedSellingBasis",
  PURCHASE_LINKED_DATE: "purchaseLinkedDate",
  PURCHASE_INVALID_COST: "purchaseInvalidCost",
  PURCHASE_INVALID_SELLING: "sellingPriceRequired",
  PURCHASE_BAD_RELATION: "purchaseInvalidRelation",
  PURCHASE_COMMITTED_QUANTITY: "purchaseCommittedQuantity",
  PURCHASE_COMMITTED_WEIGHT: "purchaseCommittedWeight",
  PURCHASE_RECONCILE_STOCK: "purchaseReconcileLot",
  PURCHASE_NO_SELLABLE_STOCK: "purchaseNoSellableStock",
  PURCHASE_RECONCILE_COST: "purchaseReconcileCost",
  PURCHASE_NO_COST_BALANCE: "purchaseNoCostBalance",
  PURCHASE_INVALID_UPDATE: "purchaseInvalidUpdate",
  EDIT_VERIFICATION_REQUIRED: "editVerifyPrompt",
};

interface PurchaseEntryFormProps {
  draftKey: string;
  canOverrideSaleRate?: boolean;
  canViewInvoice?: boolean;
  replacesId?: string;
  originalInvoiceDate?: string;
  originalSerialNumber?: number;
  originalInvoiceNumber?: string | null;
  originalUpdatedAt?: string;
  initialRows?: PurchaseEntryRow[];
  module?: InvoiceModule;
  businessName?: string;
  businessCode?: string;
  viewInvoiceUrlPrefix: string; // e.g. "/owner/purchases/entries" or "/partner/purchases/entries"
}

/**
 * Creates an initial empty purchase entry row with a stable UUID.
 */
function createDefaultRow(rowNumber: number): PurchaseEntryRow {
  return {
    id: `row-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
    rowNumber,
    customerName: "",
    carateGiven: "N",
    itemName: "",
    note: "",
    quantity: "",
    carateReceived: "N",
    weight: "",
    rate: "",
    per: "W",
    amount: 0,
    less: "",
  };
}

export function PurchaseEntryForm({
  draftKey,
  canOverrideSaleRate = false,
  canViewInvoice = true,
  replacesId,
  originalInvoiceDate,
  originalSerialNumber,
  originalInvoiceNumber,
  originalUpdatedAt,
  initialRows,
  module = "purchases",
  businessName,
  businessCode,

  viewInvoiceUrlPrefix,
}: PurchaseEntryFormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isSale = module === "sales";
  const bulkSale = isSale && !replacesId;
  const updatingPurchase = !isSale && Boolean(replacesId);
  const savedLineIds = updatingPurchase ? initialRows?.map(row => row.id) ?? [] : [];
  const heading = isSale ? "sale" : "purchaseProduct";
  const failure = isSale ? "salesFailure" : "failure";
  const { language, t } = useLanguage();
  const invoiceForm = useRef<HTMLFormElement>(null);
  const focusEntry = (last = false, buyer = false) => requestAnimationFrame(() => {
    const fields = invoiceForm.current?.querySelectorAll<HTMLInputElement>(buyer ? "[data-party-cell] input" : "[data-goods-cell] input");
    fields?.[last ? fields.length - 1 : 0]?.focus();
  });
  const confirmation = useRef<HTMLDialogElement>(null);

  const [rows, setRows] = useState(() => initialRows ?? [createDefaultRow(1)]);
  const currentRows = useRef(rows);
  const saving = useRef(false);
  const requestId = useRef<string | null>(null);
  const [correctionDate, setCorrectionDate] = useState(originalInvoiceDate?.slice(0, 10) ?? "");
  const [draftReady, setDraftReady] = useState(false);
  const [savedInvoice, setSavedInvoice] = useState<PurchaseInvoice | null>(null);
  const [bulkId, setBulkId] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<Message | null>(null);

  useEffect(() => {
    try {
      setBulkId(localStorage.getItem(draftKey + ":bulk"));
      const date = localStorage.getItem(draftKey + ":date");
      if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))) setCorrectionDate(date);
      const stored = localStorage.getItem(draftKey);
      if (stored) {
        const restored = JSON.parse(stored) as PurchaseEntryRow[];
        if (Array.isArray(restored) && restored.length > 0 && restored.every((row) =>
          row && typeof row.id === "string" && typeof row.rowNumber === "number" &&
          ["customerName", "itemName", "note"].every((field) => typeof row[field as keyof PurchaseEntryRow] === "string") &&
          ["quantity", "weight", "rate", "less"].every((field) => {
            const value = row[field as keyof PurchaseEntryRow];
            return typeof value === "string" || typeof value === "number";
          }) &&
          (row.per === "W" || row.per === "Q") &&
          (row.carateGiven === "Y" || row.carateGiven === "N") &&
          (row.carateReceived === "Y" || row.carateReceived === "N")
        )) {
          requestId.current = localStorage.getItem(draftKey + ":request");
          currentRows.current = restored;
          setRows(restored);
          setDraftStatus("draftRestored");
        }
      }
    } catch {
      setDraftStatus("draftUnavailable");
    }
    setDraftReady(true);
  }, [draftKey]);

  const updateDraft = useCallback((update: (previous: PurchaseEntryRow[]) => PurchaseEntryRow[]) => {
    if (saving.current) return;
    const next = update(currentRows.current);
    if (next === currentRows.current) return;
    requestId.current = null;
    currentRows.current = next;
    setRows(next);
    try {
      localStorage.setItem(draftKey, JSON.stringify(next));
      localStorage.removeItem(draftKey + ":request");
      setDraftStatus("draftStored");
    } catch {
      setDraftStatus("draftUnavailable");
    }
  }, [draftKey]);

  const clearDraft = useCallback(() => {
    const previous = JSON.stringify(currentRows.current);
    const empty = [createDefaultRow(1)];
    requestId.current = null;
    currentRows.current = empty;
    setRows(empty);
    try {
      if (localStorage.getItem(draftKey) === previous) {
        localStorage.removeItem(draftKey);
        localStorage.removeItem(draftKey + ":date");
        localStorage.removeItem(draftKey + ":request");
      }
      setDraftStatus(null);
    } catch {
      setDraftStatus("draftUnavailable");
    }
  }, [draftKey]);

  // 2. Real-time Indian clock state
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentDate(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // 3. Calculated Date / Time / Serial Number (Day of Year) in Asia/Kolkata
  const displayedDate = replacesId && correctionDate ? new Date(correctionDate + "T00:00:00Z") : currentDate;
  const formattedDate = formatDateIST(displayedDate);
  const formattedTime = useMemo(() => formatTimeIST(currentDate), [currentDate]);

  // 4. Submission & Dialog states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<{ key: Message; row?: number; detail?: string; amount?: string } | null>(null);
  const [showSuccessModal, setShowSuccessModal] = useState(false);

  // 5. Centralized Totals
  const stockRows = useMemo(() => {
    if (!bulkSale) return rows;
    const byCustomer = new Map<string | undefined, PurchaseEntryRow[]>();
    for (const row of rows) {
      const group = byCustomer.get(row.contactId);
      if (group) group.push(row);
      else byCustomer.set(row.contactId, [row]);
    }
    return [...byCustomer.values()].flat();
  }, [rows, bulkSale]);
  const stock = useSaleStock(stockRows, draftKey, isSale && draftReady);
  const blockedStock = !replacesId && [...stock.values()].some((row) =>
    row.loading || (!row.failed && (row.missingLot || row.needsMeasure || row.excessQuantity > 0 || row.excessWeight > 0))
  );
  // Row update handler with strict type safety
  const handleUpdateRow = useCallback(
    (
      id: string,
      field: keyof PurchaseEntryRow,
      value: PurchaseEntryRow[keyof PurchaseEntryRow]
    ) => {
      updateDraft((prevRows) =>
        prevRows.map((r) => {
          if (r.id !== id) return r;
          return {
            ...r, [field]: value,
            ...(field === "itemName" ? { goodId: undefined, goodsUnit: undefined, lotId: undefined } : {}),
            ...(field === "customerName" ? { contactId: undefined } : {}),
          };
        })
      );
    },
    [updateDraft]
  );

  const handleSelectMaster = useCallback((id: string, field: "itemName" | "customerName", option: MasterOption) => {
    updateDraft((previous) => previous.map((row) => {
      if (row.id !== id) return row;
      return field === "itemName"
        ? { ...row, itemName: option.name, goodId: option.id, goodsUnit: option.unit, lotId: undefined, overrideRate: false }
        : { ...row, customerName: option.name, contactId: option.id };
    }));
  }, [updateDraft]);

  // Row delete handler
  const handleDeleteRow = useCallback((id: string) => {
    updateDraft((prevRows) => {
      if (prevRows.length <= 1) return [{ ...createDefaultRow(1), customerName: prevRows[0].customerName, contactId: prevRows[0].contactId }];
      const updated = prevRows.filter((r) => r.id !== id);
      return updated.map((r, idx) => ({ ...r, rowNumber: idx + 1 }));
    });
  }, [updateDraft]);

  const handleAddRow = () => {
    updateDraft(previous => [...previous, {
      ...createDefaultRow(previous.length + 1),
      customerName: bulkSale ? "" : previous[0].customerName,
      contactId: bulkSale ? undefined : previous[0].contactId,
    }]);
    focusEntry(true, bulkSale);
  };

  const updateInvoiceParty = (name: string, contactId?: string) => {
    updateDraft(previous => previous.map((row, index) =>
      (bulkSale ? index === 0 : (row.customerName === previous[0].customerName && row.contactId === previous[0].contactId) || !row.customerName)
        ? { ...row, customerName: name, contactId }
        : row
    ));
  };

  const handleCancel = () => {
    if (draftStatus === "draftStored" || draftStatus === "draftRestored" || draftStatus === "draftUnavailable") {
      if (!window.confirm(t("invoiceDiscard"))) return;
    }
    clearDraft();
    if (replacesId) router.push(viewInvoiceUrlPrefix + "/" + replacesId);
    setErrorMessage(null);
    setSavedInvoice(null);
    setShowSuccessModal(false);
  };

  const handleSubmitInvoice = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const saveNew = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "new";
    if (!draftReady || saving.current) return;
    if (blockedStock) { setErrorMessage({ key: "stockInvalid" }); return; }
    setErrorMessage(null);

    // Client-side validation: ensure at least one valid row
    const validRows = currentRows.current.filter(
      (r) => (bulkSale && r.customerName.trim() !== "") || r.itemName.trim() !== "" || r.note.trim() !== "" ||
        (isSale && (r.carateGiven === "Y" || r.carateReceived === "Y")) || [r.quantity, r.weight, r.rate, r.less, r.plannedRate ?? ""].some((value) => value !== "" && value !== 0)
    );

    if (validRows.length === 0) {
      setErrorMessage({ key: "missingRows" });
      return;
    }

    // Validate each filled row
    for (const row of validRows) {
      if (isSale) {
        const invalid = (["given","received"] as const).some(direction => {
          const flag = direction === "given" ? row.carateGiven : row.carateReceived;
          const detail = row.carateDetails?.[direction];
          const previous = replacesId ? initialRows?.find(saved=>saved.id===row.id) : undefined;
          const previousFlag = direction === "given" ? previous?.carateGiven : previous?.carateReceived;
          if (!detail && previousFlag === "Y" && !previous?.carateDetails?.[direction] && previous?.goodId === row.goodId && previous?.contactId === row.contactId) return false;
          return flag === "Y" && (!detail?.type || !Number.isInteger(Number(detail.quantity)) || Number(detail.quantity) < 1 || Number(detail.quantity) > 2147483647);
        });
        if (invalid) { setErrorMessage({ key:"carateInvalid",row:row.rowNumber }); return; }
      }
      const original = updatingPurchase ? initialRows?.find(item => item.id === row.id) : undefined;
      if ((!row.goodId && (!original || original.goodId)) || (!row.contactId && (!original || original.contactId))) {
        setErrorMessage({ key: "stockChooseRecords", row: row.rowNumber });
        return;
      }
      if (!row.customerName.trim()) {
        setErrorMessage({ key: "missingParty", row: row.rowNumber });
        return;
      }
      if (!row.itemName.trim()) {
        setErrorMessage({ key: "missingItem", row: row.rowNumber });
        return;
      }
      if (row.customerName.trim().length > 255) {
        setErrorMessage({ key: "longParty", row: row.rowNumber });
        return;
      }
      if (row.itemName.trim().length > 255) {
        setErrorMessage({ key: "longItem", row: row.rowNumber });
        return;
      }
      if (row.note.trim().length > 2000) {
        setErrorMessage({ key: "longNote", row: row.rowNumber });
        return;
      }
      const q = safeParseDecimal(row.quantity);
      const w = safeParseDecimal(row.weight);
      const r = safeParseDecimal(row.rate);
      if (isSale && (row.per === "W" ? w : q) === 0) {
        setErrorMessage({ key: "selectedMeasure", row: row.rowNumber });
        return;
      }
      if (q === 0 && w === 0) {
        setErrorMessage({ key: "missingMeasure", row: row.rowNumber });
        return;
      }
      const sellingChanged = !original || safeParseDecimal(original.plannedRate) !== safeParseDecimal(row.plannedRate) ||
        (row.plannedRate !== undefined && row.plannedPer !== original.plannedPer);
      if (!isSale && sellingChanged && (safeParseDecimal(row.plannedRate) <= 0 || ((row.plannedPer ?? "Q") === "W" ? w : q) <= 0)) {
        setErrorMessage({ key: "sellingPriceRequired", row: row.rowNumber });
        return;
      }
      if (isSale && row.overrideRate && !row.overrideReason?.trim()) {
        setErrorMessage({ key: "overrideReasonRequired", row: row.rowNumber });
        return;
      }
      if ((!isSale || row.overrideRate) && r === 0 && (!original || r !== safeParseDecimal(original.rate))) {
        setErrorMessage({ key: "missingRate", row: row.rowNumber });
        return;
      }
    }

    try {
      saving.current = true;
      setIsSubmitting(true);

      const invoiceDate = replacesId && correctionDate ? new Date(correctionDate + "T00:00:00Z") : new Date();
      requestId.current ??= crypto.randomUUID();
      try {
        localStorage.setItem(draftKey, JSON.stringify(currentRows.current));
        localStorage.setItem(draftKey + ":request", requestId.current);
      } catch { /* The request still works without browser storage. */ }
      const payload = {
        requestId: requestId.current,
        invoiceDate: invoiceDate.toISOString(),
        correctionDate: replacesId && correctionDate ? correctionDate : undefined,
        expectedUpdatedAt: updatingPurchase ? originalUpdatedAt : undefined,
        serialNumber: getDayOfYear(invoiceDate),
        dayName: getDayNameIST(invoiceDate),
        items: validRows.map((r, idx) => ({
          rowNumber: idx + 1,
          lineId: savedLineIds.includes(r.id) ? r.id : undefined,
          customerName: r.customerName.trim(),
          sourceLineId: isSale && replacesId && initialRows?.some(row=>row.id===r.id) ? r.id : undefined,
          carateGiven: isSale ? r.carateGiven : updatingPurchase ? undefined : "N" as const,
          carateDetails: isSale ? {
            given: r.carateGiven === "Y" && r.carateDetails?.given ? { ...r.carateDetails.given, quantity:Number(r.carateDetails.given.quantity) } : undefined,
            received: r.carateReceived === "Y" && r.carateDetails?.received ? { ...r.carateDetails.received, quantity:Number(r.carateDetails.received.quantity) } : undefined,
          } : undefined,
          itemName: r.itemName.trim(),
          goodId: r.goodId,
          lotId: isSale ? r.lotId : undefined,
          overrideRate: isSale ? r.overrideRate : undefined,
          overrideReason: isSale && r.overrideRate ? r.overrideReason?.trim() : undefined,
          sellingRate: !isSale && r.plannedRate !== undefined ? safeParseDecimal(r.plannedRate) : undefined,
          sellingPer: !isSale && (r.plannedRate !== undefined || r.plannedPer) ? r.plannedPer ?? "Q" : undefined,
          contactId: r.contactId,
          note: r.note.trim() || null,
          quantity: safeParseDecimal(r.quantity),
          carateReceived: isSale ? r.carateReceived : updatingPurchase ? undefined : "N" as const,
          weight: safeParseDecimal(r.weight),
          rate: safeParseDecimal(r.rate),
          per: r.per,
          less: safeParseDecimal(r.less),
        })),
        status: "COMPLETED" as const,
      };

      if (bulkSale) {
        const response = await apiRequest<BulkSale>("/sales/bulk", { method: "POST", body: JSON.stringify(payload), timeoutMs: 20000 });
        if (!response.data) throw new Error(t("bulkLoadError"));
        setBulkId(response.data.id);
        try { localStorage.setItem(draftKey + ":bulk", response.data.id); } catch {}
        clearDraft();
        if (saveNew) focusEntry(false, true);
        return;
      }
      const res = await createPurchaseInvoice(payload, module, replacesId);

      if (res.success && res.data) {
        clearDraft();
        void queryClient.invalidateQueries({ queryKey: ["carates"] });
        void queryClient.invalidateQueries({ queryKey: ["entry-history"] });
        void queryClient.invalidateQueries({ queryKey: ["sale-stock"] });
        void queryClient.invalidateQueries({ queryKey: ["goods-flow"] });
        void queryClient.invalidateQueries({ queryKey: ["inventory-overview"] });
        void queryClient.invalidateQueries({ queryKey: ["master-options"] });
        if (replacesId) {
          router.replace(viewInvoiceUrlPrefix + "/" + (saveNew ? "new" : res.data.id + (updatingPurchase ? "?updated=1" : "")));
          return;
        }
        setSavedInvoice(res.data);
        setShowSuccessModal(!saveNew);
        if (saveNew) focusEntry();
      } else {
        setErrorMessage({ key: failure, detail: res.message });
      }
    } catch (err: unknown) {
      if (updatingPurchase) {
        const error = err instanceof ApiError ? err : null;
        const response = error?.data as { code?: string; data?: { row?: number; amount?: string } } | undefined;
        const key = purchaseUpdateMessages[response?.code ?? ""] ??
          (error?.statusCode === 401 ? "masterSignIn" : error?.statusCode === 403 ? "masterActionDenied" : "purchaseUpdateFailed");
        setErrorMessage({ key, row: response?.data?.row, amount: response?.data?.amount });
      } else {
        setErrorMessage({ key: failure, detail: err instanceof Error ? err.message : undefined });
      }
    } finally {
      saving.current = false;
      setIsSubmitting(false);
    }
  };


  useEffect(() => {
    if (showSuccessModal && savedInvoice && !confirmation.current?.open) {
      confirmation.current?.showModal();
    }
  }, [savedInvoice, showSuccessModal]);

  function updateCorrectionDate(date: string) {
    setCorrectionDate(date);
    requestId.current = null;
    try {
      localStorage.setItem(draftKey + ":date", date);
      localStorage.setItem(draftKey, JSON.stringify(currentRows.current));
      localStorage.removeItem(draftKey + ":request");
      setDraftStatus("draftStored");
    } catch {
      setDraftStatus("draftUnavailable");
    }
  }
  const weekday = new Intl.DateTimeFormat(language + "-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
  }).format(displayedDate);
  const metadata = [
    { label: "invoiceNumber", value: replacesId ? (originalInvoiceNumber ?? "#" + originalSerialNumber) : t("invoiceAssignedOnSave") },
    { label: "date", value: formattedDate },
    { label: "day", value: weekday },
    { label: "time", value: formattedTime },
    { label: "totalEntries", value: rows.length },
  ] as const;

  return (
    <div className="min-w-0 text-slate-700">
      <GuidedTour module={module} />

      {errorMessage && (
        <div role="alert" className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 mb-2 p-3 text-sm text-red-800">
          <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
          <div className="flex-1">
            {errorMessage.row !== undefined && <strong>{t("row")} {errorMessage.row} · </strong>}
            {t(errorMessage.key).replace("{amount}", errorMessage.amount ?? "")}
            {errorMessage.detail && <p lang="en" className="mt-1 break-words text-xs">{errorMessage.detail}</p>}
          </div>
          <button type="button" className="underline" onClick={() => setErrorMessage(null)}>{t("close")}</button>
        </div>
      )}

      <form
        ref={invoiceForm}
        onSubmit={handleSubmitInvoice}
        onInvalid={(event) => {
          const input = event.target;
          if (!(input instanceof HTMLInputElement) || input.type !== "number") return;
          event.preventDefault();
          if (event.currentTarget.querySelector("input:invalid") !== input) return;
          const position = input.closest("[data-entry-row]")?.getAttribute("data-entry-row");
          const row = position ? Number(position) : undefined;
          setErrorMessage({ key: "invalidNumber", row });
          input.focus();
        }}
        className="entry-panel invoice-sheet"
      >
        <fieldset disabled={!draftReady || isSubmitting} className="min-w-0">
          <header id="invoice-metadata" className="invoice-header">
            <div className="flex min-w-0 items-start gap-3">
              <span className="rounded-lg bg-[#EAF4FC] p-2 text-[#1E60A3]"><FileText aria-hidden className="size-5" /></span>
              <div className="min-w-0">
                <h1 className="text-xl font-semibold tracking-tight text-[#123D63]">{t(replacesId ? "stockEditInvoice" : heading)}</h1>
                <p className="break-words text-sm text-slate-600">{businessName || t("business")}{businessCode && <span className="ms-2 tabular-nums">{businessCode}</span>}</p>
              </div>
            </div>
            <dl className="invoice-metadata">
              {metadata.map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-xs font-medium text-slate-600">{t(label)} <HelpIcon module={module} topic={label==="invoiceNumber" ? "serial" : label}/></dt>
                  <dd className="text-sm font-semibold tabular-nums text-[#123D63]">{label === "date" && replacesId ? <input type="date" className="entry-control" required aria-label={t("date")} value={correctionDate} onChange={event => updateCorrectionDate(event.target.value)} /> : value}</dd>
                </div>
              ))}
            </dl>
            {bulkSale ? <p className="w-full text-sm text-slate-600 lg:w-60">{t("bulkEntryHint")}</p> : <div className="w-full min-w-0 lg:w-60">
              <p className="mb-1 text-xs font-semibold text-[#123D63]">{t(isSale ? "CUSTOMER" : "SUPPLIER")} <HelpIcon module={module} topic="customerName"/></p>
              <MasterCombobox label={t(isSale ? "CUSTOMER" : "SUPPLIER")} value={rows[0].customerName}
                kind="contacts" module={module} scope={draftKey} onChange={updateInvoiceParty}
                onSelect={option => updateInvoiceParty(option.name, option.id)} onCommit={() => focusEntry()} />
            </div>}
          </header>
          {updatingPurchase && initialRows?.some(original => rows.some(row => row.id === original.id && safeParseDecimal(row.rate) !== safeParseDecimal(original.rate))) &&
            <p className="border-y border-blue-100 bg-blue-50 px-3 py-2 text-sm text-[#123D63]">{t("editGuide6")} {t("purchaseCostAuditExplanation")} <HelpIcon topic="purchaseRate"/></p>}
          <PurchaseEntryTable stock={stock} replacing={Boolean(replacesId)} canOverrideSaleRate={canOverrideSaleRate} draftKey={draftKey} onSelectMaster={handleSelectMaster} module={module} rows={rows} onUpdateRow={handleUpdateRow} onDeleteRow={handleDeleteRow} savedLineIds={savedLineIds} onAddRow={handleAddRow} />
        </fieldset>
        <footer className="invoice-actions">
          <p aria-live="polite" className="text-xs text-slate-600">{t(blockedStock ? ([...stock.values()].some(row => row.loading) ? "stockValidating" : "stockInvalid") : savedInvoice ? (isSale ? "salesSaved" : "saved") : draftStatus ?? "draftHint")}</p>
          <div className="ms-auto flex flex-wrap justify-end gap-2">
            {isSale && canViewInvoice && savedInvoice && !showSuccessModal && <SaleInvoiceActions id={savedInvoice.id} number={savedInvoice.invoiceNumber} href={viewInvoiceUrlPrefix + "/" + savedInvoice.id} />}
            {isSale && canViewInvoice && savedInvoice && (
              <button type="button" onClick={() => router.push(viewInvoiceUrlPrefix + "/" + savedInvoice.id)} className="entry-button">
                <Send aria-hidden className="size-4" />{t("sendInvoice")}
              </button>
            )}
            <button type="button" disabled={!draftReady || isSubmitting} className="entry-button border-transparent" onClick={handleCancel}>{t("cancel")}</button>
            <button type="submit" value="new" disabled={!draftReady || isSubmitting || blockedStock} className="entry-button bg-white">
              <FilePlus2 aria-hidden className="size-4" />{t("invoiceSaveNew")}
            </button><HelpIcon module={module} topic="helpSaveNew"/>
            <button id="purchase-save" type="submit" disabled={!draftReady || isSubmitting || blockedStock} className="entry-button entry-button-primary">
              <Save aria-hidden className="size-4" />{t(isSubmitting ? "saving" : bulkSale ? "bulkSaveAll" : "save")}
            </button><HelpIcon module={module} topic="save"/>
          </div>
        </footer>
      </form>

      {bulkId && <BulkSaleResult key={bulkId} id={bulkId} canView={canViewInvoice} invoicePrefix={viewInvoiceUrlPrefix} />}

      {showSuccessModal && savedInvoice && (
        <dialog ref={confirmation} aria-labelledby="purchase-confirmation-title" onCancel={() => setShowSuccessModal(false)} className="fixed inset-0 m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-[#E2EAF2] bg-white p-5 text-slate-700 shadow-xl backdrop:bg-slate-900/45">
          <h2 id="purchase-confirmation-title" className="text-lg font-semibold text-[#123D63]">{t(isSale ? "salesSaved" : "saved")}</h2>
          <dl className="my-4 space-y-2 rounded-md bg-[#F5F9FD] p-3 text-sm">
            <div className="flex justify-between gap-2"><dt>{t("invoiceNumber")}</dt><dd className="break-all text-right">{savedInvoice.invoiceNumber ?? "#" + savedInvoice.serialNumber}</dd></div>
            <div className="flex justify-between gap-2"><dt>{t("totalEntries")}</dt><dd>{savedInvoice.totalEntries}</dd></div>
            <div className="flex justify-between gap-2 font-semibold"><dt>{t(isSale ? "netReceivable" : "net")}</dt><dd className="tabular-nums">{Number(savedInvoice.netAmount).toLocaleString("en-IN", { style: "currency", currency: "INR" })}</dd></div>
          </dl>
          {isSale && canViewInvoice && <SaleInvoiceActions id={savedInvoice.id} number={savedInvoice.invoiceNumber} href={viewInvoiceUrlPrefix + "/" + savedInvoice.id} />}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setShowSuccessModal(false)} className="entry-button">{t("close")}</button>
            {!isSale && <button type="button" onClick={() => router.push(viewInvoiceUrlPrefix + "/" + savedInvoice.id)} className="entry-button entry-button-primary"><FileText aria-hidden className="size-4" />{t("print")}</button>}
          </div>
        </dialog>
      )}
    </div>
  );
}






