-- Phase 6a: fuel log, recurring expenses, saved templates, API tokens.
-- ON DELETE clauses on the ALTER lines were added by hand (drizzle-kit leaves them out).
CREATE TABLE `api_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`token_hash` text NOT NULL,
	`prefix` text NOT NULL,
	`last_used_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `api_tokens_token_hash_unique` ON `api_tokens` (`token_hash`);--> statement-breakpoint
CREATE INDEX `api_tokens_user_idx` ON `api_tokens` (`user_id`);--> statement-breakpoint
CREATE TABLE `expense_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`asset_id` text NOT NULL,
	`category` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`currency` text NOT NULL,
	`vendor` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`frequency` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text,
	`generated_through` text,
	`active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "expense_rules_amount_not_negative" CHECK("expense_rules"."amount_cents" >= 0)
);
--> statement-breakpoint
CREATE INDEX `expense_rules_asset_idx` ON `expense_rules` (`asset_id`);--> statement-breakpoint
CREATE TABLE `fuel_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`asset_id` text NOT NULL,
	`meter_id` text NOT NULL,
	`date` text NOT NULL,
	`odometer` real NOT NULL,
	`volume` real NOT NULL,
	`volume_unit` text NOT NULL,
	`full_tank` integer DEFAULT true NOT NULL,
	`missed_previous` integer DEFAULT false NOT NULL,
	`vendor` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`import_batch_id` text,
	FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`meter_id`) REFERENCES `meters`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "fuel_entries_volume_positive" CHECK("fuel_entries"."volume" > 0)
);
--> statement-breakpoint
CREATE INDEX `fuel_entries_asset_date_idx` ON `fuel_entries` (`asset_id`,`date`);--> statement-breakpoint
CREATE TABLE `schedule_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`asset_type` text NOT NULL,
	`items` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `schedule_templates_user_idx` ON `schedule_templates` (`user_id`);--> statement-breakpoint
ALTER TABLE `assets` ADD `fuel_enabled` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `expenses` ADD `fuel_entry_id` text REFERENCES fuel_entries(id) ON DELETE cascade;--> statement-breakpoint
ALTER TABLE `expenses` ADD `expense_rule_id` text REFERENCES expense_rules(id) ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX `expenses_fuel_entry_unique` ON `expenses` (`fuel_entry_id`);--> statement-breakpoint
ALTER TABLE `meter_readings` ADD `fuel_entry_id` text REFERENCES fuel_entries(id) ON DELETE cascade;