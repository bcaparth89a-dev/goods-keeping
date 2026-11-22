ALTER TABLE `sales_invoice_lines` ADD COLUMN `carate_details` JSON NULL;

CREATE TABLE `carate_transactions` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `business_id` VARCHAR(36) NOT NULL,
  `line_id` VARCHAR(36) NOT NULL,
  `direction` VARCHAR(8) NOT NULL,
  `carate_type` VARCHAR(5) NOT NULL,
  `quantity` INTEGER NOT NULL,
  `original_date` DATE NOT NULL,
  `original_time` DATETIME(3) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  `reversed_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `carate_transactions_line_id_direction_key` (`line_id`, `direction`),
  KEY `carates_business_chronology_idx` (`business_id`,`original_date`,`original_time`,`id`),
  CONSTRAINT `carate_transactions_line_id_fkey` FOREIGN KEY (`line_id`) REFERENCES `sales_invoice_lines`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `carate_transactions_quantity_check` CHECK (`quantity` > 0),
  CONSTRAINT `carate_transactions_direction_check` CHECK (`direction` IN ('GIVEN','RECEIVED')),
  CONSTRAINT `carate_transactions_type_check` CHECK (`carate_type` IN ('CHINA','MARKA'))
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
