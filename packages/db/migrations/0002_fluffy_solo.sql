CREATE TABLE `store_link` (
	`id` text PRIMARY KEY NOT NULL,
	`store_id` text NOT NULL,
	`label` text NOT NULL,
	`url` text NOT NULL,
	`sort_order` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`store_id`) REFERENCES `store`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `store_link_store_sort_idx` ON `store_link` (`store_id`,`sort_order`);--> statement-breakpoint
ALTER TABLE `store` ADD `address` text;--> statement-breakpoint
ALTER TABLE `store` ADD `phone` text;--> statement-breakpoint
ALTER TABLE `store` ADD `bio` text;