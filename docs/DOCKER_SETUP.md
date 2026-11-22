# Goods Keeping – Docker Local Environment Setup Guide
**Project:** Goods Keeping – Multi-Tenant Business Management & Accounting Software  
**Owner:** Pronix Digital  
**Document Version:** 1.1 (Independent Subdomain Architecture)  
**Environment:** Windows 11 / WSL 2 / Docker Desktop  

---

## 1. Overview & Coexistence Architecture

Goods Keeping runs in an isolated Docker environment alongside existing projects (such as Axion PackTech) with **zero port conflicts and zero shared volumes**.

| Service | Container Name | Host Port | Internal Port | Application | Network |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Business Portal** | `goods-keeping-business` | **`3001`** | `3000` | Next.js 15 (Business Subdomain) | `goods-keeping-network` |
| **Admin Portal** | `goods-keeping-admin` | **`3002`** | `3000` | Next.js 15 (Admin Subdomain) | `goods-keeping-network` |
| **Shared Backend** | `goods-keeping-backend` | **`5001`** | `5000` | Fastify 5 REST API + Prisma 6 | `goods-keeping-network` |
| **Shared Database** | `goods-keeping-mysql` | **None** *(Private)* | `3306` | MySQL 8.4 LTS | `goods-keeping-network` |

> [!IMPORTANT]
> **Coexistence Protection:**
> * **Port `5000` & Port `6379` & Port `27018`:** Untouched (owned by Axion PackTech).
> * **Host Port `3306`:** Untouched (owned by native Windows MySQL service). Goods Keeping MySQL operates inside `goods-keeping-network` and is accessed via internal DNS `goods-keeping-mysql:3306`.
> * **Volumes:** Prefixed with `goods-keeping-`. Never run generic prune commands (`docker system prune -a --volumes`).

---

## 2. Configuration & Secrets

Docker configuration is loaded from `.env.docker`.

### Essential Settings in `.env.docker`:
```env
BUSINESS_PORT=3001
ADMIN_PORT=3002
BACKEND_PORT=5001

BUSINESS_FRONTEND_URL=http://localhost:3001
ADMIN_FRONTEND_URL=http://localhost:3002
CORS_ALLOWED_ORIGINS=http://localhost:3001,http://localhost:3002

MYSQL_DATABASE=goods_keeping_db
MYSQL_USER=goods_keeping_app
DATABASE_URL=mysql://goods_keeping_app:your_password@goods-keeping-mysql:3306/goods_keeping_db

NEXT_PUBLIC_API_URL=http://localhost:5001/api
INTERNAL_API_URL=http://goods-keeping-backend:5000/api
```

---

## 3. PowerShell Operational Commands

### A. Build and Start All Services
```powershell
docker compose --env-file .env.docker up -d --build
```

### B. Inspect Running Containers & Health Status
```powershell
docker compose --env-file .env.docker ps
```

### C. View Real-Time Service Logs
```powershell
# View all logs
docker compose logs -f

# View business frontend logs
docker compose logs -f goods-keeping-business

# View admin frontend logs
docker compose logs -f goods-keeping-admin

# View backend REST API logs
docker compose logs -f goods-keeping-backend

# View MySQL database logs
docker compose logs -f goods-keeping-mysql
```

### D. Test Endpoints from Host Machine
```powershell
# 1. Test Backend Health (Port 5001)
Invoke-RestMethod -Uri "http://localhost:5001/api/health"

# 2. Test Business Portal (Port 3001)
Invoke-WebRequest -Uri "http://localhost:3001" -UseBasicParsing

# 3. Test Admin Portal (Port 3002)
Invoke-WebRequest -Uri "http://localhost:3002" -UseBasicParsing
```

### E. Stop Services Safely (Preserving All Data)
```powershell
docker compose down
```

> [!WARNING]
> Never pass `-v` or `--volumes` to `docker compose down` unless you explicitly want to erase the database and storage volumes!

---

## 4. Storage Volumes Reference

1. **`goods-keeping-mysql-data`**: Stores the raw MySQL 8.4 database files (`/var/lib/mysql`).
2. **`goods-keeping-storage-data`**: Stores private business invoices, PDF receipts, and user attachments (`/app/storage`).
3. **`goods-keeping-backup-data`**: Stores encrypted JSON/SQL business backups and scheduled dumps (`/app/backups`).

All three volumes are managed independently and persist permanently until explicitly deleted.
