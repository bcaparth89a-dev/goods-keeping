import {
  Activity, Archive, BookOpen, Boxes, ChartNoAxesCombined, ClipboardList, Database,
  FileSpreadsheet, LayoutDashboard, PackagePlus, Receipt, Shield, UserRound, Users, Workflow, type LucideIcon,
} from "lucide-react";
import type { Message } from "@/lib/i18n";

type GroupId = "main" | "transactions" | "inventory" | "contacts" | "reports" | "management" | "account";
type Module = {
  group: GroupId; path: string; label: Message; icon: LucideIcon; tab?: string; owner?: boolean; sourceTab?: string;
};
const modules: Module[] = [
  {group:"main",path:"/dashboard",label:"teamDashboard",icon:LayoutDashboard,tab:"dashboard"},
  {group:"transactions",path:"/sales/entries/new",label:"sale",icon:Receipt,tab:"sales"},
  {group:"transactions",path:"/purchases/entries/new",label:"purchaseProduct",icon:ClipboardList,tab:"purchases"},
  {group:"transactions",path:"/aavak",label:"finIn",icon:Receipt,tab:"aavak"},
  {group:"transactions",path:"/javak",label:"finOut",icon:Receipt,tab:"javak"},
  {group:"inventory",path:"/goods",label:"addGoods",icon:PackagePlus,tab:"goods"},
  {group:"inventory",path:"/inventory",label:"inventoryDashboard",icon:Boxes,tab:"inventory"},
  {group:"inventory",path:"/balance-items",label:"balanceItems",icon:ClipboardList,tab:"balance-items"},
  {group:"inventory",path:"/goods-flow",label:"goodsFlow",icon:Workflow,tab:"goods-flow"},
  {group:"inventory",path:"/carates",label:"carateManagement",icon:Boxes,tab:"carates"},
  {group:"contacts",path:"/contacts",label:"contactsMaster",icon:Users,tab:"contacts"},
  {group:"contacts",path:"/party-ledger",label:"partyLedger",icon:ClipboardList,tab:"party-ledger"},
  {group:"contacts",path:"/goods-ledger",label:"goodsLedger",icon:ClipboardList,tab:"goods-ledger"},
  {group:"reports",path:"/aavak-report",label:"finInReport",icon:FileSpreadsheet,tab:"aavak-report"},
  {group:"reports",path:"/dashboard/sales",label:"workspaceSalesReport",icon:FileSpreadsheet,tab:"dashboard",sourceTab:"sales"},
  {group:"reports",path:"/dashboard/purchases",label:"workspacePurchaseReport",icon:FileSpreadsheet,tab:"dashboard",sourceTab:"purchases"},
  {group:"reports",path:"/javak-report",label:"finOutReport",icon:FileSpreadsheet,tab:"javak-report"},
  {group:"reports",path:"/reports",label:"finReports",icon:ChartNoAxesCombined,tab:"reports"},
  {group:"reports",path:"/reports/final-accounts",label:"finalAccountsNav",icon:FileSpreadsheet,tab:"reports"},
  {group:"management",path:"/edit-entries",label:"editEntries",icon:ClipboardList,tab:"edit-entries"},
  {group:"management",path:"/setup",label:"businessSetup",icon:Database,owner:true},
  {group:"management",path:"/backup",label:"businessBackup",icon:Archive,owner:true},
  {group:"management",path:"/partners",label:"teamPartners",icon:Users,owner:true},
  {group:"management",path:"/permissions",label:"teamTabs",icon:Shield,owner:true},
  {group:"management",path:"/activities",label:"teamActivity",icon:Activity,owner:true},
  {group:"account",path:"/instructions",label:"instructionsTitle",icon:BookOpen},
  {group:"account",path:"/profile",label:"teamProfile",icon:UserRound},
];
export const headings: Record<GroupId, Message> = {
  main:"workspaceMain",transactions:"workspaceTransactions",inventory:"workspaceInventory",
  contacts:"workspaceContacts",reports:"workspaceReports",management:"workspaceManagement",account:"workspaceAccount",
};

export function businessModules(owner:boolean,tabs:string[]=[],permissions:string[]=[]){
  return modules.filter(item=>owner||(!item.owner&&(!item.tab||tabs.includes(item.tab))&&
    (!item.sourceTab||(tabs.includes(item.sourceTab)&&permissions.includes(item.sourceTab+":view")))));
}
