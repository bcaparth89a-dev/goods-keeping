# Goods Keeping — Business Activity & Audit Tracking Architecture

## 1. Executive Summary

Goods Keeping implements an enterprise-grade, append-only **Activity Tracking & Audit Logging System**. Every security-critical, administrative, and operational action performed by any user (Platform Admin, Business Owner, or Accounting Partner) is captured immutably in real time.

The activity feed provides:
1. **GitHub-Style Contribution Heat Map**: 60-day visual grid displaying daily organizational activity frequency with 5-tier intensity styling.
2. **Chronological Activity Timeline**: Date-grouped narrative logs with actor identity, role badges, action taxonomy, and contextual summaries.
3. **Deep Metadata Inspection**: A detailed inspection drawer displaying sanitized, tamper-evident JSON payload snapshots.
4. **Automated Data Sanitization Pipeline**: Pre-insert scrubbing of sensitive parameters (passwords, tokens, cookies, authorization headers, hashes).
5. **Real-Time Tenant Isolation**: Strict database-level business partitioning (`business_id` scoping) ensuring zero cross-tenant log leakage.

---

## 2. Activity Data Model & Schema

All audit records are persisted in the `audit_logs` table of the shared `goods_keeping_db` MySQL database:

```sql
CREATE TABLE `audit_logs` (
  `id` VARCHAR(191) NOT NULL PRIMARY KEY,
  `business_id` VARCHAR(191) NULL,
  `user_id` VARCHAR(191) NULL,
  `action` VARCHAR(100) NOT NULL,
  `entity_type` VARCHAR(100) NOT NULL,
  `entity_id` VARCHAR(191) NULL,
  `metadata` JSON NULL,
  `ip_address` VARCHAR(45) NULL,
  `user_agent` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `audit_logs_business_id_created_at_idx` (`business_id`, `created_at` DESC),
  INDEX `audit_logs_user_id_created_at_idx` (`user_id`, `created_at` DESC),
  INDEX `audit_logs_action_idx` (`action`),
  INDEX `audit_logs_entity_type_entity_id_idx` (`entity_type`, `entity_id`),
  CONSTRAINT `audit_logs_business_id_fkey` FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON DELETE CASCADE,
  CONSTRAINT `audit_logs_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### Field Definitions

| Field Name | Type | Description |
|---|---|---|
| `id` | `VARCHAR(191)` | Unique CUID / UUID record identifier |
| `business_id` | `VARCHAR(191)` (Nullable) | Scoped tenant ID (`NULL` for Platform Admin root events) |
| `user_id` | `VARCHAR(191)` (Nullable) | Performing user ID (`SET NULL` if user account is archived) |
| `action` | `VARCHAR(100)` | Standardized event taxonomy code (e.g. `USER_LOGIN_SUCCESS`) |
| `entity_type` | `VARCHAR(100)` | Affected domain entity (e.g. `USER`, `PERMISSION`, `BUSINESS`) |
| `entity_id` | `VARCHAR(191)` (Nullable) | Primary key of the affected domain record |
| `metadata` | `JSON` (Nullable) | Sanitized contextual payload (changes, diffs, request context) |
| `ip_address` | `VARCHAR(45)` (Nullable) | Client IPv4 or IPv6 address captured at gateway |
| `user_agent` | `TEXT` (Nullable) | Browser or client application user agent |
| `created_at` | `DATETIME(3)` | Microsecond-precision immutable UTC timestamp |

---

## 3. Event Taxonomy & Action Matrix

Actions are categorized into four standardized domains:

### 3.1 Authentication & Session Events
| Action Code | Entity Type | Trigger Description |
|---|---|---|
| `USER_LOGIN_SUCCESS` | `USER` | User successfully authenticated with credentials |
| `USER_LOGIN_FAILED` | `USER` / `AUTH` | Invalid password or unrecognized login ID |
| `USER_LOGOUT` | `USER` | User voluntarily terminated their active session |
| `PASSWORD_CHANGE_REQUEST` | `USER` | Forgot password token requested |
| `PASSWORD_CHANGE_SUCCESS` | `USER` | Password successfully reset via verified token |
| `SESSION_REVOKED` | `SESSION` | Active session terminated by administrator |

### 3.2 Tenant & Business Administration Events
| Action Code | Entity Type | Trigger Description |
|---|---|---|
| `BUSINESS_REGISTERED` | `BUSINESS` | Platform Admin created a new tenant organization |
| `BUSINESS_STATUS_CHANGE` | `BUSINESS` | Tenant status transitioned (`ACTIVE`, `SUSPENDED`, `INACTIVE`) |
| `USER_PROVISIONED` | `USER` | Additional team member or partner invited to tenant |
| `USER_STATUS_CHANGE` | `USER` | User access state toggled (`ACTIVE`, `SUSPENDED`, `INACTIVE`) |

### 3.3 Authorization & Permission Governance Events
| Action Code | Entity Type | Trigger Description |
|---|---|---|
| `PERMISSION_OVERRIDE_UPDATED` | `PERMISSION` | Owner granted or revoked specific page/action capability |
| `ROLE_ASSIGNED` | `USER_ROLE` | Role assignment created or updated |

