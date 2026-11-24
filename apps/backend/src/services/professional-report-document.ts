import { documentBrand } from "./document-brand.js";
import type { FinancialReport, ReportCell } from "./final-accounts.service.js";

export type ReportIdentity = {
  business: {name:string;code:string;address:string|null;phone:string|null;email:string|null};
  reference:string; generatedAt:string; generatedBy:string; from:string; to:string; financialYear:string;
  filters:string[]; currency?:string|null; scopeLabel?:string; previous?:{from:string;to:string};
};
const escape = (value:unknown) => String(value??"").replaceAll("&","&amp;").replaceAll("<","&lt;")
  .replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const currency = new Intl.NumberFormat("en-IN");
const when = new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"});
function date(day:string){
  return day.split("-").reverse().join("-");
}
function value(cell:ReportCell){
  if(cell===null)return '<td class="missing">—</td>';
  if(typeof cell==="string")return "<td>"+escape(cell)+"</td>";
  const amount=Number(cell.amount);
  const [integral,fraction="00"]=cell.amount.replace(/^-/,"").split(".");
  const formatted="₹"+currency.format(BigInt(integral))+"."+fraction;
  const direction=cell.tone==="neutral"?"neutral":cell.tone==="outgoing"?(amount<0?"incoming":"outgoing"):
    amount<0?"outgoing":amount>0?"incoming":"neutral";
  return '<td class="number '+direction+'">'+(amount<0?"("+formatted+")":formatted)+"</td>";
}
export function renderProfessionalReport(report:FinancialReport, identity:ReportIdentity, landscape:boolean){
  const {business}=identity;
  const period=date(identity.from)+" to "+date(identity.to);
  const timestamp=when.format(new Date(identity.generatedAt))+" IST";
  const ending=`${report.notes.length?'<section class="notes"><h2>Notes and reconciliation</h2><ul>'+
    report.notes.map(note=>"<li>"+escape(note)+"</li>").join("")+"</ul></section>":""}
    <footer><p>${escape(business.name)} · ${escape(timestamp)} · Confidential business record</p>
    <div class="signatures"><span>Prepared by</span><span>Checked by</span><span>Authorized signature</span></div>${documentBrand()}</footer>`;
  const renderRows=(rows:FinancialReport["tables"][number]["rows"])=>rows.map(row=>
    '<tr'+(row.total?' class="total"':"")+">"+row.cells.map(value).join("")+"</tr>").join("");
  const tables=report.tables.map((table,index)=>{
    const last=index===report.tables.length-1;
    const tail=last?table.rows.slice(-2):[];
    const body=last?table.rows.slice(0,-2):table.rows;
    return `<section><h2>${escape(table.title)}</h2><table><thead><tr>${table.headers.map(heading=>
      '<th scope="col">'+escape(heading)+"</th>").join("")}</tr></thead><tbody>${renderRows(body)}</tbody>
      ${last?'<tbody class="closing-rows">'+renderRows(tail)+'<tr class="document-end"><td colspan="'+
        table.headers.length+'">'+ending+"</td></tr></tbody>":""}</table></section>`;
  }).join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escape(report.title)} · ${escape(business.name)}</title><style>
  @page{size:A4 ${landscape?"landscape":"portrait"};margin:16mm 14mm 17mm;
    @bottom-left{content:${JSON.stringify(business.name.replace(/[\u0000-\u001f\u007f]/g," ").slice(0,65)).replaceAll("<","\\3c ")};color:#111;font-size:8pt}
    @bottom-right{content:"Page " counter(page) " of " counter(pages);color:#111;font-size:8pt}}
  *{box-sizing:border-box}body{margin:0;color:#111;background:white;font:10pt system-ui,Arial,sans-serif;line-height:1.35}
  @media screen{body{padding:24px;max-width:1120px;margin:auto}}
  header{border-bottom:2px solid #111;padding-bottom:12px;margin-bottom:12px}
  .business{font-size:13pt;font-weight:700;color:#111;margin:0}.contact{font-size:8.5pt;color:#111;margin:4px 0}
  h1{font-size:19pt;line-height:1.12;margin:10px 0 6px;color:#111}h2{font-size:10.8pt;margin:13px 0 5px;color:#111;break-after:avoid}
  .meta{font-size:8.5pt;display:grid;grid-template-columns:1fr 1fr;gap:3px 14px}
  .scope{font-size:8.5pt;margin:8px 0;padding:6px 8px;border-block:1px solid #111}
  table{width:100%;border-collapse:collapse;font-size:8.5pt;margin-bottom:10px;table-layout:fixed}
  thead{display:table-header-group}th,td{padding:5px;border-bottom:1px solid #111;text-align:left;vertical-align:top;overflow-wrap:anywhere}
  th{color:#111;border-block:1.5px solid #111}tr{break-inside:avoid}.number{text-align:right;font-variant-numeric:tabular-nums}
  .incoming{color:#15803d}.outgoing{color:#b91c1c}.total{font-weight:700;border-top:2px solid #111;break-before:avoid}
  .closing-rows{break-inside:avoid}.document-end>td{padding:0;border:0}
  .missing{color:#111}.notes{font-size:8.5pt;break-inside:avoid}.notes li{margin-bottom:4px}
  footer{border-top:1px solid #111;padding-top:9px;margin-top:15px;font-size:8.5pt;break-inside:avoid}
  .signatures{display:flex;gap:20px;margin-top:18px}.signatures span{width:30%;border-top:1px solid #111;padding-top:4px}
  .report-kicker{text-transform:uppercase;letter-spacing:.07em;font-size:8pt;font-weight:700;margin:0 0 5px}
  footer img{filter:grayscale(1)}
  @media print{*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
  </style><main><header><p class="report-kicker">Goods Keeping business report</p><p class="business">${escape(business.name)}</p>
  <p class="contact">${[business.code,business.address,business.phone,business.email].filter(Boolean).map(escape).join(" · ")}</p>
  <h1>${escape(report.title)}</h1><div class="meta">
  <span><b>Period</b> · ${escape(period)}</span><span>${identity.financialYear?"<b>Financial year</b> · "+escape(identity.financialYear):""}</span>
  <span><b>Reference</b> · ${escape(identity.reference)}</span><span><b>Generated</b> · ${escape(timestamp)}</span>
  <span><b>Prepared by</b> · ${escape(identity.generatedBy)}</span><span>${identity.currency===null?"":"<b>Currency</b> · "+escape(identity.currency??"INR")}</span>
  ${identity.previous?'<span><b>Comparison</b> · '+escape(date(identity.previous.from)+" to "+date(identity.previous.to))+'</span>':""}
  </div></header>
  <p class="scope"><b>${report.status==="limited"?"Supporting schedule for review":report.status==="unavailable"?"Report unavailable":escape(identity.scopeLabel??"Recorded transactions")}</b> · ${escape(report.basis)}</p>
  ${identity.filters.length?'<p class="scope"><b>Applied filters</b> · '+identity.filters.map(escape).join(" · ")+"</p>":""}
  ${tables||ending}
  </main></html>`;
}
