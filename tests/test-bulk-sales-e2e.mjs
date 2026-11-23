import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "../apps/backend/node_modules/@prisma/client/default.js";
import argon2 from "../apps/backend/node_modules/argon2/argon2.cjs";

const API_BASE = "http://127.0.0.1:5001/api";
const db = new PrismaClient({
  datasources: {
    db: {
      url: "mysql://goods_keeping_app:goods_keeping_docker_secure_password_2026@localhost:3306/goods_keeping_db",
    },
  },
  errorFormat: "minimal",
});

let sessionCookie = "";

async function fetchApi(path, options = {}) {
  return fetch(API_BASE + path, {
    method: options.method ?? (options.body ? "POST" : "GET"),
    headers: {
      "x-portal": "business",
      cookie: options.cookie ?? sessionCookie ?? "",
      "content-type": "application/json",
      ...(options.headers ?? {}),
    },
    body: options.body && (typeof options.body === "string" ? options.body : JSON.stringify(options.body)),
  });
}

async function api(path, body, expectedStatus = 200, method) {
  const response = await fetchApi(path, { body, method });
  const payload = await response.json();
  assert.equal(
    response.status,
    expectedStatus,
    `Endpoint ${path} returned ${response.status} (expected ${expectedStatus}): ${JSON.stringify(payload)}`
  );
  return payload.data;
}

