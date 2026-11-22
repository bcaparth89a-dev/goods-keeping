# Goods Keeping – System Architecture & Database Design Specifications
## Version 1.1 – Production Specification & Implementation Baseline
**Project:** Goods Keeping – Multi-Tenant Business Management & Accounting Software  
**Owner:** Pronix Digital  
**Domain:** Fruit Wholesale & Commercial Trading  

---

### Project Structure (Monorepo)
- `frontend/`: Next.js 15, React 19, TypeScript, Tailwind CSS, shadcn/ui (Port 3000)
- `backend/`: Node.js, Fastify, TypeScript, Prisma ORM 6, Zod, Argon2id, Pino (Port 5000)
- `docs/`: Technical Architecture & Database Design Documentation

### Database Design (34 Models in MySQL 8.4 LTS)
1. **Platform & RBAC:** `users`, `sessions`, `businesses`, `permissions`, `roles`, `role_permissions`, `business_memberships`, `licenses`, `license_history`, `audit_logs`, `idempotency_keys`
2. **Master Data & Configuration:** `financial_years`, `invoice_sequences`, `tax_rates`, `stock_locations`, `categories`, `units`, `products`, `inventory_valuation`, `crate_types`, `customers`, `suppliers`
3. **Operations & Transactions:** `purchases`, `purchase_items`, `sales`, `sale_items`, `inventory_movements`, `damaged_stock`, `crate_transactions`
4. **General Ledger & Accounting:** `ledger_accounts`, `journal_entries`, `journal_entry_lines`, `payments`, `payment_allocations`

For full relational details, see the complete schema in `backend/prisma/schema.prisma`.

