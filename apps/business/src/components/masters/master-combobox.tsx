"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useLanguage } from "@/components/language-selector";
import { apiRequest } from "@/lib/api-client";
import { languageIndex } from "@/lib/i18n";
import { indianStates, type MasterKind, type MasterOption, type MasterOptions } from "@/lib/master-data";
import type { InvoiceModule } from "@/types/purchase";

function Highlight({ text, query }: { text: string; query: string }) {
  const start = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (start < 0) return text;
  const end = start + query.length;
  return <>{text.slice(0, start)}<mark className="rounded bg-[#D9EEFF] text-[#123D63]">{text.slice(start, end)}</mark>{text.slice(end)}</>;
}

export function MasterCombobox({ label, value, kind, module, scope, onChange, onSelect, onCommit }: {
  label: string;
  value: string;
  kind: MasterKind;
  module: InvoiceModule;
  scope: string;
  onChange: (value: string) => void;
  onSelect: (option: MasterOption) => void;
  onCommit?: (input: HTMLInputElement) => void;
}) {
  const { t, language } = useLanguage();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [active, setActive] = useState(-1);
  const term = query.trim().toLowerCase();
  const waiting = term !== debounced;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(term), 180);
    return () => window.clearTimeout(timer);
  }, [term]);

  const lookup = useQuery({
    queryKey: ["master-options", scope, module, kind, debounced],
    enabled: open && !waiting,
    staleTime: 15_000,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ kind, search: debounced });
      const response = await apiRequest<MasterOptions>("/" + module + "/master-options?" + params, { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) });
      if (!response.data) throw Error("Missing master options");
      return response.data[kind];
    },
  });
  const results = waiting ? [] : lookup.data ?? [];
  const loading = waiting || lookup.isPending;
  const phoneQuery = term.replace(/[\s()+-]/g, "").replace(/^91(?=\d{10}$)/, "");

  useEffect(() => {
    if (!open || !input.current || !popup.current) return;
    const anchor = input.current;
    const panel = popup.current;
    function position() {
      const rect = anchor.getBoundingClientRect();
      const viewport = window.visualViewport;
      const topEdge = viewport?.offsetTop ?? 0;
      const bottomEdge = topEdge + (viewport?.height ?? innerHeight);
      const rightEdge = (viewport?.offsetLeft ?? 0) + (viewport?.width ?? innerWidth);
      const leftEdge = viewport?.offsetLeft ?? 0;
      const below = bottomEdge - rect.bottom - 8;
      const above = rect.top - topEdge - 8;
      const preferAbove = below < 180 && above > below;
      const width = Math.min(rightEdge - leftEdge - 16, Math.max(rect.width, kind === "goods" ? 260 : 310));
      Object.assign(panel.style, {
        left: Math.max(leftEdge + 8, Math.min(rect.left, rightEdge - width - 8)) + "px",
        width: width + "px",
        top: preferAbove ? "auto" : rect.bottom + 4 + "px",
        bottom: preferAbove ? innerHeight - rect.top + 4 + "px" : "auto",
        maxHeight: Math.max(40, Math.min(310, preferAbove ? above : below)) + "px",
      });
    }
    function outside(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && !anchor.contains(target) && !panel.contains(target)) setOpen(false);
    }

    position();
    panel.showPopover();
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    window.visualViewport?.addEventListener("resize", position);
    window.visualViewport?.addEventListener("scroll", position);
    return () => {
      panel.hidePopover();
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("scroll", position);
    };
  }, [open, kind]);

  useEffect(() => {
    if (active < 0) return;
    const panel = popup.current;
    const option = panel?.querySelector('[aria-selected="true"]');
    if (!panel || !option) return;
    const listRect = panel.getBoundingClientRect();
    const itemRect = option.getBoundingClientRect();
    if (itemRect.bottom > listRect.bottom) panel.scrollTop += itemRect.bottom - listRect.bottom + 4;
    if (itemRect.top < listRect.top) panel.scrollTop -= listRect.top - itemRect.top + 4;
  }, [active]);

  function choose(option: MasterOption) {
    onSelect(option);
    setQuery("");
    setActive(-1);
    setOpen(false);
    if (input.current) onCommit?.(input.current);
  }

  return <div>
    <input ref={input} className="entry-control" type="text" aria-label={label} role="combobox" autoComplete="off"
      placeholder={t(kind === "goods" ? "lookupGoods" : "lookupContacts")} maxLength={255}
      aria-expanded={open} aria-controls={id} aria-autocomplete="list"
      aria-activedescendant={open && results[active] ? id + "-" + active : undefined}
      value={value}
      onFocus={() => setOpen(true)}
      onClick={() => setOpen(true)}
      onBlur={(event) => { if (!popup.current?.contains(event.relatedTarget)) setOpen(false); }}
      onChange={(event) => { onChange(event.target.value); setQuery(event.target.value.slice(0, 160)); setActive(-1); setOpen(true); }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
        if (open && results.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
          event.preventDefault();
          setActive((index) => index < 0 || index >= results.length
            ? (event.key === "ArrowDown" ? 0 : results.length - 1)
            : (index + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
        }
        if (event.key === "Enter" && onCommit && !results[active]) event.preventDefault();
        if (event.key === "Enter" && open && results[active]) {
          event.preventDefault();
          choose(results[active]);
        }
      }}
    />
    <div ref={popup} id={id} role="listbox" aria-label={label} aria-busy={loading} popover="manual"
      className="fixed inset-auto z-50 m-0 overscroll-contain overflow-auto rounded-lg border border-[#E2EAF2] bg-white p-1.5 text-sm shadow-lg">
      {open && results.map((option, index) => {
        const tag = kind === "goods" ? option.unit : option.type;
        const state = option.state && Object.hasOwn(indianStates, option.state)
          ? indianStates[option.state as keyof typeof indianStates][languageIndex[language]]
          : null;
        const details = kind === "goods" ? option.note : option.address;
        return <div key={option.id} id={id + "-" + index} role="option" aria-selected={index === active}
          className={"min-h-[54px] cursor-pointer rounded-md border-s-2 px-2.5 py-1.5 hover:bg-[#EAF4FC] " + (index === active ? "border-[#2675C5] bg-[#EAF4FC]" : "border-transparent")}
          onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option)}>
          <div className="flex items-start justify-between gap-2">
            <span className="min-w-0 break-words font-semibold text-[#123D63]"><Highlight text={option.name} query={term} /></span>
            {tag && <span className="shrink-0 rounded bg-[#EAF4FC] px-1.5 py-0.5 text-[11px] font-semibold text-[#123D63]">{t(tag)}</span>}
          </div>
          <div className="mt-0.5 flex flex-wrap gap-x-1.5 text-xs leading-4 text-slate-600">
            <span className="tabular-nums">#{option.serialNumber}</span>
            {kind === "contacts" && option.mobile && <><span aria-hidden>·</span><span className="tabular-nums"><Highlight text={option.mobile} query={phoneQuery} /></span></>}
            {kind === "contacts" && state && <><span aria-hidden>·</span><span>{state}</span></>}
            {kind === "goods" && details?.trim() && <><span aria-hidden>·</span><span title={details} className="min-w-0 flex-1 truncate">{details}</span></>}
          </div>
          {option.stock && <div className="mt-1 space-y-0.5 text-xs leading-4 text-slate-600">
            <p className="tabular-nums">{option.stock.quantities.filter(part => part.quantity > 0).map(part => part.quantity + " " + t(part.unit) + " · ")}{option.stock.weight} {t("weight")}</p>
            <p className="truncate" title={option.stock.supplier}>{option.stock.supplier} · {t("stockLot")} {option.stock.firstLot}{option.stock.lotCount > 1 ? " (+" + (option.stock.lotCount - 1) + ")" : ""}</p>
          </div>}
          {kind === "contacts" && details?.trim() && <p title={details} className="mt-0.5 truncate text-xs leading-4 text-slate-600">{details}</p>}
        </div>;
      })}
      {open && results.length === 0 && <p role="status" className="flex items-center gap-2 px-2 py-2 text-xs text-slate-600">
        {loading && <LoaderCircle aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />}
        {t(loading ? "lookupSearching" : lookup.isError ? "masterLookupFailure" : "masterLookupEmpty")}
      </p>}
    </div>
  </div>;
}
