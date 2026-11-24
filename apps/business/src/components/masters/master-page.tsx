"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, Package, Pencil, Plus, Save, Search, Trash2, Users } from "lucide-react";
import { SuggestionInput } from "@/components/search-suggestions";
import { GuidedTour, type GuideStep } from "@/components/guided-tour";
import { HelpIcon } from "@/components/help-icon";
import { useLanguage } from "@/components/language-selector";
import { usePartnerContext } from "@/context/partner-context";
import { apiRequest, ApiError } from "@/lib/api-client";
import type { HelpTopic } from "@/lib/help-content";
import { languageIndex, type Message } from "@/lib/i18n";
import { indianStates, type MasterKind, type MasterRecord } from "@/lib/master-data";

const emptyForm = { name: "", unit: "", note: "", address: "", state: "", mobile: "", type: "", otherType: "" };
const pageSize = 15;

function masterError(error: unknown): Message {
  if (!(error instanceof ApiError)) return "masterFailure";
  const code = typeof error.data === "object" && error.data !== null && "code" in error.data ? error.data.code : null;
  if (code === "INVALID_MOBILE") return "masterMobileInvalid";
  if (code === "MASTER_SCHEMA_REQUIRED") return "masterSchemaRequired";
  if (error.statusCode === 401) return "masterSignIn";
  if (error.statusCode === 403) return "masterActionDenied";
  if (error.statusCode === 409) return "masterDuplicate";
  if (error.statusCode === 400) return "masterInvalid";
  if (error.statusCode === 0 || error.statusCode === 408) return "masterConnection";
  return "masterFailure";
}
const filters = { allContacts: "", customers: "CUSTOMER", suppliers: "SUPPLIER" } as const;
const goodsTour: GuideStep[] = [
  { target: "master-heading", title: "addGoods", description: "masterGoodsHelp" },
  { target: "master-name", title: "goodsName" },
  { target: "master-unit", title: "unitType" },
  { target: "master-note", title: "masterNote" },
  { target: "master-save", title: "addGoods", description: "masterSaveHelp" },
  { target: "master-list", title: "goodsList", description: "masterGoodsHelp" },
  { target: "master-actions", title: "actions", description: "masterActionsHelp" },
];
const contactTour: GuideStep[] = [
  { target: "master-heading", title: "contactsMaster", description: "masterContactHelp" },
  { target: "master-name", title: "contactName" },
  { target: "master-address", title: "address" },
  { target: "master-state", title: "state" },
  { target: "master-mobile", title: "mobile" },
  { target: "master-type", title: "contactType" },
  { target: "master-note", title: "masterNote" },
  { target: "master-save", title: "addContact", description: "masterSaveHelp" },
  { target: "master-filters", title: "allContacts", description: "masterFilterHelp" },
  { target: "master-list", title: "contactsList", description: "masterActionsHelp" },
];

type TableColumn = { key: Exclude<keyof typeof emptyForm, "otherType"> | "serial"; topic: HelpTopic; label: Message; width: number };

const serialColumn: TableColumn = { key: "serial", topic: "masterSerial", label: "invoiceRowNumber", width: 130 };
const noteColumn: TableColumn = { key: "note", topic: "masterNote", label: "note", width: 195 };

const goodsColumns: TableColumn[] = [
  serialColumn,
  { key: "name", topic: "goodsName", label: "goodsName", width: 200 },
  { key: "unit", topic: "unitType", label: "unitType", width: 140 },
  noteColumn,
];

const contactColumns: TableColumn[] = [
  serialColumn,
  { key: "name", topic: "contactName", label: "contactName", width: 180 },
  { key: "address", topic: "address", label: "address", width: 180 },
  { key: "state", topic: "state", label: "state", width: 155 },
  { key: "mobile", topic: "mobile", label: "mobile", width: 165 },
  { key: "type", topic: "contactType", label: "contactType", width: 165 },
  noteColumn,
];

