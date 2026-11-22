# Goods Keeping — Authentication & Session Architecture

## 1. Architectural Overview

Goods Keeping employs a modern, secure, server-side session architecture supporting two completely independent frontend applications connected to a single high-performance Fastify 5 REST API and MySQL 8.4 database:

1. **Business Portal (`apps/business`)**:
   - Host port: `3001` (Container port: `3000`).
   - Unified Common Sign-In page (`/login`) for both **Business Owners** and **Accounting Partners**.
   - Server-side role resolution and automatic routing to role-specific workspaces.
2. **Platform Admin Portal (`apps/admin`)**:
   - Host port: `3002` (Container port: `3000`).
   - Dedicated administrative sign-in gate (`/login`) restricted strictly to `PLATFORM_ADMIN`.
   - Multi-tenant business onboarding and global audit inspection.
3. **Centralized Fastify 5 API (`apps/backend`)**:
   - Host port: `5001` (Container port: `5000`).
   - Validates all requests via server-side session tokens, HTTP-only cookies, and database state.

---

## 2. Authentication Flow Diagram

```
+---------------------------------------------------------------------------------------+
|  User visits /login                                                                  |
|  Enters loginId & password                                                            |
+------------------------------------------+--------------------------------------------+
                                           |
                                           v
+---------------------------------------------------------------------------------------+
|  POST /api/auth/login                                                                 |
|  1. Rate Limit Check: Max 5 failed attempts per loginId / IP in 15 minutes           |
|  2. User Lookup: Query users WHERE login_id = ?                                       |
|  3. Password Verification: argon2.verify(user.password_hash, plain_password)          |
|  4. Status Verification: user.is_active && user.business.is_active                   |
|  5. Portal Gate Verification:                                                         |
|     - admin portal -> requires PLATFORM_ADMIN                                        |
|     - business portal -> requires OWNER or ACCOUNTING_PARTNER                        |
+------------------------------------------+--------------------------------------------+
                                           |
                                           v
+---------------------------------------------------------------------------------------+
|  Session Creation & Cookie Delivery                                                   |
|  1. Generate 32-byte cryptographically secure random token                            |
|  2. Compute SHA-256 tokenHash = sha256(raw_token)                                    |
|  3. Store in sessions table: token_hash, user_id, business_id, portal, expires_at    |
|  4. Set HTTP-only Cookie:                                                             |
|     - Business Portal: gk_business_session (Path=/, HttpOnly, SameSite=Lax)           |
|     - Admin Portal: gk_admin_session (Path=/, HttpOnly, SameSite=Lax)                 |
|  5. Record USER_LOGIN audit log                                                       |
|  6. Return user profile, effective permissions, and redirect target:                 |
|     - PLATFORM_ADMIN     -> /admin/dashboard                                         |
|     - OWNER              -> /owner/dashboard                                         |
|     - ACCOUNTING_PARTNER -> /partner/dashboard                                       |
+---------------------------------------------------------------------------------------+
```

---

## 3. Session Security Mechanisms

| Security Feature | Implementation Detail | Protection Target |
|---|---|---|
| **Password Hashing** | Argon2id (`$argon2id$v=19$m=65536,t=3,p=4`) | GPU/ASIC rainbow table & brute-force cracking |
| **Token Storage** | Only SHA-256 hashes stored in database | Database breach token reuse |
| **Cookie Flags** | `HttpOnly=true`, `SameSite=Lax`, `Secure` (in prod) | XSS token theft & CSRF attacks |
| **Brute-Force Shield** | `login_attempts` logging, max 5 failures per 15 min | Credential stuffing & dictionary attacks |
| **Active Revocation** | `is_revoked=true` on logout or password reset | Stale session reuse after logout |
| **Password Reset** | Short-lived (1 hr) single-use hashed reset tokens | Account takeover via reset links |

---

## 4. Multi-Tenant Business Isolation

Every authenticated business session carries an immutable `businessId`. The backend enforces tenant isolation at the middleware and query level:

- **`requireBusinessAccess(targetBusinessId)`**: Rejects any request where `session.businessId !== targetBusinessId` with `403 ForbiddenTenantError`.
- **Database Query Filtering**: Every Prisma query targeting business entities automatically binds `WHERE business_id = session.businessId`.
- **Cross-Tenant Protection**: An Owner or Accounting Partner from Organization A can never inspect, modify, or query records from Organization B.
- **Deactivation Lockdown**: Setting `business.is_active = false` immediately locks out all users belonging to that business upon their next request.

