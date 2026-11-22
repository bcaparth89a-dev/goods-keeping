"use client";

import { useEffect, useRef, useState } from "react";
import type { InvoiceModule } from "@/types/purchase";
import { helpContent, type HelpTopic } from "@/lib/help-content";
import { languageIndex } from "@/lib/i18n";
import type { Message } from "@/lib/i18n";
import { CircleHelp } from "lucide-react";
import { useLanguage } from "./language-selector";

export type GuideStep = { target: string; title: HelpTopic; description?: Message } | { target: string; title: Message; description: Message };

const invoiceSteps = [
  { target: "invoice-metadata", title: "serial", description: "tourMetadata" },
  { target: "purchase-lines", title: "lines", description: "tourLines" },
  { target: "purchase-totals", title: "totals", description: "tourTotals" },
  { target: "purchase-save", title: "save", description: "tourSave" },
] as const;
export const purchaseTourPreferenceKey = "goods-keeping-purchase-tour";

export const salesTourPreferenceKey = "goods-keeping-sales-tour";

export function GuidedTour({ module = "purchases", preferenceKey, customSteps }: { module?: InvoiceModule; preferenceKey?: string; customSteps?: readonly GuideStep[] }) {
  const { t, language } = useLanguage();
  const isSale = module === "sales";
  const preference = preferenceKey ?? (isSale ? salesTourPreferenceKey : purchaseTourPreferenceKey);
  const steps = customSteps ?? invoiceSteps;
  const [welcome, setWelcome] = useState(false);
  const [index, setIndex] = useState<number | null>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const step = index === null ? null : steps[index];
  const title: Message | undefined = isSale && step?.title === "lines"
      ? "salesLines"
      : isSale && step?.title === "totals"
        ? "salesTotals"
        : step?.title;

  useEffect(() => {
    try { setWelcome(!localStorage.getItem(preference)); }
    catch { setWelcome(true); }
  }, [preference]);

  function finish() {
    setIndex(null);
    setWelcome(false);
    try { localStorage.setItem(preference, "seen"); } catch {}
    startRef.current?.focus({ preventScroll: true });
  }

  const targetId = step?.target;
  useEffect(() => {
    if (!targetId) return;
    const target = document.getElementById(targetId);
    target?.setAttribute("data-tour-active", "");
    target?.scrollIntoView({ block: "center", inline: "nearest" });
    panelRef.current?.focus({ preventScroll: true });
    return () => target?.removeAttribute("data-tour-active");
  }, [targetId]);

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {welcome && index === null && <span className="text-slate-600">{t("welcome")}</span>}
      <button ref={startRef} type="button" onClick={() => setIndex(0)} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 font-medium text-[#1E60A3] hover:bg-[#EAF4FC]">
        <CircleHelp aria-hidden className="size-4" />{t(welcome ? "start" : "help")}
      </button>
      {welcome && index === null && <button type="button" className="text-xs text-slate-600 underline" onClick={finish}>{t("skip")}</button>}
      {step && title && index !== null && (
        <div ref={panelRef} tabIndex={-1} role="dialog" aria-label={t(title)} onKeyDown={(event) => { if (event.key === "Escape") finish(); }} className="fixed bottom-4 right-4 z-50 w-[min(21rem,calc(100vw-32px))] rounded-lg border border-[#E2EAF2] bg-white p-4 text-slate-700 shadow-xl">
          <div className="flex justify-between gap-2 font-semibold text-[#123D63]"><span>{t(title)}</span><span className="tabular-nums">{index + 1}/{steps.length}</span></div>
          <p className="mt-1">{step.description ? t(isSale && step.description === "tourSave" ? "tourSalesSave" : step.description) : helpContent[step.title as HelpTopic][languageIndex[language]]}</p>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2 text-xs font-semibold">
            <button type="button" className="rounded px-2 py-1.5 hover:bg-slate-100" onClick={finish}>{t("skip")}</button>
            {index > 0 && <button type="button" className="rounded px-2 py-1.5 hover:bg-slate-100" onClick={() => setIndex(index - 1)}>{t("previous")}</button>}
            <button type="button" className="rounded bg-[#1E60A3] px-3 py-1.5 text-white" onClick={() => index === steps.length - 1 ? finish() : setIndex(index + 1)}>{t(index === steps.length - 1 ? "finish" : "next")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

