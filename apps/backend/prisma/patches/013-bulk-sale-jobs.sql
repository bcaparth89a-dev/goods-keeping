CREATE TABLE `bulk_sale_jobs` (
  `business_id` VARCHAR(36) NOT NULL,
  `request_id` VARCHAR(36) NOT NULL,
  `actor_id` VARCHAR(36) NOT NULL,
  `payload` JSON NOT NULL,
  `results` JSON NOT NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'PENDING',
  `cursor` INTEGER NOT NULL DEFAULT 0,
  `lease_id` VARCHAR(36) NULL,
  `lease_until` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`business_id`, `request_id`),
  INDEX `bulk_sale_jobs_worker_idx` (`status`, `lease_until`, `created_at`),
  CONSTRAINT `bulk_sale_jobs_business_fk` FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
