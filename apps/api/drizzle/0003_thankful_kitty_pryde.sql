CREATE TABLE `badge_awards` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`badge_id` integer NOT NULL,
	`mission_id` integer,
	`period_start` integer NOT NULL,
	`prize` text NOT NULL,
	`converted_points` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`badge_id`) REFERENCES `badges`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `badge_awards_user_idx` ON `badge_awards` (`user_id`,`badge_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `badge_awards_period_idx` ON `badge_awards` (`mission_id`,`period_start`);--> statement-breakpoint
CREATE TABLE `badges` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`emoji` text NOT NULL,
	`color` text NOT NULL,
	`prize` text NOT NULL,
	`max_held` integer NOT NULL,
	`points` integer NOT NULL,
	`created_by` integer,
	`created_at` integer NOT NULL,
	`archived_at` integer,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `redemptions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`award_id` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`reviewed_at` integer,
	`reviewed_by` integer,
	FOREIGN KEY (`award_id`) REFERENCES `badge_awards`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `redemptions_status_idx` ON `redemptions` (`status`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `redemptions_one_open_idx` ON `redemptions` (`award_id`) WHERE status <> 'rejected';--> statement-breakpoint
ALTER TABLE `mission_templates` ADD `badge_id` integer REFERENCES badges(id);--> statement-breakpoint
ALTER TABLE `point_entries` ADD `badge_award_id` integer REFERENCES badge_awards(id) ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX `point_entries_badge_award_idx` ON `point_entries` (`badge_award_id`);