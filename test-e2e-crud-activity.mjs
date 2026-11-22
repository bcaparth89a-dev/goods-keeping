import assert from 'node:assert';

const API_BASE = 'http://localhost:5001/api';

async function request(path, options = {}) {
  const url = `${API_BASE}${path}`;
  const headers = { ...(options.headers || {}) };
  if (options.body && typeof options.body === 'string') {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, {
    ...options,
    headers,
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

async function runSuite() {
  console.log('================================================================');
  console.log('   GOODS KEEPING — COMPREHENSIVE CRUD & ACTIVITY LOG E2E TEST   ');
  console.log('================================================================\n');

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

  const suffix = Date.now().toString().slice(-4);
  let adminToken = null;

  // Business Alpha & Beta IDs
  let bizAlphaId = null;
  let bizBetaId = null;
  const bizAlphaCode = `ALP${suffix}`;
  const bizBetaCode = `BET${suffix}`;

  // Credentials
  const creds = {
    admin: { loginId: 'admin', password: 'AdminPassword2026!' },
    alphaOwner1: { loginId: `alpha_ow1_${suffix}`, password: 'AlphaOwner1Pass!', name: 'Alpha Primary Owner' },
    alphaOwner2: { loginId: `alpha_ow2_${suffix}`, password: 'AlphaOwner2Pass!', name: 'Alpha Secondary Owner' },
    alphaPartner1: { loginId: `alpha_pt1_${suffix}`, password: 'AlphaPartner1Pass!', name: 'Alpha Partner One' },
    alphaPartner2: { loginId: `alpha_pt2_${suffix}`, password: 'AlphaPartner2Pass!', name: 'Alpha Partner Two' },
    alphaPartner3: { loginId: `alpha_pt3_${suffix}`, password: 'AlphaPartner3Pass!', name: 'Alpha Partner Three' },
    betaOwner: { loginId: `beta_ow_${suffix}`, password: 'BetaOwnerPass!', name: 'Beta Owner' },
    betaPartner: { loginId: `beta_pt_${suffix}`, password: 'BetaPartnerPass!', name: 'Beta Partner' },
  };

  let alphaOwner1Token = null;
  let alphaOwner2Token = null;
  let alphaPartner1Token = null;
  let alphaPartner2Token = null;
  let alphaPartner1Id = null;
  let alphaPartner2Id = null;
  let alphaPartner3Id = null;

  // 1. Health check
  await test('1. Fastify backend and MySQL database health', async () => {
    const res = await request('/health');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.database.status, 'connected');
  });

  // 2. Admin Authentication
  await test('2. Platform Admin login (portal: admin)', async () => {
    let res = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: creds.admin.loginId,
        password: creds.admin.password,
        portal: 'admin',
      }),
    });

    if (!res.body?.success) {
      // Fallback to masteradmin
      res = await request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          loginId: 'masteradmin@goodskeeping.com',
          password: 'MasterAdminPassword2026!',
          portal: 'admin',
        }),
      });
    }

    assert.strictEqual(res.status, 200, `Login failed: ${JSON.stringify(res.body)}`);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.user.role, 'PLATFORM_ADMIN');
    adminToken = res.body.data.token;
    assert.ok(adminToken, 'Admin token required');
  });

  // 3. Multi-business creation (Alpha and Beta)
  await test('3. Platform Admin creates Business Alpha and Business Beta', async () => {
    // Create Alpha
    const resAlpha = await request('/admin/businesses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: `Alpha Organic Fruits ${suffix}`,
        code: bizAlphaCode,
        email: `alpha${suffix}@testmail.com`,
        phone: '9811111111',
        address: 'APMC Market Sector 1',
        ownerName: creds.alphaOwner1.name,
        ownerLoginId: creds.alphaOwner1.loginId,
        ownerPassword: creds.alphaOwner1.password,
        partnerName: creds.alphaPartner1.name,
        partnerLoginId: creds.alphaPartner1.loginId,
        partnerPassword: creds.alphaPartner1.password,
      }),
    });

    assert.strictEqual(resAlpha.status, 201, `Alpha creation failed: ${JSON.stringify(resAlpha.body)}`);
    assert.strictEqual(resAlpha.body.success, true);
    bizAlphaId = resAlpha.body.data.business.id;
    assert.ok(bizAlphaId);

    // Create Beta
    const resBeta = await request('/admin/businesses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: `Beta Cold Storage ${suffix}`,
        code: bizBetaCode,
        email: `beta${suffix}@testmail.com`,
        phone: '9822222222',
        address: 'APMC Market Sector 2',
        ownerName: creds.betaOwner.name,
        ownerLoginId: creds.betaOwner.loginId,
        ownerPassword: creds.betaOwner.password,
        partnerName: creds.betaPartner.name,
        partnerLoginId: creds.betaPartner.loginId,
        partnerPassword: creds.betaPartner.password,
      }),
    });

    assert.strictEqual(resBeta.status, 201, `Beta creation failed: ${JSON.stringify(resBeta.body)}`);
    assert.strictEqual(resBeta.body.success, true);
    bizBetaId = resBeta.body.data.business.id;
    assert.ok(bizBetaId);
  });

  // 4. Read & Search Businesses Directory with counts
  await test('4. Read & Search Businesses Directory with user metrics', async () => {
    const res = await request('/admin/businesses', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    const alphaItem = res.body.data.find((b) => b.id === bizAlphaId);
    assert.ok(alphaItem, 'Business Alpha must be in list');
    assert.strictEqual(alphaItem.status, 'ACTIVE');
    assert.strictEqual(alphaItem.counts.totalOwners, 1);
    assert.strictEqual(alphaItem.counts.totalPartners, 1);
    assert.strictEqual(alphaItem.counts.totalUsers, 2);
  });

  // 5. Update Business Alpha details
  await test('5. Admin updates Business Alpha metadata', async () => {
    const res = await request(`/admin/businesses/${bizAlphaId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: `Alpha Premium Fruits ${suffix}`,
        phone: '9811199999',
        address: 'APMC Market Sector 1, Wing B',
      }),
    });

    assert.strictEqual(res.status, 200, `Update failed: ${JSON.stringify(res.body)}`);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.name, `Alpha Premium Fruits ${suffix}`);
    assert.strictEqual(res.body.data.phone, '9811199999');
  });

  // 6. Admin adds second Owner to Business Alpha (Multi-Owner)
  await test('6. Admin provisions second Owner to Business Alpha', async () => {
    const res = await request(`/admin/businesses/${bizAlphaId}/users`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: creds.alphaOwner2.name,
        loginId: creds.alphaOwner2.loginId,
        email: `alpha_ow2_${suffix}@example.com`,
        phone: '9811122222',
        password: creds.alphaOwner2.password,
        role: 'OWNER',
      }),
    });

    assert.strictEqual(res.status, 201, `Failed to add owner 2: ${JSON.stringify(res.body)}`);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.role, 'OWNER');
  });

  // 7. Admin adds second Accounting Partner to Business Alpha (Multi-Partner)
  await test('7. Admin provisions second Accounting Partner to Business Alpha', async () => {
    const res = await request(`/admin/businesses/${bizAlphaId}/users`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: creds.alphaPartner2.name,
        loginId: creds.alphaPartner2.loginId,
        email: `alpha_pt2_${suffix}@example.com`,
        phone: '9811133333',
        password: creds.alphaPartner2.password,
        role: 'ACCOUNTING_PARTNER',
      }),
    });

    assert.strictEqual(res.status, 201, `Failed to add partner 2: ${JSON.stringify(res.body)}`);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.role, 'ACCOUNTING_PARTNER');
    alphaPartner2Id = res.body.data.id;
  });

  // 8. Verify Business Alpha now has 2 Owners and 2 Partners
  await test('8. Business Alpha detail endpoint reflects 2 Owners and 2 Partners', async () => {
    const res = await request(`/admin/businesses/${bizAlphaId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.stats.totalOwners, 2);
    assert.strictEqual(res.body.data.stats.totalPartners, 2);
    assert.strictEqual(res.body.data.stats.totalUsers, 4);

    // Save partner 1 id
    const pt1 = res.body.data.partners.find((p) => p.loginId === creds.alphaPartner1.loginId);
    assert.ok(pt1);
    alphaPartner1Id = pt1.id;
  });

  // 9. Verify all 4 users authenticate through Business Portal
  await test('9. Both Owners and both Partners authenticate via Business Portal', async () => {
    // Owner 1
    const resO1 = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: creds.alphaOwner1.loginId,
        password: creds.alphaOwner1.password,
        portal: 'business',
      }),
    });
    assert.strictEqual(resO1.status, 200);
    assert.strictEqual(resO1.body.data.user.role, 'OWNER');
    alphaOwner1Token = resO1.body.data.token;

    // Owner 2
    const resO2 = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: creds.alphaOwner2.loginId,
        password: creds.alphaOwner2.password,
        portal: 'business',
      }),
    });
    assert.strictEqual(resO2.status, 200);
    assert.strictEqual(resO2.body.data.user.role, 'OWNER');
    alphaOwner2Token = resO2.body.data.token;

    // Partner 1
    const resP1 = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: creds.alphaPartner1.loginId,
        password: creds.alphaPartner1.password,
        portal: 'business',
      }),
    });
    assert.strictEqual(resP1.status, 200);
    assert.strictEqual(resP1.body.data.user.role, 'ACCOUNTING_PARTNER');
    alphaPartner1Token = resP1.body.data.token;

    // Partner 2
    const resP2 = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: creds.alphaPartner2.loginId,
        password: creds.alphaPartner2.password,
        portal: 'business',
      }),
    });
    assert.strictEqual(resP2.status, 200);
    assert.strictEqual(resP2.body.data.user.role, 'ACCOUNTING_PARTNER');
    alphaPartner2Token = resP2.body.data.token;
  });

  // 10. Owner manages Partners under their business
  await test('10. Owner lists and provisions Partner 3 via /business/partners', async () => {
    // List partners
    const listRes = await request('/business/partners', {
      headers: { Authorization: `Bearer ${alphaOwner1Token}` },
    });
    assert.strictEqual(listRes.status, 200);
    assert.strictEqual(listRes.body.success, true);
    assert.strictEqual(listRes.body.data.length, 2, 'Should have Partner 1 and Partner 2 initially');

    // Create Partner 3
    const createRes = await request('/business/partners', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alphaOwner1Token}` },
      body: JSON.stringify({
        name: creds.alphaPartner3.name,
        loginId: creds.alphaPartner3.loginId,
        email: `alpha_pt3_${suffix}@example.com`,
        phone: '9811144444',
        password: creds.alphaPartner3.password,
      }),
    });

    assert.strictEqual(createRes.status, 201, `Owner partner creation failed: ${JSON.stringify(createRes.body)}`);
    assert.strictEqual(createRes.body.success, true);
    alphaPartner3Id = createRes.body.data.id;
    assert.ok(alphaPartner3Id);
  });

  // 11. Owner updates and toggles Partner 3 status (Deactivation & Reactivation)
  await test('11. Owner updates Partner 3, deactivates them, and verifies login block', async () => {
    // Update Partner 3
    const updRes = await request(`/business/partners/${alphaPartner3Id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${alphaOwner1Token}` },
      body: JSON.stringify({
        name: 'Alpha Partner Three (Senior)',
        phone: '9811188888',
      }),
    });
    assert.strictEqual(updRes.status, 200);
    assert.strictEqual(updRes.body.data.name, 'Alpha Partner Three (Senior)');

    // Deactivate Partner 3
    const deactRes = await request(`/business/partners/${alphaPartner3Id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${alphaOwner1Token}` },
      body: JSON.stringify({ isActive: false }),
    });
    assert.strictEqual(deactRes.status, 200);
    assert.strictEqual(deactRes.body.data.isActive, false);

    // Attempt login as deactivated Partner 3 -> must be rejected with 403
    const blockLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: creds.alphaPartner3.loginId,
        password: creds.alphaPartner3.password,
        portal: 'business',
      }),
    });
    assert.strictEqual(blockLogin.status, 403, 'Deactivated account must be blocked');
    assert.strictEqual(blockLogin.body.code, 'ACCOUNT_DISABLED');

    // Reactivate Partner 3
    const reactRes = await request(`/business/partners/${alphaPartner3Id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${alphaOwner1Token}` },
      body: JSON.stringify({ isActive: true }),
    });
    assert.strictEqual(reactRes.status, 200);
    assert.strictEqual(reactRes.body.data.isActive, true);

    // Verify login succeeds now
    const okLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: creds.alphaPartner3.loginId,
        password: creds.alphaPartner3.password,
        portal: 'business',
      }),
    });
    assert.strictEqual(okLogin.status, 200, 'Reactivated user should log in successfully');
  });

  // 12. Independent per-partner permission governance
  await test('12. Independent permission configuration for Partner 1 vs Partner 2', async () => {
    // Owner grants 'sales:delete' to Partner 1
    const setP1 = await request(`/business/users/${alphaPartner1Id}/permissions`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${alphaOwner1Token}` },
      body: JSON.stringify({
        permissions: [{ code: 'sales:delete', isGranted: true }],
      }),
    });
    assert.strictEqual(setP1.status, 200);

    // Owner explicitly restricts 'sales:delete' for Partner 2
    const setP2 = await request(`/business/users/${alphaPartner2Id}/permissions`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${alphaOwner1Token}` },
      body: JSON.stringify({
        permissions: [{ code: 'sales:delete', isGranted: false }],
      }),
    });
    assert.strictEqual(setP2.status, 200);

    // Verify Partner 1 session has granted permission
    const p1Me = await request('/auth/me', {
      headers: { Authorization: `Bearer ${alphaPartner1Token}` },
    });
    assert.strictEqual(p1Me.status, 200);
    assert.ok(p1Me.body.data.permissions.includes('sales:delete'), 'Partner 1 must have sales:delete');

    // Verify Partner 2 session does NOT have sales:delete
    const p2Me = await request('/auth/me', {
      headers: { Authorization: `Bearer ${alphaPartner2Token}` },
    });
    assert.strictEqual(p2Me.status, 200);
    assert.strictEqual(p2Me.body.data.permissions.includes('sales:delete'), false, 'Partner 2 must NOT have sales:delete');
  });

  // 13. Strict Multi-Tenant Data Isolation
  await test('13. Multi-Tenant isolation: Business Alpha Owner cannot access Business Beta users', async () => {
    // Find Beta owner id
    const betaBizRes = await request(`/admin/businesses/${bizBetaId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const betaOwnerId = betaBizRes.body.data.owners[0].id;

    // Alpha Owner attempts to modify Beta user's permissions
    const illegalPermRes = await request(`/business/users/${betaOwnerId}/permissions`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${alphaOwner1Token}` },
      body: JSON.stringify({ permissions: ['inventory:read'] }),
    });
    assert.strictEqual(illegalPermRes.status, 404, 'Cross-business access must return 404 or 403');

    // Alpha Owner attempts to toggle status of Beta user
    const illegalStatusRes = await request(`/business/partners/${betaOwnerId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${alphaOwner1Token}` },
      body: JSON.stringify({ isActive: false }),
    });
    assert.strictEqual(illegalStatusRes.status, 404, 'Cross-business modification must be blocked');
  });

  // 14. Business Suspension & Reactivation
  await test('14. Business suspension disables all tenant user logins immediately', async () => {
    // Suspend Business Beta
    const suspRes = await request(`/admin/businesses/${bizBetaId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'SUSPENDED' }),
    });
    assert.strictEqual(suspRes.status, 200);
    assert.strictEqual(suspRes.body.data.status, 'SUSPENDED');

    // Beta Owner attempts to log in -> blocked with 403 BUSINESS_DISABLED
    const betaLoginBlocked = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: creds.betaOwner.loginId,
        password: creds.betaOwner.password,
        portal: 'business',
      }),
    });
    assert.strictEqual(betaLoginBlocked.status, 403);
    assert.strictEqual(betaLoginBlocked.body.code, 'BUSINESS_DISABLED');

    // Reactivate Business Beta
    const reactRes = await request(`/admin/businesses/${bizBetaId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'ACTIVE' }),
    });
    assert.strictEqual(reactRes.status, 200);
    assert.strictEqual(reactRes.body.data.status, 'ACTIVE');

    // Beta Owner can now log in
    const betaLoginOk = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: creds.betaOwner.loginId,
        password: creds.betaOwner.password,
        portal: 'business',
      }),
    });
    assert.strictEqual(betaLoginOk.status, 200, 'Reactivated business users should be allowed to log in');
  });

  // 15. Activity Logs — Admin Global & Business-Filtered with IST Timestamps
  await test('15. Admin Activity Logs: global feed, IST timestamps, business filter & sanitization', async () => {
    const res = await request('/admin/activities?limit=10', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.ok(Array.isArray(res.body.data.items), 'items must be an array');
    assert.ok(res.body.data.items.length > 0, 'Should have recorded audit activity items');

    const first = res.body.data.items[0];
    assert.ok(first.timestampIST, 'Must contain timestampIST');
    assert.ok(first.dateIST, 'Must contain dateIST');
    assert.ok(first.timeIST, 'Must contain timeIST');
    assert.strictEqual(first.yearIST, 2026, 'yearIST must be 2026');
    assert.ok(first.timestampIST.includes('IST'), 'Timestamp string must contain IST');

    // Check filter by business
    const filteredRes = await request(`/admin/activities?businessId=${bizAlphaId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(filteredRes.status, 200);
    for (const item of filteredRes.body.data.items) {
      assert.strictEqual(item.businessId, bizAlphaId, 'Filtered items must belong to Alpha');
    }

    // Check pagination structure
    assert.ok(res.body.data.pagination);
    assert.ok(typeof res.body.data.pagination.total === 'number');
    assert.ok(typeof res.body.data.pagination.totalPages === 'number');

    // Security check: passwords and secrets must never be present in metadata
    for (const item of res.body.data.items) {
      if (item.metadata) {
        const metaStr = JSON.stringify(item.metadata).toLowerCase();
        assert.strictEqual(metaStr.includes('password_hash'), false, 'Sensitive password_hash must not appear');
        assert.strictEqual(metaStr.includes('alphapartner1pass'), false, 'Plaintext password must not appear');
        assert.strictEqual(metaStr.includes('alphaowner1pass'), false, 'Plaintext password must not appear');
      }
    }
  });

  // 16. Activity Logs — Business Owner Tenant Feed with IST Timestamps
  await test('16. Business Portal Activity Feed: strictly isolated to tenant, formatted in IST', async () => {
    const res = await request('/business/activities?limit=20', {
      headers: { Authorization: `Bearer ${alphaOwner1Token}` },
    });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.ok(Array.isArray(res.body.data.items));

    for (const item of res.body.data.items) {
      assert.ok(item.timestampIST, 'Tenant log must have timestampIST');
      assert.ok(item.dateIST, 'Tenant log must have dateIST');
      assert.ok(item.timeIST, 'Tenant log must have timeIST');
      assert.strictEqual(item.yearIST, 2026);
    }
  });

  console.log('\n================================================================');
  console.log(`   SUITE COMPLETE: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runSuite().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
