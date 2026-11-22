-- AlterTable businesses to add status
ALTER TABLE `businesses` ADD COLUMN `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE';

-- CreateIndex for unique email on users
CREATE UNIQUE INDEX `users_email_key` ON `users`(`email`);

