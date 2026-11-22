-- AlterTable
ALTER TABLE `purchase_invoice_lines` ADD COLUMN `contact_id` VARCHAR(36) NULL,
    ADD COLUMN `good_id` VARCHAR(36) NULL,
    ADD COLUMN `goods_unit` VARCHAR(20) NULL;

-- AlterTable
ALTER TABLE `sales_invoice_lines` ADD COLUMN `contact_id` VARCHAR(36) NULL,
    ADD COLUMN `good_id` VARCHAR(36) NULL,
    ADD COLUMN `goods_unit` VARCHAR(20) NULL;

-- CreateTable
CREATE TABLE `goods` (
    `id` VARCHAR(36) NOT NULL,
    `business_id` VARCHAR(36) NOT NULL,
    `serial_number` INTEGER NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `name_key` VARCHAR(191) NOT NULL,
    `unit` VARCHAR(20) NOT NULL,
    `note` TEXT NULL,
    `archived_at` DATETIME(3) NULL,

    INDEX `goods_business_id_archived_at_idx`(`business_id`, `archived_at`),
    UNIQUE INDEX `goods_business_id_serial_number_key`(`business_id`, `serial_number`),
    UNIQUE INDEX `goods_business_id_name_key_key`(`business_id`, `name_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `contacts` (
    `id` VARCHAR(36) NOT NULL,
    `business_id` VARCHAR(36) NOT NULL,
    `serial_number` INTEGER NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `name_key` VARCHAR(191) NOT NULL,
    `address` TEXT NULL,
    `state` VARCHAR(40) NULL,
    `mobile` VARCHAR(10) NULL,
    `type` VARCHAR(10) NOT NULL,
    `archived_at` DATETIME(3) NULL,

    INDEX `contacts_business_id_archived_at_idx`(`business_id`, `archived_at`),
    UNIQUE INDEX `contacts_business_id_serial_number_key`(`business_id`, `serial_number`),
    UNIQUE INDEX `contacts_business_id_name_key_key`(`business_id`, `name_key`),
    UNIQUE INDEX `contacts_business_id_mobile_key`(`business_id`, `mobile`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `purchase_invoice_lines` ADD CONSTRAINT `purchase_invoice_lines_good_id_fkey` FOREIGN KEY (`good_id`) REFERENCES `goods`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_invoice_lines` ADD CONSTRAINT `purchase_invoice_lines_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_invoice_lines` ADD CONSTRAINT `sales_invoice_lines_good_id_fkey` FOREIGN KEY (`good_id`) REFERENCES `goods`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_invoice_lines` ADD CONSTRAINT `sales_invoice_lines_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `goods` ADD CONSTRAINT `goods_business_id_fkey` FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contacts` ADD CONSTRAINT `contacts_business_id_fkey` FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

