-- CreateTable
CREATE TABLE `balance_items` (
    `serial_number` INTEGER NOT NULL,
    `id` VARCHAR(36) NOT NULL,
    `business_id` VARCHAR(36) NOT NULL,
    `lot_id` VARCHAR(36) NOT NULL,
    `supplier_id` VARCHAR(36) NOT NULL,
    `good_id` VARCHAR(36) NOT NULL,
    `purchase_invoice_id` VARCHAR(36) NOT NULL,
    `purchase_line_id` VARCHAR(36) NOT NULL,
    `created_by_id` VARCHAR(36) NOT NULL,
    `original_quantity` DECIMAL(12, 2) NOT NULL,
    `original_weight` DECIMAL(12, 2) NOT NULL,
    `rate` DECIMAL(12, 2) NOT NULL,
    `per` VARCHAR(1) NOT NULL,
    `quantity` DECIMAL(12, 2) NOT NULL,
    `weight` DECIMAL(12, 2) NOT NULL,
    `loss` DECIMAL(14, 2) NOT NULL,
    `inventory_cost` DECIMAL(14, 2) NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `recorded_date` DATE NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `cancelled_at` DATETIME(3) NULL,
    `revision` INTEGER NOT NULL DEFAULT 1,

    INDEX `balance_items_business_id_recorded_date_id_idx`(`business_id`, `recorded_date`, `id`),
    INDEX `balance_items_lot_id_cancelled_at_idx`(`lot_id`, `cancelled_at`),
    UNIQUE INDEX `balance_items_business_id_serial_number_key`(`business_id`, `serial_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `wastage_movements` (
    `id` VARCHAR(36) NOT NULL,
    `balance_item_id` VARCHAR(36) NOT NULL,
    `actor_id` VARCHAR(36) NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `revision` INTEGER NOT NULL,
    `quantity` DECIMAL(12, 2) NOT NULL,
    `weight` DECIMAL(12, 2) NOT NULL,
    `loss` DECIMAL(14, 2) NOT NULL,
    `inventory_cost` DECIMAL(14, 2) NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `recorded_date` DATE NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `wastage_movements_balance_item_id_revision_kind_key`(`balance_item_id`, `revision`, `kind`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `balance_items` ADD CONSTRAINT `balance_items_business_id_fkey` FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `balance_items` ADD CONSTRAINT `balance_items_lot_id_fkey` FOREIGN KEY (`lot_id`) REFERENCES `inventory_lots`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `balance_items` ADD CONSTRAINT `balance_items_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `contacts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `balance_items` ADD CONSTRAINT `balance_items_good_id_fkey` FOREIGN KEY (`good_id`) REFERENCES `goods`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `balance_items` ADD CONSTRAINT `balance_items_purchase_invoice_id_fkey` FOREIGN KEY (`purchase_invoice_id`) REFERENCES `purchase_invoices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `balance_items` ADD CONSTRAINT `balance_items_purchase_line_id_fkey` FOREIGN KEY (`purchase_line_id`) REFERENCES `purchase_invoice_lines`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `balance_items` ADD CONSTRAINT `balance_items_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wastage_movements` ADD CONSTRAINT `wastage_movements_balance_item_id_fkey` FOREIGN KEY (`balance_item_id`) REFERENCES `balance_items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wastage_movements` ADD CONSTRAINT `wastage_movements_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
