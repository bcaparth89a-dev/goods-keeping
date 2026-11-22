import assert from 'node:assert';

const API_BASE = 'http://localhost:5001/api';

async function request(path, options = {}) {
  const url = `${API_BASE}${path}`;
  const headers = { ...(options.headers || {}) };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, {
    ...options,
    headers
  });
  const cookieHeader = res.headers.get('set-cookie');
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, headers: res.headers, cookieHeader, body };
}

async function runTests() {
  console.log('====================================================');
  console.log('   GOODS KEEPING — AUTH & PERMISSIONS E2E TEST      ');
  console.log('====================================================\n');

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    process.stdout.write(`TEST: ${name} ... `);
    try {
      await fn();
      console.log('\x1b[32mPASSED ✓\x1b[0m');
      passed++;
    } catch (err) {
      console.log('\x1b[31mFAILED ✗\x1b[0m');
      console.error('   Error:', err.message);
      failed++;
    }
  }

  let adminToken = null;
  let newBusinessId = null;
  let ownerId = null;
  let partnerId = null;
  let ownerToken = null;
  let partnerToken = null;
  let testCreds = null;

  // 1. Health check
  await test('Backend health and operational state', async () => {
    const res = await request('/health');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.database.status, 'connected');
  });

  // 2. Platform Admin login (portal: 'admin')
  await test('Platform Admin authentication (portal: admin)', async () => {
    const res = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: 'admin',
        password: 'AdminPassword2026!',
        portal: 'admin'
      })
    });
    assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}: ${JSON.stringify(res.body)}`);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.user.role, 'PLATFORM_ADMIN');
    adminToken = res.body.data.token;
    assert.ok(adminToken, 'Session token must be present');
  });

  // 3. Platform Admin registers new business
  await test('Admin onboards new business (atomic transaction)', async () => {
    const uniqueSuffix = Date.now().toString().slice(-4);
    const code = `TEST${uniqueSuffix}`;
    const res = await request('/admin/businesses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        Cookie: `gk_admin_session=${adminToken}`
      },
      body: JSON.stringify({
        name: `Automated Test Fruits ${uniqueSuffix}`,
        code,
        email: `contact${uniqueSuffix}@testfruits.com`,
        phone: '9876543210',
        address: '100 Market Yard, APMC, Pune',
        ownerName: 'Venkatesh Rao',
        ownerLoginId: `venkat_${uniqueSuffix}`,
        ownerPassword: 'VenkatPassword2026!',
        partnerName: 'Deepak & Co Accountants',
        partnerLoginId: `deepak_${uniqueSuffix}`,
        partnerPassword: 'DeepakPassword2026!'
      })
    });
    assert.strictEqual(res.status, 201, `Expected 201, got ${res.status}: ${JSON.stringify(res.body)}`);
    assert.strictEqual(res.body.success, true);
    newBusinessId = res.body.data.business.id;
    ownerId = res.body.data.owner.id;
    partnerId = res.body.data.partner.id;
    assert.ok(newBusinessId);
    assert.ok(ownerId);
    assert.ok(partnerId);

    testCreds = {
      code,
      ownerLoginId: `venkat_${uniqueSuffix}`,
      ownerPassword: 'VenkatPassword2026!',
      partnerLoginId: `deepak_${uniqueSuffix}`,
      partnerPassword: 'DeepakPassword2026!'
    };
  });

  // 4. Duplicate business code rejection
  await test('Admin duplicate business code rejection (409 Conflict)', async () => {
    const res = await request('/admin/businesses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        Cookie: `gk_admin_session=${adminToken}`
      },
      body: JSON.stringify({
        name: 'Another Business',
        code: testCreds.code,
        ownerName: 'Other Owner',
        ownerLoginId: `other_owner_${Date.now()}`,
        ownerPassword: 'Password123!',
        partnerName: 'Other Partner',
        partnerLoginId: `other_partner_${Date.now()}`,
        partnerPassword: 'Password123!'
      })
    });
    assert.strictEqual(res.status, 409, `Expected 409 Conflict, got ${res.status}`);
  });

  // 5. Business Owner login
  await test('Owner authenticates via common login', async () => {
    const res = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: testCreds.ownerLoginId,
        password: testCreds.ownerPassword,
        portal: 'business'
      })
    });
    assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}`);
    assert.strictEqual(res.body.data.user.role, 'OWNER');
    assert.strictEqual(res.body.data.business.id, newBusinessId);
    assert.strictEqual(res.body.data.permissions.length, 30, 'Owner must have all 30 permissions');
    ownerToken = res.body.data.token;
    assert.ok(ownerToken);
  });

  // 6. Accounting Partner login
  await test('Accounting Partner authenticates via common login', async () => {
    const res = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: testCreds.partnerLoginId,
        password: testCreds.partnerPassword,
        portal: 'business'
      })
    });
    assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}`);
    assert.strictEqual(res.body.data.user.role, 'ACCOUNTING_PARTNER');
    assert.strictEqual(res.body.data.business.id, newBusinessId);
    const hasSensitiveDelete = res.body.data.permissions.includes('sales:delete');
    assert.strictEqual(hasSensitiveDelete, false, 'Partner must not have sales:delete by default');
    const hasViewAllActivities = res.body.data.permissions.includes('activities:view_all');
    assert.strictEqual(hasViewAllActivities, false, 'Partner must not have activities:view_all by default');
    partnerToken = res.body.data.token;
    assert.ok(partnerToken);
  });

  // 7. Owner inspects Partner permissions
  await test('Owner inspects partner permissions via /api/business/users/:id/permissions', async () => {
    const res = await request(`/business/users/${partnerId}/permissions`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        Cookie: `gk_business_session=${ownerToken}`
      }
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.user.id, partnerId);
    assert.ok(Array.isArray(res.body.data.permissions), 'Permissions list must be an array');
  });

  // 8. Owner grants activities:view_all and sales:delete to Partner
  await test('Owner dynamically updates permissions for partner', async () => {
    const res = await request(`/business/users/${partnerId}/permissions`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        Cookie: `gk_business_session=${ownerToken}`
      },
      body: JSON.stringify({
        permissions: [
          { code: 'activities:view_all', isGranted: true },
          { code: 'sales:delete', isGranted: true }
        ]
      })
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
  });

  // 9. Partner instant permission verification (without re-logging in)
  await test('Partner session immediately reflects granted permissions on next request', async () => {
    const res = await request('/auth/me', {
      headers: {
        Authorization: `Bearer ${partnerToken}`,
        Cookie: `gk_business_session=${partnerToken}`
      }
    });
    assert.strictEqual(res.status, 200);
    const permissions = res.body.data.permissions;
    assert.ok(permissions.includes('activities:view_all'), 'Partner must now have activities:view_all');
    assert.ok(permissions.includes('sales:delete'), 'Partner must now have sales:delete');
  });

  // 10. Partner attempted privilege escalation is blocked (403 Forbidden)
  await test('Partner denied access to owner permission governance (403)', async () => {
    const res = await request(`/business/users/${ownerId}/permissions`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${partnerToken}`,
        Cookie: `gk_business_session=${partnerToken}`
      },
      body: JSON.stringify({
        permissions: [
          { code: 'settings:edit', isGranted: true }
        ]
      })
    });
    assert.strictEqual(res.status, 403, `Expected 403, got ${res.status}`);
  });

  // 11. Activity logs recorded and viewable by Owner
  await test('Owner views audit feed and 60-day activity summary', async () => {
    const res = await request('/business/activities', {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        Cookie: `gk_business_session=${ownerToken}`
      }
    });
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.data.items.length > 0, 'Must have recorded activities');
    assert.ok(res.body.data.groupedByDate, 'Must have grouped by date timeline');

    const summaryRes = await request('/business/activities/summary', {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        Cookie: `gk_business_session=${ownerToken}`
      }
    });
    assert.strictEqual(summaryRes.status, 200);
    assert.ok(summaryRes.body.data.totalPast60Days > 0);
    assert.ok(typeof summaryRes.body.data.dailyCounts === 'object');
  });

  // 12. Audit metadata sanitization verification
  await test('Audit logs sanitize passwords and sensitive tokens', async () => {
    const res = await request('/business/activities', {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        Cookie: `gk_business_session=${ownerToken}`
      }
    });
    const stringified = JSON.stringify(res.body.data.items);
    assert.strictEqual(stringified.includes(testCreds.ownerPassword), false, 'Plaintext owner password must not be logged');
    assert.strictEqual(stringified.includes(testCreds.partnerPassword), false, 'Plaintext partner password must not be logged');
  });

  // 13. Owner logout and session invalidation
  await test('Logout destroys session and revokes subsequent requests (401)', async () => {
    const logoutRes = await request('/auth/logout', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        Cookie: `gk_business_session=${ownerToken}`
      },
      body: JSON.stringify({})
    });
    assert.strictEqual(logoutRes.status, 200);

    const checkRes = await request('/auth/me', {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        Cookie: `gk_business_session=${ownerToken}`
      }
    });
    assert.strictEqual(checkRes.status, 401, 'Revoked session must return 401');
  });

  console.log('\n====================================================');
  console.log(`RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('====================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
