# Goods Keeping – Independent Subdomain & Production Deployment Guide
**Project:** Goods Keeping – Multi-Tenant Business Management & Accounting Software  
**Developer:** Pronix Digital  
**Document Baseline:** Version 1.0 (Independent Subdomain Architecture)  

---

## 1. Architectural Model Overview

Goods Keeping is engineered to support **two completely independent frontend applications** running alongside a **single centralized backend API** and **one shared MySQL database**.

```
                           +-----------------------------------+
                           |        Custom Root Domain         |
                           |       (e.g., yourdomain.com)      |
                           +-----------------+-----------------+
                                             |
                   +-------------------------+-------------------------+
                   |                                                   |
                   v                                                   v
      +-------------------------+                         +-------------------------+
      |     Business Portal     |                         |      Admin Portal       |
      |   (business subdomain)  |                         |    (admin subdomain)    |
      |    e.g. app.domain.com  |                         |   e.g. admin.domain.com |
      |   [apps/business: 3001] |                         |    [apps/admin: 3002]   |
      +------------+------------+                         +------------+------------+
                   |                                                   |
                   |   HTTPS REST Requests with Credentials (Cookies)  |
                   +-------------------------+-------------------------+
                                             |
                                             v
                              +-----------------------------+
                              |    Centralized Backend      |
                              |       (api subdomain)       |
                              |     e.g. api.domain.com     |
                              |     [apps/backend: 5001]    |
                              +--------------+--------------+
                                             |
                                             v
                              +-----------------------------+
                              |      Shared Database        |
                              |        (MySQL 8.4)          |
                              |     [34 Prisma Models]      |
                              +-----------------------------+
```

### Key Principles:
1. **Zero Hardcoded Hostnames:** Neither portal nor backend assumes or hardcodes any domain name. All connections use runtime environment variables.
2. **Independent Hosting:** The Business Portal, Admin Portal, and Backend can be hosted together (e.g. Docker/VPS) or across different providers (e.g. Vercel, Netlify, AWS, Render, Railway).
3. **Dedicated Authentication Sessions:** Each portal uses its own independent session cookie (`gk_business_session` vs `gk_admin_session`), preventing accidental privilege crossover.

---

## 2. DNS Configuration Guide

When you purchase and finalize your domain (e.g., `<yourdomain.com>`), you will configure three DNS records in your domain registrar or DNS manager (Cloudflare, Namecheap, GoDaddy, Route 53, etc.):

| Subdomain Purpose | Recommended Subdomain Pattern | Record Type | Value / Destination |
| :--- | :--- | :--- | :--- |
| **Business Portal** | `app.<yourdomain.com>` or `business.<yourdomain.com>` | `CNAME` or `A` | Target provided by your frontend host (or Server IP) |
| **Admin Portal** | `admin.<yourdomain.com>` | `CNAME` or `A` | Target provided by your admin frontend host (or Server IP) |
| **Backend API** | `api.<yourdomain.com>` | `A` or `CNAME` | Target provided by your backend server / load balancer |

*Note: If all three services run on a single VPS using Docker and a reverse proxy (such as Nginx, Caddy, or Traefik), all three subdomains can simply point via `A` records to the same public VPS IPv4 address.*

---

## 3. Production Environment Variables Matrix

### A. Business Portal (`apps/business`)
Set in your business hosting dashboard (or `apps/business/.env.production`):

```env
# Client-side: Browser-accessible URL of your centralized backend
NEXT_PUBLIC_API_URL=https://api.<yourdomain.com>/api

# Application branding
NEXT_PUBLIC_APP_NAME="Goods Keeping - Business Portal"

# Server-side (SSR): Used by Next.js server components if internal networking is available
# (Can be identical to NEXT_PUBLIC_API_URL or private VPC/Docker DNS)
INTERNAL_API_URL=https://api.<yourdomain.com>/api
```

### B. Admin Portal (`apps/admin`)
Set in your admin hosting dashboard (or `apps/admin/.env.production`):

```env
# Client-side: Browser-accessible URL of your centralized backend
NEXT_PUBLIC_API_URL=https://api.<yourdomain.com>/api

# Application branding
NEXT_PUBLIC_APP_NAME="Goods Keeping - Admin Portal"

# Server-side (SSR)
INTERNAL_API_URL=https://api.<yourdomain.com>/api
```

### C. Centralized Backend (`apps/backend`)
Set in your backend hosting environment:

