/**
 * Goods Keeping - Unlimited Login Attempts & No Account Lockout Test Suite
 */

const BASE_API = "http://localhost:5001/api";

let testPassed = 0;
let testFailed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    testPassed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    testFailed++;
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function request(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return {
    status: res.status,
    headers: res.headers,
    text,
    json,
  };
}

function extractCookie(headers, cookieName) {
  const getSetCookie = headers.getSetCookie ? headers.getSetCookie() : [];
  if (getSetCookie.length > 0) {
    for (const h of getSetCookie) {
      if (h.includes(`${cookieName}=`)) {
        return h.split(";")[0];
      }
    }
  }
  const raw = headers.get("set-cookie") || "";
  const parts = raw.split(/,(?=[^;]+=[^;]+)/);
  for (const part of parts) {
    if (part.includes(`${cookieName}=`)) {
      return part.split(";")[0].trim();
    }
  }
  return null;
}

async function runTests() {
  console.log("=== STARTING GOODS KEEPING NO-LOCKOUT & UNLIMITED ATTEMPTS TEST SUITE ===");

  // ----------------------------------------------------
  // TEST 1: Admin Portal - 15 consecutive incorrect login attempts
  // ----------------------------------------------------
  console.log("\n1. Testing 15 Consecutive Incorrect Attempts on Admin Portal (admin@goodskeeping.com)...");
  for (let i = 1; i <= 15; i++) {
    const res = await request(`${BASE_API}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-portal": "admin" },
      body: JSON.stringify({
        loginId: "admin@goodskeeping.com",
        password: `WrongPassword_${i}_!`,
        portal: "admin",
      }),
    });

    assert(res.status === 401, `Attempt #${i}: Returns HTTP 401 (got ${res.status})`);
    assert(
      res.json?.error === "Invalid email or password.",
      `Attempt #${i}: Returns clear error message 'Invalid email or password.'`
    );
    assert(res.status !== 429, `Attempt #${i}: Is NOT rate limited / locked out (HTTP 429 is avoided)`);
  }

  // Immediately attempt correct admin login
  console.log("\n2. Testing Immediate Correct Admin Login After 15 Failed Attempts...");
  const adminSuccessRes = await request(`${BASE_API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-portal": "admin" },
    body: JSON.stringify({
      loginId: "admin@goodskeeping.com",
      password: "Admin@GoodsKeeping2026!",
      portal: "admin",
    }),
  });

  assert(adminSuccessRes.status === 200, "Admin login succeeds with HTTP 200 immediately after 15 failed attempts");
  assert(adminSuccessRes.json?.data?.user?.role === "PLATFORM_ADMIN", "Admin role confirmed");
  const adminCookie = extractCookie(adminSuccessRes.headers, "gk_admin_session");
  assert(!!adminCookie, "Admin receives gk_admin_session cookie");

  const adminMe = await request(`${BASE_API}/auth/me`, {
    headers: { Cookie: adminCookie, "x-portal": "admin" },
  });
  assert(adminMe.status === 200, "Admin authenticated session functions normally");

  // ----------------------------------------------------
  // TEST 2: Business Portal - 15 consecutive incorrect login attempts
  // ----------------------------------------------------
  console.log("\n3. Testing 15 Consecutive Incorrect Attempts on Business Portal (owner@gkdemo.com)...");
  for (let i = 1; i <= 15; i++) {
    const res = await request(`${BASE_API}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-portal": "business" },
      body: JSON.stringify({
        loginId: "owner@gkdemo.com",
        password: `WrongPassword_${i}_!`,
        portal: "business",
      }),
    });

    assert(res.status === 401, `Owner Attempt #${i}: Returns HTTP 401 (got ${res.status})`);
    assert(
      res.json?.error === "Invalid email or password.",
      `Owner Attempt #${i}: Returns 'Invalid email or password.'`
    );
    assert(res.status !== 429, `Owner Attempt #${i}: Is NOT locked out (no HTTP 429)`);
  }

  // Immediately attempt correct owner login
  console.log("\n4. Testing Immediate Correct Owner Login After 15 Failed Attempts...");
  const ownerSuccessRes = await request(`${BASE_API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-portal": "business" },
    body: JSON.stringify({
      loginId: "owner@gkdemo.com",
      password: "Owner@GKDemo2026!",
      portal: "business",
    }),
  });

  assert(ownerSuccessRes.status === 200, "Owner login succeeds with HTTP 200 immediately after 15 failed attempts");
  assert(ownerSuccessRes.json?.data?.user?.role === "OWNER", "Owner role confirmed");
  const ownerCookie = extractCookie(ownerSuccessRes.headers, "gk_business_session");
  assert(!!ownerCookie, "Owner receives gk_business_session cookie");

  const ownerMe = await request(`${BASE_API}/auth/me`, {
    headers: { Cookie: ownerCookie, "x-portal": "business" },
  });
  assert(ownerMe.status === 200, "Owner authenticated session functions normally");

  // ----------------------------------------------------
  // TEST 3: Previously Locked Account (e.g. pawarparth233@gmail.com)
  // ----------------------------------------------------
  console.log("\n5. Testing Previously Locked / Non-existent User (pawarparth233@gmail.com)...");
  for (let i = 1; i <= 10; i++) {
    const res = await request(`${BASE_API}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-portal": "business" },
      body: JSON.stringify({
        loginId: "pawarparth233@gmail.com",
        password: "SomePassword123!",
        portal: "business",
      }),
    });

    assert(res.status === 401, `User Attempt #${i}: Returns HTTP 401 (got ${res.status})`);
    assert(
      res.json?.error === "Invalid email or password.",
      `User Attempt #${i}: Returns 'Invalid email or password.'`
    );
    assert(res.status !== 429, `User Attempt #${i}: No lockout / no rate limit (HTTP 429 is avoided)`);
  }

  // ----------------------------------------------------
  // TEST 4: Security Invariants Preserved
  // ----------------------------------------------------
  console.log("\n6. Verifying Security Invariants Remain Enforced...");

  // 4a. Cross-portal access prevention: Admin cannot login via business portal
  const crossPortalRes = await request(`${BASE_API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-portal": "business" },
    body: JSON.stringify({
      loginId: "admin@goodskeeping.com",
      password: "Admin@GoodsKeeping2026!",
      portal: "business",
    }),
  });
  assert(crossPortalRes.status === 403, "Platform Admin blocked from signing into business portal (HTTP 403)");

  // 4b. Cross-portal access prevention: Owner cannot login via admin portal
  const crossOwnerRes = await request(`${BASE_API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-portal": "admin" },
    body: JSON.stringify({
      loginId: "owner@gkdemo.com",
      password: "Owner@GKDemo2026!",
      portal: "admin",
    }),
  });
  assert(crossOwnerRes.status === 403, "Business Owner blocked from signing into admin portal (HTTP 403)");

  // 4c. Password security: Empty/wrong password rejected
  const emptyPassRes = await request(`${BASE_API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-portal": "admin" },
    body: JSON.stringify({
      loginId: "admin@goodskeeping.com",
      password: "wrong_password_123",
      portal: "admin",
    }),
  });
  assert(emptyPassRes.status === 401, "Password verification strictly enforced by Argon2id (HTTP 401)");

  console.log(`\n==================================================`);
  console.log(`TEST SUMMARY: ${testPassed} PASSED, ${testFailed} FAILED`);
  console.log(`==================================================\n`);

  if (testFailed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test execution aborted with error:", err);
  process.exit(1);
});
