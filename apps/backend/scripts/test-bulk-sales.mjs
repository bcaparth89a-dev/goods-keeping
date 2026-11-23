import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";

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
  const supplier = await contact("Supplier", 1, "SUPPLIER");
  const good = await db.good.create({ data: { name: "Kiwi", nameKey: "kiwi", serialNumber: 1, businessId: business.id } });
  const fillStock = quantity => api("/purchases", { requestId: randomUUID(), items: [{
    rowNumber: 1, goodId: good.id, contactId: supplier.id, itemName: good.name, customerName: supplier.name,
    quantity, weight: 0, rate: 10, per: "Q", sellingRate: 20, sellingPer: "Q", carateGiven: "N", carateReceived: "N", less: 0,
  }] }, 201);
  await fillStock(1200);
  const buyers = Array.from({ length: 1000 }, (_, index) => ({
    id: randomUUID(), businessId: business.id, name: "Rahul " + String(index + 1), serialNumber: index + 2,
    nameKey: "rahul " + String(index + 1), type: "CUSTOMER",
  }));
  await db.contact.createMany({ data: buyers });
  const input = (people, quantity = 1) => ({ requestId: randomUUID(), items: people.map((person, index) => ({
    rowNumber: index + 1, goodId: good.id, contactId: person.id, itemName: good.name, customerName: person.name,
    quantity, weight: 0, rate: 20, per: "Q", carateGiven: "N", carateReceived: "N", less: 0,
  })) });
  const queue = value => api("/sales/bulk", value, 202);
  const path = id => "/sales/bulk/" + id;
  const wait = async id => {
    for (let attempt = 0; attempt < 450; attempt++) {
      const result = await api(path(id));
      if (result.status === "COMPLETE") return result;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error("Bulk processing timed out");
  };
  const tenInput = input([...buyers.slice(0, 10), ...Array(9).fill(buyers[0])]);
  const replay = await Promise.all([queue(tenInput), queue(tenInput)]);
  assert.equal(replay[0].id, replay[1].id);
  const ten = await wait(tenInput.requestId);
  assert.equal(ten.successful, 10);
  assert.equal(ten.rows, 19);
  assert.equal((await api("/sales/" + ten.results[0].id)).lines.length, 10);
  assert.equal((await api("/sales/" + ten.results[1].id)).lines.length, 1);
  // Simulate a process that stopped after committing the invoices, before persisting its checkpoint.
  await db.bulkSaleJob.update({ where: { businessId_requestId: { businessId: business.id, requestId: ten.id } },
    data: { status: "RUNNING", cursor: 0, results: [], leaseId: randomUUID(), leaseUntil: new Date(0) } });
  const recovered = await wait(ten.id);
  assert.deepEqual(recovered.results.map(row => row.id), ten.results.map(row => row.id));
  const invalid = input([buyers[0]]);
  invalid.items[0].contactId = randomUUID();
  const invalidResponse = await fetchApi("/sales/bulk", { body: invalid });
  assert.equal(invalidResponse.status, 422);
  assert.match(await invalidResponse.text(), /Row 1/);
  const largeInput = input(buyers);
  await queue(largeInput);
  const large = await wait(largeInput.requestId);
  assert.equal(large.successful, 1000);
  assert.equal(large.failed, 0);
  assert.equal(new Set(large.results.map(row => row.invoiceNumber)).size, 1000);
  assert.notEqual(large.results[0].invoiceNumber, ten.results[0].invoiceNumber);
  assert.equal(await db.salesInvoice.count({ where: { businessId: business.id } }), 1010);
  const partialInput = input([buyers[0], buyers[1]]);
  partialInput.items[1].quantity = 200;
  await queue(partialInput);
  const partial = await wait(partialInput.requestId);
  assert.equal(partial.successful, 1);
  assert.equal(partial.failed, 1);
  const original = partial.results[0].id;
  await fillStock(25);
  await api(path(partial.id) + "/retry", {}, 202);
  const retried = await wait(partial.id);
  assert.equal(retried.successful, 2);
  assert.equal(retried.results[0].id, original);
  assert.equal(await db.salesInvoice.count({ where: { businessId: business.id } }), 1012);
  assert.equal(await db.inventoryAllocation.count({ where: { businessId: business.id } }), 1022);
  const receivables = await api("/finance/outstanding?direction=IN&partyId=" + buyers[0].id);
  assert.equal(receivables.total, "240");
  const pdf = await fetchApi("/sales/" + original + "/pdf");
  assert.equal(pdf.status, 200);
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
  const zip = await fetchApi(path(partial.id) + "/zip");
  assert.equal(zip.status, 200);
  const archive = Buffer.from(await zip.arrayBuffer());
  assert.equal(archive.readUInt32LE(0), 0x04034b50);
  assert.equal(archive.readUInt16LE(archive.length - 12), 2);
  for (const result of retried.results) assert(archive.includes(Buffer.from(result.invoiceNumber + ".pdf")));
  if (process.env.GK_TEST_BULK_ZIP) await writeFile(process.env.GK_TEST_BULK_ZIP, archive);
  const print = await fetchApi(path(partial.id) + "/print");
  assert.equal(print.status, 200);
  assert.equal((await print.text()).match(/<main>/g).length, 2);
  assert.equal((await fetchApi(path(partial.id) + "/zip", { cookie: "" })).status, 401);
  console.log("PASS bulk sales: 10 and 1,000 buyers, repeated buyer rows, concurrent replay, partial retry, FIFO allocations, receivables, PDF, ZIP and print.");
} finally {
  backend.kill();
  await db.$disconnect();
}
