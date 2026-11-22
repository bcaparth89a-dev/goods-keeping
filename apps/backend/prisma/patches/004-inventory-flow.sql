-- AlterTable
ALTER TABLE `purchase_invoices` ADD COLUMN `replaces_id` VARCHAR(36) NULL,
    ADD COLUMN `request_id` VARCHAR(36) NULL;

-- AlterTable
ALTER TABLE `sales_invoices` ADD COLUMN `replaces_id` VARCHAR(36) NULL,
    ADD COLUMN `request_id` VARCHAR(36) NULL;

-- CreateTable
CREATE TABLE `inventory_lots` (
    `id` VARCHAR(36) NOT NULL,
    `business_id` VARCHAR(36) NOT NULL,
    `good_id` VARCHAR(36) NOT NULL,
    `supplier_id` VARCHAR(36) NOT NULL,
    `purchase_invoice_id` VARCHAR(36) NOT NULL,
    `purchase_line_id` VARCHAR(36) NOT NULL,
    `original_quantity` DECIMAL(12, 2) NOT NULL,
    `remaining_quantity` DECIMAL(12, 2) NOT NULL,
    `original_weight` DECIMAL(12, 2) NOT NULL,
    `remaining_weight` DECIMAL(12, 2) NOT NULL,
    `purchase_rate` DECIMAL(12, 2) NOT NULL,
    `per` VARCHAR(1) NOT NULL,
    `purchase_amount` DECIMAL(14, 2) NOT NULL,
    `remaining_cost` DECIMAL(14, 2) NOT NULL,
    `purchase_date` DATE NOT NULL,
    `reversed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `inventory_lots_purchase_line_id_key`(`purchase_line_id`),
    INDEX `inventory_lots_business_id_good_id_purchase_date_idx`(`business_id`, `good_id`, `purchase_date`),
    INDEX `inventory_lots_business_id_supplier_id_idx`(`business_id`, `supplier_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_allocations` (
    `id` VARCHAR(36) NOT NULL,
    `business_id` VARCHAR(36) NOT NULL,
    `lot_id` VARCHAR(36) NOT NULL,
    `sales_invoice_id` VARCHAR(36) NOT NULL,
    `sales_line_id` VARCHAR(36) NOT NULL,
    `customer_id` VARCHAR(36) NOT NULL,
    `quantity` DECIMAL(12, 2) NOT NULL,
    `weight` DECIMAL(12, 2) NOT NULL,
    `purchase_cost` DECIMAL(14, 2) NOT NULL,
    `sale_amount` DECIMAL(14, 2) NOT NULL,
    `purchase_rate` DECIMAL(12, 2) NOT NULL,
    `sale_rate` DECIMAL(12, 2) NOT NULL,
    `sale_date` DATE NOT NULL,
    `reversed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `inventory_allocations_business_id_customer_id_sale_date_idx`(`business_id`, `customer_id`, `sale_date`),
    INDEX `inventory_allocations_business_id_sale_date_idx`(`business_id`, `sale_date`),
    UNIQUE INDEX `inventory_allocations_lot_id_sales_line_id_key`(`lot_id`, `sales_line_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `purchase_invoices_replaces_id_key` ON `purchase_invoices`(`replaces_id`);

-- CreateIndex
CREATE UNIQUE INDEX `purchase_invoices_business_id_request_id_key` ON `purchase_invoices`(`business_id`, `request_id`);

-- CreateIndex
CREATE UNIQUE INDEX `sales_invoices_replaces_id_key` ON `sales_invoices`(`replaces_id`);

-- CreateIndex
CREATE UNIQUE INDEX `sales_invoices_business_id_request_id_key` ON `sales_invoices`(`business_id`, `request_id`);

-- AddForeignKey
ALTER TABLE `purchase_invoices` ADD CONSTRAINT `purchase_invoices_replaces_id_fkey` FOREIGN KEY (`replaces_id`) REFERENCES `purchase_invoices`(`id`) ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `sales_invoices` ADD CONSTRAINT `sales_invoices_replaces_id_fkey` FOREIGN KEY (`replaces_id`) REFERENCES `sales_invoices`(`id`) ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `inventory_lots` ADD CONSTRAINT `inventory_lots_business_id_fkey` FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_lots` ADD CONSTRAINT `inventory_lots_good_id_fkey` FOREIGN KEY (`good_id`) REFERENCES `goods`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_lots` ADD CONSTRAINT `inventory_lots_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `contacts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_lots` ADD CONSTRAINT `inventory_lots_purchase_invoice_id_fkey` FOREIGN KEY (`purchase_invoice_id`) REFERENCES `purchase_invoices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_lots` ADD CONSTRAINT `inventory_lots_purchase_line_id_fkey` FOREIGN KEY (`purchase_line_id`) REFERENCES `purchase_invoice_lines`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_allocations` ADD CONSTRAINT `inventory_allocations_business_id_fkey` FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_allocations` ADD CONSTRAINT `inventory_allocations_lot_id_fkey` FOREIGN KEY (`lot_id`) REFERENCES `inventory_lots`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_allocations` ADD CONSTRAINT `inventory_allocations_sales_invoice_id_fkey` FOREIGN KEY (`sales_invoice_id`) REFERENCES `sales_invoices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_allocations` ADD CONSTRAINT `inventory_allocations_sales_line_id_fkey` FOREIGN KEY (`sales_line_id`) REFERENCES `sales_invoice_lines`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_allocations` ADD CONSTRAINT `inventory_allocations_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `contacts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

