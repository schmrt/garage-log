CREATE TABLE `spreadsheet_imports` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`user_id` text NOT NULL,
	`file_name` text NOT NULL,
	`kind` text NOT NULL,
	`row_count` integer NOT NULL,
	`undone_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `expenses` ADD `import_batch_id` text;--> statement-breakpoint
ALTER TABLE `meter_readings` ADD `import_batch_id` text;--> statement-breakpoint
ALTER TABLE `service_records` ADD `import_batch_id` text;