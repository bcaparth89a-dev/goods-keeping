# Goods Keeping — Entity-Relationship (ER) Diagram

## 1. Authentication, Access Control & Activity Tracking Subsystem

The diagram below illustrates the 11 tables and relationships established during the authentication and activity tracking phase:

```mermaid
erDiagram
    BUSINESSES ||--o{ USERS : "employs"
    BUSINESSES ||--o{ SESSIONS : "hosts"
    BUSINESSES ||--o{ AUDIT_LOGS : "logs"
    BUSINESSES ||--o{ USER_PERMISSIONS : "scopes"

    USERS ||--o{ USER_ROLES : "assigned"
    USERS ||--o{ SESSIONS : "starts"
    USERS ||--o{ AUDIT_LOGS : "initiates"
    USERS ||--o{ PASSWORD_RESET_TOKENS : "requests"
    USERS ||--o{ USER_PERMISSIONS : "receives"
    USERS ||--o{ USER_PERMISSIONS : "grants"

    ROLES ||--o{ USER_ROLES : "groups"
    ROLES ||--o{ ROLE_PERMISSIONS : "defines"

    PERMISSIONS ||--o{ ROLE_PERMISSIONS : "categorizes"
    PERMISSIONS ||--o{ USER_PERMISSIONS : "overridden_by"

    BUSINESSES {
        string id PK
        string name
        string code UK
        string email
        string phone
        text address
        boolean is_active
        datetime created_at
        datetime updated_at
    }

    USERS {
        string id PK
        string business_id FK
        string login_id UK
        string name
        string email
        string phone
        string password_hash
        boolean is_active
        datetime created_at
        datetime updated_at
    }

    ROLES {
        string id PK
        string name UK
        string description
        datetime created_at
    }

    PERMISSIONS {
        string id PK
        string code UK
        string module
        string action
        string name
        string description
        datetime created_at
    }

    USER_ROLES {
        string id PK
        string user_id FK
        string role_id FK
        datetime created_at
    }

    ROLE_PERMISSIONS {
        string id PK
        string role_id FK
        string permission_id FK
        datetime created_at
    }

    USER_PERMISSIONS {
        string id PK
        string user_id FK
        string permission_id FK
        string business_id FK
        boolean is_granted
        string granted_by_user_id FK
        datetime created_at
        datetime updated_at
    }

    SESSIONS {
        string id PK
        string token_hash UK
        string user_id FK
        string business_id FK
        string portal
        string ip_address
        text user_agent
        datetime expires_at
        boolean is_revoked
        datetime revoked_at
        datetime created_at
        datetime updated_at
    }

    PASSWORD_RESET_TOKENS {
        string id PK
        string token_hash UK
        string user_id FK
        datetime expires_at
        boolean is_used
        datetime used_at
        datetime created_at
    }

    LOGIN_ATTEMPTS {
        string id PK
        string login_id
        string ip_address
        text user_agent
        boolean is_successful
        string failure_reason
        datetime created_at
    }

    AUDIT_LOGS {
        string id PK
        string business_id FK
        string user_id FK
        string actor_name
        string actor_role
        string action
        string module
        text description
        string entity_type
        string entity_id
        json metadata
        string ip_address
        text user_agent
        datetime created_at
    }
```

---

## 2. Cardinality & Foreign Key Rules

1. **`businesses` -> `users`**: One-to-many. `ON DELETE RESTRICT` (prevents deletion of businesses with active user accounts).
2. **`users` -> `sessions`**: One-to-many. `ON DELETE CASCADE` (deleting a user removes active sessions).
3. **`businesses` -> `audit_logs`**: One-to-many. `ON DELETE SET NULL` (audit records are immutable and preserved even if a business is deactivated).
4. **`users` -> `audit_logs`**: One-to-many. `ON DELETE SET NULL` (audit trail retains actor name and role even if user is removed).
5. **`users` -> `user_permissions`**: One-to-many. Unique compound constraint on `(user_id, permission_id)`.
