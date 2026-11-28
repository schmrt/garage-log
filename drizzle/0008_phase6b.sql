-- Phase 6b: specs sheet, projects board, components, inspections.
-- ON DELETE clauses on the ALTER lines were added by hand (drizzle-kit leaves them out).
CREATE TABLE `board_columns` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`asset_id` text NOT NULL,
	`name` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`is_done` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `board_columns_asset_idx` ON `board_columns` (`asset_id`);--> statement-breakpoint
CREATE TABLE `card_checklist_items` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`card_id` text NOT NULL,
	`text` text NOT NULL,
	`done` integer DEFAULT false NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`card_id`) REFERENCES `project_cards`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `card_checklist_card_idx` ON `card_checklist_items` (`card_id`);--> statement-breakpoint
CREATE TABLE `card_links` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`card_id` text NOT NULL,
	`url` text NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`card_id`) REFERENCES `project_cards`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `card_links_card_idx` ON `card_links` (`card_id`);--> statement-breakpoint
CREATE TABLE `card_parts` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`card_id` text NOT NULL,
	`name` text NOT NULL,
	`part_number` text DEFAULT '' NOT NULL,
	`vendor` text DEFAULT '' NOT NULL,
	`link` text DEFAULT '' NOT NULL,
	`quantity` real DEFAULT 1 NOT NULL,
	`cost_cents` integer,
	`status` text DEFAULT 'to_buy' NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`card_id`) REFERENCES `project_cards`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `card_parts_card_idx` ON `card_parts` (`card_id`);--> statement-breakpoint
CREATE TABLE `component_installations` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`component_id` text NOT NULL,
	`asset_id` text NOT NULL,
	`installed_date` text NOT NULL,
	`removed_date` text,
	`distance_meter_id` text,
	`distance_start` real,
	`distance_end` real,
	`hours_meter_id` text,
	`hours_start` real,
	`hours_end` real,
	FOREIGN KEY (`component_id`) REFERENCES `components`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`distance_meter_id`) REFERENCES `meters`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`hours_meter_id`) REFERENCES `meters`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `component_installations_component_idx` ON `component_installations` (`component_id`);--> statement-breakpoint
CREATE TABLE `components` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`asset_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text DEFAULT 'other' NOT NULL,
	`brand` text DEFAULT '' NOT NULL,
	`part_number` text DEFAULT '' NOT NULL,
	`purchase_date` text,
	`cost_cents` integer,
	`currency` text DEFAULT 'USD' NOT NULL,
	`status` text DEFAULT 'shelf' NOT NULL,
	`retired_date` text,
	`notes` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `components_asset_idx` ON `components` (`asset_id`);--> statement-breakpoint
CREATE TABLE `inspection_results` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`inspection_id` text NOT NULL,
	`label` text NOT NULL,
	`result` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`project_card_id` text,
	FOREIGN KEY (`inspection_id`) REFERENCES `inspections`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_card_id`) REFERENCES `project_cards`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `inspection_results_inspection_idx` ON `inspection_results` (`inspection_id`);--> statement-breakpoint
CREATE TABLE `inspection_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`asset_type` text,
	`items` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `inspection_templates_user_idx` ON `inspection_templates` (`user_id`);--> statement-breakpoint
CREATE TABLE `inspections` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`asset_id` text NOT NULL,
	`name` text NOT NULL,
	`date` text NOT NULL,
	`meter_value` real,
	`notes` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `inspections_asset_idx` ON `inspections` (`asset_id`,`date`);--> statement-breakpoint
CREATE TABLE `project_cards` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`asset_id` text NOT NULL,
	`column_id` text NOT NULL,
	`title` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`type` text DEFAULT 'other' NOT NULL,
	`priority` text DEFAULT 'normal' NOT NULL,
	`target_date` text,
	`budget_cents` integer,
	`currency` text DEFAULT 'USD' NOT NULL,
	`schedule_item_id` text,
	`position` integer DEFAULT 0 NOT NULL,
	`tags` text DEFAULT '' NOT NULL,
	`done_at` text,
	`remind` integer DEFAULT false NOT NULL,
	`service_record_id` text,
	FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`column_id`) REFERENCES `board_columns`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`schedule_item_id`) REFERENCES `schedule_items`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`service_record_id`) REFERENCES `service_records`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `project_cards_column_idx` ON `project_cards` (`column_id`);--> statement-breakpoint
CREATE INDEX `project_cards_asset_idx` ON `project_cards` (`asset_id`);--> statement-breakpoint
CREATE TABLE `schedule_item_specs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`schedule_item_id` text NOT NULL,
	`spec_entry_id` text NOT NULL,
	FOREIGN KEY (`schedule_item_id`) REFERENCES `schedule_items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`spec_entry_id`) REFERENCES `spec_entries`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `schedule_item_specs_pair` ON `schedule_item_specs` (`schedule_item_id`,`spec_entry_id`);--> statement-breakpoint
CREATE TABLE `spec_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`group_id` text NOT NULL,
	`label` text NOT NULL,
	`value` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`pinned` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `spec_groups`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `spec_entries_group_idx` ON `spec_entries` (`group_id`);--> statement-breakpoint
CREATE TABLE `spec_groups` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`asset_id` text NOT NULL,
	`name` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `spec_groups_asset_idx` ON `spec_groups` (`asset_id`);--> statement-breakpoint
ALTER TABLE `attachments` ADD `project_card_id` text REFERENCES project_cards(id) ON DELETE cascade;--> statement-breakpoint
ALTER TABLE `attachments` ADD `inspection_result_id` text REFERENCES inspection_results(id) ON DELETE cascade;--> statement-breakpoint
ALTER TABLE `schedule_items` ADD `component_id` text REFERENCES components(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `service_line_items` ADD `component_id` text REFERENCES components(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `service_line_items` ADD `component_action` text;