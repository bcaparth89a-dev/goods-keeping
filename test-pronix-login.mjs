// test-pronix-login.mjs
// Comprehensive E2E test for Goods Keeping Account Status and Owner Login

const BACKEND_URL = "http://localhost:5001/api";
const BUSINESS_FRONTEND_URL = "http://localhost:3001";
const ADMIN_FRONTEND_URL = "http://localhost:3002";

async function executeMySQL(query) {
  const { execSync } = await import("child_process");
  const cmd = `docker exec goods-keeping-mysql mysql -u goods_keeping_app -pgoods_keeping_docker_secure_password_2026 goods_keeping_db -e "${query}"`;
  return execSync(cmd, { encoding: "utf8" });
}

async function runTests() {
  console.log("=================================================");
  console.log("   GOODS KEEPING ACCOUNT STATUS VERIFICATION   ");
  console.log("=================================================\n");

  let allPassed = true;

  function assert(condition, message) {
    if (condition) {
      console.log(`  [PASS] ${message}`);
    } else {
      console.error(`  [FAIL] ${message}`);
      allPassed = false;
    }
  }

  // TEST 1: Database Status of pronix and shivam pawar
  console.log("1. Verifying Database Status of pronix & shivam pawar:");
  const businessRaw = await executeMySQL(
    "SELECT id, name, code, is_active, status FROM businesses WHERE name = 'pronix';"
  );
  console.log(businessRaw.trim());
  assert(businessRaw.includes("PRONIX_DIGITAL"), "pronix business exists with code PRONIX_DIGITAL");
  assert(businessRaw.includes("ACTIVE"), "pronix business status is ACTIVE");
  assert(businessRaw.includes("\t1\t"), "pronix business is_active is 1");

  const ownerRaw = await executeMySQL(
    "SELECT id, login_id, email, name, is_active, business_id FROM users WHERE email = 'pawarshivam147@gmail.com';"
  );
  console.log(ownerRaw.trim());
  assert(ownerRaw.includes("pawarshivam147@gmail.com"), "shivam pawar user exists");
  assert(ownerRaw.includes("\t1\t"), "shivam pawar is_active is 1");

  // TEST 2: Active Owner Login (shivam pawar / 123456)
  console.log("\n2. Testing Owner Login (pawarshivam147@gmail.com / 123456):");
  const loginRes = await fetch(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      loginId: "pawarshivam147@gmail.com",
      password: "123456",
      portal: "business",
    }),
  });

  const loginJson = await loginRes.json();
  const setCookieHeader = loginRes.headers.get("set-cookie") || "";
  console.log("Login response status:", loginRes.status);
  console.log("Login response data:", JSON.stringify(loginJson, null, 2));

  assert(loginRes.status === 200, "Owner login HTTP status is 200 OK");
  assert(loginJson.success === true, "Owner login success is true");
  assert(loginJson.data.user.role === "OWNER", "User role is OWNER");
  assert(loginJson.data.user.isActive === true, "User isActive is explicitly true");
  assert(loginJson.data.business.isActive === true, "Business isActive is explicitly true");
  assert(loginJson.data.business.status === "ACTIVE", "Business status is ACTIVE");
  assert(loginJson.data.redirectUrl === "/owner/dashboard", "redirectUrl is /owner/dashboard");
  assert(setCookieHeader.includes("gk_business_session="), "Set-Cookie header sets gk_business_session");

  // Extract session token
  const sessionToken = loginJson.data.token;
  const cookieMatch = setCookieHeader.match(/gk_business_session=([^;]+)/);
  const cookieValue = cookieMatch ? cookieMatch[1] : sessionToken;

  // TEST 3: Session Resolution via /auth/me with Cookie
  console.log("\n3. Testing Session Resolution via GET /auth/me:");
  const meRes = await fetch(`${BACKEND_URL}/auth/me`, {
    headers: {
      Cookie: `gk_business_session=${cookieValue}`,
    },
  });

  const meJson = await meRes.json();
  console.log("Auth me response status:", meRes.status);
  console.log("Auth me response data:", JSON.stringify(meJson, null, 2));

  assert(meRes.status === 200, "GET /auth/me HTTP status is 200 OK");
  assert(meJson.data.user.id === loginJson.data.user.id, "Session user ID matches");
  assert(meJson.data.user.isActive === true, "/auth/me returns user.isActive = true");
  assert(meJson.data.business.isActive === true, "/auth/me returns business.isActive = true");
  assert(meJson.data.business.status === "ACTIVE", "/auth/me returns business.status = ACTIVE");
  assert(meJson.data.user.role === "OWNER", "/auth/me returns role = OWNER");

  // TEST 4: Frontend Layout Authorization Evaluation
  console.log("\n4. Simulating Frontend Layout Authorization logic:");
  const { user, business } = meJson.data;
  const isUserDeactivated = user.isActive === false;
  const isBusinessDeactivated =
    !business ||
    business.isActive === false ||
    business.status === "SUSPENDED" ||
    business.status === "INACTIVE";

  const wouldRedirectToDisabled = isUserDeactivated || isBusinessDeactivated;
  const isAuthorized = !wouldRedirectToDisabled && user.role === "OWNER";

  assert(!wouldRedirectToDisabled, "Owner is NOT flagged as deactivated or suspended");
  assert(isAuthorized, "Owner is authorized for /owner/dashboard without /account-disabled redirect");

  // TEST 5: Business Portal Web Pages Accessibility
  console.log("\n5. Testing Business Portal Frontend URLs:");
  const loginPageRes = await fetch(`${BUSINESS_FRONTEND_URL}/login`);
  assert(loginPageRes.status === 200, "GET http://localhost:3001/login returns 200 OK");

  const dashboardPageRes = await fetch(`${BUSINESS_FRONTEND_URL}/owner/dashboard`, {
    headers: {
      Cookie: `gk_business_session=${cookieValue}`,
    },
  });
  assert(dashboardPageRes.status === 200, "GET http://localhost:3001/owner/dashboard returns 200 OK");

  // TEST 6: Inactive User Security Validation
  console.log("\n6. Testing Inactive User Security Validation (must be rejected):");
  // Temporarily deactivate partner user umeshpawar4924@gmail.com
  await executeMySQL("UPDATE users SET is_active = 0 WHERE email = 'umeshpawar4924@gmail.com';");

  const inactiveUserLogin = await fetch(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      loginId: "umeshpawar4924@gmail.com",
      password: "123456",
      portal: "business",
    }),
  });
  const inactiveUserJson = await inactiveUserLogin.json();
  console.log("Inactive user login status:", inactiveUserLogin.status, inactiveUserJson.code);
  assert(inactiveUserLogin.status === 403, "Inactive user login is rejected with HTTP 403");
  assert(inactiveUserJson.code === "ACCOUNT_DISABLED", "Error code is ACCOUNT_DISABLED");

  // Restore partner user
  await executeMySQL("UPDATE users SET is_active = 1 WHERE email = 'umeshpawar4924@gmail.com';");

  // TEST 7: Suspended Business Security Validation
  console.log("\n7. Testing Suspended Business Security Validation (must be rejected):");
  // Temporarily suspend pronix business
  await executeMySQL("UPDATE businesses SET status = 'SUSPENDED' WHERE name = 'pronix';");

  const suspendedBizLogin = await fetch(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      loginId: "pawarshivam147@gmail.com",
      password: "123456",
      portal: "business",
    }),
  });
  const suspendedBizJson = await suspendedBizLogin.json();
  console.log("Suspended business login status:", suspendedBizLogin.status, suspendedBizJson.code);
  assert(suspendedBizLogin.status === 403, "Suspended business login is rejected with HTTP 403");
  assert(suspendedBizJson.code === "BUSINESS_DISABLED", "Error code is BUSINESS_DISABLED");

  // Check existing session resolution for suspended business
  const suspendedSessionRes = await fetch(`${BACKEND_URL}/auth/me`, {
    headers: { Cookie: `gk_business_session=${cookieValue}` },
  });
  console.log("Suspended business session resolution status:", suspendedSessionRes.status);
  assert(suspendedSessionRes.status === 401, "Existing session is rejected with HTTP 401 when business is suspended");

  // Restore pronix business
  await executeMySQL("UPDATE businesses SET status = 'ACTIVE' WHERE name = 'pronix';");

  // TEST 8: Inactive Business Security Validation
  console.log("\n8. Testing Inactive Business Security Validation (must be rejected):");
  // Temporarily mark pronix as is_active = 0
  await executeMySQL("UPDATE businesses SET is_active = 0 WHERE name = 'pronix';");

  const inactiveBizLogin = await fetch(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      loginId: "pawarshivam147@gmail.com",
      password: "123456",
      portal: "business",
    }),
  });
  const inactiveBizJson = await inactiveBizLogin.json();
  console.log("Inactive business login status:", inactiveBizLogin.status, inactiveBizJson.code);
  assert(inactiveBizLogin.status === 403, "Inactive business login is rejected with HTTP 403");
  assert(inactiveBizJson.code === "BUSINESS_DISABLED", "Error code is BUSINESS_DISABLED");

  // Restore pronix business
  await executeMySQL("UPDATE businesses SET is_active = 1 WHERE name = 'pronix';");

  // TEST 9: Platform Admin Login Verification
  console.log("\n9. Testing Platform Admin Login:");
  const adminLoginRes = await fetch(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      loginId: "admin",
      password: "AdminPassword2026!",
      portal: "admin",
    }),
  });
  console.log("Admin login status:", adminLoginRes.status);
  const adminJson = await adminLoginRes.json();
  assert(adminLoginRes.status === 200, "Platform Admin login HTTP status is 200 OK");
  assert(adminJson.data.user.role === "PLATFORM_ADMIN", "Admin role is PLATFORM_ADMIN");
  assert(adminJson.data.user.isActive === true, "Admin isActive is true");
  assert(adminJson.data.redirectUrl === "/admin/dashboard", "Admin redirectUrl is /admin/dashboard");

  console.log("\n=================================================");
  if (allPassed) {
    console.log("   ALL VERIFICATION CHECKS PASSED SUCCESSFULLY!   ");
  } else {
    console.log("   SOME VERIFICATION CHECKS FAILED!               ");
  }
  console.log("=================================================");

  process.exit(allPassed ? 0 : 1);
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
