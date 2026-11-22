// test-e2e-logout.mjs
// Exhaustive E2E verification of Logout for Platform Admin, Business Owner, and Accounting Partner

import { PrismaClient } from "./apps/backend/node_modules/@prisma/client/default.js";
import crypto from "crypto";

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: "mysql://goods_keeping_app:goods_keeping_docker_secure_password_2026@localhost:3306/goods_keeping_db",
    },
  },
});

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

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function testFetch(url, options = {}) {
  return fetch(url, { ...options, redirect: "manual" });
}

async function runLogoutTestSuite() {
  console.log("=========================================================================");
  console.log("   GOODS KEEPING — COMPREHENSIVE LOGOUT & SESSION REVOCATION TEST SUITE  ");
  console.log("=========================================================================\n");

  // =========================================================================
  // SCENARIO 1: Platform Admin Logout
  // =========================================================================
  console.log("--- SCENARIO 1: Platform Admin Logout ---");

  // 1a. Login as Admin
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
  assert(adminLoginData.success === true, "1. Admin successfully signs in");

  const adminSetCookie = adminLoginRes.headers.getSetCookie();
  const adminCookieEntry = adminSetCookie.find((c) => c.includes("gk_admin_session"));
  assert(!!adminCookieEntry, "2. Received Set-Cookie with gk_admin_session");

  const adminTokenMatch = adminCookieEntry.match(/gk_admin_session=([^;]+)/);
  const adminToken = adminTokenMatch ? adminTokenMatch[1] : null;
  assert(!!adminToken, "3. Extracted session token from cookie");

  // Verify creation attributes
  assert(adminCookieEntry.includes("HttpOnly"), "4. Login cookie has HttpOnly flag");
  assert(adminCookieEntry.toLowerCase().includes("samesite=lax"), "5. Login cookie has SameSite=Lax");
  assert(adminCookieEntry.includes("Path=/"), "6. Login cookie has Path=/");

  // Check database session state (must be active)
  const adminTokenHash = hashToken(adminToken);
  const adminDbSessionBefore = await prisma.session.findUnique({
    where: { tokenHash: adminTokenHash },
  });
  assert(
    adminDbSessionBefore && !adminDbSessionBefore.isRevoked,
    "7. Database session record created with isRevoked = false"
  );

  // 1b. Verify access to protected Admin dashboard
  const adminDashBefore = await testFetch(`${ADMIN_PORTAL_URL}/admin/dashboard`, {
    headers: { Cookie: `gk_admin_session=${adminToken}` },
  });
  assert(
    adminDashBefore.status === 200,
    "8. Authenticated Admin can access /admin/dashboard (HTTP 200)"
  );

  // 1c. Call POST /auth/logout
  const adminLogoutRes = await fetch(`${BACKEND_URL}/auth/logout`, {
    method: "POST",
    headers: {
      Cookie: `gk_admin_session=${adminToken}`,
    },
  });
  const adminLogoutData = await adminLogoutRes.json();
  assert(adminLogoutRes.status === 200, "9. Logout API returned HTTP 200");
  assert(adminLogoutData.data?.loggedOut === true, "10. Logout response contains loggedOut = true");

  // 1d. Verify Set-Cookie header on Logout matches attributes
  const adminLogoutCookies = adminLogoutRes.headers.getSetCookie();
  const adminClearedCookie = adminLogoutCookies.find((c) => c.includes("gk_admin_session"));
  assert(!!adminClearedCookie, "11. Logout response contains Set-Cookie for gk_admin_session");
  assert(adminClearedCookie.includes("Max-Age=0"), "12. Clearance cookie specifies Max-Age=0");
  assert(
    adminClearedCookie.includes("Expires=Thu, 01 Jan 1970"),
    "13. Clearance cookie specifies epoch expiration"
  );
  assert(adminClearedCookie.includes("HttpOnly"), "14. Clearance cookie retains HttpOnly attribute");
  assert(
    adminClearedCookie.toLowerCase().includes("samesite=lax"),
    "15. Clearance cookie retains SameSite=Lax attribute"
  );
  assert(adminClearedCookie.includes("Path=/"), "16. Clearance cookie retains Path=/");

  // 1e. Verify database session is revoked
  const adminDbSessionAfter = await prisma.session.findUnique({
    where: { tokenHash: adminTokenHash },
  });
  assert(
    adminDbSessionAfter && adminDbSessionAfter.isRevoked === true,
    "17. Database session record updated to isRevoked = true"
  );
  assert(
    adminDbSessionAfter && adminDbSessionAfter.revokedAt !== null,
    "18. Database session revokedAt timestamp recorded"
  );

  // 1f. Verify old session token returns 401 Unauthorized
  const adminMeAfter = await testFetch(`${BACKEND_URL}/auth/me`, {
    headers: { Cookie: `gk_admin_session=${adminToken}` },
  });
  assert(
    adminMeAfter.status === 401,
    "19. Old session token returns HTTP 401 Unauthorized on /auth/me"
  );

  // 1g. Direct access to /admin/dashboard without cookie redirects to /login
  const adminDashAfter = await testFetch(`${ADMIN_PORTAL_URL}/admin/dashboard`);
  assert(
    adminDashAfter.status === 307,
    "20. Direct access to /admin/dashboard after logout redirects with HTTP 307"
  );
  assert(
    adminDashAfter.headers.get("location")?.includes("/login"),
    "21. Redirect location points to /login"
  );

  // 1h. Visiting /login?loggedOut=true renders clean login page (no redirect loop)
  const adminLoginPage = await testFetch(`${ADMIN_PORTAL_URL}/login?loggedOut=true`);
  assert(
    adminLoginPage.status === 200,
    "22. Visiting /login?loggedOut=true returns HTTP 200 (clean login page)"
  );

  // 1i. Login again works normally
  const adminReLogin = await fetch(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      loginId: "admin",
      password: "AdminPassword2026!",
      portal: "admin",
    }),
  });
  const adminReLoginData = await adminReLogin.json();
  assert(adminReLoginData.success === true, "23. Admin can log in again normally");

  // =========================================================================
  // SCENARIO 2: Business Owner Logout
  // =========================================================================
  console.log("\n--- SCENARIO 2: Business Owner Logout ---");

  // Create a dedicated business for testing
  const ts = Date.now();
  const testBizCode = `LOGOUT_BIZ_${ts}`;
  const ownerEmail = `owner_logout_${ts}@firm.com`;
  const partnerEmail = `partner_logout_${ts}@firm.com`;

  const adminSessionRes = await fetch(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ loginId: "admin", password: "AdminPassword2026!", portal: "admin" }),
  });
  const adminCookieHeader = adminSessionRes.headers.get("set-cookie");

  const createBizRes = await fetch(`${BACKEND_URL}/admin/businesses`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookieHeader,
    },
    body: JSON.stringify({
      name: `Logout Test Org ${ts}`,
      code: testBizCode,
      owners: [{ name: "Logout Owner", email: ownerEmail, password: "OwnerPassword2026!" }],
      accountingPartners: [{ name: "Logout Partner", email: partnerEmail, password: "PartnerPassword2026!" }],
    }),
  });
  const createBizData = await createBizRes.json();
  assert(createBizData.success === true, "24. Test business with Owner & Partner provisioned");

  // 2a. Login as Business Owner
  const ownerLoginRes = await fetch(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      loginId: ownerEmail,
      password: "OwnerPassword2026!",
      portal: "business",
    }),
  });
  const ownerLoginData = await ownerLoginRes.json();
  assert(ownerLoginData.success === true, "25. Business Owner signs in successfully");

  const ownerSetCookie = ownerLoginRes.headers.getSetCookie();
  const ownerCookieEntry = ownerSetCookie.find((c) => c.includes("gk_business_session"));
  assert(!!ownerCookieEntry, "26. Received Set-Cookie with gk_business_session");

  const ownerTokenMatch = ownerCookieEntry.match(/gk_business_session=([^;]+)/);
  const ownerToken = ownerTokenMatch ? ownerTokenMatch[1] : null;
  assert(!!ownerToken, "27. Extracted owner session token from cookie");

  const ownerTokenHash = hashToken(ownerToken);
  const ownerDbSessionBefore = await prisma.session.findUnique({
    where: { tokenHash: ownerTokenHash },
  });
  assert(
    ownerDbSessionBefore && !ownerDbSessionBefore.isRevoked,
    "28. Owner database session is active (isRevoked = false)"
  );

  // 2b. Access Owner dashboard with cookie
  const ownerDashBefore = await testFetch(`${BUSINESS_PORTAL_URL}/owner/dashboard`, {
    headers: { Cookie: `gk_business_session=${ownerToken}` },
  });
  assert(ownerDashBefore.status === 200, "29. Owner accesses /owner/dashboard (HTTP 200)");

  // 2c. Call POST /auth/logout for Owner
  const ownerLogoutRes = await fetch(`${BACKEND_URL}/auth/logout`, {
    method: "POST",
    headers: { Cookie: `gk_business_session=${ownerToken}` },
  });
  const ownerLogoutData = await ownerLogoutRes.json();
  assert(ownerLogoutRes.status === 200, "30. Owner logout API returned HTTP 200");
  assert(ownerLogoutData.data?.loggedOut === true, "31. Response contains loggedOut = true");

  // 2d. Verify Set-Cookie header on Owner Logout
  const ownerLogoutCookies = ownerLogoutRes.headers.getSetCookie();
  const ownerClearedCookie = ownerLogoutCookies.find((c) => c.includes("gk_business_session"));
  assert(!!ownerClearedCookie, "32. Set-Cookie for gk_business_session present in logout response");
  assert(ownerClearedCookie.includes("Max-Age=0"), "33. gk_business_session specifies Max-Age=0");
  assert(ownerClearedCookie.includes("HttpOnly"), "34. gk_business_session clearance retains HttpOnly");
  assert(
    ownerClearedCookie.toLowerCase().includes("samesite=lax"),
    "35. gk_business_session clearance retains SameSite=Lax"
  );
  assert(ownerClearedCookie.includes("Path=/"), "36. gk_business_session clearance retains Path=/");

  // 2e. Verify database session revocation
  const ownerDbSessionAfter = await prisma.session.findUnique({
    where: { tokenHash: ownerTokenHash },
  });
  assert(
    ownerDbSessionAfter && ownerDbSessionAfter.isRevoked === true,
    "37. Owner DB session updated to isRevoked = true"
  );
  assert(
    ownerDbSessionAfter && ownerDbSessionAfter.revokedAt !== null,
    "38. Owner DB session revokedAt timestamp recorded"
  );

  // 2f. Old owner token returns 401
  const ownerMeAfter = await testFetch(`${BACKEND_URL}/auth/me`, {
    headers: { Cookie: `gk_business_session=${ownerToken}` },
  });
  assert(
    ownerMeAfter.status === 401,
    "39. Old Owner token returns HTTP 401 on /auth/me"
  );

  // 2g. Direct access to /owner/dashboard after logout redirects to /login
  const ownerDashAfter = await testFetch(`${BUSINESS_PORTAL_URL}/owner/dashboard`);
  assert(
    ownerDashAfter.status === 307,
    "40. Direct access to /owner/dashboard redirects with HTTP 307"
  );
  assert(
    ownerDashAfter.headers.get("location")?.includes("/login"),
    "41. Redirect location contains /login"
  );

  // 2h. Direct access to /owner/permissions redirects to /login
  const ownerPermAfter = await testFetch(`${BUSINESS_PORTAL_URL}/owner/permissions`);
  assert(
    ownerPermAfter.status === 307,
    "42. Direct access to /owner/permissions redirects with HTTP 307"
  );

  // 2i. Direct access to /owner/activities redirects to /login
  const ownerActAfter = await testFetch(`${BUSINESS_PORTAL_URL}/owner/activities`);
  assert(
    ownerActAfter.status === 307,
    "43. Direct access to /owner/activities redirects with HTTP 307"
  );

  // 2j. Owner can log in again
  const ownerReLogin = await fetch(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      loginId: ownerEmail,
      password: "OwnerPassword2026!",
      portal: "business",
    }),
  });
  const ownerReLoginData = await ownerReLogin.json();
  assert(ownerReLoginData.success === true, "44. Business Owner logs in again normally");

  // =========================================================================
  // SCENARIO 3: Accounting Partner Logout
  // =========================================================================
  console.log("\n--- SCENARIO 3: Accounting Partner Logout ---");

  // 3a. Login as Accounting Partner
  const partnerLoginRes = await fetch(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      loginId: partnerEmail,
      password: "PartnerPassword2026!",
      portal: "business",
    }),
  });
  const partnerLoginData = await partnerLoginRes.json();
  assert(partnerLoginData.success === true, "45. Accounting Partner signs in successfully");

  const partnerSetCookie = partnerLoginRes.headers.getSetCookie();
  const partnerCookieEntry = partnerSetCookie.find((c) => c.includes("gk_business_session"));
  assert(!!partnerCookieEntry, "46. Received Set-Cookie with gk_business_session for partner");

  const partnerTokenMatch = partnerCookieEntry.match(/gk_business_session=([^;]+)/);
  const partnerToken = partnerTokenMatch ? partnerTokenMatch[1] : null;
  assert(!!partnerToken, "47. Extracted partner session token from cookie");

  const partnerTokenHash = hashToken(partnerToken);
  const partnerDbSessionBefore = await prisma.session.findUnique({
    where: { tokenHash: partnerTokenHash },
  });
  assert(
    partnerDbSessionBefore && !partnerDbSessionBefore.isRevoked,
    "48. Partner database session is active (isRevoked = false)"
  );

  // 3b. Access Partner dashboard with cookie
  const partnerDashBefore = await testFetch(`${BUSINESS_PORTAL_URL}/partner/dashboard`, {
    headers: { Cookie: `gk_business_session=${partnerToken}` },
  });
  assert(partnerDashBefore.status === 200, "49. Partner accesses /partner/dashboard (HTTP 200)");

  // 3c. Call POST /auth/logout for Partner
  const partnerLogoutRes = await fetch(`${BACKEND_URL}/auth/logout`, {
    method: "POST",
    headers: { Cookie: `gk_business_session=${partnerToken}` },
  });
  const partnerLogoutData = await partnerLogoutRes.json();
  assert(partnerLogoutRes.status === 200, "50. Partner logout API returned HTTP 200");
  assert(partnerLogoutData.data?.loggedOut === true, "51. Partner response contains loggedOut = true");

  // 3d. Verify Set-Cookie header on Partner Logout
  const partnerLogoutCookies = partnerLogoutRes.headers.getSetCookie();
  const partnerClearedCookie = partnerLogoutCookies.find((c) => c.includes("gk_business_session"));
  assert(!!partnerClearedCookie, "52. Set-Cookie for gk_business_session cleared on partner logout");
  assert(partnerClearedCookie.includes("Max-Age=0"), "53. Partner clearance specifies Max-Age=0");
  assert(partnerClearedCookie.includes("HttpOnly"), "54. Partner clearance retains HttpOnly");
  assert(
    partnerClearedCookie.toLowerCase().includes("samesite=lax"),
    "55. Partner clearance retains SameSite=Lax"
  );
  assert(partnerClearedCookie.includes("Path=/"), "56. Partner clearance retains Path=/");

  // 3e. Verify database session revocation for Partner
  const partnerDbSessionAfter = await prisma.session.findUnique({
    where: { tokenHash: partnerTokenHash },
  });
  assert(
    partnerDbSessionAfter && partnerDbSessionAfter.isRevoked === true,
    "57. Partner DB session updated to isRevoked = true"
  );
  assert(
    partnerDbSessionAfter && partnerDbSessionAfter.revokedAt !== null,
    "58. Partner DB session revokedAt timestamp recorded"
  );

  // 3f. Old partner token returns 401
  const partnerMeAfter = await testFetch(`${BACKEND_URL}/auth/me`, {
    headers: { Cookie: `gk_business_session=${partnerToken}` },
  });
  assert(
    partnerMeAfter.status === 401,
    "59. Old Partner token returns HTTP 401 on /auth/me"
  );

  // 3g. Direct access to /partner/dashboard after logout redirects to /login
  const partnerDashAfter = await testFetch(`${BUSINESS_PORTAL_URL}/partner/dashboard`);
  assert(
    partnerDashAfter.status === 307,
    "60. Direct access to /partner/dashboard redirects with HTTP 307"
  );
  assert(
    partnerDashAfter.headers.get("location")?.includes("/login"),
    "61. Redirect location contains /login"
  );

  // 3h. Partner can log in again
  const partnerReLogin = await fetch(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      loginId: partnerEmail,
      password: "PartnerPassword2026!",
      portal: "business",
    }),
  });
  const partnerReLoginData = await partnerReLogin.json();
  assert(partnerReLoginData.success === true, "62. Accounting Partner logs in again normally");

  // =========================================================================
  // SCENARIO 4: Audit Log Verification
  // =========================================================================
  console.log("\n--- SCENARIO 4: Audit Log Verification ---");

  const logoutAuditLogs = await prisma.auditLog.findMany({
    where: { action: "USER_LOGOUT" },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  assert(
    logoutAuditLogs.length > 0,
    `63. USER_LOGOUT audit log entries verified in database (found ${logoutAuditLogs.length} recent records)`
  );

  const latestLogout = logoutAuditLogs[0];
  assert(
    latestLogout.action === "USER_LOGOUT" && latestLogout.module === "auth",
    "64. Audit record specifies action: USER_LOGOUT, module: auth"
  );

  // =========================================================================
  // SUMMARY
  // =========================================================================
  console.log("\n=========================================================================");
  console.log(`LOGOUT TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log("=========================================================================");

  await prisma.$disconnect();

  if (failed > 0) {
    process.exit(1);
  }
}

runLogoutTestSuite().catch(async (err) => {
  console.error("Test execution fatal error:", err);
  await prisma.$disconnect();
  process.exit(1);
});