function MasterTable({ columns, entry, labelId, children }: {
  columns: TableColumn[]; entry?: boolean; labelId: string; children: ReactNode;
}) {
  const { t } = useLanguage();
  const actionWidth = 195;
  const width = actionWidth + columns.reduce((total, column) => total + column.width, 0);

  return <div className={"invoice-scroll master-table-scroll" + (entry ? " master-entry-scroll" : "")} tabIndex={0} role="region" aria-labelledby={labelId}>
    <table className="invoice-grid master-invoice-grid" style={{ minWidth: width }} aria-labelledby={labelId}>
      <colgroup>{columns.map(column => <col key={column.key} style={{ width: column.width }} />)}<col style={{ width: actionWidth }} /></colgroup>
      <thead><tr>
        {columns.map(column => <th key={column.key} scope="col" className={column.key === "serial" ? "text-center" : "text-start"}>
          {entry ? <span className="inline-flex items-center gap-0.5">{t(column.label)}<HelpIcon topic={column.topic} /></span> : t(column.label)}
        </th>)}
        <th id={entry ? undefined : "master-actions"} scope="col" className="text-end">{t(entry ? "invoiceAction" : "actions")}{!entry && <><HelpIcon topic="editMaster"/><HelpIcon topic="archiveMaster"/></>}</th>
      </tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}

