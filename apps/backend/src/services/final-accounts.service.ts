import { Prisma } from "@prisma/client";
import { analyticsSource } from "./analytics-source.js";
import { indiaDay } from "./finance.service.js";

const sql = Prisma.sql;
const D = Prisma.Decimal;
type Decimal = Prisma.Decimal;
const zero = new D(0);
const dec = (value: Decimal | string | number | null | undefined) => new D(value ?? 0);

export const reportIds = [
  "trading","profit-loss","balance-sheet","cash-flow","ratios","comparatives","closing-stock","adjustments","year-close",
  "trial-balance","journal","ledger","sales","purchases","receipts","payments","cash-book","bank-book","receivables","payables",
] as const;
export type ReportId = typeof reportIds[number];
export type Tone = "incoming" | "outgoing" | "result" | "neutral";
export type ReportCell = string | { amount: string; tone: Tone } | null;
export type ReportRow = { cells: ReportCell[]; total?: boolean };
export type ReportTable = { title: string; headers: string[]; rows: ReportRow[] };
export type Period = { from: string; to: string };
export type ReportFilter = Period & { previous?: Period; account?: string; q?: string; mode?: string; party?: string; goods?: string; group?: "day"|"month"|"party"|"goods"|"category" };
export type FinancialReport = {
  title: string; basis: string; tables: ReportTable[]; notes: string[];
  status: "verified-records" | "limited" | "unavailable"; totalRecords?: number;
};
const cashKey = (value:string) => value.startsWith("CASHBANK:");
const money = (value:Decimal, tone:Tone="neutral"):ReportCell => ({amount:value.toFixed(2),tone});
const reportTitles: Record<ReportId,string> = {
  trading:"Trading Account", "profit-loss":"Profit & Loss Account", "balance-sheet":"Balance Sheet", "cash-flow":"Cash Flow Statement",
  ratios:"Financial Ratios",comparatives:"Comparative Financial Statements","closing-stock":"Closing Stock Valuation",
  adjustments:"Year-End Adjustments","year-close":"Financial Year Closing","trial-balance":"Voucher Trial Balance",
  journal:"Voucher Journal Register",ledger:"Voucher Account Ledger",sales:"Sales Register",purchases:"Purchase Register",
  receipts:"Aavak Register",payments:"Javak Register",
  "cash-book":"Cash Book","bank-book":"Bank Book",receivables:"Trade Receivables",payables:"Trade Payables",
};
const descriptions: Partial<Record<ReportId,string[]>> = {
  "balance-sheet":["A complete balance sheet requires a reconciled general ledger, opening balances across all accounts, and schedules for assets, liabilities and equity.","Cash vouchers and invoice balances alone cannot establish a complete financial position. No balance sheet totals have been generated."],
  adjustments:["This workspace does not have an approved general-journal adjustment workflow. No depreciation, accrual, provision or other adjustment is posted from this report."],
  "year-close":["Closing requires an approved general ledger, a reconciled trial balance and a lock enforced across every accounting writer. No period has been finalized or locked."],
};
type Tx = Prisma.TransactionClient;
type VoucherLine = {id:string;day:string;voucher:string;party:string|null;mode:string|null;reference:string|null;
  category:string;direction:string;debit:string;credit:string;amount:Decimal;details:string;debitName:string;creditName:string};
