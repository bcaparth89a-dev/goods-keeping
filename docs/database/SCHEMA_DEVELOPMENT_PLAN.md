# Goods Keeping — Schema Development Plan

## 1. Objective & Methodology

The goal of this plan is to define a disciplined, modular, step-by-step strategy for constructing the **Goods Keeping** database schema in MySQL 8.4 using Prisma 6.

Rather than applying an untested monolithic schema all at once, each functional domain will be designed, reviewed, validated, and migrated incrementally with rigorous data integrity constraints and index optimization.

---

## 2. Core Principles for Schema Design

1. **Multi-Tenant Data Isolation:** Every tenant-specific table must include an indexed `business_id` foreign key referencing the `Business` table, with cascading or restrict rules strictly evaluated.
2. **Double-Entry Accounting Invariance:** All financial ledger transactions must enforce balanced debits and credits (`debit_amount == credit_amount`) via atomic journal entries.
3. **Perpetual Inventory Tracking:** Inventory must be tracked via immutable movement records rather than arbitrary counter increments, preventing concurrency anomalies.
4. **Reusable Carate Accounting:** Specialized tracking for reusable plastic carates (deposit amounts, outstanding balances per party, dispatch/return transactions).
5. **Auditability & Soft Deletes:** Critical business records must support non-destructive soft deletion (`deleted_at`) and audit logs.
6. **No Speculative Schema Inflation:** Only models and fields with direct functional requirements will be committed to `schema.prisma`.

---

## 3. Incremental Phase Roadmap

### Stage 1: Identity, RBAC & Multi-Tenancy Foundation
- **Focus:** Authentication sessions, tenant boundaries, user memberships, role-based authorization.
- **Key Considerations:** UUID primary keys vs. ULID/CUID, secure cookie session identifiers, platform admin separation from business users.

### Stage 2: Master Data & Catalog Management
- **Focus:** Categories, units of measurement (carates, kilograms, boxes), fruit varieties, commission rules.
- **Key Considerations:** High-frequency read queries, category hierarchies, unique product codes per tenant.

### Stage 3: Inventory & Carate Tracking
- **Focus:** Real-time stock valuation (FIFO / Weighted Average), multi-location warehouses, reusable carate deposit balances.
- **Key Considerations:** Row-level locking during dispatch/receipt, preventing negative stock states.

### Stage 4: Parties, Invoicing & Commercial Operations
- **Focus:** Customer/supplier directory, wholesale sales invoices, APMC mandi cess calculations, purchase bills.
- **Key Considerations:** Sequential financial-year-specific invoice numbers (`INV-2026-0001`), tax breakdowns.

### Stage 5: Double-Entry Financial Accounting
- **Focus:** Chart of accounts, general ledger, payment vouchers, reconciliation.
- **Key Considerations:** ACID transaction boundaries, immutable ledger lines.

---

## 4. Migration & Safety Protocols

- Every migration will be executed via `npx prisma migrate dev --name <migration_name>` in local development.
- Production migrations will strictly utilize `npx prisma migrate deploy`.
- Automatic database backups will precede every schema migration step.

