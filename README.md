# Goods Keeping – Multi-Tenant Business Management & Accounting Software
> **Developed by Pronix Digital**  
> *Enterprise-Grade Accounting, Inventory Flow, Lot Allocation, and Crate Management for Fruit Wholesalers, Commission Agents (Adatya), and Commercial Traders.*

---

## 📋 Table of Contents
1. [Overview & Domain Context](#-overview--domain-context)
2. [Monorepo Architecture](#-monorepo-architecture)
3. [Technology Stack](#-technology-stack)
4. [Subdomain & Portal Separation](#-subdomain--portal-separation)
5. [Database Schema & Data Models](#-database-schema--data-models)
6. [Database Migrations & Patches (001–010)](#-database-migrations--patches-001010)
7. [Core Business Workflows & Features](#-core-business-workflows--features)
   - [Dual Unit & Pricing Basis (Quantity vs. Weight)](#1-dual-unit--pricing-basis-quantity-vs-weight)
   - [Lot-Based FIFO Inventory Engine](#2-lot-based-fifo-inventory-engine)
   - [Carate (Crate) Tracking & Ledger](#3-carate-crate-tracking--ledger)
   - [Double-Entry Financial Vouchers (Aavak / Javak)](#4-double-entry-financial-vouchers-aavak--javak)
   - [Balance Items & Wastage Loss Tracking](#5-balance-items--wastage-loss-tracking)
   - [Secure Transaction Edit Verification](#6-secure-transaction-edit-verification)
   - [Granular Partner Tab Access & RBAC](#7-granular-partner-tab-access--rbac)
   - [GitHub-Style Activity Contribution Heat Map](#8-github-style-activity-contribution-heat-map)
   - [Rapid Keyboard-First Data Entry](#9-rapid-keyboard-first-data-entry)
   - [Multilingual Support (English & Gujarati)](#10-multilingual-support-english--gujarati)
8. [Installation & Setup](#-installation--setup)
   - [Prerequisites](#prerequisites)
   - [Docker Compose Deployment (Recommended)](#docker-compose-deployment-recommended)
   - [Native Local Development](#native-local-development)
   - [Database Initialization & Migration Steps](#database-initialization--migration-steps)
9. [Configuration & Environment Variables](#-configuration--environment-variables)
10. [REST API Endpoint Directory](#-rest-api-endpoint-directory)
11. [Production Deployment & Subdomain Routing](#-production-deployment--subdomain-routing)
12. [Security & Isolation Architecture](#-security--isolation-architecture)

---

## 🎯 Overview & Domain Context

**Goods Keeping** is a specialised multi-tenant ERP and accounting platform engineered specifically for the Agricultural Produce Market Committee (APMC) mandi ecosystem, fruit & vegetable commission agents (Adatya / Arhatiya), and wholesale distributors.

Traditional general accounting packages fail to address the core challenges of wholesale produce markets:
* **Dual measurement units**: Goods are purchased in physical packages (Crates, Boxes, Bags) but frequently sold or priced on net weight (Kilograms / Kgs), requiring synchronized tracking of both quantity and weight.
* **Rapid perishability and lots**: Fresh produce arrives in distinct lots with unique rates, requiring First-In-First-Out (FIFO) allocation and immediate wastage tracking.
* **Crate / Carate circulation**: Reusable plastic crates represent massive capital investment. Crate borrowing, returns, deposits, and per-party crate ledgers must be tracked alongside every transaction.
* **Speed of data entry**: During peak market morning hours, operators must create dozens of multi-line purchase and sale invoices rapidly using keyboard navigation alone without reaching for a mouse.
* **Commission agent cash flows**: Daily collections (Aavak - આવક) and supplier payouts (Javak - જાવક) must balance with customer accounts, cash drawers, and bank settlements.

---

## 🏗️ Monorepo Architecture

Goods Keeping is designed as a unified monorepo hosting two isolated Next.js frontend applications and a centralized high-throughput Fastify REST API backend:

```
goods-keeping/
├── apps/
│   ├── business/                  # Business Tenant Portal (Port 3001)
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── owner/         # Owner views (Full Admin, Financials, Team, Controls)
│   │   │   │   ├── partner/       # Accounting Partner views (Operational modules)
│   │   │   │   ├── login/         # Tenant authentication
│   │   │   │   └── unauthorized/  # Access denied handler
│   │   │   ├── components/        # Reusable UI widgets, SmartFields, Tables, Tour
│   │   │   ├── context/           # React Context (OwnerContext, PartnerContext)
│   │   │   ├── lib/               # API clients, calculations, i18n, keyboard navigation
│   │   │   └── shared/            # Shared smart controls and password modals
│   │   └── package.json
│   │
│   ├── admin/                     # Platform Developer & Admin Portal (Port 3002)
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── admin/         # Platform admin views (Tenants, Users, Heat Map)
│   │   │   │   ├── login/         # Master admin login
│   │   │   │   └── profile/       # Admin profile management
│   │   │   ├── components/        # UI primitives, Search, Badges, Navbar
│   │   │   ├── context/           # AdminContext
│   │   │   └── lib/               # Admin API client and utilities
│   │   └── package.json
│   │
│   └── backend/                   # Centralized REST API Service (Port 5001 / Internal 5000)
│       ├── prisma/
│       │   ├── schema.prisma      # Active 24+ model schema (MySQL 8.4)
│       │   ├── migrations/        # Baseline Prisma migrations
│       │   └── patches/           # Production incremental SQL patches (001–010)
│       ├── src/
│       │   ├── config/            # Database pool, env parser, permissions, tabs
│       │   ├── middleware/        # Auth verification, Tenant isolation, Audit logger
│       │   ├── routes/            # Fastify Route handlers (Modularized by domain)
│       │   └── scripts/           # Admin bootstrap, custom seed, and test scripts
│       └── package.json
│
├── docs/                          # Comprehensive Architectural & Deployment Guides
│   ├── ARCHITECTURE_V1.1.md       # Baseline system architectural design
│   ├── DOCKER_SETUP.md            # Production container configuration
│   ├── SUBDOMAIN_DEPLOYMENT.md    # Multi-tenant subdomain DNS & Nginx routing
│   ├── activity/                  # Activity tracking & GitHub heat map docs
│   ├── authentication/            # Multi-portal session cookie security specs
│   └── database/                  # Schema development history & ER diagrams
│
├── tests/                         # End-to-end integration test suites
│   ├── test-admin-stabilization.mjs
│   └── test-no-lockout-auth.mjs
├── docker-compose.yml             # Orchestration for Business, Admin, Backend & MySQL
├── .env.docker.example            # Docker environment template
└── README.md                      # Complete system documentation
```

---

## 💻 Technology Stack

| Layer | Technologies | Key Highlights |
| :--- | :--- | :--- |
| **Business Portal** | Next.js 15, React 19, TypeScript, Tailwind CSS | App Router, Server/Client components, bilingual i18n, keyboard-driven navigation, TanStack Query |
| **Admin Portal** | Next.js 15, React 19, TypeScript, Tailwind CSS | High-security platform management, 60-day visual activity graph, tenant lifecycle manager |
| **Backend API** | Fastify 5, TypeScript, Node.js 20+ | Low-overhead routing, schema validation via Zod, Argon2id hashing, cookie sessions, Pino logging |
| **ORM & Database** | Prisma 6, MySQL 8.4 LTS | Strict foreign keys, decimal precision (`Decimal(12,2)` / `Decimal(14,2)`), transaction isolation |
| **DevOps & Containers** | Docker & Docker Compose | Collision-free ports, isolated bridge network, optimized multi-stage build images |

---

## 🌐 Subdomain & Portal Separation

Goods Keeping guarantees isolation between platform operators and business tenants through independent domain routing and separated session cookies:

1. **Platform Admin Portal** (`http://localhost:3002` | `admin.goodskeeping.com`)
   - Accessible only to super-administrators (`ADMIN` role).
   - Authenticates using the `gk_admin_session` HTTP-only cookie.
   - Manages business tenant onboarding, deactivation, user credential resets, and platform audits.
   - Strict RBAC: Any admin cookie presented to the business API is immediately rejected with `403 Forbidden`.

2. **Business Tenant Portal** (`http://localhost:3001` | `{tenant}.goodskeeping.com` or `business.goodskeeping.com`)
   - Accessible to business owners (`OWNER`) and their accounting employees (`ACCOUNTING_PARTNER`).
   - Authenticates using the `gk_business_session` HTTP-only cookie.
   - Enforces strict tenant boundaries: All queries automatically inject and verify `business_id`.
   - Prevented from accessing administrative endpoints (`403 Forbidden`).

---

## 🗄️ Database Schema & Data Models

The production database is organized into logical domains ensuring referential integrity and precision:

```mermaid
erDiagram
    Business ||--o{ User : employs
    Business ||--o{ Session : maintains
    Business ||--o{ AuditLog : records
    Business ||--o{ Good : catalogs
    Business ||--o{ Contact : registers
    Business ||--o{ PurchaseInvoice : creates
    Business ||--o{ SalesInvoice : issues
    Business ||--o{ InventoryLot : holds
    Business ||--o{ BalanceItem : tracks
    Business ||--o{ FinanceAccount : manages
    Business ||--o{ FinanceVoucher : posts

    PurchaseInvoice ||--|{ PurchaseInvoiceLine : contains
    PurchaseInvoiceLine ||--o| InventoryLot : generates
    InventoryLot ||--o{ InventoryAllocation : fulfills
    SalesInvoice ||--|{ SalesInvoiceLine : contains
    SalesInvoiceLine ||--o{ InventoryAllocation : consumes
    SalesInvoiceLine ||--o{ CarateTransaction : logs

    BalanceItem ||--|{ WastageMovement : records
    FinanceVoucher ||--|{ FinanceLine : details
```

### Core Entities

* **`businesses`**: Core tenant entity containing business name, unique code, contact details, status (`ACTIVE` / `INACTIVE`), and audit timestamps.
* **`users`**: User identities containing `login_id`, Argon2id `password_hash`, role associations, profile photo (`MEDIUMTEXT`), and customized `partner_tabs` JSON.
* **`sessions`**: Server-side tracked sessions with hashed tokens (`token_hash`), IP address, user-agent, expiry timestamp, and session-level `edit_verified_at` for high-privilege operations.
* **`goods`**: Master list of commodities (e.g., Apple Shimla, Mango Kesar, Pomegranate) linked to a tenant, with sequential numbering, name key, and default packaging unit (`CRATE` or `BOX`).
* **`contacts`**: Master list of trade partners categorized as `CUSTOMER`, `SUPPLIER`, or `BOTH`, with phone number uniqueness per tenant and sequential IDs.
* **`purchase_invoices` & `purchase_invoice_lines`**: Multi-item purchase records tracking raw quantity, net weight, crate movements (`carate_given` / `carate_received`), rates, pricing basis (`Q` for Quantity, `W` for Weight), and deductions (`less`).
* **`inventory_lots`**: Generated automatically from purchase lines. Tracks initial vs. remaining quantities, weights, original cost per unit, and intended selling rates.
* **`sales_invoices` & `sales_invoice_lines`**: Outgoing customer sales invoices recording quantities, weights, rates, crate exchanges, and line totals.
* **`inventory_allocations`**: Connects sales lines to specific inventory lots in a strict FIFO allocation. Logs purchase cost vs. sales revenue to calculate real-time gross margin.
* **`carate_transactions`**: Quantified crate circulation ledger tracking crate deposits, issues, and returns with timestamps, line references, and reversal support.
* **`balance_items` & `wastage_movements`**: Wastage and damaged inventory management. Calculates carrying cost loss based on original purchase rate and records multi-revision audit history.
* **`finance_accounts`**: Cash drawer and Bank account entities for each business.
* **`finance_vouchers` & `finance_lines`**: Multi-leg double-entry financial voucher engine supporting Aavak (Receipts), Javak (Payments), and Transfers with strict debit/credit matching.
* **`finance_requests`**: Idempotency ledger preventing accidental duplicate financial voucher submissions across unstable mobile network connections.
* **`audit_logs`**: Tamper-evident activity trail storing actor name, role, action, module, affected entity ID, JSON metadata snapshot, IP, and timestamp.

---

## ⚡ Database Migrations & Patches (001–016)

The backend incorporates 16 incremental database SQL patches applied sequentially on top of the initial Prisma migrations:

| Patch | Name | Description & Impact |
| :--- | :--- | :--- |
| **001** | `001-sales-invoices.sql` | Introduces the `sales_invoices` and `sales_invoice_lines` tables for recording customer sales and invoice printing. |
| **002** | `002-master-data.sql` | Establishes master directories for `goods` and `contacts` (customers and suppliers), including archival support. |
| **003** | `003-optional-master-fields.sql` | Adds atomic `master_serials` counter table, enabling gaps-free auto-incrementing serials across products and contacts. |
| **004** | `004-inventory-flow.sql` | Implements the core FIFO inventory engine: `inventory_lots` and `inventory_allocations` for real-time stock and margin tracking. |
| **005** | `005-separate-selling-prices.sql` | Decouples purchase pricing from selling rates. Allows setting intended selling price and basis per lot. |
| **006** | `006-balance-items.sql` | Adds damaged produce / wastage tracking via `balance_items` and `wastage_movements` without skewing sales margins. |
| **007** | `007-session-edit-verification.sql` | Adds `edit_verified_at`, `edit_attempts`, and `edit_retry_at` to user sessions for password re-verification on edits. |
| **008** | `008-carate-management.sql` | Deploys `carate_transactions` for crate tracking with chronological indices for instant party crate ledger calculation. |
| **009** | `009-financial-vouchers.sql` | Implements double-entry cash/bank ledger: `finance_accounts`, `finance_vouchers`, `finance_lines`, and `finance_requests`. |
| **010** | `010-business-user-profiles.sql` | Adds user `profile_photo` storage and customizable `partner_tabs` JSON column for dynamic role permissions. |
| **011** | `011-business-setup.sql` | Adds business branding, configuration, and data backup / restore metadata tables. |
| **012** | `012-billing-invoice-numbers.sql` | Adds atomic `sale_invoice_counter` and `purchase_invoice_counter` generating unique sequential invoice numbers in format `[CODE]-SALE-[YEAR]-[SEQUENCE]`. |
| **013** | `013-bulk-sale-jobs.sql` | Implements `bulk_sale_jobs` asynchronous batch processing table for large-scale bulk sale sessions with lease-based recovery and idempotency. |
| **014** | `014-contact-types.sql` | Extends contact types with normalized classifications for trade partners. |
| **015** | `015-annual-maintenance.sql` | Adds Annual Maintenance Contract (AMC) tracking, license expiry dates, and graceful platform maintenance banner controls. |
| **016** | `016-instructions-acknowledgement.sql` | Introduces operational instructions gate and user acknowledgement tracking for accounting compliance. |

---

## 🚀 Core Business Workflows & Features

### 1. Bulk Sale Entry with Automatic Customer-Wise Individual Invoices
Enter multiple customers and their purchased commodities in **ONE common Sale Entry table** (scaling from 10 to 1,000+ buyers):
* **One Common Table, Separate Customer Invoices**: Operators enter all morning market sales in a unified rapid grid. Clicking **SAVE ALL** groups all rows by permanent customer ID (`contactId`) and generates **one distinct parent invoice for each unique customer**.
* **Sequential Invoice Numbers**: Every generated customer invoice receives a unique, collision-free invoice number in format `BUSINESS-CODE-SALE-YEAR-SEQUENCE` (e.g. `SB2-SALE-2026-327`, `SB2-SALE-2026-328`).
* **Session Independence**: Independent bulk billing sessions generate new sequential invoices, even for customers who appeared in earlier sessions.
* **Idempotency & Concurrent Safety**: Double-clicking Save All or network retries are deduplicated via session request IDs.
* **Asynchronous Progress Updates**: Background batch worker processes large groups (up to 1,000+ buyers) with live progress bar and retry for failed items.
* **Individual PDF & Bulk ZIP**: Download individual A4 invoice PDFs, a consolidated ZIP file containing separate PDFs for each buyer, or trigger print with automated page breaks.

### 2. Dual Unit & Pricing Basis (Quantity vs. Weight)
In produce wholesale, items are received in packages (Crates/Boxes) but can be sold either:
* **Per Quantity (`per = 'Q'`)**: The invoice row total equals `(Quantity * Rate) - Less`.
* **Per Weight (`per = 'W'`)**: The invoice row total equals `(Weight * Rate) - Less`.

Goods Keeping preserves both physical measurements on every purchase line, inventory lot, and sales allocation. The system validates that units and bases match across stock deductions.

### 2. Lot-Based FIFO Inventory Engine
When a purchase invoice is confirmed:
1. Each line generates an `InventoryLot` recording original quantity, weight, and purchase rate.
2. When creating a sale, the system displays available unallocated stock lots.
3. Upon confirming the sale, an `InventoryAllocation` is written linking the sales line to the oldest available lot (First-In, First-Out).
4. If a sale row quantity exceeds one lot, the engine allocates across consecutive lots automatically, preserving individual lot purchase costs for exact gross profit computation.

### 3. Carate (Crate) Tracking & Ledger
Plastic crates are high-value circulating assets. The platform provides:
* **Quick Flagging on Invoices**: Every purchase and sales line includes single-key `carate_given` (Y/N) and `carate_received` (Y/N) flags.
* **Quantified Crate Movements**: Automatic logging to `carate_transactions` tracking exact crate counts handed out or returned.
* **Party Crate Ledger**: Real-time balance of crates held by each supplier or customer, with chronological statements showing net outstanding crates.

### 4. Double-Entry Financial Vouchers (Aavak / Javak)
* **Aavak (આવક - Money In)**: Customer receipts, loan recoveries, or miscellaneous deposits.
* **Javak (જાવક - Money Out)**: Supplier disbursements, transport expenses, labor charges, or owner drawings.
* **Double-Entry Consistency**: Each voucher writes balanced debit and credit entries to `finance_lines`.
* **Idempotency**: Submissions include a client-generated UUID checked against `finance_requests` to eliminate double-payment errors.

### 5. Balance Items & Wastage Loss Tracking
Produce perishes. When fruit spoils or is discarded:
* Operators record a **Balance Item** specifying lot, quantity, weight, and reason.
* Stock is deducted from the active `InventoryLot` immediately.
* Financial loss is computed at the **original purchase cost** and recorded under inventory losses without distorting commercial sales revenue or customer receivables.
* Each wastage entry supports audit revisions and cancellation tracking.

### 6. Secure Transaction Edit Verification
To prevent unauthorized alterations to historical accounting records:
* Viewing records requires standard read permissions.
* Clicking **Edit** or **Cancel** on a confirmed invoice, voucher, or lot opens a password verification prompt.
* Entering the active account's password verifies the session in the database for 15 minutes (`edit_verified_at`).
* The system enforces a lockout mechanism after 5 failed attempts (`edit_retry_at`), mitigating brute-force risks.
* Every edit writes an immutable `AuditLog` containing before-and-after snapshots.

### 7. Granular Partner Tab Access & RBAC
Business Owners can customize the operational interface for each Accounting Partner:
* Owners navigate to **Business Controls** -> **Partner Accounts**.
* Toggle access to individual tabs: `sales`, `purchases`, `inventory`, `carates`, `aavak`, `javak`, `reports`, `balance-items`.
* Access restrictions are verified both on the frontend UI navigation and at the backend API layer.

### 8. GitHub-Style Activity Contribution Heat Map
The Platform Admin portal features an interactive 60-day visual activity grid modeled after GitHub's contribution heat map:
* Visualizes real-time organizational activity across 5 intensity tiers:
  - Level 0 (0 actions): Neutral slate
  - Level 1 (1–5 actions): Light green
  - Level 2 (6–15 actions): Medium green
  - Level 3 (16–30 actions): Deep emerald
  - Level 4 (31+ actions): Vibrant solid green
* Hover tooltips display date, action count, and primary action categories.
* Clickable day cells filter the detailed audit log table to inspect user activities for that specific date.

### 9. Rapid Keyboard-First Data Entry
Designed for rapid-fire morning market bookkeeping:
* **Arrow Key Navigation**: Move up, down, left, right across invoice grid cells just like an Excel spreadsheet.
* **Smart Comboboxes**: Instant autocomplete for Goods and Contacts filtering by name or serial number.
* **Auto-Fill & Calculation**: Typing quantity and rate instantly computes line amounts and propagates net totals.
* **Enter to Add Row**: Pressing `Enter` on the last cell adds a new row and places the cursor on the next contact field.

### 10. Multilingual Support (English & Gujarati)
The Business Portal offers a one-click language toggle between **English** and **Gujarati (ગુજરાતી)**:
* Standard market terminology accurately translated (e.g., Aavak/Javak, Carate, Lot, Vepari, Grahak).
* Seamless switching stored in local preference without requiring a page reload.

---

## 🛠️ Installation & Setup

### Prerequisites
* **Node.js**: `v20.x` or `v22.x` LTS
* **npm**: `v10.x` or higher
* **Docker & Docker Compose**: (Optional, for containerized deployment)
* **MySQL**: `v8.4 LTS` (if running natively without Docker)

---

### Docker Compose Deployment (Recommended)

1. **Clone the repository:**
   ```bash
   git clone https://github.com/bcaparth89a-dev/goods-keeping.git
   cd goods-keeping
   ```

2. **Configure environment variables:**
   ```powershell
   Copy-Item .env.docker.example .env.docker
   # Update passwords and secret keys inside .env.docker as needed
   ```

3. **Build and launch containers:**
   ```powershell
   docker compose --env-file .env.docker up -d --build
   ```

4. **Verify container health:**
   ```powershell
   docker compose --env-file .env.docker ps
   ```

5. **Apply Database Patches (One-time setup):**
   Execute the incremental SQL patches sequentially inside the backend container:
   ```powershell
   $patches = @(
     "001-sales-invoices.sql",
     "002-master-data.sql",
     "003-optional-master-fields.sql",
     "004-inventory-flow.sql",
     "005-separate-selling-prices.sql",
     "006-balance-items.sql",
     "007-session-edit-verification.sql",
     "008-carate-management.sql",
     "009-financial-vouchers.sql",
     "010-business-user-profiles.sql"
   )

   foreach ($patch in $patches) {
     Write-Host "Applying patch $patch..."
     Get-Content -Raw "apps/backend/prisma/patches/$patch" |
       docker compose --env-file .env.docker exec -T goods-keeping-backend ./node_modules/.bin/prisma db execute --schema prisma/schema.prisma --stdin
   }
   ```

6. **Seed Platform Administrator Account:**
   ```powershell
   docker compose --env-file .env.docker exec goods-keeping-backend npm run seed:admin
   ```

7. **Access the Applications:**
   * **Business Portal**: [http://localhost:3001](http://localhost:3001)
   * **Admin Portal**: [http://localhost:3002](http://localhost:3002)
   * **Backend API**: [http://localhost:5001/api/health](http://localhost:5001/api/health)

---

### Native Local Development

1. **Install dependencies for all workspaces:**
   ```powershell
   cd apps/backend && npm install
   cd ../business && npm install
   cd ../admin && npm install
   cd ../..
   ```

2. **Configure Local Environment Files:**
   * Set up `apps/backend/.env` with your local MySQL connection string.
   * Set up `apps/business/.env.local` pointing `NEXT_PUBLIC_API_URL=http://localhost:5001/api`.
   * Set up `apps/admin/.env.local` pointing `NEXT_PUBLIC_API_URL=http://localhost:5001/api`.

3. **Run Prisma Migrations:**
   ```powershell
   cd apps/backend
   npx prisma migrate deploy
   ```

4. **Start Development Servers (Open 3 Terminals):**
   * **Terminal 1 (Backend API - Port 5001):**
     ```powershell
     cd apps/backend
     npm run dev
     ```
   * **Terminal 2 (Business Portal - Port 3001):**
     ```powershell
     cd apps/business
     npm run dev
     ```
   * **Terminal 3 (Admin Portal - Port 3002):**
     ```powershell
     cd apps/admin
     npm run dev
     ```

---

## ⚙️ Configuration & Environment Variables

### Docker Template (`.env.docker`)

```env
# Host Port Mappings
BUSINESS_PORT=3001
ADMIN_PORT=3002
BACKEND_PORT=5001

# Subdomain Frontend URLs
BUSINESS_FRONTEND_URL=http://localhost:3001
ADMIN_FRONTEND_URL=http://localhost:3002
CORS_ALLOWED_ORIGINS=http://localhost:3001,http://localhost:3002

# Portal Cookie Configuration
BUSINESS_COOKIE_NAME=gk_business_session
ADMIN_COOKIE_NAME=gk_admin_session
COOKIE_SAME_SITE=lax

# MySQL Database Configuration
MYSQL_DATABASE=goods_keeping_db
MYSQL_USER=goods_keeping_app
MYSQL_PASSWORD=your_secure_password
MYSQL_ROOT_PASSWORD=your_root_password
DATABASE_URL=mysql://goods_keeping_app:your_secure_password@goods-keeping-mysql:3306/goods_keeping_db

# Backend Secrets
PORT=5000
HOST=0.0.0.0
NODE_ENV=production
SESSION_SECRET=your_32_char_minimum_session_secret_key
COOKIE_SECRET=your_32_char_minimum_cookie_secret_key

# Frontend API Endpoints
NEXT_PUBLIC_API_URL=http://localhost:5001/api
INTERNAL_API_URL=http://goods-keeping-backend:5000/api
```

---

## 🔌 REST API Endpoint Directory

All endpoints are prefixed with `/api`.

### 1. Authentication & Session (`/api/auth`)
* `POST /api/auth/login` - Authenticate with `loginId`, `password`, and target `portal`.
* `POST /api/auth/logout` - Invalidate active session and clear cookie.
* `GET /api/auth/me` - Retrieve authenticated user profile, role, and permissions.
* `POST /api/auth/verify-edit-password` - Re-verify password to obtain session edit authorization.

### 2. Platform Admin (`/api/admin`)
* `GET /api/admin/businesses` - List all registered tenant businesses with filtering.
* `POST /api/admin/businesses` - Onboard a new business tenant and create owner account.
* `GET /api/admin/businesses/:id` - Detailed view of a business, users, and license status.
* `PUT /api/admin/businesses/:id/status` - Activate, suspend, or deactivate a business.
* `POST /api/admin/users/reset-password` - Administrative password override.

### 3. Master Data (`/api/masters`)
* `GET /api/masters/goods` - Retrieve goods list with sequential numbers and units.
* `POST /api/masters/goods` - Add new commodity.
* `PUT /api/masters/goods/:id` - Edit commodity details.
* `GET /api/masters/contacts` - Retrieve contacts filtered by type (`CUSTOMER`, `SUPPLIER`, `BOTH`).
* `POST /api/masters/contacts` - Add new business contact.
* `PUT /api/masters/contacts/:id` - Edit contact details.

### 4. Purchases (`/api/purchases`)
* `GET /api/purchases` - List purchase invoices by date range.
* `POST /api/purchases` - Create new purchase invoice and automatically generate inventory lots.
* `GET /api/purchases/:id` - Retrieve full purchase invoice with line items.
* `POST /api/purchases/:id/correct` - Submit audited correction (requires edit verification).
* `POST /api/purchases/:id/cancel` - Cancel purchase invoice and reverse inventory lots.

### 5. Sales & Invoicing (`/api/sales`)
* `GET /api/sales` - List sales invoices with customer details.
* `POST /api/sales` - Create sales invoice and execute FIFO lot allocation.
* `GET /api/sales/:id` - Get sales invoice details for viewing or printing.
* `POST /api/sales/:id/correct` - Submit audited sales invoice replacement.
* `POST /api/sales/:id/cancel` - Cancel sales invoice and restore lot balances.

### 6. Inventory & Lots (`/api/inventory`)
* `GET /api/inventory/lots` - List active inventory lots with remaining quantities and weights.
* `PUT /api/inventory/lots/:id/price` - Update intended selling rate and basis.
* `GET /api/inventory/flow` - Detailed FIFO allocation ledger per lot.
* `POST /api/inventory/reconcile` - Reconcile physical inventory with system balance.

### 7. Carate Management (`/api/carates`)
* `GET /api/carates/summary` - Total net crates in circulation across all parties.
* `GET /api/carates/ledger/:partyId` - Chronological crate statement for a specific customer or supplier.
* `POST /api/carates/movement` - Record standalone crate handover, return, or deposit.

### 8. Financial Vouchers & Ledgers (`/api/finance`)
* `GET /api/finance/accounts` - List Cash and Bank accounts.
* `POST /api/finance/accounts` - Create a new finance account.
* `GET /api/finance/vouchers` - List Aavak (Receipts) and Javak (Payments).
* `POST /api/finance/vouchers` - Post new financial voucher with idempotency key.
* `GET /api/finance/party-ledger/:partyId` - Financial statement of account for any trade partner.
* `GET /api/finance/goods-ledger/:goodId` - Commodity turnover report (Purchased vs. Sold vs. Wastage).

### 9. Balance Items & Wastage (`/api/balance-items`)
* `GET /api/balance-items` - List recorded damaged produce items.
* `POST /api/balance-items` - Record wastage against an active lot with carrying cost deduction.
* `POST /api/balance-items/:id/cancel` - Cancel a wastage entry and restore lot stock.

### 10. Activity & Audit Logs (`/api/activities`)
* `GET /api/activities/summary` - 60-day daily activity count aggregates for heat map rendering.
* `GET /api/activities/logs` - Paginated immutable audit trail with actor, action, and module filters.

---

## 🔒 Security & Isolation Architecture

1. **Zero-Trust Multi-Tenancy**:
   - Every database query in the business backend incorporates an explicit `where: { businessId }` filter.
   - Tenant IDs are extracted exclusively from the authenticated server-side session, never trusted from client route parameters.

2. **Session Cookie Separation**:
   - Platform Admin: `gk_admin_session` (`HttpOnly`, `SameSite=Lax`, `Secure` in production).
   - Business Tenant: `gk_business_session` (`HttpOnly`, `SameSite=Lax`, `Secure` in production).
   - Middleware blocks cross-portal token usage.

3. **Cryptographic Standards**:
   - Passwords hashed using memory-hard **Argon2id**.
   - Session tokens hashed with **SHA-256** before database lookup (`tokenHash`).

4. **Session Edit Verification & Anti-Tampering**:
   - Modifying historical financial records requires explicit password re-verification.
   - Failed attempts trigger exponential backoff and account edit lockout after 5 consecutive failures.

---

## 📜 License & Copyright

© 2026 **Pronix Digital**. All rights reserved.  
Unauthorized copying, modification, distribution, or commercial deployment of this software without prior written permission from Pronix Digital is strictly prohibited.
