CREATE TABLE `attachments` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`asset_id` text NOT NULL,
	`service_record_id` text,
	`expense_id` text,
	`file_name` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`has_thumbnail` integer DEFAULT false NOT NULL,
	`tags` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`service_record_id`) REFERENCES `service_records`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`expense_id`) REFERENCES `expenses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `attachments_asset_idx` ON `attachments` (`asset_id`);--> statement-breakpoint
CREATE INDEX `attachments_service_idx` ON `attachments` (`service_record_id`);--> statement-breakpoint
CREATE INDEX `attachments_expense_idx` ON `attachments` (`expense_id`);--> statement-breakpoint
CREATE TABLE `expense_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `expense_categories_user_name` ON `expense_categories` (`user_id`,`name`);--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`asset_id` text NOT NULL,
	`date` text NOT NULL,
	`category` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`currency` text NOT NULL,
	`vendor` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`type` text,
	`service_record_id` text,
	`tags` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`service_record_id`) REFERENCES `service_records`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "expenses_amount_not_negative" CHECK("expenses"."amount_cents" >= 0)
);
--> statement-breakpoint
CREATE INDEX `expenses_asset_date_idx` ON `expenses` (`asset_id`,`date`);--> statement-breakpoint
CREATE UNIQUE INDEX `expenses_service_record_unique` ON `expenses` (`service_record_id`);--> statement-breakpoint
ALTER TABLE `service_records` ADD `tags` text DEFAULT '' NOT NULL;