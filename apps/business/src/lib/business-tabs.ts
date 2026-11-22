import type { Message } from "@/lib/i18n";
export const tabNames:Record<string,Message>={
  dashboard:"teamDashboard", sales:"sale", purchases:"purchaseProduct", goods:"addGoods", contacts:"contactsMaster",
  inventory:"inventoryDashboard", "edit-entries":"editEntries", "party-ledger":"partyLedger",
  "balance-items":"balanceItems", "goods-ledger":"goodsLedger", carates:"carateManagement",
  aavak:"finIn", javak:"finOut", "aavak-report":"finInReport", "javak-report":"finOutReport", reports:"finReports", "goods-flow":"goodsFlow",
};
export function businessPage(path:string) {
  const tab=path.split("/")[2]||"dashboard";
  return tab==="opening-balance"||tab==="transfers"?"reports":tab;
}
