# Goods Keeping — Security Implementation Specification

## 1. Password Security with Argon2id

Passwords are cryptographically hashed using **Argon2id**, the winner of the Password Hashing Competition (PHC) and the gold standard recommended by OWASP:

- **Algorithm:** `argon2id` (v19)
- **Memory Cost (`m`):** 65536 KiB (64 MiB)
- **Time Cost (`t`):** 3 iterations
- **Parallelism (`p`):** 4 threads
- **Salt:** Automatically generated 16-byte cryptographically secure random salt per hash.

```typescript
// Hash implementation
const passwordHash = await argon2.hash(plainPassword, { type: argon2.argon2id });

// Verification implementation
const isValid = await argon2.verify(user.passwordHash, plainPassword);
```

---

## 2. Server-Side Session Token Cryptography

1. **Token Generation:** 32-byte cryptographically secure pseudorandom token via `crypto.randomBytes(32).toString('hex')` (256 bits of entropy).
2. **Token Storage:** Raw tokens are **never stored** in the database. Only their SHA-256 cryptographic digest is stored:
   ```typescript
   const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
   ```
   *Impact:* Even in the event of an unauthorized database dump, session tokens cannot be forged or replayed.
3. **Session Revocation:** Logout, password reset, or admin suspension updates `is_revoked = true` and `revoked_at = NOW()`, instantly invalidating the token.

---

## 3. Cookie Configuration & Transport Security

Session tokens are transmitted exclusively via HTTP-only cookies:

| Attribute | Value | Security Impact |
|---|---|---|
| `HttpOnly` | `true` | Prevents JavaScript read access (`document.cookie`), mitigating XSS token extraction. |
| `SameSite` | `Lax` | Protects against Cross-Site Request Forgery (CSRF) on cross-origin requests. |
| `Secure` | `true` in production | Transmitted only over encrypted TLS (HTTPS) connections. |
| `Path` | `/` | Confined to the application root. |
| `Max-Age` | 7 days | Automatic expiration of inactive sessions. |

---

## 4. Rate Limiting & Brute-Force Defense

- Every login attempt (successful or failed) is recorded in `login_attempts` with `login_id`, `ip_address`, `user_agent`, and timestamp.
- If **5 failed attempts** occur for a given `login_id` or IP within a rolling **15-minute window**, the account is temporarily throttled:
  ```json
  {
    "success": false,
    "error": "Too many failed login attempts. Please try again after 15 minutes.",
    "code": "RATE_LIMITED"
  }
  ```
- Failed attempts generate high-priority `LOGIN_RATE_LIMITED` audit logs.

---

## 5. Security Middleware Hierarchy

The backend implements layered, reusable authorization middleware:

```
Request Incoming
       │
       ▼
[requireAuthentication]
       │ Validates session token hash, expiration, revocation & user active status
       ▼
[requirePlatformAdmin]      or      [requireBusinessUser]
Ensures PLATFORM_ADMIN role          Ensures valid businessId & business.is_active
                                            │
                                            ▼
                               [requireBusinessAccess(id)]
                               Enforces cross-tenant isolation
                                            │
                                            ▼
                               [requirePermission(code)]
                               Evaluates (Base Role + Overrides)
                               Denies by default if missing
```

---

## 6. Audit Logging Sanitization

The `recordActivity` service enforces strict data cleansing before persisting metadata into `audit_logs`:
- Sensitive keys (`password`, `passwordHash`, `token`, `secret`, `authorization`, `creditCard`, `cvv`, `pin`) are recursively redacted to `[REDACTED]`.
- Raw financial balances, profit figures, and credentials never appear in activity metadata.
- Audit records are immutable (no update or delete APIs exist for audit history).

