export type Dataset =
  "sales" | "purchases" | "customers" | "suppliers" | "stock" | "received" | "paid" |
  "cash" | "bank" | "profit" | "discounts" | "wastage" | "china" | "marka" |
  "receivables" | "payables" | "activity" | "saleStatus" | "purchaseStatus" | "stockMovement" | "repeatSales" | "expenses" | "catalog";
export type Dimension = "day" | "hour" | "week" | "month" | "year" | "party" | "goods" | "actor" | "category" | "mode" | "document" | "detail" | "reference";
export type Metric = "amount" | "quantity" | "weight" | "discount" | "cost" | "count" | "documents" |
  "parties" | "average" | "profit" | "grossProfit" | "quantityRate" | "weightRate" | "balance";
export type ChartSpec = { title: string; dimension: Dimension; metric: Metric; style?: "bar" | "line" | "area" | "rank" | "donut"; lowest?: boolean };
export type Point = { groupKey: string; label: string; value: string | number | null };
export type Summary = {
  records: number; documents: number; parties: number; goods: number; amount: string;
  quantity: string; weight: string; discount: string; cost: string | null; missingCost: number | null;
  revenue: string | null; expenses: string | null; otherIncome: string | null; settlementDiscounts: string | null;
  activeParties: number; inflow: string | null; outflow: string | null;
};
export type Report = { summary: Summary; charts: Point[][]; balance: { opening: string; closing: string } | null };
export type Entry = {
  id: string; day: string; party: string | null; goods: string | null; category: string | null;
  document: string | null; actor: string | null; detail: string | null; mode: string | null;
  amount: string; quantity: string; weight: string; discount: string; cost: string | null; rate: string | null;
  reference: string | null; entityId: string | null; entityType: string | null; partyId: string | null; unit: string | null;
};
export type Records = { rows: Entry[]; total: { count: number; value: string | number | null }; pageSize: number };

type View = { title: string; description: string; charts: ChartSpec[]; dimensions: Dimension[]; metrics: Metric[] };
const trend = (title: string, metric: Metric = "amount", dimension: Dimension = "day"): ChartSpec => ({ title, dimension, metric, style:"area" });
const rank = (title: string, dimension: Dimension, metric: Metric = "amount", lowest = false): ChartSpec =>
  ({ title, dimension, metric, style:"rank", lowest });