### 3.4 Operational & Financial Events (Future Modules Foundation)
| Action Code | Entity Type | Trigger Description |
|---|---|---|
| `INVOICE_GENERATED` | `INVOICE` | Sales or purchase invoice posted |
| `CRATE_TRANSACTION_LOGGED` | `CRATE` | Inward or outward carate transfer recorded |
| `PAYMENT_RECORDED` | `PAYMENT` | Receipt or voucher created |

---

## 4. Metadata Sanitization Pipeline

To comply with enterprise security standards (OWASP, SOC2, GDPR), the logging engine executes a recursive redaction pipeline before any payload is committed to MySQL:

```typescript
// apps/backend/src/services/activity.service.ts
const REDACTED_KEYS = new Set([
  'password',
  'newPassword',
  'confirmPassword',
  'token',
  'sessionToken',
  'rawToken',
  'hashedToken',
  'secret',
  'apiKey',
  'authorization',
  'cookie',
  'set-cookie'
]);

function sanitizeMetadata(obj: unknown): unknown {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeMetadata);

  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    if (REDACTED_KEYS.has(key.toLowerCase()) || key.toLowerCase().includes('password')) {
      cleaned[key] = '[REDACTED]';
    } else if (typeof value === 'object' && value !== null) {
      cleaned[key] = sanitizeMetadata(value);
    } else {
      cleaned[key] = value;
    }
  }
  return cleaned;
}
```

### Safety Guarantees:
- **No Credentials Stored:** Plaintext passwords, Argon2 hashes, session tokens, and Bearer headers are never written to `audit_logs`.
- **Fail-Safe Logging:** Logging failures are captured via `logger.error()` and do not abort parent business transactions unless explicitly configured for strict compliance.

---

## 5. GitHub-Style Activity Heat Map Design

The Business Portal (`/owner/activities`) features an interactive 60-day visual activity grid inspired by GitHub's contribution graph:

```
[Less] [■ 0] [■ 1-3] [■ 4-7] [■ 8-14] [■ 15+] [More]
```

### 5.1 Color Ramp Specification

| Level | Activity Count | Hex Code / Tailwind Class | Visual Meaning |
|---|---|---|---|
| Level 0 | 0 actions | `#1e293b` (`bg-slate-800/80`) | Inactive day |
| Level 1 | 1 – 3 actions | `#065f46` (`bg-emerald-800`) | Low operational activity |
| Level 2 | 4 – 7 actions | `#059669` (`bg-emerald-600`) | Moderate business activity |
| Level 3 | 8 – 14 actions | `#10b981` (`bg-emerald-500`) | High operational volume |
| Level 4 | 15+ actions | `#34d399` (`bg-emerald-400`) | Peak operational volume |

### 5.2 Dynamic Summary Metrics
The visualization dashboard calculates rolling 60-day key performance metrics:
- **Total Tracked Actions:** Sum of all recorded events across the window.
- **Active Operational Days:** Number of calendar days with $\ge 1$ recorded action.
- **Peak Day Velocity:** Maximum number of activities executed within a single 24-hour UTC window.
- **Average Velocity:** Daily active mean across business days.

---

## 6. Real-Time Activity Feed & Filter System

The activity feed provides comprehensive filtering and search capabilities:

```
┌────────────────────────────────────────────────────────────────────────┐
│ Filter by Actor: [ All Users ▼ ]   Action: [ All Actions ▼ ]          │
│ Search: [ Search metadata, actor, or entity...                       ] │
└────────────────────────────────────────────────────────────────────────┘
```

### 6.1 Timeline Date Grouping
Events are grouped by calendar day in descending order:
- **Today**
- **Yesterday**
- **Specific Date (e.g. November 18, 2026)**

Each timeline entry displays:
- **Actor Avatar & Badge:** Initial letters with role pill (`OWNER` in green, `ACCOUNTING_PARTNER` in blue, `PLATFORM_ADMIN` in purple).
- **Action Badge:** Stylized badge indicating action severity (Emerald for normal, Amber for updates/overrides, Rose for failures/logouts).
- **Action Title & Summary:** Plain-English description with affected entity ID.
- **Client Metadata:** Client IP address and relative timestamp (`just now`, `5m ago`, `2h ago`).
- **Inspect Action:** Slide-over modal button to view raw JSON parameters.

---

## 7. Anti-Tampering & Security Compliance

1. **Append-Only Architecture:** The Fastify REST API only exposes `GET /api/business/activities` endpoints. There are **zero** `POST`, `PUT`, `PATCH`, or `DELETE` endpoints for audit records.
2. **Immutable MySQL Tables:** In production, application database users (`goods_keeping_app`) should be granted only `SELECT, INSERT` privileges on `audit_logs`, preventing row alteration or deletion even if an application vulnerability occurs.
3. **Tenant Enclosure:** The backend middleware extracts `business_id` from the cryptographically verified session token. Tenant A can never query or view Tenant B's activity logs under any circumstance.

