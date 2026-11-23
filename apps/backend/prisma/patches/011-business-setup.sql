CREATE TABLE `business_setups` (
  `business_id` VARCHAR(36) NOT NULL,
  `draft` JSON NOT NULL,
  `revision` VARCHAR(36) NOT NULL,
  `finalized_at` DATETIME(3) NULL,
  PRIMARY KEY (`business_id`),
  CONSTRAINT `business_setups_business_fk` FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
