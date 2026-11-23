# Global search implementation checklist

Each route below is mapped to its search surface or existing access flow. Global search is available from authenticated portal layouts. Role and tab permissions govern links and server results.

Use **Ctrl/Cmd + K** to search, **Up/Down** then **Enter** to select a suggestion, **Alt + Down** to search a focused select with five or more enabled choices, and **the four arrow keys** to move within editable forms and tables, report records, and navigation groups. **Escape** closes a suggestion menu or dialog.

In text fields, Left and Right leave the field at the corresponding caret edge. Use **F2** for native number, date and dropdown arrow editing, then **Escape** to return to navigation. **Space** opens a native select as usual. In read-only tables, Tab into the table and use arrows to inspect cells. Enter focuses the cell’s first action. Standard Tab and Shift + Tab remain available.

New authenticated pages inherit the portal keyboard controls. When adding a module, register its permitted navigation link, use the shared suggestion field for record filters, and verify that server suggestions use the same tenant and tab access as the linked page. Keep ID-backed entry selectors on their existing validation path.

| Portal | Route | Reviewed controls |
| --- | --- | --- |
| business | `/` | Existing portal redirect |
| business | `/account-disabled` | Existing disabled account screen |
| business | `/activities` | Existing compatibility redirect |
| business | `/login` | Existing authentication and validation |
| business | `/owner/aavak` | Party and invoice autocomplete and outstanding invoice search |
| business | `/owner/aavak-report` | Receipt recommendations and date, party and account filters |
| business | `/owner/activities` | Activity search and existing filters |
| business | `/owner/backup` | Owner archive creation, verification, and activity history |
| business | `/owner/setup` | Owner migration wizard and editable import tables |
| business | `/owner/balance-items` | Source lookup, invoice and lot suggestions, and date presets |
| business | `/owner/carates` | Contact, goods and transaction suggestions with date presets |
| business | `/owner/contacts` | Contact suggestions and role filters |
| business | `/owner/dashboard` | Global page and record search |
| business | `/owner/edit-entries` | Party and goods suggestions with date presets |
| business | `/owner/goods` | Goods search suggestions and list filters |
| business | `/owner/goods-flow` | Goods, parties, lot and period filters |
| business | `/owner/goods-ledger` | Goods suggestions and ledger filters |
| business | `/owner/goods-ledger/[id]` | Party and invoice suggestions with month and date presets |
| business | `/owner/inventory` | Goods suggestions and stock filters |
| business | `/owner/javak` | Party and invoice autocomplete and outstanding invoice search |
| business | `/owner/javak-report` | Payment recommendations and date, party and account filters |
| business | `/owner/opening-balance` | Global search and existing account and party controls |
| business | `/owner/partners` | Directory search and suggestions |
| business | `/owner/party-ledger` | Contact suggestions and contact-type filters |
| business | `/owner/party-ledger/[id]` | Voucher suggestions, movement filters and date presets |
| business | `/owner/permissions` | Tab catalogue search and suggestions |
| business | `/owner/profile` | Global search and existing profile and security forms |
| business | `/owner/purchases/entries/[id]` | Global search and original invoice details or edit controls |
| business | `/owner/purchases/entries/new` | Item and supplier autocomplete and table navigation |
| business | `/owner/reports` | Finance suggestions and existing report filters |
| business | `/owner/sales/entries/[id]` | Global search and original invoice details or edit controls |
| business | `/owner/sales/entries/new` | Item and customer autocomplete, lot options and table navigation |
| business | `/owner/transfers` | Global search and keyboard support for account options |
| business | `/partner/aavak` | Party and invoice autocomplete and outstanding invoice search |
| business | `/partner/aavak-report` | Receipt recommendations and date, party and account filters |
| business | `/partner/balance-items` | Source lookup, invoice and lot suggestions, and date presets |
| business | `/partner/carates` | Contact, goods and transaction suggestions with date presets |
| business | `/partner/contacts` | Contact suggestions and role filters |
| business | `/partner/dashboard` | Global page and record search |
| business | `/partner/edit-entries` | Party and goods suggestions with date presets |
| business | `/partner/goods` | Goods search suggestions and list filters |
| business | `/partner/goods-flow` | Goods, parties, lot and period filters |
| business | `/partner/goods-ledger` | Goods suggestions and ledger filters |
| business | `/partner/goods-ledger/[id]` | Party and invoice suggestions with month and date presets |
| business | `/partner/inventory` | Goods suggestions and stock filters |
| business | `/partner/javak` | Party and invoice autocomplete and outstanding invoice search |
| business | `/partner/javak-report` | Payment recommendations and date, party and account filters |
| business | `/partner/opening-balance` | Global search and existing account and party controls |
| business | `/partner/party-ledger` | Contact suggestions and contact-type filters |
| business | `/partner/party-ledger/[id]` | Voucher suggestions, movement filters and date presets |
| business | `/partner/profile` | Global search and existing profile and security forms |
| business | `/partner/purchases/entries/[id]` | Global search and original invoice details or edit controls |
| business | `/partner/purchases/entries/new` | Item and supplier autocomplete and table navigation |
| business | `/partner/reports` | Finance suggestions and existing report filters |
| business | `/partner/sales/entries/[id]` | Global search and original invoice details or edit controls |
| business | `/partner/sales/entries/new` | Item and customer autocomplete, lot options and table navigation |
| business | `/partner/transfers` | Global search and keyboard support for account options |
| business | `/unauthorized` | Existing access-denied screen |
| admin | `/` | Existing portal redirect |
| admin | `/admin/activities` | Activity search and existing filters |
| admin | `/admin/businesses` | Business suggestions and existing management filters |
| admin | `/admin/businesses/[id]` | Owner, partner and activity table search and suggestions |
| admin | `/admin/businesses/new` | Global search and existing registration controls |
| admin | `/admin/dashboard` | Global page and record search |
| admin | `/admin/profile` | Global search and existing profile and security forms |
| admin | `/admin/users` | User suggestions and existing management filters |
| admin | `/login` | Existing authentication and validation |

## Verification

- Matched all 65 page source files to this checklist and the production route manifests.
- Ran an HTTP smoke check for all 65 routes, including the public sign-in pages, portal redirects, and representative IDs for dynamic routes.
- Tested Owner, Accounting Partner, and Admin workflows in Chrome with fixture responses. Covered keyboard launch, inline selection, permitted page links, calendar-month navigation, searchable dropdowns, table cell navigation, Admin business scoping, and filtering owner accounts.
- Tested Aavak and Javak voucher suggestions, report links by voucher number, and tenant isolation against a disposable MySQL database.
- Built both portals and the backend.

## Four-arrow navigation verification

- Matched all 65 routes to both production manifests and ran an HTTP smoke test.
- Used physical key events in Chrome against the production builds with fixture data. Verified Owner Purchase Entry, Accounting Partner Sale Entry, Aavak, Javak, newly added invoice rows, number and date controls, text caret behavior, Tab and Shift + Tab, and horizontal scrolling down to a 390 px viewport.
- Exercised row and cell navigation in all Financial Reports views, Goods and Party Ledger lists and details, Inventory, Edit Entries, Carate Management, Add Goods, Customer/Supplier, Accounting Partners, Tab Permissions, and the Admin Dashboard, Businesses, Users and Activity Logs. Checked filter navigation in Balance Items and Goods Flow and form navigation in Admin My Profile.
- Verified suggestion selection, Escape, read-only cell actions, a restricted Accounting Partner tab, and the English, Gujarati and Hindi keyboard help.
