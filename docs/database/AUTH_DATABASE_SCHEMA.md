# Goods Keeping — Authentication & Access Control Database Schema

## 1. Schema Overview

The authentication and activity tracking subsystem comprises 11 normalized, InnoDB tables in MySQL 8.4:

| Table Name | Primary Purpose | Primary Key | Key Foreign Keys |
|---|---|---|---|
| `businesses` | Tenant organization information & status | `id` (UUID) | None |
| `users` | User credentials, login IDs, password hashes | `id` (UUID) | `business_id` -> `businesses.id` |
| `roles` | System roles (`PLATFORM_ADMIN`, `OWNER`, etc.) | `id` (UUID) | None |
| `permissions` | Central permission registry (codes, actions) | `id` (UUID) | None |
| `user_roles` | User-to-role mappings | `id` (UUID) | `user_id`, `role_id` |
| `role_permissions` | Default role-to-permission mappings | `id` (UUID) | `role_id`, `permission_id` |
| `user_permissions` | Owner-configured individual permission overrides | `id` (UUID) | `user_id`, `permission_id`, `business_id` |
| `sessions` | Active server-side sessions & token hashes | `id` (UUID) | `user_id`, `business_id` |
| `password_reset_tokens` | Short-lived single-use password reset tokens | `id` (UUID) | `user_id` |
| `login_attempts` | Rate limiting & brute-force audit records | `id` (UUID) | None |
| `audit_logs` | Immutable operational and security history | `id` (UUID) | `business_id`, `user_id` |

---

## 2. Table Specifications & Indexes

### `businesses`
```sql
CREATE TABLE `businesses` (
    `id` VARCHAR(36) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `code` VARCHAR(50) NOT NULL,
    `email` VARCHAR(255) NULL,
    `phone` VARCHAR(50) NULL,
    `address` TEXT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    UNIQUE INDEX `businesses_code_key`(`code`),
    PRIMARY KEY (`id`)
);
```

### `users`
```sql
CREATE TABLE `users` (
    `id` VARCHAR(36) NOT NULL,
    `business_id` VARCHAR(36) NULL,
    `login_id` VARCHAR(100) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `email` VARCHAR(255) NULL,
    `phone` VARCHAR(50) NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    UNIQUE INDEX `users_login_id_key`(`login_id`),
    INDEX `users_business_id_idx`(`business_id`),
    PRIMARY KEY (`id`)
);
```

### `user_permissions` (Owner Overrides)
```sql
CREATE TABLE `user_permissions` (
    `id` VARCHAR(36) NOT NULL,
    `user_id` VARCHAR(36) NOT NULL,
    `permission_id` VARCHAR(36) NOT NULL,
    `business_id` VARCHAR(36) NOT NULL,
    `is_granted` BOOLEAN NOT NULL,
    `granted_by_user_id` VARCHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    INDEX `user_permissions_business_id_idx`(`business_id`),
    INDEX `user_permissions_permission_id_idx`(`permission_id`),
    UNIQUE INDEX `user_permissions_user_id_permission_id_key`(`user_id`, `permission_id`),
    PRIMARY KEY (`id`)
);
```

### `audit_logs` (Immutable Activity Feed)
```sql
CREATE TABLE `audit_logs` (
    `id` VARCHAR(36) NOT NULL,
    `business_id` VARCHAR(36) NULL,
    `user_id` VARCHAR(36) NULL,
    `actor_name` VARCHAR(255) NOT NULL,
    `actor_role` VARCHAR(50) NOT NULL,
    `action` VARCHAR(100) NOT NULL,
    `module` VARCHAR(50) NOT NULL,
    `description` TEXT NOT NULL,
    `entity_type` VARCHAR(50) NULL,
    `entity_id` VARCHAR(36) NULL,
    `metadata` JSON NULL,
    `ip_address` VARCHAR(45) NULL,
    `user_agent` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX `audit_logs_business_id_created_at_idx`(`business_id`, `created_at`),
    INDEX `audit_logs_user_id_created_at_idx`(`user_id`, `created_at`),
    INDEX `audit_logs_action_idx`(`action`),
    INDEX `audit_logs_module_idx`(`module`),
    PRIMARY KEY (`id`)
);
```

