"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Languages } from "lucide-react";
import { copy, languageIndex, languages, type Language, type Message } from "@/lib/i18n";

export const languagePreferenceKey = "goods-keeping-language";

const LanguageContext = createContext<{ language: Language; selectLanguage: (language: Language) => void } | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>("en");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(languagePreferenceKey);
      if (saved === "en" || saved === "gu" || saved === "hi") setLanguage(saved);
    } catch {}
  }, []);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  function selectLanguage(next: Language) {
    setLanguage(next);
    try { localStorage.setItem(languagePreferenceKey, next); } catch {}
  }

  return <LanguageContext.Provider value={{ language, selectLanguage }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("LanguageProvider is required");
  return { ...context, t: (key: Message) => copy[key][languageIndex[context.language]] };
}

export function LanguageSelector() {
  const { language, selectLanguage, t } = useLanguage();
  return (
    <label className="inline-flex items-center gap-1 rounded-md border border-[#E2EAF2] px-1.5 text-[#123D63]">
      <Languages aria-hidden className="hidden size-4 shrink-0 sm:block" />
      <select aria-label={t("language")} value={language} onChange={(event) => selectLanguage(event.target.value as Language)} className="min-h-8 max-w-[6rem] bg-white text-xs">
        {Object.entries(languages).map(([key, label]) => <option key={key} value={key} lang={key}>{label}</option>)}
      </select>
    </label>
  );
}

