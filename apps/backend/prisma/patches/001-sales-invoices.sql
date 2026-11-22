-- CreateTable
CREATE TABLE `sales_invoices` (
    `id` VARCHAR(36) NOT NULL,
    `business_id` VARCHAR(36) NOT NULL,
    `serial_number` INTEGER NOT NULL,
    `invoice_date` DATE NOT NULL,
    `day_name` VARCHAR(20) NOT NULL,
    `created_timestamp` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_by_user_id` VARCHAR(36) NOT NULL,
    `total_entries` INTEGER NOT NULL DEFAULT 0,
    `total_quantity` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `total_weight` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `total_carate_given_y` INTEGER NOT NULL DEFAULT 0,
    `total_carate_given_n` INTEGER NOT NULL DEFAULT 0,
    `total_carate_received_y` INTEGER NOT NULL DEFAULT 0,
    `total_carate_received_n` INTEGER NOT NULL DEFAULT 0,
    `total_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `total_less` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `net_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `status` VARCHAR(20) NOT NULL DEFAULT 'COMPLETED',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `sales_invoices_business_id_invoice_date_idx`(`business_id`, `invoice_date`),
    INDEX `sales_invoices_created_by_user_id_idx`(`created_by_user_id`),
    INDEX `sales_invoices_serial_number_idx`(`serial_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sales_invoice_lines` (
    `id` VARCHAR(36) NOT NULL,
    `sales_invoice_id` VARCHAR(36) NOT NULL,
    `business_id` VARCHAR(36) NOT NULL,
    `row_number` INTEGER NOT NULL,
    `customer_name` VARCHAR(255) NOT NULL,
    `carate_given` VARCHAR(1) NOT NULL,
    `item_name` VARCHAR(255) NOT NULL,
    `note` TEXT NULL,
    `quantity` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `carate_received` VARCHAR(1) NOT NULL,
    `weight` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `rate` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `per` VARCHAR(1) NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `less` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `sales_invoice_lines_sales_invoice_id_idx`(`sales_invoice_id`),
    INDEX `sales_invoice_lines_business_id_idx`(`business_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `sales_invoices` ADD CONSTRAINT `sales_invoices_business_id_fkey` FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_invoices` ADD CONSTRAINT `sales_invoices_created_by_user_id_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_invoice_lines` ADD CONSTRAINT `sales_invoice_lines_sales_invoice_id_fkey` FOREIGN KEY (`sales_invoice_id`) REFERENCES `sales_invoices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_invoice_lines` ADD CONSTRAINT `sales_invoice_lines_business_id_fkey` FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

