-- AlterTable
ALTER TABLE `purchase_invoices` ADD COLUMN `contact_id` VARCHAR(36) NULL;

-- AlterTable
ALTER TABLE `sales_invoices` ADD COLUMN `contact_id` VARCHAR(36) NULL;

-- AlterTable
ALTER TABLE `goods` ADD COLUMN `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    MODIFY `unit` ENUM('CRATE', 'BOX') NULL;

-- AlterTable
ALTER TABLE `contacts` ADD COLUMN `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `note` TEXT NULL,
    ADD COLUMN `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    MODIFY `type` ENUM('CUSTOMER', 'SUPPLIER', 'BOTH') NULL;

-- CreateTable
CREATE TABLE `master_serials` (
    `business_id` VARCHAR(36) NOT NULL,
    `kind` ENUM('GOODS', 'CONTACTS') NOT NULL,
    `last_number` INTEGER NOT NULL,

    PRIMARY KEY (`business_id`, `kind`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX contacts_business_id_name_key_idx ON contacts(business_id, name_key);

-- DropIndex
DROP INDEX `contacts_business_id_name_key_key` ON `contacts`;

-- AddForeignKey
ALTER TABLE `purchase_invoices` ADD CONSTRAINT `purchase_invoices_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_invoices` ADD CONSTRAINT `sales_invoices_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `master_serials` ADD CONSTRAINT `master_serials_business_id_fkey` FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Continue each sequence after its highest assigned serial, including archived rows.
INSERT INTO master_serials (business_id, kind, last_number)
SELECT business_id, 'GOODS', MAX(serial_number) FROM goods GROUP BY business_id;

INSERT INTO master_serials (business_id, kind, last_number)
SELECT business_id, 'CONTACTS', MAX(serial_number) FROM contacts GROUP BY business_id;
