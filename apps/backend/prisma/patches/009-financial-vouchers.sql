-- CreateTable
CREATE TABLE `finance_accounts` (
    `id` VARCHAR(36) NOT NULL,
    `business_id` VARCHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `kind` VARCHAR(8) NOT NULL,

    UNIQUE INDEX `finance_accounts_business_id_name_key`(`business_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `finance_vouchers` (
    `id` VARCHAR(36) NOT NULL,
    `business_id` VARCHAR(36) NOT NULL,
    `direction` VARCHAR(8) NOT NULL,
    `number` INTEGER NOT NULL,
    `request_id` VARCHAR(36) NOT NULL,
    `posted_on` DATE NOT NULL,
    `posted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `account_id` VARCHAR(36) NULL,
    `destination_id` VARCHAR(36) NULL,
    `reference` VARCHAR(120) NULL,
    `created_by_id` VARCHAR(36) NOT NULL,
    `cancelled_at` DATETIME(3) NULL,

    INDEX `finance_vouchers_business_id_posted_on_posted_at_idx`(`business_id`, `posted_on`, `posted_at`),
    UNIQUE INDEX `finance_vouchers_business_id_direction_number_key`(`business_id`, `direction`, `number`),
    UNIQUE INDEX `finance_vouchers_business_id_request_id_key`(`business_id`, `request_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `finance_lines` (
    `id` VARCHAR(36) NOT NULL,
    `superseded_at` DATETIME(3) NULL,
    `voucher_id` VARCHAR(36) NOT NULL,
    `party_id` VARCHAR(36) NULL,
    `party_name` VARCHAR(255) NULL,
    `invoice_id` VARCHAR(36) NULL,
    `invoice_serial` INTEGER NULL,
    `category` VARCHAR(32) NOT NULL,
    `mode` VARCHAR(16) NULL,
    `particulars` VARCHAR(200) NOT NULL,
    `note` VARCHAR(500) NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `debit` VARCHAR(80) NOT NULL,
    `credit` VARCHAR(80) NOT NULL,

    INDEX `finance_lines_invoice_id_party_id_idx`(`invoice_id`, `party_id`),
    INDEX `finance_lines_party_id_idx`(`party_id`),
    INDEX `finance_lines_voucher_id_idx`(`voucher_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `finance_requests` (
    `business_id` VARCHAR(36) NOT NULL,
    `request_id` VARCHAR(36) NOT NULL,
    `voucher_id` VARCHAR(36) NOT NULL,
    `fingerprint` VARCHAR(64) NOT NULL,

    PRIMARY KEY (`business_id`, `request_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `finance_vouchers` ADD CONSTRAINT `finance_vouchers_account_id_fkey` FOREIGN KEY (`account_id`) REFERENCES `finance_accounts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `finance_vouchers` ADD CONSTRAINT `finance_vouchers_destination_id_fkey` FOREIGN KEY (`destination_id`) REFERENCES `finance_accounts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `finance_lines` ADD CONSTRAINT `finance_lines_voucher_id_fkey` FOREIGN KEY (`voucher_id`) REFERENCES `finance_vouchers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