function voucherSource(business:string,to:string){
  return sql`SELECT l.id,DATE_FORMAT(v.posted_on,'%Y-%m-%d') day,v.posted_at postedAt,
    CONCAT(CASE v.direction WHEN 'IN' THEN 'R' WHEN 'OUT' THEN 'P' WHEN 'TRANSFER' THEN 'T' ELSE 'O' END,
      '-',LPAD(v.number,GREATEST(3,LENGTH(v.number)), '0')) voucher,
    l.party_name party,l.mode,v.reference,l.category,v.direction,l.debit,l.credit,l.amount,l.particulars details,
    COALESCE(da.name,l.debit) debitName,COALESCE(ca.name,l.credit) creditName,da.kind debitKind,ca.kind creditKind
    FROM finance_vouchers v JOIN finance_lines l ON l.voucher_id=v.id
    LEFT JOIN finance_accounts da ON l.debit=CONCAT('CASHBANK:',da.id) AND da.business_id=v.business_id
    LEFT JOIN finance_accounts ca ON l.credit=CONCAT('CASHBANK:',ca.id) AND ca.business_id=v.business_id
    WHERE v.business_id=${business} AND v.posted_on<=${to} AND v.cancelled_at IS NULL AND l.superseded_at IS NULL`;
}
async function cashBook(tx:Tx,business:string,id:ReportId,f:ReportFilter):Promise<FinancialReport>{
  const kind=id==="cash-book"?"CASH":"BANK";
  const src=voucherSource(business,f.to);
  const movement=sql`SELECT *,IF(debitKind=${kind},amount,0) incoming,IF(creditKind=${kind},amount,0) outgoing
    FROM (${src}) v WHERE debitKind=${kind} OR creditKind=${kind}`;
  const [prior]=await tx.$queryRaw<{balance:Decimal|null}[]>`SELECT SUM(incoming-outgoing) balance FROM (${movement}) j WHERE day<${f.from}`;
  const {rows,count}=await bounded<VoucherLine&{incoming:Decimal;outgoing:Decimal}>(tx,
    sql`SELECT * FROM (${movement}) j WHERE day>=${f.from}`,sql`day,(direction='OPENING') DESC,postedAt,id`);
  if(count>MAX_ROWS)return tooLarge(id,count);
  let balance=dec(prior.balance);
  const opening=balance;
  const postings=rows.map(r=>{
    balance=balance.plus(r.incoming).minus(r.outgoing);
    return {cells:[r.day,r.voucher,r.debitName,r.creditName,money(r.incoming,"incoming"),money(r.outgoing,"outgoing"),money(balance)]};
  });
  return {title:reportTitles[id],status:"verified-records",basis:"Account postings including opening balances and transfers · INR",totalRecords:count,
    notes:["Movement columns retain the sign of reversals. The running balance includes both sides of transfers between accounts of this type."],
    tables:[{title:"Account movements",headers:["Date (IST)","Voucher","Debit account","Credit account","Inflow (INR)","Outflow (INR)","Balance (INR)"],
      rows:[{cells:[null,null,null,"Opening balance",null,null,money(opening)],total:true},
        ...postings,{cells:[null,null,null,"Closing balance",null,null,money(balance)],total:true}]}]};
}
const MAX_ROWS=5000;
type LimitedRows<T> = {rows:T[];count:number};
async function bounded<T>(tx:Tx,source:Prisma.Sql, order:Prisma.Sql):Promise<LimitedRows<T>>{
  const [total]=await tx.$queryRaw<{count:bigint}[]>`SELECT COUNT(*) count FROM (${source}) records`;
  const count=Number(total.count);
  return {count,rows:count>MAX_ROWS?[]:await tx.$queryRaw<T[]>`SELECT * FROM (${source}) records ORDER BY ${order} LIMIT ${MAX_ROWS}`};
}
function tooLarge(id:ReportId,count:number):FinancialReport{
  return {title:reportTitles[id],status:"unavailable",basis:"INR · filtered records",tables:[],totalRecords:count,
    notes:["The selection contains more than 5,000 detail rows. Narrow the date range or other filters before generating the report."]};
}
const accountTable=(title:string,rows:ReportRow[]):ReportTable=>({title,headers:["Particulars","Amount (INR)"],rows});
const row=(label:string,value:Decimal|null,tone:Tone="neutral",total=false):ReportRow=>({cells:[label,value===null?null:money(value,tone)],total});
const registerHeadings=["Date (IST)","Voucher","Party","Category","Payment mode","Reference","Particulars","Amount (INR)"];
function voucherWhere(f:ReportFilter,from=true){
  return sql`TRUE ${from?sql`AND day>=${f.from}`:Prisma.empty}
    ${f.account?sql`AND (debit=${f.account} OR credit=${f.account})`:Prisma.empty}
    ${f.q?sql`AND (LOCATE(${f.q},voucher)>0 OR LOCATE(${f.q},reference)>0)`:Prisma.empty}
    ${f.mode?sql`AND mode=${f.mode}`:Prisma.empty}
    ${f.party?sql`AND LOCATE(${f.party},party)>0`:Prisma.empty}`;
}
function registerSummary<T extends {amount:Decimal}>(rows:T[],label:string,key:(row:T)=>string|null,tone:Tone):ReportTable{
  const groups=new Map<string,{count:number;amount:Decimal}>();
  for(const row of rows){
    const name=key(row)||"Unspecified";
    const current=groups.get(name)??{count:0,amount:zero};
    groups.set(name,{count:current.count+1,amount:current.amount.plus(row.amount)});
  }
  return {title:"Summary by "+label.toLowerCase(),headers:[label,"Lines","Amount (INR)"],rows:[
    ...[...groups].sort(([left],[right])=>left.localeCompare(right,"en-IN")).map(([name,total])=>
      ({cells:[name,String(total.count),money(total.amount,tone)]})),
    {cells:["Total",String(rows.length),money(rows.reduce((sum,row)=>sum.plus(row.amount),zero),tone)],total:true},
  ]};
}
const groupLabels={day:"Date (IST)",month:"Month",party:"Party",goods:"Goods",category:"Category"} as const;

