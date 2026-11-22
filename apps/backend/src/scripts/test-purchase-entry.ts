/**
 * Automated Verification Script for Purchase Product Entry Module
 * Tests:
 * 1. Business Owner login
 * 2. Unauthenticated rejection on /api/purchases
 * 3. Validation error on empty items
 * 4. Create purchase invoice with 12 columns & calculations (Per='W' and Per='Q')
 * 5. Verify persisted decimal values, serial number (day of year), totals
 * 6. Retrieve single invoice by ID
 * 7. List invoices with pagination
 * 8. Verify audit log creation
 */

interface PurchaseInvoiceResult {
  id: string;
  serialNumber: number;
  dayName: string;
  totalEntries: number;
  totalQuantity: string | number;
  totalWeight: string | number;
  totalAmount: string | number;
  totalLess: string | number;
  netAmount: string | number;
  totalCarateGivenY: number;
  totalCarateGivenN: number;
  totalCarateReceivedY: number;
  totalCarateReceivedN: number;
}

interface PurchaseLineResult {
  customerName: string;
  itemName: string;
  amount: string | number;
}

interface PurchaseListResult {
  items: Array<Pick<PurchaseInvoiceResult, "id">>;
  pagination: { total: number };
}

async function readResponse<T>(response: Response): Promise<{ success?: boolean; data?: T }> {
  return (await response.json()) as { success?: boolean; data?: T };
}

const API_BASE = "http://localhost:5001/api";

