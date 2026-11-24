import { documentBrand } from "./document-brand.js";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { AppError } from "../utils/errors.js";
import type { salesService } from "./purchase.service.js";

type Invoice = Awaited<ReturnType<typeof salesService.getPurchaseInvoiceById>>;
const escape = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
const money = (value: unknown) => Number(value).toLocaleString("en-IN", { style: "currency", currency: "INR" });
const measure = (value: unknown) => Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const words = "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(" ");
const tens = "Zero Ten Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split(" ");
function integerWords(value: number): string {
  if (value < 20) return words[value];
  if (value < 100) return tens[Math.floor(value / 10)] + (value % 10 ? " " + words[value % 10] : "");
  for (const [factor, label] of [[10000000, "Crore"], [100000, "Lakh"], [1000, "Thousand"], [100, "Hundred"]] as const) {
    if (value >= factor) {
      return integerWords(Math.floor(value / factor)) + " " + label + (value % factor ? " " + integerWords(value % factor) : "");
    }
  }
  return words[0];
}

export function invoiceAmountInWords(value: string) {
  const [rupees, fraction = ""] = value.replace(/^-/, "").split(".");
  const paise = Number(fraction.padEnd(2, "0"));
  return (value.startsWith("-") ? "Minus " : "") + integerWords(Number(rupees)) +
    " Rupees" + (paise ? " and " + integerWords(paise) + " Paise" : "") + " Only";
}

export function renderSaleInvoice(invoice: Invoice) {
  const identifier = invoice.invoiceNumber ?? "#" + invoice.serialNumber;
  const date = invoice.invoiceDate.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" });
  const time = invoice.createdTimestamp.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", timeStyle: "short" });
  const sale = "balanceDue" in invoice ? invoice : null;
  const received = sale?.received ?? 0;
  const credits = sale?.settlementCredits ?? 0;
  const invoiceDiscount = sale?.invoiceDiscount ?? 0;
  const otherCredits = sale?.settlementCredits.minus(sale.invoiceDiscount) ?? 0;
  const modes: Record<string, string> = { cash: "Cash", bankTransfer: "Bank transfer", upi: "UPI", cheque: "Cheque", other: "Other" };
  const balance = sale?.balanceDue ?? invoice.netAmount;
  const status = invoice.status !== "COMPLETED" ? invoice.status
    : Number(balance) <= 0 ? "Paid" : Number(received) + Number(credits) > 0 ? "Partially paid" : "Unpaid";
  const names = [...new Set(invoice.lines.map(line => line.customerName).filter(Boolean))];
  const discount = Number(invoice.totalLess) !== 0 || invoice.lines.some(line => Number(line.less) !== 0);
  const carates = invoice.lines.some(line => line.carateGiven === "Y" || line.carateReceived === "Y");
  const hasQuantity = invoice.lines.some(line => Number(line.quantity) !== 0 || line.per === "Q");
  const hasWeight = invoice.lines.some(line => Number(line.weight) !== 0 || line.per === "W");
  const contact = invoice.contact;
  const rows = invoice.lines.map(line => {
    const details = "carateDetails" in line ? line.carateDetails as
      { given?: { quantity?: number; type?: string }; received?: { quantity?: number; type?: string } } | null : null;
    const carate = (direction: "given" | "received", flag: string) =>
      flag !== "Y" ? "—" : (details?.[direction]?.quantity ?? "Yes") + (details?.[direction]?.type ? " " + details[direction].type : "");
    return `<tr><td class="num">${line.rowNumber}</td><td><strong>${escape(line.itemName)}</strong>${line.note ? `<div class="note">${escape(line.note)}</div>` : ""}${names.length > 1 ? `<div>${escape(line.customerName)}</div>` : ""}</td>
      ${hasQuantity ? `<td class="num">${measure(line.quantity)}</td>` : ""}${hasWeight ? `<td class="num">${measure(line.weight)}</td>` : ""}
      <td>${line.per === "W" ? "Weight" : "Qty"}</td><td class="num">${money(line.rate)}</td>
      ${carates ? `<td>${escape(carate("given",line.carateGiven))}</td><td>${escape(carate("received",line.carateReceived))}</td>` : ""}
      ${discount ? `<td class="num">${money(line.amount)}</td><td class="num">${Number(line.less) ? "−" + money(line.less) : "—"}</td>` : ""}
      <td class="num">${money(line.amount.minus(line.less))}</td></tr>`;
  }).join("");
  const detail = (label: string, value: unknown) => `<dt>${label}</dt><dd>${escape(value)}</dd>`;
  const total = (label: string, value: string, className = "") => `<div class="${className}"><span>${label}</span><strong>${value}</strong></div>`;
  const metadata = [invoice.business.address, invoice.business.phone, invoice.business.email].filter(Boolean).map(value => `<div>${escape(value)}</div>`).join("");
  return `<!doctype html><html lang="en"><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${escape(identifier)}</title>
<style>
@page{size:A4 portrait;margin:14mm 12mm}*{box-sizing:border-box}body{margin:0;color:#000;background:#fff;font:10pt/1.45 Arial,"Noto Sans",sans-serif}
@media screen{main{max-width:210mm;margin:auto;padding:14mm 12mm}}header{display:grid;grid-template-columns:minmax(0,1fr) minmax(145px,34%);gap:16px;border-bottom:2px solid #000;padding-bottom:16px}
h1{font-size:24pt;line-height:1.05;margin:0 0 7px;overflow-wrap:anywhere}h2{margin:0;white-space:nowrap;font-size:24pt;letter-spacing:.08em}.meta{text-align:right;overflow-wrap:anywhere}
.parties{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:15px 0;break-inside:avoid}.parties section{border:1px solid #888;padding:9px 12px;min-width:0;overflow-wrap:anywhere}
h3{margin:0 0 5px;font-size:9pt;letter-spacing:.09em}dl{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;margin:0}dd{margin:0;text-align:right;font-weight:bold}
table{width:100%;border-collapse:collapse;font-size:8pt}thead{display:table-header-group}tr{break-inside:avoid}th,td{padding:6px 4px;border-bottom:1px solid #aaa;text-align:left;vertical-align:top}th{border-block:1px solid #000}td:nth-child(2){min-width:78px;overflow-wrap:anywhere}.note{white-space:pre-wrap}.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.closing{break-inside:avoid;margin-top:16px}.summary{margin-left:auto;width:54%;max-width:310px}.summary div{display:flex;justify-content:space-between;gap:12px;padding:4px 0;border-bottom:1px solid #aaa}.summary .grand{border-top:2px solid #000;border-bottom:2px solid #000;font-size:13pt}.summary .due{font-size:11pt}
footer{border-top:1px solid #000;margin-top:14px;padding-top:10px}footer p{margin:0 0 5px}.sign{margin:22px 0 0 auto;max-width:45%;text-align:center;border-top:1px solid #000;padding-top:4px;overflow-wrap:anywhere}
</style><main>
<header><div><h1>${escape(invoice.business.name)}</h1>${metadata}</div><div class="meta"><h2>INVOICE</h2><strong>${escape(identifier)}</strong><div>${escape(status)}</div></div></header>
<div class="parties"><section><h3>BILL TO</h3><strong>${escape(names.join(", ") || contact?.name)}</strong>
${[contact?.address, contact?.state, contact?.mobile].filter(Boolean).map(value => `<div>${escape(value)}</div>`).join("")}</section>
<section><h3>INVOICE DETAILS</h3><dl>${detail("Invoice number", identifier)}${detail("Date (IST)", date)}${detail("Time (IST)", time)}${detail("Payment status", status)}${sale?.paymentModes.length ? detail("Payment modes", sale.paymentModes.map(mode => modes[mode] ?? mode).join(", ")) : ""}${sale?.paymentReferences.length ? detail("Payment references", sale.paymentReferences.join(", ")) : ""}</dl></section></div>
<table><thead><tr><th>Sr.</th><th>Goods / Description</th>${hasQuantity ? '<th class="num">Qty</th>' : ""}${hasWeight ? '<th class="num">Weight</th>' : ""}
<th>Per</th><th class="num">Rate</th>${carates ? "<th>Carate given</th><th>Carate received</th>" : ""}
${discount ? '<th class="num">Original amount</th><th class="num">Discount</th>' : ""}<th class="num">Final amount</th></tr></thead><tbody>${rows}</tbody></table>
<div class="closing"><section class="summary">
${total("Total Quantity", measure(invoice.totalQuantity))}${total("Total Weight", measure(invoice.totalWeight))}
${total("Subtotal", money(invoice.totalAmount))}${discount ? total("Item discount", "−" + money(invoice.totalLess)) : ""}
${total("Grand Total", money(invoice.netAmount), "grand")}${total("Amount Received", money(received))}
${Number(invoiceDiscount) ? total("Invoice discount credited", "−" + money(invoiceDiscount)) : ""}
${Number(otherCredits) ? total("Other settlement credits", "−" + money(otherCredits)) : ""}${invoice.status === "COMPLETED" ? total("Balance Due", money(balance), "due") : ""}
</section><footer><p><strong>Amount in words</strong> · ${escape(invoiceAmountInWords(invoice.netAmount.toFixed(2)))}</p>
<p>Thank you for your business.</p><div class="sign">Authorized Signature<br><strong>${escape(invoice.business.name)}</strong></div>${documentBrand()}</footer></div></main></html>`;
}

