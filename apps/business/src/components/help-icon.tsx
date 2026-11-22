"use client";

import { ContextualHelp } from "@/shared/contextual-help";
import { helpContent, salesHelpContent, type HelpTopic } from "@/lib/help-content";
import { copy, languageIndex } from "@/lib/i18n";
import type { InvoiceModule } from "@/types/purchase";
import { useLanguage } from "./language-selector";

export function HelpIcon({ topic, module = "purchases" }: { topic: HelpTopic; module?: InvoiceModule }) {
  const { language } = useLanguage();
  const title = copy[topic === "net" && module === "sales" ? "netReceivable" : topic];
  const text = module === "sales" ? salesHelpContent[topic] ?? helpContent[topic] : helpContent[topic];
  return <ContextualHelp titles={title} copy={text} language={languageIndex[language]} />;
}

