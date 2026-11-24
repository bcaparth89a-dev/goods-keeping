CREATE TABLE `maintenance_rates` (
  `scope_id` VARCHAR(36) NOT NULL,
  `amount` DECIMAL(14,2) NOT NULL,
  PRIMARY KEY (`scope_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `business_maintenance` (
  `id` VARCHAR(36) NOT NULL,
  `business_id` VARCHAR(36) NOT NULL,
  `cycle` INT NOT NULL,
  `business_created_at` DATETIME(3) NOT NULL,
  `due_date` DATE NOT NULL,
  `amount` DECIMAL(14,2) NULL,
  `currency` CHAR(3) NOT NULL DEFAULT 'INR',
  `provided` BOOLEAN NOT NULL DEFAULT FALSE,
  `paid` BOOLEAN NOT NULL DEFAULT FALSE,
  `payment_date` DATE NULL,
  `payment_method` VARCHAR(60) NULL,
  `payment_reference` VARCHAR(120) NULL,
  `notes` VARCHAR(2000) NOT NULL DEFAULT '',
  `completed_at` DATETIME(3) NULL,
  `completed_by` VARCHAR(36) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `maintenance_business_cycle` (`business_id`,`cycle`),
  KEY `maintenance_due` (`due_date`),
  CONSTRAINT `maintenance_business_fk` FOREIGN KEY (`business_id`) REFERENCES `businesses` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `maintenance_reminders` (
  `maintenance_id` VARCHAR(36) NOT NULL,
  `user_id` VARCHAR(36) NOT NULL,
  `reminder_date` DATE NOT NULL,
  `user_role` VARCHAR(50) NOT NULL,
  `day_number` INT NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `acknowledged_at` DATETIME(3) NULL,
  PRIMARY KEY (`maintenance_id`,`user_id`,`reminder_date`),
  CONSTRAINT `maintenance_reminder_cycle_fk` FOREIGN KEY (`maintenance_id`) REFERENCES `business_maintenance` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `maintenance_reminder_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
