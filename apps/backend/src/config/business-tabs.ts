export const businessTabs = {
  dashboard:["dashboard:view"], sales:["sales:view","sales:create"], purchases:["purchases:view","purchases:create"],
  goods:["inventory:view"], contacts:["contacts:view"], inventory:["inventory:view"],
  "edit-entries":["purchases:view","sales:view","inventory:view"], "party-ledger":["contacts:view"],
  "balance-items":["inventory:view"], "goods-ledger":["inventory:view"], carates:["sales:view"],
  aavak:["accounting:view","accounting:create"], javak:["accounting:view","accounting:create"],
  "aavak-report":["accounting:view"], "javak-report":["accounting:view"],
  reports:["accounting:view"], "goods-flow":["inventory:view"],
} as const;
export type BusinessTab=keyof typeof businessTabs;
const all=Object.keys(businessTabs) as BusinessTab[];
export function assignedTabs(value:unknown,permissions:Set<string>):BusinessTab[]{
  if(value===null)return all.filter(tab=>businessTabs[tab].some(code=>permissions.has(code)));
  if(!Array.isArray(value)||value.some(tab=>typeof tab!=="string"||!Object.hasOwn(businessTabs,tab)))return [];
  return all.filter(tab=>value.includes(tab));
}

// Shared reads remain available to the approved screens that need them.
export function apiTabs(path:string,method:string,query:unknown,body:unknown):readonly BusinessTab[]|undefined {
  const route=path.replace(/^\/api/,"");
  const isRead=method==="GET";
  const direction=(query as {direction?:string}|undefined)?.direction;
  const voucher=(body as {direction?:string}|undefined)?.direction;
  if (/^\/(sales|purchases)(\/|$)/.test(route)){
    const sale=route.startsWith("/sales");
    const tab=sale?"sales":"purchases";
    if(!isRead)return route.endsWith("/cancel")||route.endsWith("/replace")||method==="PATCH"?[tab,"edit-entries"]:[tab];
    return [tab,"edit-entries",sale?"aavak":"javak",sale?"aavak-report":"javak-report","party-ledger","goods-ledger","goods-flow","reports",...(sale?["carates" as const]:["balance-items" as const])];
  }
  if(route==="/analytics"||route==="/analytics/access")return ["dashboard"];
  if(route.startsWith("/goods-ledger"))return ["goods-ledger"];
  if(route.startsWith("/party-ledger"))return ["party-ledger"];
  if(route.startsWith("/carates"))return ["carates"];
  if(route.startsWith("/balance-items"))return isRead?["balance-items","inventory","edit-entries"]:["balance-items","edit-entries"];
  if(route.startsWith("/inventory/flow"))return ["goods-flow","goods-ledger"];
  if(route.startsWith("/inventory"))return ["inventory"];
  if(route.startsWith("/goods"))return ["goods"];
  if(route.startsWith("/contacts"))return ["contacts"];
  if(route.startsWith("/final-accounts/"))return ["reports"];
  if(route==="/finance/dashboard")return ["reports"];
  if(route==="/finance/report")return direction==="IN"?["aavak","aavak-report","reports","party-ledger"]:direction==="OUT"?["javak","javak-report","reports","party-ledger"]:["reports"];
  if(route==="/finance/outstanding")return direction==="IN"||direction==="OUT"?["aavak","javak","reports"]:[];
  if(route==="/finance/vouchers"&&method==="POST")return voucher==="IN"?["aavak"]:voucher==="OUT"?["javak"]:["reports"];
  if(route.startsWith("/finance/vouchers/")&&method==="PATCH")return voucher==="IN"?["aavak"]:voucher==="OUT"?["javak"]:["reports"];
  if(route.startsWith("/finance"))return isRead?["aavak","javak","aavak-report","javak-report","reports"]:["reports"];
}
