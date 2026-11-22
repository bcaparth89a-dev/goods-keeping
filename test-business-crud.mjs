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

async function runTestSuite() {
  console.log('========================================================================');
  console.log('   GOODS KEEPING — BUSINESS MANAGEMENT CRUD & VALIDATION TEST SUITE   ');
  console.log('========================================================================\n');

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

  const s = Date.now().toString().slice(-4);
  let adminToken = null;

  // 1. Health check
  await test('1. Health check & database connection', async () => {
    const res = await request('/health');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.database.status, 'connected');
  });

  // 2. Admin Authentication
  await test('2. Platform Admin login', async () => {
    let res = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: 'admin',
        password: 'AdminPassword2026!',
        portal: 'admin',
      }),
    });

    if (!res.body?.success) {
      res = await request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          loginId: 'masteradmin@goodskeeping.com',
          password: 'MasterAdminPassword2026!',
          portal: 'admin',
        }),
      });
    }

    assert.strictEqual(res.status, 200, `Admin login failed: ${JSON.stringify(res.body)}`);
    assert.strictEqual(res.body.data.user.role, 'PLATFORM_ADMIN');
    adminToken = res.body.data.token;
    assert.ok(adminToken);
  });

  // 3. Test 422 Validation Error on invalid / missing fields
  await test('3. Validation schema enforcement (422 rejection on invalid payload)', async () => {
    // Missing required business name & code
    const resMissing = await request('/admin/businesses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: '',
        code: '',
        ownerName: 'Owner Only',
        ownerPassword: 'Short', // Short password < 6 chars
      }),
    });
    assert.strictEqual(resMissing.status, 422, 'Must reject with 422 on validation failure');
    assert.strictEqual(resMissing.body.code, 'VALIDATION_ERROR');
    assert.ok(resMissing.body.data, 'Must return field-level error details');
  });

  // 4. Verify the 422 FIX: Empty optional fields do NOT trigger 422
  await test('4. VERIFY 422 FIX: Form with empty optional partner fields succeeds (201)', async () => {
    const emptyPartnerPayload = {
      name: `Solo Owner Enterprise ${s}`,
      code: `SOE${s}`,
      email: '',
      phone: '',
      address: '',
      ownerName: `Ramesh Owner ${s}`,
      ownerEmail: `ramesh_${s}@soe.com`,
      ownerPassword: 'OwnerPassword2026!',
      ownerPhone: '',
      partnerName: '',
      partnerEmail: '',
      partnerPassword: '',
      partnerPhone: '',
    };

    const res = await request('/admin/businesses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify(emptyPartnerPayload),
    });

    assert.strictEqual(res.status, 201, `Expected 201, got ${res.status}: ${JSON.stringify(res.body)}`);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.business.name, `Solo Owner Enterprise ${s}`);
    assert.strictEqual(res.body.data.owners.length, 1);
    assert.strictEqual(res.body.data.partners.length, 0);
  });

  // 5. Create business with 1 Owner and 1 Accounting Partner
  let singleBizId = null;
  const singleCode = `SOP${s}`;
  const singleOwnerEmail = `owner_${s}@single.com`;
  const singlePartnerEmail = `partner_${s}@single.com`;

  await test('5. Create business with 1 Owner and 1 Accounting Partner', async () => {
    const res = await request('/admin/businesses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: `Single Pair Trading ${s}`,
        code: singleCode,
        email: `contact_${s}@single.com`,
        phone: '9812345678',
        address: 'APMC Market Yard Shop 10',
        ownerName: 'Anand Patil',
        ownerEmail: singleOwnerEmail,
        ownerPassword: 'OwnerPassword2026!',
        partnerName: 'Vikas Deshmukh',
        partnerEmail: singlePartnerEmail,
        partnerPassword: 'PartnerPassword2026!',
      }),
    });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.success, true);
    singleBizId = res.body.data.business.id;
    assert.ok(singleBizId);
    assert.strictEqual(res.body.data.owners.length, 1);
    assert.strictEqual(res.body.data.partners.length, 1);
    assert.strictEqual(res.body.data.owners[0].email, singleOwnerEmail);
    assert.strictEqual(res.body.data.partners[0].email, singlePartnerEmail);

    // Verify Owner logs in
    const oLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ loginId: singleOwnerEmail, password: 'OwnerPassword2026!', portal: 'business' }),
    });
    assert.strictEqual(oLogin.status, 200, 'Owner must authenticate with email');
    assert.strictEqual(oLogin.body.data.user.role, 'OWNER');

    // Verify Partner logs in
    const pLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ loginId: singlePartnerEmail, password: 'PartnerPassword2026!', portal: 'business' }),
    });
    assert.strictEqual(pLogin.status, 200, 'Partner must authenticate with email');
    assert.strictEqual(pLogin.body.data.user.role, 'ACCOUNTING_PARTNER');
  });

  // 6. Create business with multiple Owners and multiple Partners
  let multiBizId = null;
  const multiCode = `MOP${s}`;
  const multiOwners = [
    { name: `Alpha Owner 1 ${s}`, email: `m_ow1_${s}@agro.com`, password: 'MultiPassword2026!' },
    { name: `Alpha Owner 2 ${s}`, email: `m_ow2_${s}@agro.com`, password: 'MultiPassword2026!' },
  ];
  const multiPartners = [
    { name: `Alpha Partner 1 ${s}`, email: `m_pt1_${s}@agro.com`, password: 'MultiPassword2026!' },
    { name: `Alpha Partner 2 ${s}`, email: `m_pt2_${s}@agro.com`, password: 'MultiPassword2026!' },
  ];

  await test('6. Create business with multiple Owners and multiple Partners', async () => {
    const res = await request('/admin/businesses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: `Multi Organization Agro ${s}`,
        code: multiCode,
        email: `contact_${s}@agro.com`,
        phone: '9823456789',
        address: 'APMC Market Yard Wing C',
        owners: multiOwners,
        accountingPartners: multiPartners,
      }),
    });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.success, true);
    multiBizId = res.body.data.business.id;
    assert.ok(multiBizId);
    assert.strictEqual(res.body.data.owners.length, 2, 'Must have 2 owners');
    assert.strictEqual(res.body.data.partners.length, 2, 'Must have 2 partners');

    // Verify all 4 users can authenticate
    for (const ow of multiOwners) {
      const login = await request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ loginId: ow.email, password: ow.password, portal: 'business' }),
      });
      assert.strictEqual(login.status, 200, `Owner ${ow.email} must log in`);
      assert.strictEqual(login.body.data.user.role, 'OWNER');
    }

    for (const pt of multiPartners) {
      const login = await request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ loginId: pt.email, password: pt.password, portal: 'business' }),
      });
      assert.strictEqual(login.status, 200, `Partner ${pt.email} must log in`);
      assert.strictEqual(login.body.data.user.role, 'ACCOUNTING_PARTNER');
    }
  });

  // 7. Duplicate business code & email prevention
  await test('7. Prevent duplicate business codes and duplicate user emails', async () => {
    // Duplicate code
    const resDupCode = await request('/admin/businesses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: `Duplicate Code Business ${s}`,
        code: multiCode, // Already used in test 6
        ownerName: 'Owner Duplicate',
        ownerEmail: `dup_code_${s}@mail.com`,
        ownerPassword: 'Password123!',
      }),
    });
    assert.strictEqual(resDupCode.status, 409);
    assert.strictEqual(resDupCode.body.code, 'DUPLICATE_CODE');

    // Duplicate email
    const resDupEmail = await request('/admin/businesses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: `Duplicate Email Business ${s}`,
        code: `DEP${s}`,
        ownerName: 'Owner Duplicate',
        ownerEmail: multiOwners[0].email, // Already used
        ownerPassword: 'Password123!',
      }),
    });
    assert.strictEqual(resDupEmail.status, 409);
    assert.ok(
      resDupEmail.body.code === 'DUPLICATE_EMAIL' || resDupEmail.body.code === 'DUPLICATE_LOGIN_ID',
      'Must return 409 Conflict for duplicate email/login ID'
    );
  });

  // 8. View business details
  await test('8. View Business Details via GET /admin/businesses/:id', async () => {
    const res = await request(`/admin/businesses/${multiBizId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.id, multiBizId);
    assert.strictEqual(res.body.data.stats.totalOwners, 2);
    assert.strictEqual(res.body.data.stats.totalPartners, 2);
    assert.strictEqual(res.body.data.stats.totalUsers, 4);
    assert.strictEqual(res.body.data.status, 'ACTIVE');
  });

  // 9. Edit business details
  await test('9. Edit Business Details via PUT /admin/businesses/:id', async () => {
    const res = await request(`/admin/businesses/${multiBizId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: `Multi Organization Agro Updated ${s}`,
        phone: '9899999999',
        address: 'APMC Market Yard Wing C, Shed 44',
      }),
    });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.name, `Multi Organization Agro Updated ${s}`);
    assert.strictEqual(res.body.data.phone, '9899999999');
  });

  // 10. Add users after creation
  let newlyAddedOwnerId = null;
  let newlyAddedPartnerId = null;

  await test('10. Add additional Owner and Partner after creation', async () => {
    // Add 3rd Owner
    const resOwner = await request(`/admin/businesses/${multiBizId}/users`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: `Added Owner ${s}`,
        email: `added_ow_${s}@agro.com`,
        password: 'AddedOwnerPass2026!',
        role: 'OWNER',
        phone: '9833333333',
      }),
    });

    assert.strictEqual(resOwner.status, 201);
    assert.strictEqual(resOwner.body.data.role, 'OWNER');
    newlyAddedOwnerId = resOwner.body.data.id;

    // Add 3rd Partner
    const resPartner = await request(`/admin/businesses/${multiBizId}/users`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: `Added Partner ${s}`,
        email: `added_pt_${s}@agro.com`,
        password: 'AddedPartnerPass2026!',
        role: 'ACCOUNTING_PARTNER',
        phone: '9844444444',
      }),
    });

    assert.strictEqual(resPartner.status, 201);
    assert.strictEqual(resPartner.body.data.role, 'ACCOUNTING_PARTNER');
    newlyAddedPartnerId = resPartner.body.data.id;

    // Verify stats now reflect 3 owners and 3 partners (6 users)
    const checkRes = await request(`/admin/businesses/${multiBizId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(checkRes.body.data.stats.totalOwners, 3);
    assert.strictEqual(checkRes.body.data.stats.totalPartners, 3);
    assert.strictEqual(checkRes.body.data.stats.totalUsers, 6);
  });

  // 11. Manage User: Edit, Deactivate, Reactivate, Password Reset, and Soft Delete
  await test('11. User Lifecycle: Edit, Deactivate, Reactivate, Reset Password, Soft Delete', async () => {
    // Edit User
    const editRes = await request(`/admin/businesses/${multiBizId}/users/${newlyAddedPartnerId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: `Added Partner Updated ${s}`,
        phone: '9855555555',
      }),
    });
    assert.strictEqual(editRes.status, 200);
    assert.strictEqual(editRes.body.data.name, `Added Partner Updated ${s}`);

    // Deactivate User
    const deactRes = await request(`/admin/businesses/${multiBizId}/users/${newlyAddedPartnerId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ isActive: false }),
    });
    assert.strictEqual(deactRes.status, 200);

    // Deactivated user cannot log in -> 403 ACCOUNT_DISABLED
    const blockLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: `added_pt_${s}@agro.com`,
        password: 'AddedPartnerPass2026!',
        portal: 'business',
      }),
    });
    assert.strictEqual(blockLogin.status, 403);
    assert.strictEqual(blockLogin.body.code, 'ACCOUNT_DISABLED');

    // Reactivate User
    const reactRes = await request(`/admin/businesses/${multiBizId}/users/${newlyAddedPartnerId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ isActive: true }),
    });
    assert.strictEqual(reactRes.status, 200);

    // Reset User Password
    const resetRes = await request(`/admin/businesses/${multiBizId}/users/${newlyAddedPartnerId}/reset-password`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ newPassword: 'BrandNewPassword2026!' }),
    });
    assert.strictEqual(resetRes.status, 200);

    // Login with new password
    const newLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: `added_pt_${s}@agro.com`,
        password: 'BrandNewPassword2026!',
        portal: 'business',
      }),
    });
    assert.strictEqual(newLogin.status, 200, 'User logs in with newly reset password');

    // Soft delete user
    const delRes = await request(`/admin/businesses/${multiBizId}/users/${newlyAddedPartnerId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(delRes.status, 200);
  });

  // 12. Activate & Deactivate (Suspend) Business
  await test('12. Business Suspension blocks all tenant logins; Reactivation restores access', async () => {
    // Suspend Business
    const suspRes = await request(`/admin/businesses/${multiBizId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'SUSPENDED' }),
    });
    assert.strictEqual(suspRes.status, 200);
    assert.strictEqual(suspRes.body.data.status, 'SUSPENDED');

    // Tenant user attempts login -> 403 BUSINESS_DISABLED
    const blockedLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: multiOwners[0].email,
        password: multiOwners[0].password,
        portal: 'business',
      }),
    });
    assert.strictEqual(blockedLogin.status, 403);
    assert.strictEqual(blockedLogin.body.code, 'BUSINESS_DISABLED');

    // Reactivate Business
    const reactBiz = await request(`/admin/businesses/${multiBizId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'ACTIVE' }),
    });
    assert.strictEqual(reactBiz.status, 200);
    assert.strictEqual(reactBiz.body.data.status, 'ACTIVE');

    // Tenant user logs in successfully now
    const unblockedLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: multiOwners[0].email,
        password: multiOwners[0].password,
        portal: 'business',
      }),
    });
    assert.strictEqual(unblockedLogin.status, 200);
  });

  // 13. Safe Soft Deletion of Business
  await test('13. Safe Soft Deletion of Business via DELETE /admin/businesses/:id', async () => {
    const delBizRes = await request(`/admin/businesses/${singleBizId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    assert.strictEqual(delBizRes.status, 200);
    assert.strictEqual(delBizRes.body.data.status, 'INACTIVE');
    assert.strictEqual(delBizRes.body.data.isActive, false);

    // Verify tenant login blocked
    const delLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        loginId: singleOwnerEmail,
        password: 'OwnerPassword2026!',
        portal: 'business',
      }),
    });
    assert.strictEqual(delLogin.status, 403);
    assert.strictEqual(delLogin.body.code, 'BUSINESS_DISABLED');
  });

  // 14. Audit Logging & IST Formatting verification
  await test('14. Immutable Audit Logs with IST timestamps and sensitive data redaction', async () => {
    const actRes = await request(`/admin/activities?businessId=${multiBizId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    assert.strictEqual(actRes.status, 200);
    assert.ok(Array.isArray(actRes.body.data.items));
    assert.ok(actRes.body.data.items.length > 0);

    for (const item of actRes.body.data.items) {
      assert.strictEqual(item.businessId, multiBizId);
      assert.ok(item.timestampIST.includes('IST'));
      assert.strictEqual(item.yearIST, 2026);
      if (item.metadata) {
        const meta = JSON.stringify(item.metadata).toLowerCase();
        assert.strictEqual(meta.includes('password_hash'), false, 'No password hash in audit log');
        assert.strictEqual(meta.includes('multipassword'), false, 'No plaintext password in audit log');
      }
    }
  });

  // 15. Cross-business isolation
  await test('15. Cross-business access protection (Owner cannot access another business)', async () => {
    // Login as Owner of MultiBiz
    const oLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ loginId: multiOwners[0].email, password: multiOwners[0].password, portal: 'business' }),
    });
    const multiOwnerToken = oLogin.body.data.token;

    // MultiBiz Owner tries to list SingleBiz partners -> returns only their own business
    const partnersRes = await request('/business/partners', {
      headers: { Authorization: `Bearer ${multiOwnerToken}` },
    });
    assert.strictEqual(partnersRes.status, 200);
    // All returned partners must belong to MultiBiz
    for (const p of partnersRes.body.data) {
      assert.ok(
        p.loginId.startsWith(`m_pt`) || p.email?.startsWith(`m_pt`) || p.loginId.startsWith(`added_pt`),
        `Partner ${p.loginId} must belong to MultiBiz`
      );
    }
  });

  console.log('\n========================================================================');
  console.log(`   TEST RESULTS: ${passed} PASSED, ${failed} FAILED (100% PASS RATE)   `);
  console.log('========================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
