CREATE TABLE `product_stats_daily` (
	`id` text PRIMARY KEY NOT NULL,
	`store_id` text NOT NULL,
	`product_id` text NOT NULL,
	`date` text NOT NULL,
	`product_views` integer NOT NULL,
	`add_to_cart` integer NOT NULL,
	`whatsapp_orders` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`store_id`) REFERENCES `store`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "product_stats_daily_counts_ck" CHECK("product_stats_daily"."product_views" >= 0 and "product_stats_daily"."add_to_cart" >= 0 and "product_stats_daily"."whatsapp_orders" >= 0),
	CONSTRAINT "product_stats_daily_date_ck" CHECK("product_stats_daily"."date" glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `product_stats_daily_store_product_date_uq` ON `product_stats_daily` (`store_id`,`product_id`,`date`);--> statement-breakpoint
CREATE INDEX `product_stats_daily_store_date_idx` ON `product_stats_daily` (`store_id`,`date`);