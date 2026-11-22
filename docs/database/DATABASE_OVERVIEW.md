# Goods Keeping — Database Overview

## 1. Executive Summary

This document provides the definitive specification of the centralized database for **Goods Keeping**, an enterprise-grade accounting, inventory, and trading management system engineered by Pronix Digital.

The database is deployed as an isolated, containerized MySQL 8.4 LTS instance operating within a private Docker bridge network. It serves as the single source of truth for both the **Business Portal** (port 3001) and the **Platform Admin Portal** (port 3002) through the centralized Fastify REST API backend (port 5001).

---

## 2. Database Specification & Engine Details

| Parameter | Specification |
|---|---|
| **Database Engine** | MySQL 8.4.13 Community Server (x86_64) |
| **Database Name** | `goods_keeping_db` |
| **Character Set** | `utf8mb4` |
| **Collation** | `utf8mb4_unicode_ci` |
| **Storage Engine** | InnoDB (ACID compliant, foreign keys enforced) |
| **Container Name** | `goods-keeping-mysql` |
| **Internal Port** | `3306` (isolated within Docker bridge network) |
| **Host Port Exposure** | None (unexposed; protects host port 3306 for Windows native MySQL) |
| **Persistent Volume** | `goods-keeping-mysql-data` (named Docker volume) |
| **Application User** | `goods_keeping_app` |
| **Privileges** | Full DDL & DML permissions on `goods_keeping_db.*` |

---

## 3. Network & Connection Topology

```
+-------------------------------------------------------------+
|               Private Network: goods-keeping-network        |
|                                                             |
|  +---------------------------+   +-----------------------+  |
|  |   goods-keeping-business  |   |   goods-keeping-admin |  |
|  |     (Next.js 15: 3000)    |   |    (Next.js 15: 3000) |  |
|  +-------------+-------------+   +-----------+-----------+  |
|                |                             |              |
|                +--------------+--------------+              |
|                               | HTTP / JSON                 |
|                               v                             |
|                 +---------------------------+               |
|                 |   goods-keeping-backend   |               |
|                 |     (Fastify 5: 5000)     |               |
|                 +-------------+-------------+               |
|                               |                             |
|                               | Prisma 6 (MySQL Protocol)   |
|                               v                             |
|                 +---------------------------+               |
|                 |    goods-keeping-mysql    |               |
|                 |     (MySQL 8.4: 3306)     |               |
|                 +-------------+-------------+               |
|                               |                             |
|                               v                             |
|                 [ goods-keeping-mysql-data ]                |
+-------------------------------------------------------------+
```

### Connection URL Format
- **Docker Internal URL:**
  ```env
  DATABASE_URL=mysql://goods_keeping_app:goods_keeping_docker_secure_password_2026@goods-keeping-mysql:3306/goods_keeping_db
  ```

---

## 4. Current Database State

- **Current Table Count:** `0`
- **Current View Count:** `0`
- **Current Stored Procedures / Triggers:** `0`
- **Active Prisma Models:** `0` (clean foundation active; awaiting modular step-by-step schema introduction)
- **Database Status:** Operational, healthy, and empty.
- **Pre-Reset Backup:** Fully verified and cataloged in [`backups/pre-reset-backup-2026-11-18/`](file:///D:/project%20freelance/Fruit%20Software/Fruit%20Buisness%201/backups/pre-reset-backup-2026-11-18).

---

## 5. Security & Isolation Guarantees

1. **Private Docker Network:** The MySQL service is not bound to any host ports (`0.0.0.0:3306`), completely preventing unauthorized network access from outside the host or local LAN.
2. **Coexistence with Native Windows Services:** The native Windows MySQL instance running on host port `3306` (PID 7388) is unaffected and isolated.
3. **Coexistence with Other Projects:** Adjacent projects (e.g., Axion PackTech running on ports 5000, 6379, 27018) share no volumes, networks, or ports with Goods Keeping.