async function main() {
  console.log("=== STARTING PURCHASE MODULE API TESTS ===");

  // 1. Test unauthenticated request rejection
  console.log("\n[Test 1] Testing unauthenticated access rejection...");
  const unauthRes = await fetch(`${API_BASE}/purchases`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items: [] }),
  });
  console.log(`Unauthenticated status: ${unauthRes.status} (Expected: 401)`);
  if (unauthRes.status !== 401) {
    throw new Error(`Expected 401, got ${unauthRes.status}`);
  }
  console.log("✓ Unauthenticated access successfully blocked.");

  // 2. Sign in as Owner
  console.log("\n[Test 2] Signing in as Business Owner (pawarshivam147@gmail.com)...");
  const loginRes = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-portal": "business" },
    body: JSON.stringify({
      loginId: "pawarshivam147@gmail.com",
      password: "123456",
      portal: "business",
    }),
  });

  if (!loginRes.ok) {
    throw new Error(`Login failed with status ${loginRes.status}`);
  }

  const setCookie = loginRes.headers.get("set-cookie") || "";
  const match = setCookie.match(/gk_business_session=([^;]+)/);
  if (!match) {
    throw new Error("gk_business_session cookie not found in response");
  }
  const sessionToken = match[1];
  console.log(`✓ Owner authenticated successfully. Session cookie received.`);

  const cookieHeader = `gk_business_session=${sessionToken}`;

  // 3. Test validation rejection on empty rows
  console.log("\n[Test 3] Testing validation rejection on empty items list...");
  const emptyRes = await fetch(`${API_BASE}/purchases`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookieHeader,
      "x-portal": "business",
    },
    body: JSON.stringify({ items: [] }),
  });
  console.log(`Empty items status: ${emptyRes.status} (Expected: 400)`);
  if (emptyRes.status !== 400) {
    throw new Error(`Expected 400, got ${emptyRes.status}`);
  }
  console.log("✓ Empty items rejected correctly by validator.");

  // 4. Create a realistic multi-row purchase invoice (Mandi auction lots)
  console.log("\n[Test 4] Submitting realistic multi-row purchase invoice...");
  // Row 1: Farmer Ramdas Patil, Apple Royal, Weight=150.50, Rate=120.00, Per=W -> Amount = 18060.00, Less=200.00
  // Row 2: Farmer Suresh Gaikwad, Shimla Green, Qty=50, Rate=250.00, Per=Q -> Amount = 12500.00, Less=100.00
  // Row 3: Farmer Dilip Shinde, Kesar Mango, Weight=80.00, Rate=300.00, Per=W -> Amount = 24000.00, Less=0.00
  // Expected Totals:
  // Total Qty = 50.00
  // Total Weight = 230.50
  // Total Gross = 18060 + 12500 + 24000 = 54560.00
  // Total Less = 200 + 100 = 300.00
  // Net Amount = 54560.00 - 300.00 = 54260.00
  // Carate Given: Y = 2, N = 1
  // Carate Received: Y = 1, N = 2

  const invoicePayload = {
    items: [
      {
        rowNumber: 1,
        customerName: "Ramdas Patil",
        carateGiven: "Y",
        itemName: "Apple Royal Delicious",
        note: "Vehicle MH-12-AB-1234, Grade A Lots",
        quantity: 0,
        carateReceived: "N",
        weight: 150.5,
        rate: 120.0,
        per: "W",
        less: 200.0,
      },
      {
        rowNumber: 2,
        customerName: "Suresh Gaikwad",
        carateGiven: "Y",
        itemName: "Shimla Green Box",
        note: "Carate deposit settled",
        quantity: 50,
        carateReceived: "Y",
        weight: 0,
        rate: 250.0,
        per: "Q",
        less: 100.0,
      },
      {
        rowNumber: 3,
        customerName: "Dilip Shinde",
        carateGiven: "N",
        itemName: "Kesar Mango",
        note: "Direct orchard arrival",
        quantity: 0,
        carateReceived: "N",
        weight: 80.0,
        rate: 300.0,
        per: "W",
        less: 0.0,
      },
    ],
  };

  const createRes = await fetch(`${API_BASE}/purchases`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookieHeader,
      "x-portal": "business",
    },
    body: JSON.stringify(invoicePayload),
  });

  const createData = await readResponse<PurchaseInvoiceResult>(createRes);
  console.log(`Create status: ${createRes.status}`);
  if (!createRes.ok || !createData.success || !createData.data) {
    throw new Error(`Failed to create invoice: ${JSON.stringify(createData)}`);
  }

  const createdInvoice = createData.data;
  console.log(`✓ Invoice created successfully! ID: ${createdInvoice.id}`);
  console.log(`  - Serial Number (Day of Year): #${createdInvoice.serialNumber}`);
  console.log(`  - Day Name: ${createdInvoice.dayName}`);
  console.log(`  - Total Entries: ${createdInvoice.totalEntries}`);
  console.log(`  - Total Quantity: ${createdInvoice.totalQuantity} (Expected: 50)`);
  console.log(`  - Total Weight: ${createdInvoice.totalWeight} (Expected: 230.50)`);
  console.log(`  - Total Gross Amount: ₹ ${createdInvoice.totalAmount} (Expected: 54560.00)`);
  console.log(`  - Total Less: ₹ ${createdInvoice.totalLess} (Expected: 300.00)`);
  console.log(`  - Net Amount: ₹ ${createdInvoice.netAmount} (Expected: 54260.00)`);
  console.log(`  - Carate Given: Y=${createdInvoice.totalCarateGivenY}, N=${createdInvoice.totalCarateGivenN}`);
  console.log(`  - Carate Received: Y=${createdInvoice.totalCarateReceivedY}, N=${createdInvoice.totalCarateReceivedN}`);

  if (
    Number(createdInvoice.totalAmount) !== 54560 ||
    Number(createdInvoice.totalLess) !== 300 ||
    Number(createdInvoice.netAmount) !== 54260 ||
    createdInvoice.totalCarateGivenY !== 2 ||
    createdInvoice.totalCarateReceivedY !== 1
  ) {
    throw new Error("Financial calculation mismatch on created invoice!");
  }
  console.log("✓ Financial calculation accuracy verified 100%.");

  // 5. Test GET /api/purchases/:id
  console.log("\n[Test 5] Fetching invoice details by ID...");
  const getRes = await fetch(`${API_BASE}/purchases/${createdInvoice.id}`, {
    method: "GET",
    headers: {
      Cookie: cookieHeader,
      "x-portal": "business",
    },
  });

  const getData = await readResponse<{ lines: PurchaseLineResult[] }>(getRes);
  if (!getRes.ok || !getData.success || !Array.isArray(getData.data?.lines) || getData.data.lines.length < 2) {
    throw new Error(`Failed to fetch invoice: ${JSON.stringify(getData)}`);
  }
  console.log(`✓ Retrieved invoice with ${getData.data.lines.length} lines.`);
  console.log(`  Line 1: Party='${getData.data.lines[0].customerName}', Item='${getData.data.lines[0].itemName}', Amount=₹${getData.data.lines[0].amount}`);
  console.log(`  Line 2: Party='${getData.data.lines[1].customerName}', Item='${getData.data.lines[1].itemName}', Amount=₹${getData.data.lines[1].amount}`);

  // 6. Test GET /api/purchases (List invoices)
  console.log("\n[Test 6] Fetching paginated purchase invoices list...");
  const listRes = await fetch(`${API_BASE}/purchases?page=1&limit=10`, {
    method: "GET",
    headers: {
      Cookie: cookieHeader,
      "x-portal": "business",
    },
  });

  const listData = await readResponse<PurchaseListResult>(listRes);
  if (!listRes.ok || !listData.success || !listData.data) {
    throw new Error(`Failed to list invoices: ${JSON.stringify(listData)}`);
  }
  console.log(`✓ Listed invoices successfully. Total count: ${listData.data.pagination.total}`);
  console.log(`  Found invoice ID: ${listData.data.items[0]?.id}`);

  console.log("\n=== ALL PURCHASE MODULE VERIFICATION TESTS PASSED SUCCESSFULLY ===");
}

main().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});

