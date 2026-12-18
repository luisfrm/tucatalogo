-- Issue #128 (E05): store_users pasa a cuentas por tienda (store_id NOT NULL +
-- UNIQUE(store_id, email) en lugar del UNIQUE(email) global). Recreación de
-- tabla compatible hacia atrás con backfill desde store_members.store_id.
--
-- D1 ejecuta la migración en una sola transacción implícita y no permite
-- apagar `foreign_keys`; `defer_foreign_keys` permite reconstruir el padre sin
-- abortar por las filas hijas. Al soltar el padre, sus hijas con ON DELETE
-- CASCADE (store_sessions y store_accounts) se vaciarían: se copian antes y se
-- restauran después de renombrar la tabla nueva. Cualquier otro hijo conserva
-- sus filas y la FK sigue siendo válida al existir de nuevo store_users.
PRAGMA defer_foreign_keys = on;
--> statement-breakpoint
CREATE TABLE `__new_store_users` (
	`id` text PRIMARY KEY NOT NULL,
	`store_id` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer NOT NULL,
	`name` text NOT NULL,
	`image` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
-- Backfill sin fallback: cada cuenta existente tiene exactamente una
-- membresía por UNIQUE(user_id) en store_members. Si faltara, la subconsulta
-- devuelve NULL y el NOT NULL de store_id hace fallar la migración.
INSERT INTO `__new_store_users` (`id`, `store_id`, `email`, `email_verified`, `name`, `image`, `created_at`, `updated_at`)
SELECT
	`store_users`.`id`,
	(SELECT `store_members`.`store_id` FROM `store_members` WHERE `store_members`.`user_id` = `store_users`.`id`),
	`store_users`.`email`,
	`store_users`.`email_verified`,
	`store_users`.`name`,
	`store_users`.`image`,
	`store_users`.`created_at`,
	`store_users`.`updated_at`
FROM `store_users`;
--> statement-breakpoint
CREATE TABLE `__store_sessions_backup` AS SELECT `id`, `user_id`, `token`, `expires_at`, `ip_address`, `user_agent`, `created_at`, `updated_at` FROM `store_sessions`;
--> statement-breakpoint
CREATE TABLE `__store_accounts_backup` AS SELECT `id`, `user_id`, `account_id`, `provider_id`, `password`, `access_token`, `refresh_token`, `id_token`, `access_token_expires_at`, `refresh_token_expires_at`, `scope`, `created_at`, `updated_at` FROM `store_accounts`;
--> statement-breakpoint
DROP TABLE `store_users`;
--> statement-breakpoint
ALTER TABLE `__new_store_users` RENAME TO `store_users`;
--> statement-breakpoint
INSERT INTO `store_sessions` (`id`, `user_id`, `token`, `expires_at`, `ip_address`, `user_agent`, `created_at`, `updated_at`)
SELECT `id`, `user_id`, `token`, `expires_at`, `ip_address`, `user_agent`, `created_at`, `updated_at` FROM `__store_sessions_backup`;
--> statement-breakpoint
INSERT INTO `store_accounts` (`id`, `user_id`, `account_id`, `provider_id`, `password`, `access_token`, `refresh_token`, `id_token`, `access_token_expires_at`, `refresh_token_expires_at`, `scope`, `created_at`, `updated_at`)
SELECT `id`, `user_id`, `account_id`, `provider_id`, `password`, `access_token`, `refresh_token`, `id_token`, `access_token_expires_at`, `refresh_token_expires_at`, `scope`, `created_at`, `updated_at` FROM `__store_accounts_backup`;
--> statement-breakpoint
DROP TABLE `__store_sessions_backup`;
--> statement-breakpoint
DROP TABLE `__store_accounts_backup`;
--> statement-breakpoint
-- Las filas hijas siguen siendo válidas con la tabla reconstruida; se limpia
-- el registro diferido del DROP para que el COMMIT de D1 no lo rechace.
PRAGMA defer_foreign_keys = off;
--> statement-breakpoint
CREATE UNIQUE INDEX `store_users_store_email_uq` ON `store_users` (`store_id`,`email`);
--> statement-breakpoint
CREATE INDEX `store_users_store_id_idx` ON `store_users` (`store_id`);
