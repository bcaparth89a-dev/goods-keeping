-- AlterTable
ALTER TABLE `purchase_invoice_lines` ADD COLUMN `expected_sale_value` DECIMAL(14, 2) NULL,
    ADD COLUMN `selling_per` VARCHAR(1) NULL,
    ADD COLUMN `selling_rate` DECIMAL(12, 2) NULL;

-- AlterTable
ALTER TABLE `inventory_lots` ADD COLUMN `expected_sale_value` DECIMAL(14, 2) NULL,
    ADD COLUMN `opening_cost` DECIMAL(14, 2) NULL,
    ADD COLUMN `opening_quantity` DECIMAL(12, 2) NULL,
    ADD COLUMN `opening_weight` DECIMAL(12, 2) NULL,
    ADD COLUMN `reconciled_at` DATETIME(3) NULL,
    ADD COLUMN `selling_per` VARCHAR(1) NULL,
    ADD COLUMN `selling_rate` DECIMAL(12, 2) NULL;

-- AlterTable
ALTER TABLE `inventory_allocations` ADD COLUMN `intended_selling_per` VARCHAR(1) NULL,
    ADD COLUMN `intended_selling_rate` DECIMAL(12, 2) NULL,
    ADD COLUMN `override_at` DATETIME(3) NULL,
    ADD COLUMN `override_by_id` VARCHAR(36) NULL,
    ADD COLUMN `override_reason` VARCHAR(500) NULL,
    ADD COLUMN `purchase_per` VARCHAR(1) NULL;

-- AddForeignKey
ALTER TABLE `inventory_allocations` ADD CONSTRAINT `inventory_allocations_override_by_id_fkey` FOREIGN KEY (`override_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

