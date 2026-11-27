CREATE TABLE `schedule_events` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`schedule_item_id` text NOT NULL,
	`kind` text NOT NULL,
	`date` text NOT NULL,
	`meter_value` real,
	`snooze_days` integer,
	`snooze_meter` real,
	FOREIGN KEY (`schedule_item_id`) REFERENCES `schedule_items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `schedule_events_item_idx` ON `schedule_events` (`schedule_item_id`);--> statement-breakpoint
CREATE TABLE `schedule_items` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`asset_id` text NOT NULL,
	`name` text NOT NULL,
	`category` text DEFAULT 'other' NOT NULL,
	`meter_id` text,
	`meter_interval` real,
	`time_interval` integer,
	`time_unit` text DEFAULT 'months' NOT NULL,
	`one_off` integer DEFAULT false NOT NULL,
	`due_date` text,
	`due_meter` real,
	`lead_meter` real,
	`lead_days` integer,
	`baseline_date` text NOT NULL,
	`baseline_meter` real,
	`notes` text DEFAULT '' NOT NULL,
	`parts_spec` text DEFAULT '' NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`meter_id`) REFERENCES `meters`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `schedule_items_asset_idx` ON `schedule_items` (`asset_id`);--> statement-breakpoint
CREATE TABLE `service_line_items` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`service_record_id` text NOT NULL,
	`schedule_item_id` text,
	`description` text NOT NULL,
	`type` text DEFAULT 'service' NOT NULL,
	`parts` text DEFAULT '' NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`service_record_id`) REFERENCES `service_records`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`schedule_item_id`) REFERENCES `schedule_items`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `service_line_items_record_idx` ON `service_line_items` (`service_record_id`);--> statement-breakpoint
CREATE INDEX `service_line_items_schedule_idx` ON `service_line_items` (`schedule_item_id`);--> statement-breakpoint
CREATE TABLE `service_records` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`asset_id` text NOT NULL,
	`date` text NOT NULL,
	`performed_by` text DEFAULT 'self' NOT NULL,
	`shop_name` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `service_records_asset_date_idx` ON `service_records` (`asset_id`,`date`);--> statement-breakpoint
-- Edited by hand: drizzle-kit omits ON DELETE for added SQLite columns.
ALTER TABLE `meter_readings` ADD `service_record_id` text REFERENCES service_records(id) ON DELETE CASCADE;