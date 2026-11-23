import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";
import { invoiceAmountInWords } from "../dist/services/sale-invoice-document.service.js";

const database = new URL(process.env.DATABASE_URL);
assert.equal(database.hostname, "127.0.0.1");
assert.equal(database.port, "3337");
assert.equal(database.pathname, "/wastage_fixture");
const db = new PrismaClient({ errorFormat: "minimal" });
const port = 5097;
const backend = spawn(process.execPath, ["dist/server.js"], {
  env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", NODE_ENV: "test", LOG_LEVEL: "error", COOKIE_SECURE: "false" },
  stdio: ["ignore", "inherit", "inherit"],
});
let cookie;
async function fetchApi(path, options = {}) {
  return fetch("http://127.0.0.1:" + port + "/api" + path, {
    method: options.method ?? (options.body ? "POST" : "GET"),
    headers: { "x-portal": "business", cookie: options.cookie ?? cookie ?? "", "content-type": "application/json" },
    body: options.body && JSON.stringify(options.body),
  });
}
async function api(path, body, status = 200, method) {
  const response = await fetchApi(path, { body, method });
  const payload = await response.json();
  assert.equal(response.status, status, path + " " + JSON.stringify(payload));
  return payload.data;
}

try {
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetchApi("/health")).ok) break; } catch {}
    if (attempt === 80) throw new Error("Backend failed to start");
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  const suffix = randomUUID().slice(0, 8);
  const password = "Fixture-only-Secret8!";
  const business = await db.business.create({ data: {
    name: "Goods Keeping Wholesale Fruit and Produce Trading Company", code: "BILL-" + suffix,
    address: "Wholesale Market, Ahmedabad", phone: "5550100", email: "test@example.invalid",
  } });
  const loginId = "invoice-" + suffix;
  const user = await db.user.create({ data: { businessId: business.id, loginId, name: "Owner",
    passwordHash: await argon2.hash(password), userRoles: { create: { role: { connect: { name: "OWNER" } } } },
  } });
  const login = await fetchApi("/auth/login", { body: { loginId, password, portal: "business" } });
  assert.equal(login.status, 200);
  cookie = login.headers.get("set-cookie").split(";")[0];
  const contact = (name, serialNumber, type) => db.contact.create({ data: {
    name, serialNumber, type, address: "42 Market Road", state: "Gujarat", mobile: "555010" + serialNumber,
    nameKey: name.toLowerCase(), businessId: business.id,
  } });
  const [rahul, amit, supplier] = await Promise.all([
    contact("Rahul Wholesale Fruit Trading and Distribution", 1, "CUSTOMER"),
    contact("Amit", 2, "CUSTOMER"), contact("Supplier", 3, "SUPPLIER"),
  ]);
  const goods = await Promise.all(["Apple", "Banana", "Kiwi", "केला", "કેરી"].map((name, index) => db.good.create({
    data: { name, nameKey: name.toLowerCase(), serialNumber: index + 1, businessId: business.id },
  })));
  const line = (party, good, fields = {}) => ({ goodId: good.id, itemName: good.name, contactId: party.id,
    customerName: party.name, quantity: 1, weight: 0, rate: 10, per: "Q", less: 0, carateGiven: "N", carateReceived: "N", ...fields });
  const input = items => ({ requestId: randomUUID(), items: items.map((row, index) => ({ ...row, rowNumber: index + 1 })) });
  const create = (path, items) => api(path, input(items), 201);
  const purchase = await create("/purchases", goods.map(good => line(supplier, good, { quantity: 500, sellingRate: 40.25, sellingPer: "Q" })));
  assert.match(purchase.invoiceNumber, /-PURCHASE-\d{4}-1$/);
  const firstInput = input(goods.slice(0, 3).map(good => line(rahul, good)));
  const [first, replay] = await Promise.all([api("/sales", firstInput, 201), api("/sales", firstInput, 201)]);
  assert.equal(replay.id, first.id);
  assert.match(first.invoiceNumber, /-SALE-\d{4}-1$/);
  assert.deepEqual(first.lines.map(row => row.rowNumber), [1, 2, 3]);
  const [second, third] = await Promise.all([create("/sales", [line(amit, goods[0])]), create("/sales", [line(rahul, goods[1])])]);
  assert.equal(new Set([first.invoiceNumber, second.invoiceNumber, third.invoiceNumber]).size, 3);
  await api("/sales", input([line(rahul, goods[0]), line(amit, goods[0])]), 422);
  const day = first.invoiceDate.slice(0, 10);
  const historical = await db.salesInvoice.create({ data: { businessId: business.id, serialNumber: 12,
    invoiceDate: new Date(day), dayName: first.dayName, createdByUserId: user.id } });
  assert.equal((await api("/sales/" + historical.id)).invoiceNumber, null);
  await api("/edit-entries/verification", { password });
  const revisedPurchase = await api("/purchases/" + purchase.id, {
    ...input(purchase.lines.map((row, index) => ({
      ...line(supplier, goods[index], { quantity: 500, sellingRate: 40.25, sellingPer: "Q", note: "Verified purchase" }),
      lineId: row.id,
    }))),
    expectedUpdatedAt: purchase.updatedAt,
  }, 200, "PATCH");
  assert.equal(revisedPurchase.id, purchase.id);
  assert.equal(revisedPurchase.invoiceNumber, purchase.invoiceNumber);
  const correction = input(goods.slice(0, 4).map(good => line(rahul, good)));
  const updated = await api("/sales/" + first.id + "/replace", correction, 201);
  assert.equal(updated.invoiceNumber, first.invoiceNumber);
  assert.equal(updated.lines.length, 4);
  assert.equal((await api("/sales/" + first.id + "/replace", correction, 201)).id, updated.id);
  await api("/sales/" + third.id + "/cancel", {});
  const large = await create("/sales", Array.from({ length: 85 }, (_, index) => line(rahul, goods[index % goods.length],
    { less: 0.25, note: "Fresh market produce · lot " + (index + 1) + " · Carefully weighed and packed for wholesale delivery." })));
  assert.notEqual(large.invoiceNumber, third.invoiceNumber);
  const base = "/sales/" + large.id;
  const unpaid = await api(base);
  assert.equal(unpaid.netAmount, "3400");
  assert.equal(unpaid.received, "0");
  const account = await api("/finance/accounts", { name: "Till", kind: "CASH" }, 201);
  const post = (direction, category, amount, mode) => api("/finance/vouchers", { requestId: randomUUID(),
    direction, date: day, accountId: mode ? account.id : null, reference: "Receipt 123",
    lines: [{ category, amount, mode, particulars: category, invoiceId: large.id, partyId: rahul.id }],
  }, 201);
  await post("IN", "customerPayment", "1000.25", "cash");
  await post("OUT", "discountGiven", "99.75", null);
  const detail = await api(base);
  assert.equal(detail.received, "1000.25");
  assert.equal(detail.invoiceDiscount, "99.75");
  assert.equal(detail.balanceDue, "2300");
  assert.equal((await api("/sales?" + new URLSearchParams({ search: large.invoiceNumber, party: "Rahul", startDate: day, endDate: day }))).items[0].id, large.id);
  assert.equal((await api("/party-ledger/" + rahul.id + "?search=" + large.invoiceNumber)).events[0].invoiceId, large.id);
  const counts = await db.inventoryAllocation.count({ where: { businessId: business.id } });
  const print = await fetchApi(base + "/print");
  assert.equal(print.status, 200);
  const html = await print.text();
  for (const value of ["A4 portrait", "Partially paid", "₹3,400.00", "₹2,300.00", "₹1,000.25", "−₹99.75", "Receipt 123", "lot 85"]) assert(html.includes(value), value);
  const response = await fetchApi(base + "/pdf");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-disposition"), new RegExp(large.invoiceNumber + "\\.pdf"));
  const pdf = Buffer.from(await response.arrayBuffer());
  assert.equal(pdf.toString("ascii", 0, 5), "%PDF-");
  assert((pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length > 1);
  if (process.env.GK_TEST_INVOICE_PDF) await writeFile(process.env.GK_TEST_INVOICE_PDF, pdf);
  assert.equal(await db.inventoryAllocation.count({ where: { businessId: business.id } }), counts);
  assert.equal((await fetchApi(base + "/pdf", { cookie: "" })).status, 401);
  await post("IN", "customerPayment", "2300", "cash");
  assert((await (await fetchApi(base + "/print")).text()).includes(">Paid<"));
  assert.equal(invoiceAmountInWords("12345678.09"), "One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Rupees and Nine Paise Only");
  console.log("PASS billing sessions, concurrent retry, separate numbering, correction, cancellation, historical records, search and ledger, receipts, discounts, print, and genuine multi-page PDF.");
} finally {
  backend.kill();
  await db.$disconnect();
}
