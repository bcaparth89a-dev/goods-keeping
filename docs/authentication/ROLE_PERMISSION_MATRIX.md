# Goods Keeping — Role & Permission Matrix Specification

## 1. Role Hierarchy & Authority

| Role | Scope | Authority & Boundary |
|---|---|---|
| **`PLATFORM_ADMIN`** | Platform-Wide | Global multi-tenant oversight. Provisions new businesses, manages tenant status, inspects platform audit history. Cannot access confidential business transactions unless performing authorized platform support. |
| **`OWNER`** | Single Business | Complete financial and administrative authority within their own business. Access to all dashboards, confidential profit/loss reports, settings, employee accounts, and fine-grained permission control over Accounting Partners. |
| **`ACCOUNTING_PARTNER`** | Single Business | Restricted operational access. Authorized for daily bookkeeping, sales billing, purchase inwards, and operational expense vouchers. Restricted by default from profit/loss, margins, business settings, and permission controls. |

---

## 2. Default Permission Matrix

| Module | Permission Code | Action | Default: OWNER | Default: ACCOUNTING_PARTNER | Sensitivity |
|---|---|---|:---:|:---:|:---:|
| **Dashboard** | `dashboard:view` | view | Allowed | **Allowed** | Operational |
| **Sales** | `sales:view` | view | Allowed | **Allowed** | Operational |
| | `sales:create` | create | Allowed | **Allowed** | Operational |
| | `sales:edit` | edit | Allowed | **Allowed** | Operational |
| | `sales:delete` | delete | Allowed | **RESTRICTED** | Sensitive |
| **Purchases** | `purchases:view` | view | Allowed | **Allowed** | Operational |
| | `purchases:create` | create | Allowed | **Allowed** | Operational |
| | `purchases:edit` | edit | Allowed | **Allowed** | Operational |
| | `purchases:delete` | delete | Allowed | **RESTRICTED** | Sensitive |
| **Inventory** | `inventory:view` | view | Allowed | **Allowed** | Operational |
| | `inventory:create` | create | Allowed | **RESTRICTED** | Operational |
| | `inventory:edit` | edit | Allowed | **RESTRICTED** | Operational |
| | `inventory:delete` | delete | Allowed | **RESTRICTED** | Sensitive |
| **Expenses** | `expenses:view` | view | Allowed | **Allowed** | Operational |
| | `expenses:create` | create | Allowed | **Allowed** | Operational |
| | `expenses:edit` | edit | Allowed | **Allowed** | Operational |
| | `expenses:delete` | delete | Allowed | **RESTRICTED** | Sensitive |
| **Accounting** | `accounting:view` | view | Allowed | **Allowed** | Operational |
| | `accounting:create` | create | Allowed | **Allowed** | Operational |
| | `accounting:edit` | edit | Allowed | **RESTRICTED** | Operational |
| | `accounting:delete` | delete | Allowed | **RESTRICTED** | Sensitive |
| **Profit & Loss** | `profit_loss:view` | view | Allowed | **RESTRICTED** | **Confidential** |
| **Financial Reports** | `financial_reports:view` | view | Allowed | **RESTRICTED** | **Confidential** |
| **Settings** | `settings:view` | view | Allowed | **RESTRICTED** | Administrative |
| | `settings:edit` | edit | Allowed | **RESTRICTED** | Administrative |
| **User Management** | `users:view` | view | Allowed | **RESTRICTED** | Administrative |
| | `users:manage` | manage | Allowed | **RESTRICTED** | Administrative |
| **Permissions** | `permissions:manage` | manage | Allowed | **RESTRICTED** | Administrative |
| **Activities** | `activities:view_all` | view | Allowed | **RESTRICTED** | Audit |
| | `activities:view_own` | view | Allowed | **Allowed** | Audit |

---

## 3. Owner-Controlled Page Permission Overrides

The Business Owner can customize an Accounting Partner's access page-by-page via the **User Access & Permissions** page (`/owner/permissions`):

```
Effective Permission = (Base Role Default + Explicit Grant Overrides) - Explicit Deny Overrides
```

1. **Explicit Grant Override (`is_granted = true`)**:
   - Enables a permission normally restricted by the `ACCOUNTING_PARTNER` role (e.g., granting `profit_loss:view`).
2. **Explicit Deny Override (`is_granted = false`)**:
   - Revokes a permission normally allowed by the `ACCOUNTING_PARTNER` role (e.g., revoking `sales:create`).
3. **Immediate Real-Time Enforcement**:
   - Overrides are stored in `user_permissions` with `granted_by_user_id` and timestamp.
   - On the next API call, session resolution recalculates effective permissions from the database.
   - Access changes take effect instantly without requiring user re-login.

---

## 4. Invariance & Security Rules

1. **Deny-by-Default:** If a permission code is missing from the effective permission set, access is strictly rejected with `403 Forbidden`.
2. **No Self-Permission Modification:** Users cannot alter their own permission overrides.
3. **No Privilege Escalation:** Accounting Partners cannot access permission management APIs or grant permissions to any other user.
4. **Tenant Confinement:** Owners can only grant or revoke permissions for users within their own business.