async function journal(tx:Tx,business:string,id:ReportId,f:ReportFilter):Promise<FinancialReport>{
  const src=voucherSource(business,f.to);
  const scope=voucherWhere(f);
  const main=id==="receipts"?"IN":id==="payments"?"OUT":null;
  if(id==="trial-balance"){
    const postings=sql`WITH journal AS (${src}) SELECT debit account,debitName label,amount movement FROM journal
      UNION ALL SELECT credit account,creditName label,-amount movement FROM journal`;
    const standings=await tx.$queryRaw<{account:string;label:string;balance:Decimal}[]>`
      SELECT account,MAX(label) label,SUM(movement) balance FROM (${postings}) j GROUP BY account ORDER BY account`;
    const dr=standings.reduce((sum,r)=>r.balance.gt(0)?sum.plus(r.balance):sum,zero);
    const cr=standings.reduce((sum,r)=>r.balance.lt(0)?sum.minus(r.balance):sum,zero);
    return {title:reportTitles[id],basis:"Active voucher postings through the selected end date · INR",
      status:dr.eq(cr)?"limited":"unavailable",notes:["Voucher-only trial balance. Sales, purchases, inventory and manual accrual journals are outside this posting set.",
        "A zero difference verifies these postings balance. It does not establish completeness of the business accounts."],
      tables:dr.eq(cr)?[{title:"Account balances",headers:["Account code","Account","Debit (INR)","Credit (INR)"],rows:[
        ...standings.map(r=>({cells:[r.account,r.label,r.balance.gt(0)?money(r.balance):null,r.balance.lt(0)?money(r.balance.neg()):null]})),
        {cells:["","Total",money(dr),money(cr)],total:true},{cells:["","Difference",money(dr.minus(cr)),null],total:true},
      ]}]:[]};
  }
  if(id==="ledger"&&!f.account)return {title:reportTitles[id],status:"unavailable",basis:"Voucher account movements · INR",tables:[],notes:["Choose an account to view its opening balance and movements."]};
  const filtered=sql`SELECT * FROM (${src}) j WHERE ${scope} ${main?sql`AND direction=${main} AND mode IS NOT NULL`:Prisma.empty}`;
  const {rows,count}=await bounded<VoucherLine>(tx,filtered,sql`day,(direction='OPENING') DESC,postedAt,id`);
  if(count>MAX_ROWS)return tooLarge(id,count);
  if(main){
    const tone=main==="IN"?"incoming":"outgoing";
    const group=f.group;
    const summary=group&&group!=="goods"?registerSummary(rows,groupLabels[group],r=>group==="month"?r.day.slice(0,7):r[group],tone):undefined;
    return {title:reportTitles[id],status:"verified-records",basis:"Active cash and bank voucher lines · INR",notes:["Amounts retain the sign of the recorded receipt, payment or reversal."],totalRecords:count,tables:[
      ...(summary?[summary]:[]),
      {title:"Posted movements",headers:registerHeadings,rows:[
        ...rows.map(r=>({cells:[r.day,r.voucher,r.party,r.category,r.mode,r.reference,r.details,money(r.amount,tone)]})),
        {cells:["Total",null,null,null,null,null,null,money(rows.reduce((sum,r)=>sum.plus(r.amount),zero),tone)],total:true},
      ]},
    ]};
  }
  if(id==="ledger"){
    const [prior]=await tx.$queryRaw<{balance:Decimal|null}[]>`
      SELECT SUM(IF(debit=${f.account},amount,0)-IF(credit=${f.account},amount,0)) balance FROM (${src}) j
      WHERE day<${f.from} AND (debit=${f.account} OR credit=${f.account})`;
    const opening=dec(prior.balance);
    let balance=opening;
    const ledgerRows=rows.map(r=>{
      const debit=r.debit===f.account?r.amount:zero,credit=r.credit===f.account?r.amount:zero;
      balance=balance.plus(debit).minus(credit);
      return {cells:[r.day,r.voucher,r.party,r.debit===f.account?r.creditName:r.debitName,money(debit),money(credit),money(balance)]};
    });
    return {title:reportTitles[id],status:"verified-records",basis:"Full voucher movement for the selected account · debit less credit · INR",
      notes:["Opening and closing amounts use the account’s full history. A negative balance denotes a credit balance."],totalRecords:count,tables:[
        {title:f.account!,headers:["Date (IST)","Voucher","Party","Counter-account","Debit (INR)","Credit (INR)","Balance (INR)"],rows:[
          {cells:[null,null,null,"Opening balance",null,null,money(opening)],total:true},
          ...ledgerRows,{cells:[null,null,null,"Closing balance",null,null,money(balance)],total:true},
        ]},
      ]};
  }
  const total=rows.reduce((sum,r)=>sum.plus(r.amount),zero);
  return {title:reportTitles[id],status:"verified-records",basis:"Double-entry cash and bank voucher postings · INR",totalRecords:count,
    notes:["This register shows posted voucher journals and non-cash voucher credits. It does not include accrual postings for invoices."],
    tables:[{title:"Voucher postings",headers:["Date (IST)","Voucher","Debit account","Credit account","Debit (INR)","Credit (INR)","Reference"],
      rows:[...rows.map(r=>({cells:[r.day,r.voucher,r.debitName,r.creditName,money(r.amount),money(r.amount),r.reference]})),
        {cells:["Total",null,null,null,money(total),money(total),null],total:true}]}]};
}

