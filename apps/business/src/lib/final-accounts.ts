export const finalReports = [
  ["trading","Trading Account"],["profit-loss","Profit & Loss Account"],["balance-sheet","Balance Sheet"],
  ["cash-flow","Cash Flow Statement"],["ratios","Financial Ratios"],["comparatives","Comparative Statements"],
  ["year-close","Financial Year Closing"],["adjustments","Year-End Adjustments"],["closing-stock","Closing Stock Valuation"],
  ["trial-balance","Voucher Trial Balance"],["journal","Voucher Journal"],["ledger","Voucher Account Ledger"],
  ["sales","Sales Register"],["purchases","Purchase Register"],["receipts","Aavak Register"],["payments","Javak Register"],
  ["cash-book","Cash Book"],["bank-book","Bank Book"],["receivables","Trade Receivables"],["payables","Trade Payables"],
] as const;
export type ReportId = typeof finalReports[number][0];
export type Tone = "incoming" | "outgoing" | "result" | "neutral";
export type ReportCell = string | {amount:string;tone:Tone} | null;
export type ReportData = {
  report:{title:string;basis:string;status:"verified-records"|"limited"|"unavailable";notes:string[];totalRecords?:number;
    tables:{title:string;headers:string[];rows:{cells:ReportCell[];total?:boolean}[]}[]};
  identity:{business:{name:string;code:string;address:string|null;phone:string|null;email:string|null};reference:string;
    generatedAt:string;generatedBy:string;from:string;to:string;financialYear:string;filters:string[];previous?:{from:string;to:string}};
  html:string;revision:string;
};
export function financialTone(value:number,tone:Tone){
  if(tone==="neutral"||value===0)return "financial-neutral";
  return (tone==="outgoing"?value>0:value<0)?"financial-outgoing":"financial-incoming";
}
const indianNumber=new Intl.NumberFormat("en-IN");
export function reportMoney(value:string){
  const [integral,fraction="00"]=value.replace(/^-/,"").split(".");
  return (value.startsWith("-")?"−":"")+"₹"+indianNumber.format(BigInt(integral))+"."+fraction;
}
const indiaDay=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"});
export const currentDay=()=>indiaDay.format(new Date());
const dateKey=(value:Date)=>value.toISOString().slice(0,10);
export const presets=["Today","Yesterday","Last 7 days","Last 30 days","This month","Previous month","This quarter","Previous quarter","This financial year","Previous financial year","Custom"] as const;
export type Preset=typeof presets[number];
export function reportPeriod(preset:Preset,today=currentDay()){
  const end=new Date(today+"T00:00:00Z"),start=new Date(end);
  const m=start.getUTCMonth();
  switch(preset){
    case "Yesterday":start.setUTCDate(start.getUTCDate()-1);end.setTime(start.getTime());break;
    case "Last 7 days":start.setUTCDate(start.getUTCDate()-6);break;
    case "Last 30 days":start.setUTCDate(start.getUTCDate()-29);break;
    case "This month":start.setUTCDate(1);break;
    case "Previous month":end.setUTCDate(0);start.setTime(end.getTime());start.setUTCDate(1);break;
    case "This quarter":start.setUTCMonth(Math.floor(m/3)*3,1);break;
    case "Previous quarter":start.setUTCMonth(Math.floor(m/3)*3,1);end.setTime(start.getTime());end.setUTCDate(0);start.setUTCMonth(start.getUTCMonth()-3,1);break;
    case "This financial year":
    case "Previous financial year":{
      const year=start.getUTCFullYear()-(m<3?1:0);
      start.setUTCFullYear(year-(preset==="Previous financial year"?1:0),3,1);
      if(preset==="Previous financial year")end.setUTCFullYear(year,2,31);
      break;
    }
  }
  return {from:dateKey(start),to:dateKey(end)};
}
export function previousPeriod(from:string,to:string){
  const end=new Date(from+"T00:00:00Z");
  end.setUTCDate(end.getUTCDate()-1);
  const length=Date.parse(to)-Date.parse(from);
  return {from:dateKey(new Date(end.getTime()-length)),to:dateKey(end)};
}
export function comparisonPeriod(preset:Preset,from:string,to:string){
  if(preset==="Previous financial year"||preset==="This financial year"){
    const previousYear=(day:string)=>{
      const year=Number(day.slice(0,4))-1;
      const candidate=year+day.slice(4);
      return candidate.endsWith("-02-29")&&new Date(candidate+"T00:00:00Z").getUTCMonth()!==1?year+"-02-28":candidate;
    };
    return {from:previousYear(from),to:previousYear(to)};
  }
  if(preset==="This month")return reportPeriod("Previous month",to);
  if(preset==="This quarter")return reportPeriod("Previous quarter",to);
  if(preset==="Previous month")return reportPeriod("Previous month",to);
  if(preset==="Previous quarter")return reportPeriod("Previous quarter",to);
  return previousPeriod(from,to);
}
