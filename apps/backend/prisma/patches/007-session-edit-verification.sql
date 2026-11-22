ALTER TABLE `sessions`
  ADD COLUMN `edit_verified_at` DATETIME(3) NULL,
  ADD COLUMN `edit_attempts` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `edit_retry_at` DATETIME(3) NULL;