type Performance = { sales:Decimal; purchases:Decimal; cogs:Decimal|null; gross:Decimal|null; income:Decimal; expenses:Decimal;
  settlementDiscounts:Decimal; result:Decimal|null; missing:number; accounts:{category:string;amount:Decimal}[] };
async function performance(tx:Tx,business:string,period:Period):Promise<Performance>{
  const financial=analyticsSource("profit",{business,...period});
  const purchases=analyticsSource("purchases",{business,...period});
  const parts=await tx.$queryRaw<{category:string;amount:Decimal;cost:Decimal|null;missing:bigint}[]>`
    SELECT category,SUM(amount) amount,SUM(cost) cost,
      SUM(IF(entityType='sales' AND cost IS NULL,1,0)) missing FROM (${financial}) x GROUP BY category`;
  const [purchase]=await tx.$queryRaw<{total:Decimal|null}[]>`SELECT SUM(amount) total FROM (${purchases}) x`;
  const salesPart=parts.find(part=>part.category==="Sales");
  const value=(category:string)=>dec(parts.find(part=>part.category===category)?.amount);
  const sales=dec(salesPart?.amount), cogs=Number(salesPart?.missing??0)>0?null:dec(salesPart?.cost);
  const gross=cogs===null?null:sales.minus(cogs);
  const income=value("Other recorded income"), expenses=value("Operating expenses").neg(), settlementDiscounts=value("Settlement discounts").neg();
  const accounts=await tx.$queryRaw<{category:string;amount:Decimal}[]>`
    SELECT l.category,SUM(IF(l.debit LIKE 'EXPENSE:%' OR l.category='discountGiven',-l.amount,l.amount)) amount
    FROM finance_lines l JOIN finance_vouchers v ON l.voucher_id=v.id WHERE v.business_id=${business}
      AND v.cancelled_at IS NULL AND l.superseded_at IS NULL AND v.posted_on BETWEEN ${period.from} AND ${period.to}
      AND (l.credit LIKE 'INCOME:%' OR l.debit LIKE 'EXPENSE:%' OR l.category='discountGiven')
    GROUP BY l.category ORDER BY l.category`;
  return {sales,purchases:dec(purchase.total),cogs,gross,income,expenses,settlementDiscounts,
    result:gross===null?null:gross.plus(income).minus(expenses).minus(settlementDiscounts),missing:Number(salesPart?.missing??0),accounts};
}
async function cashFlow(tx:Tx,business:string,f:ReportFilter):Promise<FinancialReport>{
  const cash=voucherSource(business,f.to);
  const rows=await tx.$queryRaw<{day:string;direction:string;category:string;counterpart:string;amount:Decimal}[]>`
    SELECT day,direction,category,IF(debit LIKE 'CASHBANK:%',credit,debit) counterpart,
      SUM(CASE WHEN debit LIKE 'CASHBANK:%' AND credit LIKE 'CASHBANK:%' THEN 0
        WHEN debit LIKE 'CASHBANK:%' THEN amount ELSE -amount END) amount
    FROM (${cash}) j WHERE debit LIKE 'CASHBANK:%' OR credit LIKE 'CASHBANK:%'
    GROUP BY day,direction,category,counterpart`;
  const groups:Record<string,Map<string,Decimal>>={Operating:new Map(),Financing:new Map(),"Unclassified":new Map()};
  let opening=zero,closing=zero,adjustments=zero;
  for(const entry of rows){
    closing=closing.plus(entry.amount);
    if(entry.day<f.from){opening=opening.plus(entry.amount);continue;}
    if(entry.direction==="TRANSFER")continue;
    if(entry.direction==="OPENING"){adjustments=adjustments.plus(entry.amount);continue;}
    const group=["capital","loanReceived","loanRepayment","withdrawal"].includes(entry.category)?"Financing":
      /^(AR|AP|EXPENSE):/.test(entry.counterpart)||["advanceReceived","advancePaid","commissionIncome","otherIncome"].includes(entry.category)?"Operating":"Unclassified";
    const values=groups[group];
    values.set(entry.category,(values.get(entry.category)??zero).plus(entry.amount));
  }
  const totals=Object.fromEntries(Object.entries(groups).map(([group,values])=>[group,[...values.values()].reduce((sum,value)=>sum.plus(value),zero)]));
  const net=Object.values(totals).reduce((sum,value)=>sum.plus(value),zero);
  const reconciles=opening.plus(adjustments).plus(net).eq(closing);
  return {title:reportTitles["cash-flow"],status:reconciles?"limited":"unavailable",basis:"Direct-method cash and bank voucher reconciliation · INR",
    notes:["Inter-account transfers net to zero. Opening-balance postings within the period are shown separately.",
      "The ledger has no dedicated investing classifications. Unclassified movements, including interest and suspense, require review before issuing a formal cash flow statement."],
    tables:reconciles?[
      ...Object.entries(groups).map(([group,values])=>accountTable(group+" movements",[
        ...[...values.entries()].map(([label,amount])=>row(label,amount,"result")),row("Net "+group.toLowerCase()+" movements",totals[group],"result",true),
      ])),
      accountTable("Cash and bank reconciliation",[row("Opening cash and bank",opening),row("Opening balances recorded in period",adjustments),
        row("Net movement in period",net,"result",true),row("Closing cash and bank",closing,"neutral",true)]),
    ]:[]};
}

