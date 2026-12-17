CREATE TABLE `store_invitations` (
	`id` text PRIMARY KEY NOT NULL,
	`store_id` text NOT NULL,
	`email` text NOT NULL,
	`role` text NOT NULL,
	`token_hash` text NOT NULL,
	`status` text NOT NULL,
	`expires_at` integer NOT NULL,
	`invited_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`accepted_at` integer,
	FOREIGN KEY (`store_id`) REFERENCES `store`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`invited_by`) REFERENCES `store_users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "store_invitations_role_ck" CHECK("store_invitations"."role" in ('editor','reader')),
	CONSTRAINT "store_invitations_status_ck" CHECK("store_invitations"."status" in ('pending','accepted','expired','revoked'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `store_invitations_pending_uq` ON `store_invitations` (`store_id`,`email`) WHERE "store_invitations"."status" = 'pending';--> statement-breakpoint
CREATE INDEX `store_invitations_store_id_idx` ON `store_invitations` (`store_id`);--> statement-breakpoint
CREATE INDEX `store_invitations_expires_at_idx` ON `store_invitations` (`expires_at`);--> statement-breakpoint
CREATE TABLE `store_members` (
	`id` text PRIMARY KEY NOT NULL,
	`store_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`store_id`) REFERENCES `store`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `store_users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "store_members_role_ck" CHECK("store_members"."role" in ('owner','editor','reader'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `store_members_store_user_uq` ON `store_members` (`store_id`,`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `store_members_user_id_uq` ON `store_members` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `store_members_owner_uq` ON `store_members` (`store_id`) WHERE "store_members"."role" = 'owner';--> statement-breakpoint
CREATE INDEX `store_members_store_id_idx` ON `store_members` (`store_id`);--> statement-breakpoint
-- Backfill (issue #82): cada tienda existente recibe la membresía `owner` de
-- su `store.owner_id`. Id determinista + `INSERT OR IGNORE`: reejecutarlo es
-- idempotente y no duplica ni falla contra las unicidades.
INSERT OR IGNORE INTO `store_members` (`id`, `store_id`, `user_id`, `role`, `created_at`, `updated_at`)
SELECT 'member_owner_' || `store`.`id`, `store`.`id`, `store`.`owner_id`, 'owner', `store`.`created_at`, `store`.`updated_at`
FROM `store`;