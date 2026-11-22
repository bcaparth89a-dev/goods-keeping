// Goods Keeping - Centralized Permission Registry & Definitions
// Developed by Pronix Digital

export interface PermissionDefinition {
  code: string;
  module: string;
  action: "view" | "create" | "edit" | "delete" | "manage" | "special";
  name: string;
  description: string;
  isSensitive?: boolean;
}

export const SYSTEM_PERMISSIONS: PermissionDefinition[] = [
  ...(["view", "create", "edit", "delete"] as const).map((action) => ({
    code: "contacts:" + action,
    module: "contacts",
    action,
    name: action[0].toUpperCase() + action.slice(1) + " Contacts",
    description: "Manage customer and supplier master records",
  })),
  { code: "sales:price_override", module: "sales", action: "special", name: "Override sale rate", description: "Set a sale rate different from the allocated purchase rate" },
  // 1. Dashboard
  {
    code: "dashboard:view",
    module: "dashboard",
    action: "view",
    name: "View Dashboard",
    description: "Access basic operational dashboard metrics and summaries",
  },

  // 2. Sales
  {
    code: "sales:view",
    module: "sales",
    action: "view",
    name: "View Sales",
    description: "View sales invoices, sales orders, and customer dispatch receipts",
  },
  {
    code: "sales:create",
    module: "sales",
    action: "create",
    name: "Create Sales",
    description: "Create sales invoices and record fruit trade transactions",
  },
  {
    code: "sales:edit",
    module: "sales",
    action: "edit",
    name: "Edit Sales",
    description: "Modify existing sales transactions and draft invoices",
  },
  {
    code: "sales:delete",
    module: "sales",
    action: "delete",
    name: "Delete Sales",
    description: "Cancel or delete sales entries",
    isSensitive: true,
  },

  // 3. Purchases
  {
    code: "purchases:view",
    module: "purchases",
    action: "view",
    name: "View Purchases",
    description: "View purchase bills, farmer arrival vouchers, and supplier invoices",
  },
  {
    code: "purchases:create",
    module: "purchases",
    action: "create",
    name: "Create Purchases",
    description: "Create inward purchase bills and fruit lot receipts",
  },
  {
    code: "purchases:edit",
    module: "purchases",
    action: "edit",
    name: "Edit Purchases",
    description: "Modify purchase bills and carate deductions",
  },
  {
    code: "purchases:delete",
    module: "purchases",
    action: "delete",
    name: "Delete Purchases",
    description: "Cancel or delete purchase entries",
    isSensitive: true,
  },

  // 4. Inventory
  {
    code: "inventory:view",
    module: "inventory",
    action: "view",
    name: "View Inventory",
    description: "View current stock levels, fruit carates, and valuation",
  },
  {
    code: "inventory:create",
    module: "inventory",
    action: "create",
    name: "Add Inventory",
    description: "Add new fruit product items and starting stock",
  },
  {
    code: "inventory:edit",
    module: "inventory",
    action: "edit",
    name: "Edit Inventory",
    description: "Perform stock adjustments and damaged fruit write-offs",
  },
  {
    code: "inventory:delete",
    module: "inventory",
    action: "delete",
    name: "Delete Inventory",
    description: "Remove obsolete stock items",
    isSensitive: true,
  },

  // 5. Expenses
  {
    code: "expenses:view",
    module: "expenses",
    action: "view",
    name: "View Expenses",
    description: "View mandi expenses, freight, labour, and transport vouchers",
  },
  {
    code: "expenses:create",
    module: "expenses",
    action: "create",
    name: "Create Expenses",
    description: "Record operating expenses and cash vouchers",
  },
  {
    code: "expenses:edit",
    module: "expenses",
    action: "edit",
    name: "Edit Expenses",
    description: "Modify recorded expense amounts",
  },
  {
    code: "expenses:delete",
    module: "expenses",
    action: "delete",
    name: "Delete Expenses",
    description: "Cancel or remove expense vouchers",
    isSensitive: true,
  },

  // 6. Accounting Entries & Ledgers
  {
    code: "accounting:view",
    module: "accounting",
    action: "view",
    name: "View Accounting",
    description: "View ledger accounts, journal entries, and cash/bank statements",
  },
  {
    code: "accounting:create",
    module: "accounting",
    action: "create",
    name: "Create Journal Entries",
    description: "Post double-entry journal vouchers and payments",
  },
  {
    code: "accounting:edit",
    module: "accounting",
    action: "edit",
    name: "Edit Journal Entries",
    description: "Edit journal entries before financial lock",
  },
  {
    code: "accounting:delete",
    module: "accounting",
    action: "delete",
    name: "Delete Journal Entries",
    description: "Reverse or delete accounting entries",
    isSensitive: true,
  },

  // 7. Sensitive Financial Reports (Owner Only by default)
  {
    code: "profit_loss:view",
    module: "profit_loss",
    action: "view",
    name: "View Profit & Loss",
    description: "Access confidential profit, loss, gross margins, and commission earnings",
    isSensitive: true,
  },
  {
    code: "financial_reports:view",
    module: "financial_reports",
    action: "view",
    name: "View Financial Reports",
    description: "Access trial balance, balance sheet, and owner equity reports",
    isSensitive: true,
  },

  // 8. Business Settings (Owner Only by default)
  {
    code: "settings:view",
    module: "settings",
    action: "view",
    name: "View Settings",
    description: "View business profile, bank accounts, and invoice templates",
  },
  {
    code: "settings:edit",
    module: "settings",
    action: "edit",
    name: "Edit Settings",
    description: "Update business configurations and financial year controls",
    isSensitive: true,
  },

  // 9. User Management (Owner Only by default)
  {
    code: "users:view",
    module: "users",
    action: "view",
    name: "View Users",
    description: "View employees, partners, and active logins",
  },
  {
    code: "users:manage",
    module: "users",
    action: "manage",
    name: "Manage Users",
    description: "Create, activate, or deactivate business users",
    isSensitive: true,
  },

  // 10. Permission Management (Owner Only by default)
  {
    code: "permissions:manage",
    module: "permissions",
    action: "manage",
    name: "Manage Permissions",
    description: "Grant or revoke page-by-page access for accounting partners",
    isSensitive: true,
  },

  // 11. Activity Tracking
  {
    code: "activities:view_all",
    module: "activities",
    action: "view",
    name: "View All Business Activities",
    description: "Inspect the complete GitHub-style audit feed of all users",
  },
  {
    code: "activities:view_own",
    module: "activities",
    action: "view",
    name: "View Own Activities",
    description: "Inspect own activity history and logs",
  },
];

// Default permissions for Accounting Partner (Restricted by default)
export const DEFAULT_ACCOUNTING_PARTNER_PERMISSIONS: string[] = [
  "dashboard:view",
  "sales:view",
  "sales:create",
  "sales:edit",
  "purchases:view",
  "purchases:create",
  "purchases:edit",
  "inventory:view",
  "expenses:view",
  "expenses:create",
  "expenses:edit",
  "accounting:view",
  "accounting:create",
  "activities:view_own",
];

// All permissions belong to OWNER by default
export const ALL_PERMISSION_CODES: string[] = SYSTEM_PERMISSIONS.map((p) => p.code);

export const MODULE_NAMES = [
  "dashboard",
  "sales",
  "purchases",
  "inventory",
  "expenses",
  "accounting",
  "profit_loss",
  "financial_reports",
  "settings",
  "users",
  "permissions",
  "activities",
] as const;