const bar = (title: string, dimension: Dimension, metric: Metric = "amount"): ChartSpec => ({ title, dimension, metric, style:"bar" });
const donut = (title: string, dimension: Dimension, metric: Metric = "amount"): ChartSpec => ({ title, dimension, metric, style:"donut" });
const time: Dimension[] = ["day","week","month","year"];
const invoiceMetrics: Metric[] = ["amount","quantity","weight","documents","average","parties","discount","quantityRate","weightRate"];
const partyCharts = (name: string, noun: string): View => ({
  title: name, description: "Current contact directory. Activity status reflects completed invoices in the selected period.",
  charts: [donut("Active and inactive "+noun,"category","count"),trend("New "+noun,"count","month")],
  dimensions:["category","party",...time],metrics:["count"],
});
const invoiceStatus = (label: string): View => ({
  title:label,description:"Invoices grouped by recorded status and invoice date. Cancellations and replacements retain their original invoice dates.",
  charts:[donut("Invoices by status","category","documents"),trend("Invoice count","documents","month"),
    rank("Invoices by creator","actor","documents")],
  dimensions:[...time,"category","actor","document"],metrics:["documents","amount"],
});
const receipt = (incoming: boolean): View => ({
  title:incoming?"Money received":"Money paid",
  description:incoming?"Posted Aavak receipts, including signed adjustments. Non-cash credits are available under Discounts and Outstanding."
    :"Posted Javak payments, including signed adjustments. Entry categories distinguish expenses, withdrawals, and loan repayments.",
  charts:[trend(incoming?"Money received over time":"Money paid over time"),rank(incoming?"Receipts by customer or party":"Payments by supplier or party","party"),
    donut("Payment modes","mode"),rank("Entry categories","category"),trend("Voucher count","documents"),trend("Average voucher value","average","month")],
  dimensions:[...time,"hour","party","actor","category","mode","document"],metrics:["amount","documents","average","count"],
});
const account = (title: string): View => ({
  title,description:"Actual account postings. Transfers and opening amounts are shown separately in movement categories.",
  charts:[trend("Daily net movement"),trend("Daily closing balance","balance"),rank("Net movement by account","party"),
    bar("Movement categories","category"),bar("Payment modes","mode"),trend("Monthly net movement","amount","month")],
  dimensions:[...time,"party","category","mode","actor","document"],metrics:["amount","count","documents"],
});
const dues = (title: string): View => ({
  title,description:"Current allocations against invoices issued in the selected period. Ageing uses invoice dates and today’s date.",
  charts:[rank("Outstanding by party","party"),bar("Age of current outstanding","detail"),donut("Invoice-party payment status","category","count"),
    rank("Outstanding by invoice","document")],
  dimensions:[...time,"party","category","detail","document"],metrics:["amount","count","documents","parties","discount"],
});
const carate = (title: string): View => ({
  title,description:"Given and received quantities for this carate type only. Net movement is given minus received for the selected dates.",
  charts:[trend("Net carate movement"),bar("Carates given and received","category","quantity"),
    rank("Net movement by customer","party"),rank("Carates handled by goods","goods","quantity")],
  dimensions:[...time,"party","goods","category","document"],metrics:["amount","quantity","count","documents"],
});
export const views: Record<Dataset, View> = {
  sales:{title:"Sales invoices",description:"Completed invoice lines after item discounts. Recorded quantities and weights are shown separately.",
    charts:[trend("Sales over time"),rank("Top-selling goods","goods"),rank("Sales by customer","party"),
      trend("Invoices per day","documents"),trend("Average invoice value","average","month"),trend("Unique customers per day","parties")],
    dimensions:[...time,"hour","goods","party","actor","document"],metrics:[...invoiceMetrics,"cost","profit"]},
  repeatSales:{title:"Repeat customer sales",description:"Completed invoices for customers who appear on more than one invoice during the selected period.",
    charts:[trend("Repeat customer sales"),rank("Repeat customers by sales","party"),
      rank("Repeat customers by invoice frequency","party","documents"),trend("Repeat customer invoice value","average","month")],
    dimensions:[...time,"party","goods","actor","document"],metrics:invoiceMetrics},
  purchases:{title:"Purchase invoices",description:"Completed purchase invoice lines after item deductions, with rates grouped by pricing basis.",
    charts:[trend("Purchase cost over time"),rank("Top suppliers","party"),rank("Top purchased goods","goods"),
      trend("Purchase invoices","documents"),trend("Average invoice value","average","month"),rank("Weighted rate per quantity","goods","quantityRate")],
    dimensions:[...time,"goods","party","actor","document"],metrics:invoiceMetrics},
  saleStatus:invoiceStatus("Sales invoice status"),
  purchaseStatus:invoiceStatus("Purchase invoice status"),
  customers:partyCharts("Customer directory","customers"),
  suppliers:partyCharts("Supplier directory","suppliers"),
  catalog:{title:"Goods directory and stock",description:"All current goods, including goods with no available lot. Amounts are current inventory costs.",
    charts:[rank("Lowest quantities, including zero stock","goods","quantity",true),rank("Current stock by goods","goods","quantity"),
      bar("Availability by item count","category","count"),rank("Inventory cost by goods","goods")],
    dimensions:["goods","category"],metrics:["amount","quantity","weight","count"]},
  stock:{title:"Current inventory",description:"Current available lots and their remaining recorded cost. Date filters do not reconstruct historical stock.",
    charts:[rank("Inventory valuation by goods","goods"),rank("Stock quantity by goods","goods","quantity"),
      rank("Stock weight by goods","goods","weight"),bar("Stock ageing by cost","category"),rank("Lowest available stock","goods","quantity",true)],
    dimensions:["goods","party","category","document"],metrics:["amount","quantity","weight","count"]},
  stockMovement:{title:"Stock movement",description:"Recorded purchases add stock. Sales allocations and active write-offs remove it. Values are recorded inventory costs.",
    charts:[trend("Net quantity over time","quantity"),bar("Stock in, sold and wasted","category","quantity"),
      trend("Net weight over time","weight"),rank("Net movement by goods","goods","quantity")],
    dimensions:[...time,"goods","party","category","document"],metrics:["quantity","weight","amount","documents"]},
  received:receipt(true),paid:receipt(false),cash:account("Cash book"),bank:account("Bank book"),
  expenses:{title:"Operating expenses",description:"Posted expense categories only. Transfers, withdrawals and loan repayments are excluded.",
    charts:[trend("Operating expenses over time"),rank("Expense categories","category"),bar("Expense payment modes","mode"),
      rank("Expenses by party","party"),trend("Monthly operating expenses","amount","month")],
    dimensions:[...time,"party","actor","category","mode","document"],metrics:["amount","documents","average","count"]},
  profit:{title:"Profit and loss",description:"Sales less verified lot costs, recorded operating expenses and settlement discounts, plus other recorded income. Profit is unavailable where sales lack reliable costs.",
    charts:[trend("Recorded profit before cost of goods sold"),trend("Recorded profit trend","profit","month"),
      bar("Revenue, income and expenses","category"),rank("Gross profit by goods","goods","grossProfit"),
      rank("Gross profit by customer","party","grossProfit"),trend("Cost of goods sold","cost","month")],
    dimensions:[...time,"goods","party","category","document"],metrics:["amount","profit","grossProfit","cost","discount"]},
  discounts:{title:"Discounts given",description:"Sales-line deductions and posted settlement discounts are separate. Each source is counted once.",
    charts:[trend("Discounts over time"),rank("Discounts by customer","party"),rank("Discounts by goods","goods"),
      rank("Highest discount transactions","document"),bar("Item and settlement discounts","category"),rank("Discounts by user","actor")],
    dimensions:[...time,"party","goods","document","category","actor"],metrics:["amount","documents","count"]},
  wastage:{title:"Wastage and balance items",description:"Active balance-item write-offs linked to the original lot. Cancelled records are excluded.",
    charts:[trend("Recorded wastage value"),rank("Wastage by goods","goods"),rank("Quantity lost by goods","goods","quantity"),
      rank("Weight lost by goods","goods","weight"),rank("Loss by supplier","party"),rank("Loss by purchase lot","reference")],
    dimensions:[...time,"goods","party","actor","reference","document"],metrics:["amount","quantity","weight","cost","count"]},
  china:carate("China carates"),marka:carate("Marka carates"),receivables:dues("Customer receivables"),payables:dues("Supplier payables"),
  activity:{title:"User activity",description:"Business activity log with the actor, module, action and recorded description for each event.",
    charts:[trend("Daily activity","count"),rank("Activity by user","actor","count"),bar("Activity by module","category","count"),
      rank("Most frequent actions","reference","count"),rank("Most active business days","day","count"),trend("Monthly activity","count","month")],
    dimensions:[...time,"actor","category","reference"],metrics:["count"]},
};
export const sections: { title: string; datasets: Dataset[] }[] = [
  {title:"Overview",datasets:[]},
  {title:"Sales",datasets:["sales","repeatSales","saleStatus","receivables","received"]},
  {title:"Purchases",datasets:["purchases","purchaseStatus","payables","paid"]},
  {title:"Customers",datasets:["customers","sales","repeatSales","receivables","received"]},
  {title:"Suppliers",datasets:["suppliers","purchases","payables","paid"]},
  {title:"Goods & inventory",datasets:["catalog","stock","stockMovement","sales","purchases","wastage"]},
  {title:"Aavak",datasets:["received","receivables"]},
  {title:"Javak",datasets:["paid","expenses","payables"]},
  {title:"Cash & bank",datasets:["cash","bank"]},
  {title:"Profit & loss",datasets:["profit","expenses"]},
  {title:"Discounts",datasets:["discounts"]},
  {title:"Wastage",datasets:["wastage","stock"]},
  {title:"Carates",datasets:["china","marka"]},
  {title:"Payments & outstanding",datasets:["receivables","payables","received","paid"]},
  {title:"User activity",datasets:["activity","saleStatus","purchaseStatus","received","paid"]},
];
export const dimensionLabel: Record<Dimension,string> = {
  day:"Daily",hour:"Hour of day (IST)",week:"Weekly",month:"Monthly",year:"Yearly",party:"Party / account",
  goods:"Goods",actor:"User",category:"Category / status",mode:"Payment mode",document:"Invoice / voucher",detail:"Ageing",reference:"Reference / action",
};
export const metricLabel: Record<Metric,string> = {
  amount:"Amount",quantity:"Quantity",weight:"Weight",discount:"Discount",cost:"Cost",count:"Records",documents:"Invoices / vouchers",
  parties:"Unique parties",average:"Average invoice / voucher",profit:"Profit",grossProfit:"Gross profit",quantityRate:"Rate per quantity",weightRate:"Rate per weight",balance:"Closing balance",
};
export const countDatasets: Dataset[] = ["customers","suppliers","china","marka","activity"];