async function waitForBulkJob(id, maxAttempts = 300) {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const job = await api("/sales/bulk/" + id);
    if (job.status === "COMPLETE") return job;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Bulk job ${id} timed out waiting for completion`);
}

async function main() {
  console.log("🚀 Starting Comprehensive Bulk Sale Entry & Auto-Invoice Test Suite...");

  // 1. Check Backend Health
  const healthRes = await fetchApi("/health");
  assert.equal(healthRes.status, 200, "Backend API is reachable and healthy");
  console.log("✅ Backend health check passed.");

  // 2. Setup Test Business and Owner Account
  const suffix = randomUUID().slice(0, 8);
  const bizCode = "SB2-" + suffix;
  const business = await db.business.create({
    data: {
      name: "SB2 Wholesale Produce Testing Corp " + suffix,
      code: bizCode,
      address: "APMC Market Yard, Phase 2",
      phone: "9876543210",
      email: "sb2-" + suffix + "@test.invalid",
    },
  });

  const password = "TestPassword2026!";
  const loginId = "owner-" + suffix;
  const passwordHash = await argon2.hash(password);

  const ownerRole = await db.role.findUnique({ where: { name: "OWNER" } });
  const user = await db.user.create({
    data: {
      businessId: business.id,
      loginId,
      name: "Test Owner " + suffix,
      passwordHash,
      userRoles: {
        create: { roleId: ownerRole.id },
      },
    },
  });

  // Login as Owner
  const loginRes = await fetchApi("/auth/login", {
    body: { loginId, password, portal: "business" },
  });
  assert.equal(loginRes.status, 200, "Owner login successful");
  const rawCookie = loginRes.headers.get("set-cookie");
  assert.ok(rawCookie, "Received session cookie on login");
  sessionCookie = rawCookie.split(";")[0];
  console.log("✅ Owner logged in, session cookie acquired.");

  // 3. Create Master Data: Supplier, Goods, and Stock
  const supplier = await db.contact.create({
    data: {
      businessId: business.id,
      name: "Farmer Agro Supplier",
      nameKey: "farmer agro supplier",
      serialNumber: 1,
      type: "SUPPLIER",
      address: "Farm 12, Nashik",
      mobile: "9100000001",
    },
  });

  const goodsList = await Promise.all([
    db.good.create({ data: { businessId: business.id, serialNumber: 1, name: "Apple Shimla", nameKey: "apple shimla" } }),
    db.good.create({ data: { businessId: business.id, serialNumber: 2, name: "Banana Robusta", nameKey: "banana robusta" } }),
    db.good.create({ data: { businessId: business.id, serialNumber: 3, name: "Kiwi Zespri", nameKey: "kiwi zespri" } }),
    db.good.create({ data: { businessId: business.id, serialNumber: 4, name: "Orange Nagpur", nameKey: "orange nagpur" } }),
    db.good.create({ data: { businessId: business.id, serialNumber: 5, name: "Mango Kesar", nameKey: "mango kesar" } }),
  ]);

  // Fill Stock via Purchase Invoice so lots and selling prices exist
  const purchasePayload = {
    requestId: randomUUID(),
    items: goodsList.map((g, idx) => ({
      rowNumber: idx + 1,
      goodId: g.id,
      contactId: supplier.id,
      itemName: g.name,
      customerName: supplier.name,
      quantity: 5000,
      weight: 0,
      rate: 20,
      per: "Q",
      sellingRate: 40,
      sellingPer: "Q",
      carateGiven: "N",
      carateReceived: "N",
      less: 0,
    })),
  };
  const purchaseResult = await api("/purchases", purchasePayload, 201);
  assert.ok(purchaseResult.id, "Stock purchase created");
  console.log("✅ Master data and initial stock lots (5,000 units per good) established.");

  // 4. Test Similar Names & Multiple Rows per Buyer (Section 2 & 3)
  console.log("\n--- TEST: Multiple buyers, similar names, and 10 rows for same customer ---");
  const rahulWholesale = await db.contact.create({
    data: {
      businessId: business.id,
      name: "Rahul Sharma Wholesale",
      nameKey: "rahul sharma wholesale",
      serialNumber: 2,
      type: "CUSTOMER",
      mobile: "9100000002",
    },
  });

  const rahulRetail = await db.contact.create({
    data: {
      businessId: business.id,
      name: "Rahul Sharma Retail",
      nameKey: "rahul sharma retail",
      serialNumber: 3,
      type: "CUSTOMER",
      mobile: "9100000003",
    },
  });

  const otherBuyers = [];
  for (let i = 4; i <= 11; i++) {
    otherBuyers.push(
      await db.contact.create({
        data: {
          businessId: business.id,
          name: `Buyer Customer ${i}`,
          nameKey: `buyer customer ${i}`,
          serialNumber: i,
          type: "CUSTOMER",
          mobile: `91000000${String(i).padStart(2, "0")}`,
        },
      })
    );
  }

  // 10 unique customers total:
  // - rahulWholesale (will appear in 10 rows)
  // - rahulRetail (will appear in 1 row)
  // - otherBuyers (8 buyers, 1 row each)
  // Total table rows: 10 + 1 + 8 = 19 rows.
  const tenCustomerRows = [
    // Rahul Wholesale rows (10 items)
    { customer: rahulWholesale, good: goodsList[0], qty: 10, note: "Box 1" },
    { customer: rahulWholesale, good: goodsList[1], qty: 15, note: "Box 2" },
    { customer: rahulWholesale, good: goodsList[2], qty: 5, note: "Box 3" },
    { customer: rahulWholesale, good: goodsList[3], qty: 12, note: "Box 4" },
    { customer: rahulWholesale, good: goodsList[4], qty: 8, note: "Box 5" },
    { customer: rahulWholesale, good: goodsList[0], qty: 7, note: "Box 6" },
    { customer: rahulWholesale, good: goodsList[1], qty: 9, note: "Box 7" },
    { customer: rahulWholesale, good: goodsList[2], qty: 11, note: "Box 8" },
    { customer: rahulWholesale, good: goodsList[3], qty: 14, note: "Box 9" },
    { customer: rahulWholesale, good: goodsList[4], qty: 6, note: "Box 10" },

    // Rahul Retail (Similar name, different permanent ID)
    { customer: rahulRetail, good: goodsList[0], qty: 20, note: "Retail delivery" },

    // 8 Other buyers
    ...otherBuyers.map((b, idx) => ({
      customer: b,
      good: goodsList[idx % goodsList.length],
      qty: 10 + idx,
      note: `Delivery to ${b.name}`,
    })),
  ];

  const bulkInput1 = {
    requestId: randomUUID(),
    status: "COMPLETED",
    items: tenCustomerRows.map((entry, idx) => ({
      rowNumber: idx + 1,
      contactId: entry.customer.id,
      customerName: entry.customer.name,
      goodId: entry.good.id,
      itemName: entry.good.name,
      note: entry.note,
      quantity: entry.qty,
      weight: 0,
      rate: 40,
      per: "Q",
      carateGiven: "N",
      carateReceived: "N",
      less: 0,
    })),
  };

  // Test Idempotency: Submit duplicate Save All requests concurrently
  console.log("Testing duplicate Save All idempotency...");
  const [res1, res2] = await Promise.all([
    api("/sales/bulk", bulkInput1, 202),
    api("/sales/bulk", bulkInput1, 202),
  ]);
  assert.equal(res1.id, res2.id, "Duplicate Save All returned identical bulk session ID");
  assert.equal(res1.rows, 19, "Recorded 19 total item rows");
  assert.equal(res1.customers, 10, "Grouped into 10 unique customers");
  console.log("✅ Idempotent submission confirmed.");

  // Wait for processing to complete
  const completedJob1 = await waitForBulkJob(bulkInput1.requestId);
  assert.equal(completedJob1.status, "COMPLETE");
  assert.equal(completedJob1.successful, 10, "10 separate invoices generated for 10 unique customers");
  assert.equal(completedJob1.failed, 0, "0 failures");
  console.log("✅ 10 separate invoices successfully generated.");

  // Verify Rahul Wholesale invoice has exactly 10 line items
  const rahulWholesaleResult = completedJob1.results.find((r) => r.contactId === rahulWholesale.id);
  assert.ok(rahulWholesaleResult?.id, "Rahul Wholesale invoice exists");
  const rahulInvoiceDetail = await api("/sales/" + rahulWholesaleResult.id);
  assert.equal(rahulInvoiceDetail.lines.length, 10, "Rahul Wholesale invoice contains all 10 grouped line items");
  assert.equal(rahulInvoiceDetail.contactId, rahulWholesale.id, "Invoice linked to permanent customer ID");

  // Verify Rahul Retail invoice has exactly 1 line item and a different invoice number
  const rahulRetailResult = completedJob1.results.find((r) => r.contactId === rahulRetail.id);
  assert.ok(rahulRetailResult?.id, "Rahul Retail invoice exists");
  assert.notEqual(
    rahulWholesaleResult.invoiceNumber,
    rahulRetailResult.invoiceNumber,
    "Similar customer names received completely separate unique invoice numbers"
  );
  const rahulRetailDetail = await api("/sales/" + rahulRetailResult.id);
  assert.equal(rahulRetailDetail.lines.length, 1, "Rahul Retail invoice contains exactly 1 line item");

  // Verify Invoice Number Format: BUSINESS-CODE-SALE-YEAR-SEQUENCE
  const currentYear = new Date().getUTCFullYear();
  const expectedFormatRegex = new RegExp(`^${bizCode}-SALE-${currentYear}-\\d+$`, "i");
  assert.match(
    rahulWholesaleResult.invoiceNumber,
    expectedFormatRegex,
    `Invoice number ${rahulWholesaleResult.invoiceNumber} matches required format BUSINESS-CODE-SALE-YEAR-SEQUENCE`
  );
  console.log(`✅ Invoice number format verified: ${rahulWholesaleResult.invoiceNumber}`);

  // 5. Test Billing Session Independence (Section 5)
  console.log("\n--- TEST: Independent bulk billing session generates new invoices ---");
  const afternoonInput = {
    requestId: randomUUID(),
    status: "COMPLETED",
    items: [
      {
        rowNumber: 1,
        contactId: rahulWholesale.id,
        customerName: rahulWholesale.name,
        goodId: goodsList[0].id,
        itemName: goodsList[0].name,
        quantity: 5,
        weight: 0,
        rate: 40,
        per: "Q",
        carateGiven: "N",
        carateReceived: "N",
        less: 0,
      },
    ],
  };
  await api("/sales/bulk", afternoonInput, 202);
  const afternoonJob = await waitForBulkJob(afternoonInput.requestId);
  assert.equal(afternoonJob.successful, 1);
  const afternoonInvoiceNum = afternoonJob.results[0].invoiceNumber;
  assert.notEqual(
    afternoonInvoiceNum,
    rahulWholesaleResult.invoiceNumber,
    "New session generated a fresh invoice number instead of reusing the morning invoice"
  );
  console.log(`✅ Subsequent session generated new invoice: ${afternoonInvoiceNum}`);

  // 6. Test Customer Identification Validation (Section 3)
  console.log("\n--- TEST: Customer validation & rejection of unlinked rows ---");
  const invalidRowInput = {
    requestId: randomUUID(),
    status: "COMPLETED",
    items: [
      {
        rowNumber: 1,
        contactId: randomUUID(), // Non-existent contact ID
        customerName: "Unknown Ghost Buyer",
        goodId: goodsList[0].id,
        itemName: goodsList[0].name,
        quantity: 5,
        weight: 0,
        rate: 40,
        per: "Q",
        carateGiven: "N",
        carateReceived: "N",
        less: 0,
      },
    ],
  };
  const invalidRes = await fetchApi("/sales/bulk", { body: invalidRowInput });
  assert.equal(invalidRes.status, 422, "Rows without a valid saved customer rejected with 422");
  const invalidJson = await invalidRes.json();
  assert.match(invalidJson.error || invalidJson.message, /Row 1/i, "Error message clearly identifies offending row");
  console.log("✅ Invalid customer row correctly rejected.");

  // 7. Test PDF & ZIP Document Generation (Section 8 & 9)
  console.log("\n--- TEST: Individual PDF and Bulk ZIP Download ---");
  // Individual PDF
  const pdfRes = await fetchApi(`/sales/${rahulWholesaleResult.id}/pdf`);
  assert.equal(pdfRes.status, 200, "Individual PDF endpoint returned 200");
  const pdfBuffer = Buffer.from(await pdfRes.arrayBuffer());
  assert.equal(pdfBuffer.subarray(0, 5).toString("ascii"), "%PDF-", "Generated document is a valid PDF");
  console.log("✅ Individual invoice PDF verified (%PDF- header).");

  // Bulk ZIP
  const zipRes = await fetchApi(`/sales/bulk/${completedJob1.id}/zip`);
  assert.equal(zipRes.status, 200, "Bulk ZIP endpoint returned 200");
  const zipBuffer = Buffer.from(await zipRes.arrayBuffer());
  // Verify standard ZIP header (0x04034b50)
  assert.equal(zipBuffer.readUInt32LE(0), 0x04034b50, "Generated download is a valid ZIP archive");
  // Verify that individual invoice files SB2-...-SALE-...pdf exist in ZIP
  for (const item of completedJob1.results) {
    const filenameInZip = Buffer.from(item.invoiceNumber + ".pdf");
    assert.ok(zipBuffer.includes(filenameInZip), `ZIP archive includes ${item.invoiceNumber}.pdf`);
  }
  console.log("✅ Bulk ZIP archive verified containing individual PDFs for all customers.");

  // Bulk Print
  const printRes = await fetchApi(`/sales/bulk/${completedJob1.id}/print`);
  assert.equal(printRes.status, 200, "Bulk Print endpoint returned 200");
  const printHtml = await printRes.text();
  assert.equal(
    (printHtml.match(/<main>/g) || []).length,
    10,
    "Bulk print contains 10 separate printable invoice pages"
  );
  console.log("✅ Bulk print verified containing 10 page breaks.");

  // 8. Test 1,000 Unique Buyers in One Common Table (Section 2 & 12)
  console.log("\n--- TEST: 1,000 Different Customers -> 1,000 Separate Invoices ---");
  console.log("Creating 1,000 customer records in database...");
  const thousandCustomers = Array.from({ length: 1000 }, (_, index) => {
    const num = index + 100;
    return {
      id: randomUUID(),
      businessId: business.id,
      name: `Mandi Buyer ${num}`,
      nameKey: `mandi buyer ${num}`,
      serialNumber: num,
      type: "CUSTOMER",
      mobile: `98${String(num).padStart(8, "0")}`,
    };
  });
  await db.contact.createMany({ data: thousandCustomers });
  console.log("1,000 customer records created.");

  const thousandItems = thousandCustomers.map((cust, idx) => ({
    rowNumber: idx + 1,
    contactId: cust.id,
    customerName: cust.name,
    goodId: goodsList[idx % goodsList.length].id,
    itemName: goodsList[idx % goodsList.length].name,
    note: `Lot alloc ${idx + 1}`,
    quantity: 1,
    weight: 0,
    rate: 40,
    per: "Q",
    carateGiven: "N",
    carateReceived: "N",
    less: 0,
  }));

  const thousandBulkInput = {
    requestId: randomUUID(),
    status: "COMPLETED",
    items: thousandItems,
  };

  console.log("Submitting bulk sale for 1,000 unique buyers...");
  const queue1000 = await api("/sales/bulk", thousandBulkInput, 202);
  assert.equal(queue1000.rows, 1000);
  assert.equal(queue1000.customers, 1000);

  console.log("Processing 1,000 invoices (monitoring progress)...");
  const completedJob1000 = await waitForBulkJob(thousandBulkInput.requestId, 600);
  assert.equal(completedJob1000.status, "COMPLETE");
  assert.equal(completedJob1000.successful, 1000, "All 1,000 unique customers received separate invoices");
  assert.equal(completedJob1000.failed, 0, "0 failed invoices");
  assert.equal(completedJob1000.results.length, 1000, "1,000 invoice results returned");

  // Verify all 1,000 invoice numbers are distinct
  const uniqueNumbers = new Set(completedJob1000.results.map((r) => r.invoiceNumber));
  assert.equal(uniqueNumbers.size, 1000, "Every one of the 1,000 invoices has a unique invoice number");
  console.log("✅ 1,000 unique buyers = 1,000 separate invoices successfully created!");

  // 9. Verify Stock & Accounting Integrity (Section 10)
  console.log("\n--- TEST: Accounting, Inventory & Ledger Integrity ---");
  // Total sales invoices in this business should now be: 10 (session 1) + 1 (session 2) + 1000 (session 3) = 1,011 invoices
  const totalSalesCount = await db.salesInvoice.count({ where: { businessId: business.id } });
  assert.equal(totalSalesCount, 1011, "Exact match of 1,011 separate sales invoices in DB");

  // Total FIFO inventory allocations
  // Session 1: 19 line items
  // Session 2: 1 line item
  // Session 3: 1,000 line items
  // Total = 1,020 allocations
  const totalAllocations = await db.inventoryAllocation.count({ where: { businessId: business.id } });
  assert.equal(totalAllocations, 1020, "Exact match of 1,020 FIFO stock allocations");

  // Check customer receivables for Rahul Wholesale:
  // Session 1: 10 items total quantity: 10+15+5+12+8+7+9+11+14+6 = 97 units @ 40 = 3,880
  // Session 2: 5 units @ 40 = 200
  // Total receivable = 4,080
  const rahulOutstanding = await api("/finance/outstanding?direction=IN&partyId=" + rahulWholesale.id);
  assert.equal(rahulOutstanding.total, "4080", "Rahul Wholesale receivables accurately calculated as 4,080");

  console.log("✅ Accounting, FIFO inventory, and party receivables verified.");

  // 10. Clean up test records
  console.log("\nCleaning up test business data...");
  await db.inventoryAllocation.deleteMany({ where: { businessId: business.id } });
  await db.inventoryLot.deleteMany({ where: { businessId: business.id } });
  await db.salesInvoiceLine.deleteMany({ where: { businessId: business.id } });
  await db.salesInvoice.deleteMany({ where: { businessId: business.id } });
  await db.purchaseInvoiceLine.deleteMany({ where: { businessId: business.id } });
  await db.purchaseInvoice.deleteMany({ where: { businessId: business.id } });
  await db.bulkSaleJob.deleteMany({ where: { businessId: business.id } });
  await db.session.deleteMany({ where: { businessId: business.id } });
  await db.userRole.deleteMany({ where: { user: { businessId: business.id } } });
  await db.user.deleteMany({ where: { businessId: business.id } });
  await db.good.deleteMany({ where: { businessId: business.id } });
  await db.contact.deleteMany({ where: { businessId: business.id } });
  await db.business.deleteMany({ where: { id: business.id } });
  console.log("✅ Cleanup complete.");

  console.log("\n🎉 ALL TESTS PASSED SUCCESSFULLY! 🎉");
}

main()
  .catch((err) => {
    console.error("❌ Test failed with error:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
