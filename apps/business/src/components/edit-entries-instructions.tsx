"use client";

import { useEffect, useRef, useState } from "react";
import { Info } from "lucide-react";
import { useLanguage } from "@/components/language-selector";
import type { ReactNode } from "react";

const points = ["editGuide1", "editGuide2", "editGuide3", "editGuide4", "editGuide5", "editGuide6", "editGuide7"] as const;

export function EditEntriesInstructions({ children }: { children: ReactNode }) {
  const [accepted, setAccepted] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const { t } = useLanguage();
  useEffect(() => {
    const element = dialog.current;
    if (accepted || !element) return;
    const preventDismissal = (event: Event) => event.preventDefault();
    const restoreIfClosed = () => { if (element.isConnected && !element.open) element.showModal(); };
    element.setAttribute("closedby", "none");
    element.addEventListener("cancel", preventDismissal);
    element.addEventListener("close", restoreIfClosed);
    if (!element.open) element.showModal();
    return () => {
      element.removeEventListener("cancel", preventDismissal);
      element.removeEventListener("close", restoreIfClosed);
    };
  }, [accepted]);

  if (accepted) return children;

  return <dialog ref={dialog} aria-labelledby="edit-guide-title" aria-describedby="edit-guide-intro"

    className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[min(38rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-blue-100 bg-white p-4 text-slate-700 shadow-xl backdrop:bg-slate-900/45 sm:p-5">
    <div className="flex items-start gap-2.5">
      <span className="rounded-md bg-[#EAF4FC] p-2 text-[#1E60A3]"><Info className="size-5" aria-hidden /></span>
      <div><h1 id="edit-guide-title" className="text-base font-semibold leading-snug text-[#123D63] sm:text-lg">{t("editGuideHeading")}</h1>
        <p id="edit-guide-intro" className="mt-1 text-sm">{t("editGuideIntro")}</p></div>
    </div>
    <ol className="my-3 list-decimal space-y-1.5 ps-5 text-sm leading-relaxed">
      {points.map(point => <li key={point}>{t(point)}</li>)}
    </ol>
    <p className="text-sm font-semibold text-[#123D63]">{t("editGuideReminder")}</p>
    <div className="mt-3 flex justify-end">
      <button type="button" className="entry-button entry-button-primary" onClick={() => setAccepted(true)}>{t("editGuideContinue")}</button>
    </div>
  </dialog>;
}

