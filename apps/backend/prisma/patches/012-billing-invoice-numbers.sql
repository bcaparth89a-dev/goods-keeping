ALTER TABLE `businesses` ADD COLUMN `sale_invoice_counter` INT NOT NULL DEFAULT 0, ADD COLUMN `purchase_invoice_counter` INT NOT NULL DEFAULT 0;
ALTER TABLE `sales_invoices` ADD COLUMN `invoice_number` VARCHAR(90) NULL, ADD COLUMN `invoice_revision` VARCHAR(36) NOT NULL DEFAULT '';
ALTER TABLE `purchase_invoices` ADD COLUMN `invoice_number` VARCHAR(90) NULL, ADD COLUMN `invoice_revision` VARCHAR(36) NOT NULL DEFAULT '';
ALTER TABLE `sales_invoices` ADD UNIQUE INDEX `sales_billing_number_uq` (`business_id`, `invoice_number`, `invoice_revision`);
ALTER TABLE `purchase_invoices` ADD UNIQUE INDEX `purchase_billing_number_uq` (`business_id`, `invoice_number`, `invoice_revision`);