export function MasterPage({ kind, owner }: { kind: MasterKind; owner: boolean }) {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const partner = usePartnerContext();
  const goods = kind === "goods";
  const prefix = goods ? "inventory" : "contacts";
  const canView = owner || partner.permissions.includes(prefix + ":view");
  const canCreate = owner || partner.permissions.includes(prefix + ":create");
  const canEdit = owner || partner.permissions.includes(prefix + ":edit");
  const canDelete = owner || partner.permissions.includes(prefix + ":delete");
  const [records, setRecords] = useState<MasterRecord[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<MasterRecord | null>(null);
  const [search, setSearch] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const search = params.get("q");
    if (search) setSearch(search);
    const type = params.get("type");
    if (!goods && canCreate && (type==="CUSTOMER"||type==="SUPPLIER")) setForm(form=>({...form,type}));
  }, [goods,canCreate]);
  const [filter, setFilter] = useState<keyof typeof filters>("allContacts");
  const [sort, setSort] = useState<"serial" | "name">("serial");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<Message | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState<Message | null>(null);
  const [notice, setNotice] = useState<Message | null>(null);
  const [dialog, setDialog] = useState<{ record: MasterRecord; archive: boolean } | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!canView) return;
    let active = true;
    setLoading(true);
    setLoadError(null);
    apiRequest<MasterRecord[]>("/" + kind).then((response) => {
      if (!response.data) throw Error("Missing records");
      if (active) setRecords(response.data);
    }).catch((error) => { if (active) setLoadError(masterError(error)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canView, kind, loadAttempt]);

  useEffect(() => {
    if (dialog && !dialogRef.current?.open) dialogRef.current?.showModal();
  }, [dialog]);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    const matchType = filters[filter];
    return records.filter((record) =>
      (!matchType || record.type === matchType || record.type === "BOTH") &&
      (record.name.toLocaleLowerCase().includes(term) || Boolean(!goods && record.mobile?.includes(term)))
    ).sort((a, b) => sort === "name" ? a.name.localeCompare(b.name, language) : a.serialNumber - b.serialNumber);
  }, [records, filter, search, sort, language, goods]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const tableColumns = goods ? goodsColumns : contactColumns;
  const nameLabel = goods ? "goodsName" : "contactName";
  const columns = goods ? ["unitType", "note"] as const : ["address", "state", "mobile", "contactType", "note"] as const;
  const stateLabel = (code?: string | null) => code && code in indianStates ? indianStates[code as keyof typeof indianStates][languageIndex[language]] : "—";
  const fieldValue = (record: MasterRecord, field: typeof columns[number]) => {
    switch (field) {
      case "unitType": return record.unit ? t(record.unit) : "—";
      case "state": return stateLabel(record.state);
      case "contactType": return record.type ? <span className="inline-block rounded-full bg-[#EAF4FC] px-2 py-1 text-xs font-semibold text-[#123D63]">{record.type === "OTHER" ? record.otherType || t("OTHER") : t(record.type)}</span> : t("masterUnclassified");
      default: return record[field] || "—";
    }
  };

  function change(field: keyof typeof emptyForm, value: string) {
    setForm((previous) => ({ ...previous, [field]: value }));
  }

  function beginEdit(record: MasterRecord) {
    setEditing(record);
    setForm({
      name: record.name, unit: record.unit ?? "", note: record.note ?? "",
      address: record.address ?? "", state: record.state ?? "", mobile: record.mobile ?? "", type: record.type ?? "", otherType: record.otherType ?? "",
    });
    setError(null);
    setNotice(null);
    document.getElementById("master-name")?.focus();
  }

  async function mutate(event?: FormEvent, archiveId?: string) {
    event?.preventDefault();
    if (pending.current) return;
    setNotice(null);
    if (!archiveId && !form.name.trim()) {
      setError("masterInvalid");
      return;
    }
    if (!archiveId && !goods && form.type === "OTHER" && !form.otherType.trim()) {
      setError("otherContactType");
      return;
    }
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const id = archiveId || editing?.id;
      const response = await apiRequest<MasterRecord>("/" + kind + (id ? "/" + id : ""), {
        method: archiveId ? "DELETE" : id ? "PATCH" : "POST",
        body: archiveId ? undefined : JSON.stringify(goods
          ? { name: form.name, unit: form.unit, note: form.note }
          : { name: form.name, type: form.type, otherType: form.type === "OTHER" ? form.otherType : undefined, address: form.address, state: form.state, mobile: form.mobile, note: form.note }),
      });
      if (!response.success) throw Error("Operation failed");
      if (archiveId) {
        setRecords((previous) => previous.filter((record) => record.id !== archiveId));
        setDialog(null);
        if (editing?.id === archiveId) {
          setEditing(null);
          setForm(emptyForm);
        }
      } else if (response.data) {
        const saved = response.data;
        setRecords((previous) => [...previous.filter((record) => record.id !== saved.id), saved]);
        setEditing(null);
        setForm(emptyForm);
        setSearch("");
        setFilter("allContacts");
        setPage(Math.ceil((records.length + (editing ? 0 : 1)) / pageSize));
        setSort("serial");
      }
      void queryClient.invalidateQueries({ queryKey: ["master-options"] });
      setNotice(archiveId ? "masterArchived" : "masterSaved");
    } catch (err) {
      setError(masterError(err));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (!canView) return <p role="alert" className="mx-auto max-w-5xl p-8">{t("masterDenied")}</p>;

  const showForm = editing ? canEdit : canCreate;
  const title = goods ? "addGoods" : "contactsMaster";
  const Icon = goods ? Package : Users;

  const controls: Record<TableColumn["key"], ReactNode> = {
    serial: <span id="master-serial" className="block text-center text-xs font-medium text-slate-600 tabular-nums">{editing?.serialNumber ?? t("autoAssigned")}</span>,
    name: <input id="master-name" aria-label={t(nameLabel)} className="entry-control" required maxLength={160} value={form.name} onChange={event => change("name", event.target.value)} />,
    unit: <select id="master-unit" aria-label={t("unitType")} className="entry-control" value={form.unit} onChange={event => change("unit", event.target.value)}>
      <option value="">{t("masterOptional")}</option><option value="CRATE">{t("CRATE")}</option><option value="BOX">{t("BOX")}</option>
    </select>,
    address: <textarea id="master-address" aria-label={t("address")} rows={1} maxLength={2000} className="entry-control resize-y" value={form.address} onChange={event => change("address", event.target.value)} />,
    state: <select id="master-state" aria-label={t("state")} className="entry-control" value={form.state} onChange={event => change("state", event.target.value)}>
      <option value="">{t("chooseState")}</option>{Object.entries(indianStates).map(([code, labels]) => <option key={code} value={code}>{labels[languageIndex[language]]}</option>)}
    </select>,
    mobile: <input id="master-mobile" aria-label={t("mobile")} type="tel" maxLength={24} className="entry-control" value={form.mobile} onChange={event => change("mobile", event.target.value)} />,
    type: <><select id="master-type" aria-label={t("contactType")} className="entry-control" value={form.type} onChange={event => change("type", event.target.value)}>
      <option value="">{t("masterUnclassified")}</option>
      {(["CUSTOMER", "SUPPLIER", "BOTH", "WORKER", "OTHER"] as const).map(type => <option key={type} value={type}>{t(type)}</option>)}
    </select>{form.type === "OTHER" && <input className="entry-control mt-2" aria-label={t("otherContactType")}
      placeholder={t("otherContactType")} maxLength={80} required value={form.otherType}
      onChange={event => change("otherType", event.target.value)} />}</>,
    note: <textarea id="master-note" aria-label={t("masterNote")} rows={1} maxLength={2000} className="entry-control resize-y" value={form.note} onChange={event => change("note", event.target.value)} />,
  };
  const columnCount = tableColumns.length + 1;
  const SubmitIcon = editing ? Save : Plus;

  return <main className="invoice-page mx-auto w-full max-w-[1536px] space-y-3 px-3 py-3 text-slate-700 sm:px-5 sm:py-5 lg:px-6">
    <header id="master-heading" className="entry-panel entry-heading flex items-center gap-3 px-3 py-2.5 sm:px-5">
      <span className="rounded-lg bg-[#EAF4FC] p-2 text-[#1E60A3]"><Icon aria-hidden className="size-5" /></span>
      <h1 className="text-xl font-semibold tracking-tight text-[#123D63]">{t(title)} <HelpIcon topic={goods ? "addGoods" : "addContact"}/></h1>
    </header>
    <GuidedTour preferenceKey={"goods-keeping-" + kind + "-tour"} customSteps={(goods ? goodsTour : contactTour).filter((step) => showForm || ["master-heading", "master-filters", "master-list", "master-actions"].includes(step.target))} />
    {notice && <p role="status" className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-800">{t(notice)}</p>}
    {error && !dialog && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{t(error)}</p>}
    {showForm && <form className="entry-panel invoice-sheet" noValidate onSubmit={(event) => void mutate(event)}>
      <fieldset disabled={busy || loading || Boolean(loadError)} className="min-w-0" aria-labelledby="master-heading">
        <MasterTable columns={tableColumns} entry labelId="master-heading">
          <tr className="invoice-item">
            {tableColumns.map(column => <td key={column.key}>{controls[column.key]}</td>)}
            <td>
              <div className="flex justify-end gap-2">
                {editing && <button type="button" className="entry-button" onClick={() => { setEditing(null); setForm(emptyForm); setError(null); }}>{t("cancel")}</button>}
                <button id="master-save" type="submit" className="entry-button entry-button-primary whitespace-nowrap">
                  <SubmitIcon aria-hidden className="size-4 shrink-0" />{t(busy ? "saving" : editing ? "save" : goods ? "addGoods" : "addContact")}
                </button>
              </div>
            </td>
          </tr>
        </MasterTable>
      </fieldset>
    </form>}
    <section aria-labelledby="master-list" className="entry-panel invoice-sheet">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 id="master-list" className="text-sm font-semibold text-[#123D63]">{t(goods ? "goodsList" : "contactsList")}</h2>
          <p className="text-xs text-slate-600">{t("masterTotal")} · <span className="font-semibold tabular-nums text-[#123D63]">{records.length}</span></p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 grow sm:w-52">
            <Search aria-hidden className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
            <SuggestionInput scope={goods ? "goods" : "contacts"} type="search" className="entry-control master-search" aria-label={t(goods ? "search" : "masterSearch")} placeholder={t(goods ? "search" : "masterSearch")} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
          </div>
          <div className="min-w-0 max-w-full sm:w-40"><select aria-label={t("masterSort")} className="entry-control" value={sort} onChange={(event) => { setSort(event.target.value as typeof sort); setPage(1); }}>
            <option value="serial">{t("masterSerial")}</option><option value="name">{t(nameLabel)}</option>
          </select></div>
        </div>
        {!goods && <div id="master-filters" className="flex w-full flex-wrap gap-1">
          {(Object.keys(filters) as Array<keyof typeof filters>).map(key => <button key={key} type="button" aria-pressed={filter === key} onClick={() => { setFilter(key); setPage(1); }} className={"entry-button " + (filter === key ? "border-[#BBD5EE] bg-[#EAF4FC]" : "border-transparent")}>{t(key)}</button>)}<HelpIcon topic={filter}/>
        </div>}
      </div>
      <MasterTable columns={tableColumns} labelId="master-list">
        {loading ? <tr><td colSpan={columnCount}><p role="status" className="px-2 py-3 text-sm">{t("masterLoading")}</p></td></tr> :
          loadError ? <tr><td colSpan={columnCount}><div role="alert" className="flex items-center gap-3 px-2 py-3 text-sm">
            <span>{t(loadError)}</span><button type="button" className="entry-button" onClick={() => setLoadAttempt(n => n + 1)}>{t("masterRetry")}</button>
          </div></td></tr> :
          visible.length === 0 ? <tr><td colSpan={columnCount}><p className="px-2 py-3 text-sm text-slate-600">{t("masterEmpty")}</p></td></tr> :
          visible.map(record => <tr key={record.id} className={"invoice-item" + (editing?.id === record.id ? " bg-[#EDF5FC]" : "")}>
            <td className="text-center tabular-nums">{record.serialNumber}</td>
            <th scope="row" className="break-words text-start font-semibold text-[#123D63]">{record.name}</th>
            {columns.map(column => <td key={column} className={"break-words" + (column === "mobile" ? " tabular-nums" : "")}>{fieldValue(record, column)}</td>)}
            <td><div className="flex justify-end gap-1">
              {!goods && <button type="button" className="invoice-icon" title={t("viewMaster")} aria-label={t("viewMaster") + " " + record.name} onClick={() => { setError(null); setDialog({ record, archive: false }); }}><Eye className="size-4" aria-hidden /></button>}
              {canEdit && <button type="button" className="invoice-icon" title={t("editMaster")} aria-label={t("editMaster") + " " + record.name} disabled={busy} onClick={() => beginEdit(record)}><Pencil className="size-4" aria-hidden /></button>}
              {canDelete && <button type="button" className="invoice-icon invoice-delete" title={t("archiveMaster")} aria-label={t("archiveMaster") + " " + record.name} disabled={busy} onClick={() => { setError(null); setDialog({ record, archive: true }); }}><Trash2 className="size-4" aria-hidden /></button>}
            </div></td>
          </tr>)}
      </MasterTable>
      {pageCount > 1 && <div className="flex items-center justify-end gap-3 px-3 py-2 text-sm sm:px-5">
        <button type="button" className="entry-button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>{t("previous")}</button>
        <span className="tabular-nums">{currentPage} / {pageCount}</span>
        <button type="button" className="entry-button" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>{t("next")}</button>
      </div>}
    </section>
    {dialog && <dialog ref={dialogRef} aria-labelledby="master-dialog-title" onCancel={(event) => { event.preventDefault(); if (!busy) setDialog(null); }} className="fixed inset-0 m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-[#E2EAF2] bg-white p-5 text-slate-700 shadow-xl backdrop:bg-slate-900/45">
      <h2 id="master-dialog-title" className="break-words text-lg font-semibold text-[#123D63]">{dialog.record.name}</h2>
      {dialog.archive ? <p className="my-3 text-sm">{t("archiveConfirm")}</p> : <dl className="my-4 space-y-2 text-sm">{columns.map((column) => <div key={column} className="flex justify-between gap-3"><dt>{t(column)}</dt><dd className="text-right">{fieldValue(dialog.record, column)}</dd></div>)}</dl>}
      {error && <p role="alert" className="mb-3 text-sm text-red-800">{t(error)}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="entry-button" disabled={busy} onClick={() => setDialog(null)}>{t(dialog.archive ? "cancel" : "close")}</button>
        {dialog.archive && <button type="button" className="entry-button border-red-200 text-red-700" disabled={busy} onClick={() => void mutate(undefined, dialog.record.id)}>{t("archiveMaster")}</button>}
      </div>
    </dialog>}
  </main>;
}


