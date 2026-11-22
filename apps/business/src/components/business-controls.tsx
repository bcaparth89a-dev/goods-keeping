"use client";
import { PortalControls } from "@/shared/portal-controls";
import { useLanguage } from "@/components/language-selector";
export function BusinessControls(){
  const {t}=useLanguage();
  return <PortalControls searchOptions={t("searchOptions")} close={t("close")} empty={t("ledgerEmpty")}/>;
}
