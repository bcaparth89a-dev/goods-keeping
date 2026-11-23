# Business setup and backup archive

The Owner setup wizard stages customers, suppliers, goods, and opening balances for configured cash and bank accounts. Download a CSV template from the relevant step. Keep the headings and upload it as CSV or save it as an Excel (.xlsx) workbook. The importer reads the first worksheet for that step. You can also add and edit rows manually. Supply contact type as CUSTOMER, SUPPLIER, or BOTH, goods unit as CRATE or BOX, and account IDs from the configured finance accounts. Optional fields can be left blank. Save the draft to resume later. Validation reports use one-based data row numbers, excluding the CSV header. Finalization verifies the saved draft again and posts balanced opening vouchers in the same transaction that creates the master records. It uses the existing opening equity account and retains the opening date in the setup record.

Database preparation applies the additive `011-business-setup.sql` patch. This release does not deploy it to a live database.

## One-click backups

A signed-in Owner can create a backup without entering a password. Completed archives are stored under the configured BACKUP_PATH. The main page starts the download automatically after preparing a backup. Backup History is available from the transfer option in Business Setup & Migration and lists completed backups. Older backups created before server storage was added appear in history and can be opened from the copy originally downloaded.

New archives start with GKBACKUP3. Signed-in Owners can import a valid v3 file on an installation that can decrypt it. Treat the file as a sensitive export. For compatible installations, use the same optional 32-byte deployment secret (64 hexadecimal characters) in BACKUP_PORTABILITY_KEY on both servers. If it is unset, v3 uses the installation key. Keep the configured key stable and separate from downloaded copies. The archive key uses HMAC-SHA256 over the UTF-8 string Goods Keeping portable backup v3: followed by the 16-byte salt. The archive header, gzip payload, integrity footer, and authenticated encryption otherwise follow the legacy structure.

Older server-managed archives start with GKBACKUP2. The server creates a random 32-byte installation key in STORAGE_PATH/backup-key/archive.key. Keep that key separately from the archives. To derive an archive key, use HMAC-SHA256 with the installation key over the UTF-8 string Goods Keeping backup v2: followed by the business ID and the 16-byte archive salt. The remaining archive structure is the same as version 1. Keep the installation key and original business ID available to verify these archives after moving servers.

## Legacy archive format version 1

The archive header contains ASCII `GKBACKUP1`, a 16-byte random salt, and a 12-byte random nonce. The archive derives a 32-byte key with Node scrypt defaults (N=16384, r=8, p=1). The header is authenticated additional data. The body is gzip-compressed UTF-8 JSON Lines encrypted with AES-256-GCM. The final 16 bytes are the GCM authentication tag.

The first decrypted line is the manifest. Subsequent lines identify the source table and original row values. The final line contains per-table counts and the SHA-256 checksum of all preceding UTF-8 bytes, including the line terminators. Keep the legacy passphrase separately. The previous download-only workflow did not retain a server copy.

The archive includes business data, selected account information, profile images stored in the database, tenant roles and permissions, master records, invoices and lines, inventory lots and allocations, carate and wastage records, finance records, setup data, and basic activity fields. It excludes authentication secrets, sessions, password-reset tokens, audit metadata, and files outside those database records.

Archive verification accepts an encrypted file of up to 8 MiB and decompresses up to 32 MiB. It checks the format, GCM tag, content checksum, and row counts. The preview endpoint reads the archive and reports whether the signed-in target business is empty. Backup creation streams the database snapshot on the server. Downloads from backup history stream the saved encrypted archive.

## Restore

To restore an older GKBACKUP2 backup into another business on its original installation, open Backup History from the transfer option in Business Setup & Migration in the source business. Select Allow restore beside the backup and enter the destination business code. For the next 24 hours the destination Owner can upload that exact .gkb file, review it, and confirm. An archive from the signed-in business needs no authorization step. Legacy GKBACKUP1 files still require their original passphrase and are unsupported by the simplified restore screen.

After uploading the archive, select the destination. You can load it into the signed-in empty business, create a separate business, or explicitly select replacement of the signed-in business. The separate business uses the archive company name and contact information and receives an independent Owner login. Save the generated sign-in details when they are shown. If a connection failure hides the credentials after creation, a platform administrator can reset the new Owner's password through User Management.

Replacement requires confirmation and the existing edit verification. The system locks the destination, writes and syncs an encrypted safety archive, removes only the destination’s supported business records in dependency order, and imports the archive with remapped IDs. The safety archive record is committed with the restore and can be downloaded from the completion screen or Backup History. A failed import rolls back the database work. Uploaded archives are limited to 8 MiB compressed and 32 MiB expanded. Replacement also stops if the pre-restore snapshot exceeds these limits.

The transaction checks record counts, remaining inventory quantities, weights, costs and accounting postings. The destination keeps its own login accounts and permissions. Same-business restores retain links to known existing users. Other historical actor references are mapped to the restoring or newly provisioned Owner while archived activity text retains original actor names. Archived login accounts, permissions, and media are not re-provisioned. Files absent from the archive cannot be restored.

## Integration test

From the backend directory, build the backend, prepare a disposable local MySQL database called wastage_fixture on port 3337, and run node scripts/test-business-restore.mjs with DATABASE_URL pointing to that database. The script creates test tenants and uses temporary archive storage and an ephemeral encryption secret. It requires the disposable MySQL account to be able to inspect active transactions and interrupt the fixture connection. It covers a cross-business and cross-instance import, ownership of the copied business, replacement with a downloadable safety archive, duplicate IDs, corrupted and incompatible archives, and rollback after a simulated database connection interruption.

Opening inventory and outstanding balances entered outside a backup, additional opening accounts, historical spreadsheet migration, and scheduled backup remain unimplemented.
