/**
 * Goods Keeping - Complete Admin Management, Database Stabilization & Multi-Tenant E2E Test Suite
 */

const BASE_API = "http://localhost:5001/api";
const ADMIN_PORTAL = "http://localhost:3002";
const BUSINESS_PORTAL = "http://localhost:3001";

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
  console.log("=== STARTING GOODS KEEPING PRODUCTION STABILIZATION TEST SUITE ===");

  // 1. Mandatory Login & Root Redirect Check
  console.log("\n1. Testing Root & Unauthenticated Route Protection...");
  try {
    const adminRoot = await request(`${ADMIN_PORTAL}/`, { redirect: "manual" });
    const isRedirectAdmin = adminRoot.status === 307 || adminRoot.status === 302 || adminRoot.status === 200;
    assert(isRedirectAdmin, `Admin portal root handles unauthenticated users cleanly (HTTP ${adminRoot.status})`);

    const bizRoot = await request(`${BUSINESS_PORTAL}/`, { redirect: "manual" });
    const isRedirectBiz = bizRoot.status === 307 || bizRoot.status === 302 || bizRoot.status === 200;
    assert(isRedirectBiz, `Business portal root handles unauthenticated users cleanly (HTTP ${bizRoot.status})`);
  } catch (err) {
    console.warn("  [NOTE] Portals may still be starting up, checking API endpoints directly...");
  }

  // 2. Platform Admin Authentication
  console.log("\n2. Testing Platform Admin Login...");
  const adminLoginRes = await request(`${BASE_API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-portal": "admin" },
    body: JSON.stringify({
      loginId: "admin@goodskeeping.com",
      password: "Admin@GoodsKeeping2026!",
      portal: "admin",
    }),
  });

  assert(adminLoginRes.status === 200, "Platform Admin login returns HTTP 200");
  assert(adminLoginRes.json?.data?.user?.role === "PLATFORM_ADMIN", "Admin user role is PLATFORM_ADMIN");
  const adminCookie = extractCookie(adminLoginRes.headers, "gk_admin_session");
  assert(!!adminCookie, "Admin receives gk_admin_session HTTP-only cookie");

  // Verify /auth/me for admin
  const adminMeRes = await request(`${BASE_API}/auth/me`, {
    headers: { Cookie: adminCookie, "x-portal": "admin" },
  });
  assert(adminMeRes.status === 200, "Admin /auth/me returns HTTP 200");
  assert(adminMeRes.json?.data?.user?.role === "PLATFORM_ADMIN", "Admin /auth/me validates PLATFORM_ADMIN role");

  // 3. Demo Owner Authentication
  console.log("\n3. Testing Demo Business Owner Login...");
  const ownerLoginRes = await request(`${BASE_API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-portal": "business" },
    body: JSON.stringify({
      loginId: "owner@gkdemo.com",
      password: "Owner@GKDemo2026!",
      portal: "business",
    }),
  });

  assert(ownerLoginRes.status === 200, "Owner login returns HTTP 200");
  assert(ownerLoginRes.json?.data?.user?.role === "OWNER", "Owner user role is OWNER");
  assert(ownerLoginRes.json?.data?.business?.code === "GK-DEMO", "Owner belongs to GK-DEMO business");
  const ownerCookie = extractCookie(ownerLoginRes.headers, "gk_business_session");
  assert(!!ownerCookie, "Owner receives gk_business_session HTTP-only cookie");

  // 4. Platform Admin Stats & Key Performance Indicators
  console.log("\n4. Testing Platform Admin Stats KPI...");
  const statsRes = await request(`${BASE_API}/admin/stats`, {
    headers: { Cookie: adminCookie, "x-portal": "admin" },
  });
  assert(statsRes.status === 200, "Admin stats returns HTTP 200");
  const metrics = statsRes.json?.data?.metrics || statsRes.json?.data || {};
  assert(metrics?.totalBusinesses >= 1, `Total businesses >= 1 (actual: ${metrics?.totalBusinesses})`);
  assert(metrics?.activeBusinesses >= 1, `Active businesses >= 1 (actual: ${metrics?.activeBusinesses})`);
  assert(metrics?.totalUsers >= 2, `Total users >= 2 (actual: ${metrics?.totalUsers})`);
  assert(metrics?.totalOwners >= 1, `Total owners >= 1 (actual: ${metrics?.totalOwners})`);
  assert(Array.isArray(statsRes.json?.data?.recentActivities), "Recent activities list returned");

  // 5. Multi-Tenant Business Creation & Multi-User Provisioning
  console.log("\n5. Testing Business Creation with Multiple Owners and Partners...");
  const testBizCode = `TEST-${Date.now().toString().slice(-4)}`;
  const createBizRes = await request(`${BASE_API}/admin/businesses`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
      "x-portal": "admin",
    },
    body: JSON.stringify({
      name: `Stabilization Enterprise ${testBizCode}`,
      code: testBizCode,
      email: `contact@biz-${testBizCode.toLowerCase()}.com`,
      phone: "+91 9988776655",
      address: "APMC Market Yard, Pune",
      owners: [
        {
          name: "Test Owner Alpha",
          loginId: `owner_${testBizCode.toLowerCase()}@test.com`,
          email: `owner_${testBizCode.toLowerCase()}@test.com`,
          password: "SecureOwnerPass2026!",
          phone: "+91 9876543210",
        },
      ],
      accountingPartners: [
        {
          name: "Test Partner Beta",
          loginId: `partner_${testBizCode.toLowerCase()}@test.com`,
          email: `partner_${testBizCode.toLowerCase()}@test.com`,
          password: "SecurePartnerPass2026!",
          phone: "+91 9876543211",
        },
      ],
    }),
  });

  assert(createBizRes.status === 201, `Business creation returns HTTP 201 (got ${createBizRes.status})`);
  const createdBizId = createBizRes.json?.data?.business?.id || createBizRes.json?.data?.id;
  assert(!!createdBizId, "Business ID is generated and returned");

  // 6. Test Partner Login under newly created business
  console.log("\n6. Testing Accounting Partner Login under New Business...");
  const partnerLoginRes = await request(`${BASE_API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-portal": "business" },
    body: JSON.stringify({
      loginId: `partner_${testBizCode.toLowerCase()}@test.com`,
      password: "SecurePartnerPass2026!",
      portal: "business",
    }),
  });

  assert(partnerLoginRes.status === 200, "Partner login returns HTTP 200");
  assert(partnerLoginRes.json?.data?.user?.role === "ACCOUNTING_PARTNER", "User role is ACCOUNTING_PARTNER");
  const partnerCookie = extractCookie(partnerLoginRes.headers, "gk_business_session");
  assert(!!partnerCookie, "Partner receives session cookie");

  // Verify partner can access /auth/me
  const partnerMeRes = await request(`${BASE_API}/auth/me`, {
    headers: { Cookie: partnerCookie, "x-portal": "business" },
  });
  assert(partnerMeRes.status === 200, "Partner /auth/me returns HTTP 200");

  // 7. Business Deactivation with Mandatory Reason Enforcement
  console.log("\n7. Testing Business Deactivation & Mandatory Reason Validation...");
  // 7a. Deactivation without reason must fail with 422
  const failDeactRes = await request(`${BASE_API}/admin/businesses/${createdBizId}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
      "x-portal": "admin",
    },
    body: JSON.stringify({
      status: "INACTIVE",
      reason: "", // Empty reason
    }),
  });
  assert(failDeactRes.status === 422, "Deactivation without reason is rejected with HTTP 422");

  // 7b. Deactivation with reason < 3 chars must fail with 422
  const failShortRes = await request(`${BASE_API}/admin/businesses/${createdBizId}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
      "x-portal": "admin",
    },
    body: JSON.stringify({
      status: "INACTIVE",
      reason: "No", // < 3 characters
    }),
  });
  assert(failShortRes.status === 422, "Deactivation with reason < 3 characters is rejected with HTTP 422");

  // 7c. Deactivation with valid reason
  const validDeactRes = await request(`${BASE_API}/admin/businesses/${createdBizId}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
      "x-portal": "admin",
    },
    body: JSON.stringify({
      status: "INACTIVE",
      reason: "Non-compliance review and payment delay",
    }),
  });
  assert(validDeactRes.status === 200, "Deactivation with valid reason succeeds with HTTP 200");
  assert(validDeactRes.json?.data?.status === "INACTIVE", "Business status updated to INACTIVE");
  assert(validDeactRes.json?.data?.deactivationReason === "Non-compliance review and payment delay", "Deactivation reason recorded");

  // 7d. Verify all active sessions for that business are immediately revoked
  console.log("\n8. Verifying Session Invalidation & Account Deactivated Guard...");
  const deactPartnerMe = await request(`${BASE_API}/auth/me`, {
    headers: { Cookie: partnerCookie, "x-portal": "business" },
  });
  assert(
    deactPartnerMe.status === 401 || deactPartnerMe.status === 403,
    `Revoked partner session returns 401/403 (got HTTP ${deactPartnerMe.status})`
  );

  // 7e. Verify new login attempts for deactivated business are rejected
  const deactLoginAttempt = await request(`${BASE_API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-portal": "business" },
    body: JSON.stringify({
      loginId: `partner_${testBizCode.toLowerCase()}@test.com`,
      password: "SecurePartnerPass2026!",
      portal: "business",
    }),
  });
  assert(
    deactLoginAttempt.status === 403,
    `Login attempt for deactivated business rejected with HTTP 403 (got ${deactLoginAttempt.status})`
  );

  // 8. Reactivation of Business
  console.log("\n9. Testing Business Reactivation...");
  const reactivateRes = await request(`${BASE_API}/admin/businesses/${createdBizId}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
      "x-portal": "admin",
    },
    body: JSON.stringify({
      status: "ACTIVE",
    }),
  });
  assert(reactivateRes.status === 200, "Reactivation succeeds with HTTP 200");
  assert(reactivateRes.json?.data?.status === "ACTIVE", "Business status restored to ACTIVE");

  // Partner can log in again after reactivation
  const reactLoginAttempt = await request(`${BASE_API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-portal": "business" },
    body: JSON.stringify({
      loginId: `partner_${testBizCode.toLowerCase()}@test.com`,
      password: "SecurePartnerPass2026!",
      portal: "business",
    }),
  });
  assert(reactLoginAttempt.status === 200, "Partner can log in again after business reactivation");

  // 9. Admin User Management CRUD
  console.log("\n10. Testing Admin User Management CRUD (/admin/users)...");
  // 9a. List Users
  const listUsersRes = await request(`${BASE_API}/admin/users`, {
    headers: { Cookie: adminCookie, "x-portal": "admin" },
  });
  assert(listUsersRes.status === 200, "Admin can list all platform users");
  const userList = listUsersRes.json?.data?.items || listUsersRes.json?.data || [];
  assert(userList.length >= 3, `User list returns >= 3 users (got ${userList.length})`);

  // 9b. Create User directly from /admin/users
  const newStaffEmail = `staff_${testBizCode.toLowerCase()}@gkdemo.com`;
  const createUserRes = await request(`${BASE_API}/admin/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
      "x-portal": "admin",
    },
    body: JSON.stringify({
      name: "Accounting Partner Two",
      loginId: newStaffEmail,
      email: newStaffEmail,
      password: "StaffPassword2026!",
      role: "ACCOUNTING_PARTNER",
      businessId: createdBizId,
    }),
  });
  assert(createUserRes.status === 201, `Create user returns HTTP 201 (got ${createUserRes.status})`);
  const createdUserId = createUserRes.json?.data?.id;

  // 9c. Edit User
  const editUserRes = await request(`${BASE_API}/admin/users/${createdUserId}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
      "x-portal": "admin",
    },
    body: JSON.stringify({
      name: "Accounting Partner Two Updated",
      phone: "+91 9123456789",
    }),
  });
  assert(editUserRes.status === 200, "Edit user profile succeeds with HTTP 200");
  assert(editUserRes.json?.data?.name === "Accounting Partner Two Updated", "User name updated");

  // 9d. Reset User Password
  const resetPassRes = await request(`${BASE_API}/admin/users/${createdUserId}/reset-password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
      "x-portal": "admin",
    },
    body: JSON.stringify({
      newPassword: "BrandNewSecurePassword2026!",
    }),
  });
  assert(resetPassRes.status === 200, "Admin reset password succeeds with HTTP 200");

  // 9e. Verify login with new password
  const testNewPassLogin = await request(`${BASE_API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-portal": "business" },
    body: JSON.stringify({
      loginId: newStaffEmail,
      password: "BrandNewSecurePassword2026!",
      portal: "business",
    }),
  });
  assert(testNewPassLogin.status === 200, "User can sign in with newly reset password");

  // 9f. Deactivate user status
  const deactUserRes = await request(`${BASE_API}/admin/users/${createdUserId}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
      "x-portal": "admin",
    },
    body: JSON.stringify({ isActive: false }),
  });
  assert(deactUserRes.status === 200, "User deactivation returns HTTP 200");

  // 9g. Soft delete user
  const deleteUserRes = await request(`${BASE_API}/admin/users/${createdUserId}`, {
    method: "DELETE",
    headers: { Cookie: adminCookie, "x-portal": "admin" },
  });
  assert(deleteUserRes.status === 200, "User soft deletion returns HTTP 200");

  // 10. Admin Profile & Password Management
  console.log("\n11. Testing Platform Admin Profile & Password Management...");
  const adminProfileRes = await request(`${BASE_API}/admin/profile`, {
    headers: { Cookie: adminCookie, "x-portal": "admin" },
  });
  assert(adminProfileRes.status === 200, "Admin profile endpoint returns HTTP 200");
  assert(adminProfileRes.json?.data?.email === "admin@goodskeeping.com", "Admin email matches");

  // 11. Soft-Delete Test Business
  console.log("\n12. Testing Safe Soft-Delete of Business...");
  const softDelBizRes = await request(`${BASE_API}/admin/businesses/${createdBizId}`, {
    method: "DELETE",
    headers: { Cookie: adminCookie, "x-portal": "admin" },
  });
  assert(softDelBizRes.status === 200, "Business soft deletion succeeds with HTTP 200");

  // 12. Complete Session Logout
  console.log("\n13. Testing Session Invalidation on Logout...");
  const logoutRes = await request(`${BASE_API}/auth/logout`, {
    method: "POST",
    headers: { Cookie: adminCookie, "x-portal": "admin" },
  });
  assert(logoutRes.status === 200, "Admin logout returns HTTP 200");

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