```env
# Server Port & Mode
PORT=5000
HOST=0.0.0.0
NODE_ENV=production

# Database Connection (MySQL 8.4)
DATABASE_URL=mysql://goods_keeping_app:<DB_PASSWORD>@<DB_HOST>:3306/goods_keeping_db

# Configurable Portal Origins
BUSINESS_FRONTEND_URL=https://business.<yourdomain.com>
ADMIN_FRONTEND_URL=https://admin.<yourdomain.com>

# CORS Whitelist (Comma-separated list of approved origins)
CORS_ALLOWED_ORIGINS=https://business.<yourdomain.com>,https://admin.<yourdomain.com>

# Portal-Specific Cookie Names
BUSINESS_COOKIE_NAME=gk_business_session
ADMIN_COOKIE_NAME=gk_admin_session

# Cookie Security & Scope
# Set to "true" in production with HTTPS
COOKIE_SECURE=true

# Cookie SameSite: "lax" (recommended for subdomains under same parent domain)
# Set to "none" if API and frontends are on completely different top-level domains with HTTPS
COOKIE_SAME_SITE=lax

# Optional Cookie Domain:
# Leave empty for strict host-only cookies (recommended for isolated subdomains)
# Or set to ".<yourdomain.com>" if you want cookie availability across all subdomains
COOKIE_DOMAIN=

# Encryption Secrets (Must be at least 32 characters long)
SESSION_SECRET=<generate_a_cryptographically_secure_random_string_32_chars>
COOKIE_SECRET=<generate_a_cryptographically_secure_random_string_32_chars>

# File & Backup Storage
STORAGE_PATH=/app/storage
BACKUP_PATH=/app/backups
LOG_LEVEL=info
```

---

## 4. Cross-Origin Resource Sharing (CORS) & Cookie Configuration

Because the frontends and backend reside on different subdomains (or domains), web browsers enforce strict CORS policies on requests that send HTTP-only cookies.

### 1. Credentials Support
In [apps/backend/src/server.ts](file:///D:/project%20freelance/Fruit%20Software/Fruit%20Buisness%201/apps/backend/src/server.ts), Fastify is configured with:
```typescript
await fastify.register(cors, {
  origin: Array.from(allowedOrigins),
  credentials: true, // Required for HTTP-only cookies
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
});
```
On the frontend side, `apiRequest` in `api-client.ts` automatically sends `credentials: "include"`.

### 2. SameSite & Secure Attributes
* When using HTTPS in production:
  * `COOKIE_SECURE=true` ensures cookies are transmitted **only over encrypted TLS/SSL channels**.
  * `COOKIE_SAME_SITE=lax` permits cookies across subdomains sharing the same registered parent domain (e.g. `business.example.com` and `api.example.com`).
  * If the backend is on a completely different top-level domain (e.g. `backend-api.vercel.app` and `business.com`), `COOKIE_SAME_SITE` must be set to `none` with `COOKIE_SECURE=true`.

---

## 5. SSL / HTTPS Configuration

Every subdomain requires a valid SSL/TLS certificate.

### Recommended Approaches:
1. **Managed Platforms (Vercel, Netlify, Cloudflare Pages, Render, Railway, AWS Amplify):**
   * Automatically provision free Let's Encrypt SSL certificates when you point your custom subdomain CNAME records.
2. **Reverse Proxy on Self-Hosted VPS (Nginx / Caddy / Traefik):**
   * **Caddy:** Automatically issues and renews certificates for all subdomains with zero configuration.
   * **Certbot (Nginx):** Run `certbot --nginx -d business.yourdomain.com -d admin.yourdomain.com -d api.yourdomain.com`.

---

## 6. Verification Checklist Before Going Live

- [ ] All DNS records (Business, Admin, API) resolve to their respective IP or CNAME destinations.
- [ ] HTTPS certificates are valid on all 3 subdomains (`https://`).
- [ ] Backend `CORS_ALLOWED_ORIGINS` contains the exact production URLs (including `https://` and without trailing slashes).
- [ ] `NEXT_PUBLIC_API_URL` on both frontends points to `https://api.<yourdomain.com>/api`.
- [ ] `COOKIE_SECURE=true` is enabled on the backend.
- [ ] Both portals authenticate successfully and write their respective cookies (`gk_business_session` and `gk_admin_session`).
- [ ] Health check `https://api.<yourdomain.com>/api/health` returns HTTP 200 OK with connected database status.