const run = promisify(execFile);
let activePdfJobs = 0;
export async function generateSaleInvoicePdf(html: string, waitForSlot = false) {
  const browser = process.env.INVOICE_CHROMIUM_PATH || (process.platform === "win32"
    ? ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(existsSync)
    : ["/usr/bin/chromium-browser", "/usr/bin/chromium"].find(existsSync));
  if (!browser) throw new Error("Chromium is required to generate invoice PDFs.");
  while (waitForSlot && activePdfJobs >= 3) await new Promise(resolve => setTimeout(resolve, 200));
  if (activePdfJobs >= 3) throw new AppError("PDF generation is busy. Please try again.", 503, "INVOICE_PDF_BUSY");
  activePdfJobs++;
  let directory: string | undefined;
  try {
    directory = await mkdtemp(join(tmpdir(), "gk-invoice-"));
    const input = join(directory, "invoice.html");
    const output = join(directory, "invoice.pdf");
    await writeFile(input, html);
    await run(browser, [
      "--headless", "--disable-gpu", "--disable-background-networking", "--disable-dev-shm-usage", "--no-pdf-header-footer",
      ...(process.env.INVOICE_CHROMIUM_NO_SANDBOX === "1" ? ["--no-sandbox"] : []),
      "--user-data-dir=" + join(directory, "profile"), "--print-to-pdf=" + output, pathToFileURL(input).href,
    ], { timeout: 20000, windowsHide: true });
    return await readFile(output);
  } finally {
    activePdfJobs--;
    if (directory) await rm(directory, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
  }
}
