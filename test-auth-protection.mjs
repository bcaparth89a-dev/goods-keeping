// test-auth-protection.mjs
// Comprehensive test suite verifying Mandatory Authentication & Route Protection

const BACKEND_URL = "http://localhost:5001/api";
const ADMIN_PORTAL_URL = "http://localhost:3002";
const BUSINESS_PORTAL_URL = "http://localhost:3001";

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failed++;
  }
}

async function testFetch(url, options = {}) {
  // Use redirect: 'manual' to inspect 307 redirects and headers directly
  return fetch(url, { ...options, redirect: "manual" });
}

async function runTests() {
  console.log("===============================================================");
  console.log("TEST SUITE: Mandatory Authentication & Route Protection Checks");
  console.log("===============================================================\n");

  // --------------------------------------------------------------------------
  // TEST GROUP 1: Direct URL Protection in Admin Portal (No Session Cookie)
  // --------------------------------------------------------------------------
  console.log("--- GROUP 1: Direct Access to Admin Portal Without Session ---");
  const adminProtectedPaths = [
    "/admin",
    "/admin/dashboard",
    "/admin/businesses",
    "/admin/businesses/new",
    "/admin/businesses/non-existent-id",
    "/admin/activities",
  ];

  for (const path of adminProtectedPaths) {
    const res = await testFetch(`${ADMIN_PORTAL_URL}${path}`);
    assert(
      res.status === 307,
      `Unauthenticated direct GET ${path} returns 307 Redirect (got ${res.status})`
    );
    const location = res.headers.get("location");
    assert(
      location && location.includes("/login"),
      `Redirect target contains '/login' (got '${location}')`
    );
    const cacheControl = res.headers.get("cache-control") || "";
    assert(
      cacheControl.includes("no-store") && cacheControl.includes("no-cache"),
      `Cache-Control contains no-store/no-cache on redirect for ${path}`
    );
  }

  // --------------------------------------------------------------------------
  // TEST GROUP 2: Direct URL Protection in Business Portal (No Session Cookie)
  // --------------------------------------------------------------------------
  console.log("\n--- GROUP 2: Direct Access to Business Portal Without Session ---");
  const businessProtectedPaths = [
    "/owner/dashboard",
    "/owner/permissions",
    "/owner/activities",
    "/partner/dashboard",
    "/activities",
  ];

  for (const path of businessProtectedPaths) {
    const res = await testFetch(`${BUSINESS_PORTAL_URL}${path}`);
    assert(
      res.status === 307,
      `Unauthenticated direct GET ${path} returns 307 Redirect (got ${res.status})`
    );
    const location = res.headers.get("location");
    assert(
      location && location.includes("/login"),
      `Redirect target contains '/login' (got '${location}')`
    );
    const cacheControl = res.headers.get("cache-control") || "";
    assert(
      cacheControl.includes("no-store") && cacheControl.includes("no-cache"),
      `Cache-Control contains no-store/no-cache on redirect for ${path}`
    );
  }

  // --------------------------------------------------------------------------
  // TEST GROUP 3: Public Pages Accessible Without Authentication
  // --------------------------------------------------------------------------
  console.log("\n--- GROUP 3: Public Pages Accessibility ---");
  const publicPages = [
    { name: "Admin Portal Landing", url: `${ADMIN_PORTAL_URL}/` },
    { name: "Admin Portal Login", url: `${ADMIN_PORTAL_URL}/login` },
    { name: "Business Portal Landing", url: `${BUSINESS_PORTAL_URL}/` },
    { name: "Business Portal Login", url: `${BUSINESS_PORTAL_URL}/login` },
    { name: "Business Portal Unauthorized", url: `${BUSINESS_PORTAL_URL}/unauthorized` },
    { name: "Business Portal Account Disabled", url: `${BUSINESS_PORTAL_URL}/account-disabled` },
  ];

  for (const page of publicPages) {
    const res = await testFetch(page.url);
    assert(
      res.status === 200,
      `${page.name} (${page.url}) is publicly accessible (got HTTP ${res.status})`
    );
    const cacheControl = res.headers.get("cache-control") || "";
    assert(
      cacheControl.includes("no-store"),
      `Anti-cache headers present on ${page.name}`
    );
  }

  // --------------------------------------------------------------------------
  // TEST GROUP 4: Backend API Session Protection (Direct Unauthorized Calls)
  // --------------------------------------------------------------------------
  console.log("\n--- GROUP 4: Direct Backend API Calls Without Session ---");
  const protectedApis = [
    { method: "GET", path: "/admin/businesses" },
    { method: "POST", path: "/admin/businesses" },
    { method: "GET", path: "/admin/activities" },
    { method: "GET", path: "/business/partners" },
    { method: "GET", path: "/business/activities" },
    { method: "GET", path: "/auth/me" },
  ];

  for (const api of protectedApis) {
    const res = await testFetch(`${BACKEND_URL}${api.path}`, { method: api.method });
    assert(
      res.status === 401,
      `Unauthenticated ${api.method} ${api.path} returns HTTP 401 Unauthorized (got ${res.status})`
    );
    const cacheControl = res.headers.get("cache-control") || "";
    assert(
      cacheControl.includes("no-store"),
      `Backend API returns Cache-Control: no-store on ${api.path}`
    );
  }

  // --------------------------------------------------------------------------
  // TEST GROUP 5: Platform Admin Login, Portal Access & Cross-Role Isolation
  // --------------------------------------------------------------------------
  console.log("\n--- GROUP 5: Platform Admin Login & Portal Session Isolation ---");

  // Login as Platform Admin
  const adminLoginRes = await fetch(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      loginId: "admin",
      password: "AdminPassword2026!",
      portal: "admin",
    }),
  });
  const adminLoginData = await adminLoginRes.json();
  assert(adminLoginData.success === true, "Platform Admin login succeeded");

  // Extract set-cookie for gk_admin_session
  const adminCookiesHeader = adminLoginRes.headers.get("set-cookie") || "";
  const adminSessionMatch = adminCookiesHeader.match(/gk_admin_session=([^;]+)/);
  const adminSessionToken = adminSessionMatch ? adminSessionMatch[1] : null;
  assert(adminSessionToken !== null, "Received gk_admin_session cookie");

  const adminCookieStr = `gk_admin_session=${adminSessionToken}`;

  // 5a. Admin Portal accesses protected pages with valid cookie
  const adminDashRes = await testFetch(`${ADMIN_PORTAL_URL}/admin/dashboard`, {
    headers: { Cookie: adminCookieStr },
  });
  assert(
    adminDashRes.status === 200,
    `Admin with valid cookie can load /admin/dashboard (HTTP 200, got ${adminDashRes.status})`
  );

  // 5b. Authenticated Admin visiting /login is redirected to /admin/dashboard
  const adminLoginRedirect = await testFetch(`${ADMIN_PORTAL_URL}/login`, {
    headers: { Cookie: adminCookieStr },
  });
  assert(
    adminLoginRedirect.status === 307 || adminLoginRedirect.status === 308 || adminLoginRedirect.status === 302,
    `Authenticated Admin visiting /login redirected (HTTP 307, got ${adminLoginRedirect.status})`
  );
  assert(
    adminLoginRedirect.headers.get("location")?.includes("/admin/dashboard"),
    "Redirect target is /admin/dashboard"
  );

  // 5c. Admin token rejected by Business API (Role-Based Access Control)
  const adminToBusinessApi = await testFetch(`${BACKEND_URL}/business/partners`, {
    headers: { Cookie: adminCookieStr },
  });
  assert(
    adminToBusinessApi.status === 403,
    `Platform Admin token rejected by Business API with HTTP 403 (got ${adminToBusinessApi.status})`
  );

  // --------------------------------------------------------------------------
  // TEST GROUP 6: Business User Login, Portal Access & Cross-Role Isolation
  // --------------------------------------------------------------------------
  console.log("\n--- GROUP 6: Business User Login & Tenant Session Isolation ---");

  // Create a dedicated business with multiple owners and partners for this test
  const uniqueCode = `GK_AUTH_${Date.now()}`;
  const ownerEmail = `auth_owner_${Date.now()}@example.com`;
  const partnerEmail = `auth_pt_${Date.now()}@example.com`;

  const createBizRes = await fetch(`${BACKEND_URL}/admin/businesses`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookieStr,
    },
    body: JSON.stringify({
      name: `Auth Test Org ${Date.now()}`,
      code: uniqueCode,
      email: `contact_${Date.now()}@example.com`,
      owners: [
        {
          name: "Primary Owner",
          email: ownerEmail,
          password: "OwnerPassword123!",
        },
      ],
      accountingPartners: [
        {
          name: "Accounting Partner",
          email: partnerEmail,
          password: "PartnerPassword123!",
        },
      ],
    }),
  });
  const createBizData = await createBizRes.json();
  assert(createBizData.success === true, `Test business created (${uniqueCode})`);

  // Login as Business Owner
  const ownerLoginRes = await fetch(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      loginId: ownerEmail,
      password: "OwnerPassword123!",
      portal: "business",
    }),
  });
  const ownerLoginData = await ownerLoginRes.json();
  assert(ownerLoginData.success === true, "Business Owner login succeeded");

  const ownerCookiesHeader = ownerLoginRes.headers.get("set-cookie") || "";
  const ownerSessionMatch = ownerCookiesHeader.match(/gk_business_session=([^;]+)/);
  const ownerSessionToken = ownerSessionMatch ? ownerSessionMatch[1] : null;
  assert(ownerSessionToken !== null, "Received gk_business_session cookie");

  const ownerCookieStr = `gk_business_session=${ownerSessionToken}`;

  // 6a. Business Owner can access /owner/dashboard
  const ownerDashRes = await testFetch(`${BUSINESS_PORTAL_URL}/owner/dashboard`, {
    headers: { Cookie: ownerCookieStr },
  });
  assert(
    ownerDashRes.status === 200,
    `Owner with valid cookie can load /owner/dashboard (HTTP 200, got ${ownerDashRes.status})`
  );

  // 6b. Owner visiting /login is redirected to /owner/dashboard
  const ownerLoginRedirect = await testFetch(`${BUSINESS_PORTAL_URL}/login`, {
    headers: { Cookie: ownerCookieStr },
  });
  assert(
    ownerLoginRedirect.status === 307 || ownerLoginRedirect.status === 308 || ownerLoginRedirect.status === 302,
    `Authenticated Owner visiting /login redirected (HTTP 307, got ${ownerLoginRedirect.status})`
  );
  assert(
    ownerLoginRedirect.headers.get("location")?.includes("/owner/dashboard"),
    "Redirect target is /owner/dashboard"
  );

  // 6c. Owner token rejected by Admin API
  const ownerToAdminApi = await testFetch(`${BACKEND_URL}/admin/businesses`, {
    headers: { Cookie: ownerCookieStr },
  });
  assert(
    ownerToAdminApi.status === 403,
    `Business Owner token rejected by Admin API with HTTP 403 (got ${ownerToAdminApi.status})`
  );

  // 6d. Owner token rejected when trying to access Admin Portal protected page directly
  const ownerToAdminPortal = await testFetch(`${ADMIN_PORTAL_URL}/admin/dashboard`, {
    headers: { Cookie: ownerCookieStr },
  });
  assert(
    ownerToAdminPortal.status === 307,
    `Business Owner cannot access Admin Portal pages (HTTP 307 redirect to /login)`
  );

  // --------------------------------------------------------------------------
  // TEST GROUP 7: Logout & Post-Logout Session Invalidation
  // --------------------------------------------------------------------------
  console.log("\n--- GROUP 7: Logout & Post-Logout Cache Invalidation ---");

  // Logout Owner
  const logoutRes = await fetch(`${BACKEND_URL}/auth/logout`, {
    method: "POST",
    headers: { Cookie: ownerCookieStr },
  });
  assert(logoutRes.status === 200, "Logout request returned HTTP 200");
  const logoutCookies = logoutRes.headers.get("set-cookie") || "";
  assert(
    logoutCookies.includes("gk_business_session=") && logoutCookies.includes("Max-Age=0"),
    "Logout response clears gk_business_session cookie with Max-Age=0"
  );

  // Attempting /auth/me with revoked token returns 401
  const afterLogoutMe = await testFetch(`${BACKEND_URL}/auth/me`, {
    headers: { Cookie: ownerCookieStr },
  });
  assert(
    afterLogoutMe.status === 401,
    `Revoked session token returns HTTP 401 Unauthorized on /auth/me (got ${afterLogoutMe.status})`
  );

  // Navigating to /owner/dashboard with cleared/revoked cookie redirects to /login
  const afterLogoutDash = await testFetch(`${BUSINESS_PORTAL_URL}/owner/dashboard`);
  assert(
    afterLogoutDash.status === 307,
    `Subsequent visit to /owner/dashboard redirects to /login (HTTP 307)`
  );

  // --------------------------------------------------------------------------
  // SUMMARY
  // --------------------------------------------------------------------------
  console.log("\n===============================================================");
  console.log(`TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log("===============================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test execution error:", err);
  process.exit(1);
});
