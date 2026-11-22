"use client";

import { useId, useRef, useState } from "react";
import { CircleHelp } from "lucide-react";

export type HelpCopy = readonly [string, string, string];

export function ContextualHelp({ titles, copy, language }: { titles: HelpCopy; copy: HelpCopy; language: number }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [local, setLocal] = useState<number | null>(null);
  const display = local ?? language;
  const help = ["Help", "મદદ", "सहायता"][language];

  return <>
    <button type="button" popoverTarget={id} aria-label={help + " · " + titles[language]}
      className="print:hidden inline-flex size-6 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-blue-100 hover:text-[#123D63] focus-visible:outline-2 focus-visible:outline-blue-600"
      onClick={event => {
        const target = panel.current;
        if (!target || target.matches(":popover-open")) return;
        setLocal(null);
        const rect = event.currentTarget.getBoundingClientRect();
        const viewport = window.visualViewport;
        const left = viewport?.offsetLeft ?? 0;
        const top = viewport?.offsetTop ?? 0;
        const width = viewport?.width ?? innerWidth;
        const height = viewport?.height ?? innerHeight;
        const panelWidth = Math.min(304, width - 24);
        const below = top + height - rect.bottom - 12;
        const above = rect.top - top - 12;
        const down = below >= 164 || below >= above;
        target.style.width = panelWidth + "px";
        target.style.left = Math.max(left + 12, Math.min(rect.left, left + width - panelWidth - 12)) + "px";
        target.style.top = down ? rect.bottom + 6 + "px" : "auto";
        target.style.bottom = down ? "auto" : innerHeight - rect.top + 6 + "px";
        target.style.maxHeight = Math.max(40, (down ? below : above) - 6) + "px";
      }}><CircleHelp className="size-3.5" aria-hidden /></button>
    <div ref={panel} id={id} popover="auto" role="note" aria-labelledby={id + "-title"}
      lang={["en","gu","hi"][display]}
      className="fixed inset-auto m-0 overflow-auto whitespace-normal rounded-lg border border-blue-100 bg-white p-3 text-left text-sm font-normal text-slate-700 shadow-lg">
      <p id={id + "-title"} className="mb-1 font-semibold text-[#123D63]">{titles[display]}</p>
      <p className="leading-relaxed">{copy[display]}</p>
      <label className="mt-2 inline-flex items-center gap-2 text-xs">
        {["Language","ભાષા","भाषा"][display]}
        <select className="rounded border border-blue-100 p-1 text-[#123D63]" value={display} onChange={event => setLocal(Number(event.target.value))}>
          <option value={0}>English</option><option value={1}>ગુજરાતી</option><option value={2}>हिन्दी</option>
        </select>
      </label>
    </div>
  </>;
}