export async function buildFinancialReport(tx:Tx,business:string,id:ReportId,f:ReportFilter):Promise<FinancialReport>{
  if(descriptions[id])return {title:reportTitles[id],status:"unavailable",basis:"Coverage review",tables:[],notes:descriptions[id]!};
  if(id==="cash-flow")return cashFlow(tx,business,f);
  if(id==="cash-book"||id==="bank-book")return cashBook(tx,business,id,f);
  if(["trial-balance","journal","ledger","receipts","payments"].includes(id))return journal(tx,business,id,f);
  if(id==="receivables"||id==="payables"){
    if(f.to!==indiaDay())return {title:reportTitles[id],basis:"Current invoice allocations · INR",status:"unavailable",tables:[],
      notes:["This schedule uses live allocations. Select today for current receivable or payable balances."]};
    const data=analyticsSource(id,{business,from:"1000-01-01",to:f.to});
    const {rows,count}=await bounded<{day:Date;document:string;party:string;detail:string;cost:Decimal;amount:Decimal}>(
      tx,sql`SELECT * FROM (${data}) j WHERE amount>0
        ${f.party?sql`AND LOCATE(${f.party},party)>0`:Prisma.empty}
        ${f.q?sql`AND LOCATE(${f.q},document)>0`:Prisma.empty}`,sql`day,document,id`);
    if(count>MAX_ROWS)return tooLarge(id,count);
    return {title:reportTitles[id],basis:"Current outstanding after active allocations · ageing by invoice date · INR",
      status:"verified-records",totalRecords:count,notes:["Ageing measures time since the invoice date. Each row represents the amount assigned to that party on the invoice."],
      tables:[{title:"Outstanding invoices",headers:["Invoice date","Invoice","Party","Age","Original (INR)","Settled (INR)","Outstanding (INR)"],
        rows:[...rows.map(r=>({cells:[r.day.toISOString().slice(0,10),r.document,r.party,r.detail,money(r.cost),
          money(r.cost.minus(r.amount)),money(r.amount)]})),
          {cells:["Total",null,null,null,null,null,money(rows.reduce((sum,r)=>sum.plus(r.amount),zero))],total:true}]}]};
  }
  if(id==="closing-stock"||id==="sales"||id==="purchases"){
    if(id==="closing-stock"&&f.to!==indiaDay())return {title:reportTitles[id],status:"unavailable",basis:"Current inventory lot valuation · INR",
      notes:["The inventory engine records current lot balances. A reconciled historical stock snapshot is unavailable for the selected date."],tables:[]};
    const stock=id==="closing-stock";
    const data=analyticsSource(stock?"stock":id,{business,...f,hideSalesCost:true});
    const where=sql`TRUE ${f.goods?sql`AND LOCATE(${f.goods},goods)>0`:Prisma.empty}
      ${f.party?sql`AND LOCATE(${f.party},party)>0`:Prisma.empty}
      ${f.q?sql`AND LOCATE(${f.q},document)>0`:Prisma.empty}`;
    const {count,rows}=await bounded<{day:Date;document:string;party:string;goods:string;quantity:Decimal;weight:Decimal;rate:Decimal;unit:string;discount:Decimal;amount:Decimal}>(
      tx,sql`SELECT * FROM (${data}) j WHERE ${where}`,sql`day,document,id`);
    if(count>MAX_ROWS)return tooLarge(id,count);
    const tone="neutral";
    const group=f.group;
    const summary=group&&group!=="category"?registerSummary(rows,groupLabels[group],r=>group==="day"?r.day.toISOString().slice(0,10):group==="month"?r.day.toISOString().slice(0,7):r[group],tone):undefined;
    return {title:reportTitles[id],status:stock?"limited":"verified-records",totalRecords:count,
      basis:stock?"Current tracked inventory at recorded FIFO lot cost · INR":"Completed invoice lines, net of line deductions · INR",
      notes:stock?["Values reconcile to active inventory lots and their remaining recorded costs. This schedule covers tracked lots only."]:
        ["Quantity and weight are shown separately. Invoice cancellations and superseded invoices are excluded."],
      tables:[...(summary?[summary]:[]),{title:stock?"Current lot valuation":"Invoice lines",
        headers:["Date (IST)","Invoice","Party","Goods","Quantity","Weight","Rate (INR)","Rate basis","Amount (INR)"],
        rows:[...rows.map(r=>({cells:[r.day.toISOString().slice(0,10),r.document,r.party,r.goods,r.quantity.toString(),r.weight.toString(),money(r.rate),r.unit,
          money(r.amount,tone)]})),{cells:["Total",null,null,null,null,null,null,null,money(rows.reduce((sum,r)=>sum.plus(r.amount),zero),tone)],total:true}]}]};
  }
  const current=await performance(tx,business,f);
  const notes=["Sales and purchases use completed invoice lines. COGS uses verified FIFO allocations. Loans, capital, transfers and withdrawals are excluded from income and expenses.",
    "This is a supporting schedule for review. A complete accrual ledger, classification of direct costs, tax and year-end adjustments are required for finalized accounts."];
  if(current.missing)notes.push(current.missing+" sale lines lack complete FIFO allocations. Cost of sales and profit figures are unavailable.");
  const report={title:reportTitles[id],status:"limited" as const,basis:"Recorded invoices, FIFO allocations and posted voucher movements · INR",notes};
  if(id==="trading")return {...report,tables:[accountTable("Verified trading figures",[
    row("Net sales",current.sales,"incoming"),row("Net purchase invoices",current.purchases,"outgoing"),
    row("Verified FIFO cost of goods sold",current.cogs,"outgoing"),row("Gross profit / (loss)",current.gross,"result",true),
  ])]};
  if(id==="profit-loss")return {...report,tables:[accountTable("Recorded income and expenses",[
    row("Gross profit / (loss)",current.gross,"result"),row("Other recorded income",current.income,"incoming"),
    row("Recorded operating expenses",current.expenses,"outgoing"),row("Settlement discounts given",current.settlementDiscounts,"outgoing"),
    row("Result before unrecorded adjustments and tax",current.result,"result",true),
  ]),accountTable("Voucher income and expense accounts",current.accounts.map(a=>row(a.category,a.amount,"result")))]};
  const prior=f.previous?await performance(tx,business,f.previous):null;
  const percentage=(part:Decimal|null,total:Decimal|null)=>part!==null&&total?.gt(0)?part.div(total).mul(100):null;
  const percent=(value:Decimal|null)=>value===null?"Insufficient data":value.toFixed(2)+"%";
  if(id==="ratios"){
    const now=percentage(current.gross,current.sales),before=prior?percentage(prior.gross,prior.sales):null;
    const metrics=["Net profit margin","Operating profit margin","Return on capital employed","Current ratio","Quick ratio","Debt to equity",
      "Interest coverage","Inventory turnover","Debtors turnover","Creditors turnover"];
    return {...report,tables:[{title:"Financial ratios",headers:["Ratio","Formula / dependency","Current","Previous","Change"],rows:[
      {cells:["Gross profit margin","Verified gross profit ÷ net sales × 100",percent(now),percent(before),
        now!==null&&before!==null?now.minus(before).toFixed(2)+" pp":"Insufficient data"]},
      ...metrics.map(metric=>({cells:[metric,"Complete accrual balances or reconciled historical schedules required","Insufficient data","Insufficient data","—"]})),
    ]}]};
  }
  const lines:[string,Decimal|null,Decimal|null][]=[
    ["Net sales",current.sales,prior?.sales??null],["Net purchases",current.purchases,prior?.purchases??null],
    ["Gross profit / (loss)",current.gross,prior?.gross??null],["Operating expenses",current.expenses,prior?.expenses??null],
    ["Recorded result",current.result,prior?.result??null],
  ];
  return {...report,tables:[{title:"Period comparison",headers:["Particulars","Current (INR)","Previous (INR)","Difference (INR)","Change"],rows:lines.map(([label,now,before])=>{
    const difference=now!==null&&before!==null?now.minus(before):null;
    return {cells:[label,now===null?null:money(now),before===null?null:money(before),difference===null?null:money(difference),
      percent(percentage(difference,before?.abs()??null))]};
  })}]};
}
