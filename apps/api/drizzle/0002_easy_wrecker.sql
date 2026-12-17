CREATE TABLE `cashouts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`points` integer NOT NULL,
	`points_per_unit` integer NOT NULL,
	`currency` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`reviewed_at` integer,
	`reviewed_by` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `cashouts_status_idx` ON `cashouts` (`status`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `cashouts_one_pending_idx` ON `cashouts` (`user_id`) WHERE status = 'pending';--> statement-breakpoint
CREATE TABLE `point_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`kind` text NOT NULL,
	`amount` integer NOT NULL,
	`completion_id` integer,
	`mission_id` integer,
	`period_start` integer,
	`cashout_id` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`completion_id`) REFERENCES `completions`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`cashout_id`) REFERENCES `cashouts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `point_entries_user_idx` ON `point_entries` (`user_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `point_entries_completion_idx` ON `point_entries` (`completion_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `point_entries_bonus_idx` ON `point_entries` (`mission_id`,`period_start`);--> statement-breakpoint
CREATE UNIQUE INDEX `point_entries_cashout_idx` ON `point_entries` (`cashout_id`);--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`points_per_unit` integer NOT NULL,
	`currency` text NOT NULL,
	`min_cashout_points` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `mission_templates` ADD `points` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `mission_templates` ADD `bonus_points` integer DEFAULT 0 NOT NULL;