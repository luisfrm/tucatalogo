import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

import { getTableConfig } from "drizzle-orm/sqlite-core";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";

import * as schema from "../schema/index";

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const migrationsDir = join(packageDir, "migrations");
const seedsDir = join(packageDir, "seeds");

/**
 * Verificación del esquema sin D1: se inspecciona la configuración que Drizzle
 * expone para cada tabla (`getTableConfig`) y el SQL generado en `migrations/`.
 * Las constraints se probaron además contra D1 local con
 * `wrangler d1 execute ... --local` (ver reporte de F1).
 */

const TABLES = {
  admin_users: schema.adminUsers,
  admin_sessions: schema.adminSessions,
  admin_accounts: schema.adminAccounts,
  admin_verifications: schema.adminVerifications,
  admin_two_factor: schema.adminTwoFactor,
  store_users: schema.storeUsers,
  store_sessions: schema.storeSessions,
  store_accounts: schema.storeAccounts,
  store_verifications: schema.storeVerifications,
  signup_intent: schema.signupIntents,
  store: schema.stores,
  category: schema.categories,
  product: schema.products,
  product_image: schema.productImages,
  hero_slide: schema.heroSlides,
  store_link: schema.storeLinks,
  store_members: schema.storeMembers,
  store_invitations: schema.storeInvitations,
  slug_reservation: schema.slugReservations,
  audit_log: schema.auditLogs,
  rate_limit_counter: schema.rateLimitCounters,
  product_stats_daily: schema.productStatsDaily,
} satisfies Record<string, SQLiteTable>;

const tableConfig = (table: SQLiteTable) => getTableConfig(table);
const tableName = (table: SQLiteTable) => tableConfig(table).name;
const columnsOf = (table: SQLiteTable) => tableConfig(table).columns.map((c) => c.name);

const migrationFiles = readdirSync(migrationsDir)
  .filter((entry) => entry.endsWith(".sql"))
  .sort();
const migrationSql = migrationFiles
  .map((file) => readFileSync(join(migrationsDir, file), "utf8"))
  .join("\n");
const migrationEntries = migrationFiles.map((file) => ({
  file,
  statements: readFileSync(join(migrationsDir, file), "utf8")
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0),
}));
const membershipMigration = migrationEntries.find((entry) =>
  entry.statements.some((statement) => statement.includes("CREATE TABLE `store_members`")),
);
const storeUsersStoreIdMigration = migrationEntries.find((entry) =>
  entry.statements.some((statement) => statement.includes("store_users_store_email_uq")),
);

function indexByName(table: SQLiteTable, name: string) {
  return tableConfig(table).indexes.find((index) => index.config.name === name);
}

function indexColumnNames(table: SQLiteTable, name: string): string[] {
  const index = indexByName(table, name);
  if (!index) return [];
  return index.config.columns.map((column) => (column as SQLiteColumn).name ?? "<sql>");
}

/** Pares (tabla, columna, onDelete) de las FK declaradas. */
function foreignKeysOf(table: SQLiteTable) {
  return tableConfig(table).foreignKeys.map((fk) => ({
    column: fk.reference().columns[0]?.name,
    table: tableName(fk.reference().foreignTable),
    onDelete: fk.onDelete ?? "no action",
  }));
}

/** Conjuntos únicos: inline `unique()`, `uniqueIndex` y `unique()` compuesto. */
function uniqueColumnSets(table: SQLiteTable): string[][] {
  const config = tableConfig(table);
  const sets: string[][] = [
    ...config.uniqueConstraints.map((constraint) => constraint.columns.map((c) => c.name)),
    ...config.indexes
      .filter((index) => index.config.unique)
      .map((index) => index.config.columns.map((c) => (c as SQLiteColumn).name ?? "<sql>")),
  ];

  for (const column of config.columns) {
    if ((column as unknown as { isUnique?: boolean }).isUnique === true) {
      sets.push([column.name]);
    }
  }

  return sets;
}

function expectUnique(table: SQLiteTable, columns: string[]) {
  expect(uniqueColumnSets(table)).toContainEqual(columns);
}

describe("estructura de packages/db", () => {
  it("mantiene las carpetas que consumen los subagentes y el CI", () => {
    expect(existsSync(join(packageDir, "schema", "index.ts"))).toBe(true);
    expect(existsSync(migrationsDir)).toBe(true);
    expect(existsSync(seedsDir)).toBe(true);
    expect(existsSync(join(packageDir, "drizzle.config.ts"))).toBe(true);
  });

  it("declara las 22 tablas: PLAN §6 más store_link, rate limit, store_members, store_invitations y product_stats_daily", () => {
    expect(Object.keys(TABLES)).toHaveLength(22);
    for (const [name, table] of Object.entries(TABLES)) {
      expect(tableName(table)).toBe(name);
    }
  });
});

const EXPECTED_COLUMNS: Record<keyof typeof TABLES, string[]> = {
  admin_users: ["id", "email", "email_verified", "name", "image", "two_factor_enabled", "created_at", "updated_at"],
  admin_sessions: ["id", "user_id", "token", "expires_at", "ip_address", "user_agent", "created_at", "updated_at"],
  admin_accounts: [
    "id",
    "user_id",
    "account_id",
    "provider_id",
    "password",
    "access_token",
    "refresh_token",
    "id_token",
    "access_token_expires_at",
    "refresh_token_expires_at",
    "scope",
    "created_at",
    "updated_at",
  ],
  admin_verifications: ["id", "identifier", "value", "expires_at", "created_at", "updated_at"],
  admin_two_factor: [
    "id",
    "user_id",
    "secret",
    "backup_codes",
    "verified",
    "failed_verification_count",
    "locked_until",
    "created_at",
    "updated_at",
  ],
  store_users: ["id", "store_id", "email", "email_verified", "name", "image", "created_at", "updated_at"],
  store_sessions: ["id", "user_id", "token", "expires_at", "ip_address", "user_agent", "created_at", "updated_at"],
  store_accounts: [
    "id",
    "user_id",
    "account_id",
    "provider_id",
    "password",
    "access_token",
    "refresh_token",
    "id_token",
    "access_token_expires_at",
    "refresh_token_expires_at",
    "scope",
    "created_at",
    "updated_at",
  ],
  store_verifications: ["id", "identifier", "value", "expires_at", "created_at", "updated_at"],
  signup_intent: ["id", "email", "otp_hash", "attempts", "expires_at", "last_sent_at", "consumed_at", "ip_hash", "created_at"],
  store: [
    "id",
    "owner_id",
    "slug",
    "name",
    "status",
    "suspended_by",
    "suspended_reason",
    "suspended_at",
    "theme_id",
    "primary_color",
    "color_mode_default",
    "currency",
    "plan",
    "whatsapp_number",
    "whatsapp_message_template",
    "address",
    "phone",
    "bio",
    "logo_key",
    "favicon_key",
    "apple_touch_icon_key",
    "created_at",
    "updated_at",
  ],
  category: ["id", "store_id", "name", "slug", "sort_order", "created_at", "updated_at"],
  product: [
    "id",
    "store_id",
    "category_id",
    "name",
    "slug",
    "description",
    "price_minor",
    "is_active",
    "is_deleted",
    "sort_order",
    "created_at",
    "updated_at",
  ],
  product_image: ["id", "product_id", "r2_key", "alt", "width", "height", "sort_order", "created_at"],
  hero_slide: [
    "id",
    "store_id",
    "image_desktop_key",
    "image_mobile_key",
    "title",
    "subtitle",
    "cta_label",
    "cta_url",
    "sort_order",
    "is_active",
    "created_at",
    "updated_at",
  ],
  store_link: ["id", "store_id", "label", "url", "sort_order", "created_at", "updated_at"],
  store_members: ["id", "store_id", "user_id", "role", "created_at", "updated_at"],
  store_invitations: [
    "id",
    "store_id",
    "email",
    "role",
    "token_hash",
    "status",
    "expires_at",
    "invited_by",
    "created_at",
    "accepted_at",
  ],
  slug_reservation: ["id", "slug", "store_id", "reason", "reserved_until", "created_at"],
  audit_log: [
    "id",
    "actor_type",
    "actor_id",
    "store_id",
    "store_slug",
    "action",
    "target_type",
    "target_id",
    "metadata",
    "ip_hash",
    "created_at",
  ],
  rate_limit_counter: ["bucket", "count", "window_started_at", "expires_at", "updated_at"],
  product_stats_daily: [
    "id",
    "store_id",
    "product_id",
    "date",
    "product_views",
    "add_to_cart",
    "whatsapp_orders",
    "created_at",
    "updated_at",
  ],
};

describe("columnas por tabla", () => {
  for (const [name, table] of Object.entries(TABLES)) {
    it(`${name} expone exactamente las columnas de PLAN §6`, () => {
      expect(columnsOf(table)).toEqual(EXPECTED_COLUMNS[name as keyof typeof TABLES]);
    });
  }

  it("store no tiene isActive y product no duplica currency", () => {
    expect(columnsOf(schema.stores)).not.toContain("is_active");
    expect(columnsOf(schema.products)).not.toContain("currency");
    expect(columnsOf(schema.storeLinks)).not.toContain("is_active");
  });

  it("store conserva la columna legada primary_color mientras el contrato la retira", () => {
    expect(columnsOf(schema.stores)).toContain("primary_color");
  });

  it("signup_intent nunca guarda contraseña, nombre ni slug", () => {
    const columns = columnsOf(schema.signupIntents);
    expect(columns).not.toContain("password");
    expect(columns).not.toContain("name");
    expect(columns).not.toContain("slug");
    expect(columns).toContain("otp_hash");
  });
});

describe("unicidad", () => {
  it("una cuenta = una tienda y slug único", () => {
    expectUnique(schema.stores, ["slug"]);
    expectUnique(schema.stores, ["owner_id"]);
  });

  it("email único en console y único por tienda en store_users (issue #128)", () => {
    expectUnique(schema.adminUsers, ["email"]);
    expectUnique(schema.storeUsers, ["store_id", "email"]);
    expect(uniqueColumnSets(schema.storeUsers)).not.toContainEqual(["email"]);
  });

  it("slug único por tienda en categoría y slug único global en cuarentena", () => {
    expectUnique(schema.categories, ["store_id", "slug"]);
    expectUnique(schema.slugReservations, ["slug"]);
  });

  it("tokens de sesión y credenciales por proveedor", () => {
    expectUnique(schema.adminSessions, ["token"]);
    expectUnique(schema.storeSessions, ["token"]);
    expectUnique(schema.adminAccounts, ["provider_id", "account_id"]);
    expectUnique(schema.storeAccounts, ["provider_id", "account_id"]);
    expectUnique(schema.adminTwoFactor, ["user_id"]);
  });

  it("producto: UNIQUE(store_id, slug) parcial WHERE is_deleted = 0", () => {
    const index = indexByName(schema.products, "product_store_slug_uq");

    expect(index).toBeDefined();
    expect(index?.config.unique).toBe(true);
    expect(indexColumnNames(schema.products, "product_store_slug_uq")).toEqual(["store_id", "slug"]);
    // El índice es parcial: sólo se genera DDL con WHERE si `where` está definido.
    expect(index?.config.where).toBeDefined();
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX `product_store_slug_uq` ON `product` (`store_id`,`slug`) WHERE "product"."is_deleted" = 0;',
    );
  });

  it("store_members: membresía única por tienda y cuenta, user_id único y owner único parcial", () => {
    expectUnique(schema.storeMembers, ["store_id", "user_id"]);
    expectUnique(schema.storeMembers, ["user_id"]);

    const ownerIndex = indexByName(schema.storeMembers, "store_members_owner_uq");
    expect(ownerIndex).toBeDefined();
    expect(ownerIndex?.config.unique).toBe(true);
    expect(indexColumnNames(schema.storeMembers, "store_members_owner_uq")).toEqual(["store_id"]);
    expect(ownerIndex?.config.where).toBeDefined();
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX `store_members_owner_uq` ON `store_members` (`store_id`) WHERE "store_members"."role" = \'owner\';',
    );
  });

  it("product_stats_daily: UNIQUE(store_id, product_id, date) es la clave de idempotencia del cron", () => {
    expectUnique(schema.productStatsDaily, ["store_id", "product_id", "date"]);
    expect(migrationSql).toContain(
      "CREATE UNIQUE INDEX `product_stats_daily_store_product_date_uq` ON `product_stats_daily` (`store_id`,`product_id`,`date`);",
    );
  });

  it("store_invitations: una sola invitación pending por (store_id, email)", () => {
    const index = indexByName(schema.storeInvitations, "store_invitations_pending_uq");

    expect(index).toBeDefined();
    expect(index?.config.unique).toBe(true);
    expect(indexColumnNames(schema.storeInvitations, "store_invitations_pending_uq")).toEqual([
      "store_id",
      "email",
    ]);
    expect(index?.config.where).toBeDefined();
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX `store_invitations_pending_uq` ON `store_invitations` (`store_id`,`email`) WHERE "store_invitations"."status" = \'pending\';',
    );
  });
});

describe("checks", () => {
  it("acota status, suspended_by, currency y color_mode_default", () => {
    const checks = tableConfig(schema.stores).checks.map((check) => check.name);

    expect(checks).toEqual(
      expect.arrayContaining([
        "store_status_ck",
        "store_suspended_by_ck",
        "store_suspension_consistency_ck",
        "store_currency_ck",
        "store_color_mode_default_ck",
      ]),
    );
    expect(checks).toHaveLength(5);
  });

  it("el SQL generado usa los valores del enum y la coherencia de suspensión", () => {
    expect(migrationSql).toContain(
      "CHECK(\"store\".\"status\" in ('pending','active','suspended'))",
    );
    expect(migrationSql).toContain(
      "CHECK(\"store\".\"suspended_by\" is null or \"store\".\"suspended_by\" in ('owner','admin'))",
    );
    expect(migrationSql).toContain(
      "CHECK((\"store\".\"status\" = 'suspended') = (\"store\".\"suspended_by\" is not null))",
    );
    expect(migrationSql).toContain(
      "CHECK(\"store\".\"currency\" in ('USD','EUR','COP','VES','ARS'))",
    );
    expect(migrationSql).toContain(
      "CHECK(\"store\".\"color_mode_default\" in ('light','dark'))",
    );
  });

  it("precio no negativo y actor_type acotado", () => {
    expect(migrationSql).toContain('CHECK("product"."price_minor" >= 0)');
    expect(migrationSql).toContain("CHECK(\"audit_log\".\"actor_type\" in ('admin','owner','system'))");
  });

  it("ninguna columna declara DEFAULT en DDL (el service asigna estado y configuración)", () => {
    expect(migrationSql).not.toMatch(/\bDEFAULT\b/i);
  });

  it("product_stats_daily: conteos ≥ 0 y día UTC con forma YYYY-MM-DD", () => {
    expect(tableConfig(schema.productStatsDaily).checks.map((check) => check.name)).toEqual([
      "product_stats_daily_counts_ck",
      "product_stats_daily_date_ck",
    ]);
    expect(migrationSql).toContain(
      'CHECK("product_stats_daily"."product_views" >= 0 and "product_stats_daily"."add_to_cart" >= 0 and "product_stats_daily"."whatsapp_orders" >= 0)',
    );
    expect(migrationSql).toContain(
      "CHECK(\"product_stats_daily\".\"date\" glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')",
    );
  });

  it("acota roles de membresía e invitación y estados de invitación", () => {
    expect(tableConfig(schema.storeMembers).checks.map((check) => check.name)).toEqual([
      "store_members_role_ck",
    ]);
    expect(migrationSql).toContain(
      "CHECK(\"store_members\".\"role\" in ('owner','editor','reader'))",
    );

    const invitationChecks = tableConfig(schema.storeInvitations).checks.map((check) => check.name);
    expect(invitationChecks).toHaveLength(2);
    expect(invitationChecks).toEqual(
      expect.arrayContaining(["store_invitations_role_ck", "store_invitations_status_ck"]),
    );
    expect(migrationSql).toContain("CHECK(\"store_invitations\".\"role\" in ('editor','reader'))");
    expect(migrationSql).toContain(
      "CHECK(\"store_invitations\".\"status\" in ('pending','accepted','expired','revoked'))",
    );
  });
});

describe("índices de listado", () => {
  const listingIndexes: Array<[SQLiteTable, string, string[]]> = [
    [schema.products, "product_store_listing_idx", ["store_id", "is_deleted", "is_active", "sort_order"]],
    [schema.products, "product_store_category_idx", ["store_id", "category_id"]],
    [schema.productImages, "product_image_product_sort_idx", ["product_id", "sort_order"]],
    [schema.heroSlides, "hero_slide_store_active_sort_idx", ["store_id", "is_active", "sort_order"]],
    [schema.storeLinks, "store_link_store_sort_idx", ["store_id", "sort_order"]],
    [schema.signupIntents, "signup_intent_email_idx", ["email"]],
    [schema.signupIntents, "signup_intent_expires_at_idx", ["expires_at"]],
    [schema.storeUsers, "store_users_store_id_idx", ["store_id"]],
    [schema.storeMembers, "store_members_store_id_idx", ["store_id"]],
    [schema.storeInvitations, "store_invitations_store_id_idx", ["store_id"]],
    [schema.storeInvitations, "store_invitations_expires_at_idx", ["expires_at"]],
    [schema.slugReservations, "slug_reservation_reserved_until_idx", ["reserved_until"]],
    [schema.productStatsDaily, "product_stats_daily_store_date_idx", ["store_id", "date"]],
  ];

  for (const [table, name, columns] of listingIndexes) {
    it(`${name} cubre (${columns.join(", ")})`, () => {
      expect(indexColumnNames(table, name)).toEqual(columns);
    });
  }

  it("audit_log indexa por tienda, actor y acción, con created_at descendente", () => {
    for (const name of [
      "audit_log_store_created_idx",
      "audit_log_actor_created_idx",
      "audit_log_action_created_idx",
    ]) {
      const index = indexByName(schema.auditLogs, name);
      expect(index).toBeDefined();
      expect(index?.config.columns).toHaveLength(2);
    }

    expect(migrationSql).toContain(
      'CREATE INDEX `audit_log_store_created_idx` ON `audit_log` (`store_id`,"created_at" desc);',
    );
    expect(migrationSql).toContain(
      'CREATE INDEX `audit_log_actor_created_idx` ON `audit_log` (`actor_id`,"created_at" desc);',
    );
    expect(migrationSql).toContain(
      'CREATE INDEX `audit_log_action_created_idx` ON `audit_log` (`action`,"created_at" desc);',
    );
  });

  it("las tablas de verificación buscan por identifier", () => {
    expect(indexColumnNames(schema.storeVerifications, "store_verifications_identifier_idx")).toEqual([
      "identifier",
    ]);
    expect(indexColumnNames(schema.adminVerifications, "admin_verifications_identifier_idx")).toEqual([
      "identifier",
    ]);
  });
});

describe("claves foráneas", () => {
  it("cascade en los hijos de tienda y producto", () => {
    expect(foreignKeysOf(schema.categories)).toContainEqual({
      column: "store_id",
      table: "store",
      onDelete: "cascade",
    });
    expect(foreignKeysOf(schema.products)).toContainEqual({
      column: "store_id",
      table: "store",
      onDelete: "cascade",
    });
    expect(foreignKeysOf(schema.productImages)).toContainEqual({
      column: "product_id",
      table: "product",
      onDelete: "cascade",
    });
    expect(foreignKeysOf(schema.heroSlides)).toContainEqual({
      column: "store_id",
      table: "store",
      onDelete: "cascade",
    });
    expect(foreignKeysOf(schema.storeLinks)).toContainEqual({
      column: "store_id",
      table: "store",
      onDelete: "cascade",
    });
  });

  it("product_stats_daily: cascade con la tienda y con el producto", () => {
    expect(foreignKeysOf(schema.productStatsDaily)).toHaveLength(2);
    expect(foreignKeysOf(schema.productStatsDaily)).toContainEqual({
      column: "store_id",
      table: "store",
      onDelete: "cascade",
    });
    expect(foreignKeysOf(schema.productStatsDaily)).toContainEqual({
      column: "product_id",
      table: "product",
      onDelete: "cascade",
    });
  });

  it("product.category_id es set null: borrar la categoría no borra productos", () => {
    expect(foreignKeysOf(schema.products)).toContainEqual({
      column: "category_id",
      table: "category",
      onDelete: "set null",
    });
  });

  it("sesiones, cuentas y 2FA caen con su usuario", () => {
    for (const table of [schema.adminSessions, schema.adminAccounts, schema.adminTwoFactor]) {
      expect(foreignKeysOf(table)).toContainEqual({
        column: "user_id",
        table: "admin_users",
        onDelete: "cascade",
      });
    }
    for (const table of [schema.storeSessions, schema.storeAccounts]) {
      expect(foreignKeysOf(table)).toContainEqual({
        column: "user_id",
        table: "store_users",
        onDelete: "cascade",
      });
    }
  });

  it("store.owner_id apunta a store_users; el borrado de la tienda sigue el orden de PLAN §6.13", () => {
    expect(foreignKeysOf(schema.stores)).toEqual([
      { column: "owner_id", table: "store_users", onDelete: "no action" },
    ]);
  });

  it("slug_reservation y audit_log no tienen FK: sobreviven al borrado", () => {
    expect(foreignKeysOf(schema.slugReservations)).toEqual([]);
    expect(foreignKeysOf(schema.auditLogs)).toEqual([]);
  });

  it("store_users.store_id no declara FK por el ciclo con store.owner_id (issue #128)", () => {
    expect(foreignKeysOf(schema.storeUsers)).toEqual([]);
  });

  it("store_members: cascade con la tienda y sin cascade con el usuario", () => {
    expect(foreignKeysOf(schema.storeMembers)).toHaveLength(2);
    expect(foreignKeysOf(schema.storeMembers)).toContainEqual({
      column: "store_id",
      table: "store",
      onDelete: "cascade",
    });
    expect(foreignKeysOf(schema.storeMembers)).toContainEqual({
      column: "user_id",
      table: "store_users",
      onDelete: "no action",
    });
  });

  it("store_invitations: cascade con la tienda; invited_by sin cascade", () => {
    expect(foreignKeysOf(schema.storeInvitations)).toHaveLength(2);
    expect(foreignKeysOf(schema.storeInvitations)).toContainEqual({
      column: "store_id",
      table: "store",
      onDelete: "cascade",
    });
    expect(foreignKeysOf(schema.storeInvitations)).toContainEqual({
      column: "invited_by",
      table: "store_users",
      onDelete: "no action",
    });
  });
});

describe("migraciones y seeds", () => {
  it("hay al menos una migración versionada con journal", () => {
    expect(migrationFiles.length).toBeGreaterThan(0);
    expect(existsSync(join(migrationsDir, "meta", "_journal.json"))).toBe(true);
  });

  it("la migración crea todas las tablas", () => {
    for (const name of Object.keys(TABLES)) {
      expect(migrationSql).toContain(`CREATE TABLE \`${name}\``);
    }
  });

  it("la migración de favicon añade columnas nullable sin DEFAULT", () => {
    expect(migrationSql).toContain("ALTER TABLE `store` ADD `favicon_key` text;");
    expect(migrationSql).toContain("ALTER TABLE `store` ADD `apple_touch_icon_key` text;");
  });

  it("no versiona seeds de usuarios de auth (el primer admin se crea con /init)", () => {
    const seedFiles = readdirSync(seedsDir).filter((entry) => entry.endsWith(".sql"));
    for (const file of seedFiles) {
      const sql = readFileSync(join(seedsDir, file), "utf8");
      expect(sql).not.toMatch(/INSERT\s+INTO\s+`?(admin_users|store_users)`?/i);
    }
  });
});

/**
 * Prueba de ejecución real del SQL de las migraciones en SQLite (mismo motor
 * que D1): backfill de owners, constraints negativas e idempotencia. Se aplican
 * las migraciones previas, se insertan fixtures de dos tiendas con owner y se
 * aplica la migración de membresías.
 */
describe("migración de store_members y store_invitations sobre datos existentes", () => {
  type MemberRow = { store_id: string; user_id: string; role: string; created_at: number; updated_at: number };

  function applyStatements(db: DatabaseSync, statements: string[]) {
    for (const statement of statements) db.exec(statement);
  }

  function databaseBeforeMembership() {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    for (const entry of migrationEntries) {
      if (entry === membershipMigration) break;
      applyStatements(db, entry.statements);
    }
    db.exec(`
      INSERT INTO store_users (id, email, email_verified, name, image, created_at, updated_at) VALUES
        ('user-a', 'a@example.test', 0, 'A', NULL, 1000, 1000),
        ('user-b', 'b@example.test', 0, 'B', NULL, 2000, 2000),
        ('user-c', 'c@example.test', 0, 'C', NULL, 3000, 3000);
      INSERT INTO store (id, owner_id, slug, name, status, suspended_by, suspended_reason, suspended_at, theme_id, primary_color, color_mode_default, currency, plan, whatsapp_number, whatsapp_message_template, logo_key, favicon_key, apple_touch_icon_key, address, phone, bio, created_at, updated_at) VALUES
        ('store-a', 'user-a', 'store-a', 'Store A', 'active', NULL, NULL, NULL, 'tema', '#000000', 'light', 'USD', 'free', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 1111, 1111),
        ('store-b', 'user-b', 'store-b', 'Store B', 'active', NULL, NULL, NULL, 'tema', '#000000', 'light', 'USD', 'free', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2222, 2222);
    `);
    return db;
  }

  function migratedDatabase() {
    const db = databaseBeforeMembership();
    if (!membershipMigration) {
      throw new Error("No hay migración que cree store_members");
    }
    applyStatements(db, membershipMigration.statements);
    return db;
  }

  const insertMember = (id: string, storeId: string, userId: string, role: string) =>
    `INSERT INTO store_members (id, store_id, user_id, role, created_at, updated_at)
     VALUES ('${id}', '${storeId}', '${userId}', '${role}', 1, 1)`;

  const insertInvitation = (id: string, storeId: string, email: string, role: string, status: string, acceptedAt: string) =>
    `INSERT INTO store_invitations (id, store_id, email, role, token_hash, status, expires_at, invited_by, created_at, accepted_at)
     VALUES ('${id}', '${storeId}', '${email}', '${role}', 'hash-${id}', '${status}', 9999, 'user-a', 1, ${acceptedAt})`;

  it("hace backfill de cada tienda existente con su owner", () => {
    expect(membershipMigration).toBeDefined();
    const db = migratedDatabase();
    const rows = db
      .prepare("SELECT store_id, user_id, role, created_at, updated_at FROM store_members ORDER BY store_id")
      .all() as unknown as MemberRow[];

    expect(rows.map((row) => ({ ...row }))).toEqual([
      { store_id: "store-a", user_id: "user-a", role: "owner", created_at: 1111, updated_at: 1111 },
      { store_id: "store-b", user_id: "user-b", role: "owner", created_at: 2222, updated_at: 2222 },
    ]);
  });

  it("el backfill es idempotente al reejecutar su INSERT OR IGNORE", () => {
    const db = migratedDatabase();
    const backfill = membershipMigration?.statements.find((statement) =>
      /INSERT\s+OR\s+IGNORE\s+INTO\s+`store_members`/i.test(statement),
    );
    expect(backfill).toBeDefined();
    expect(() => db.exec(backfill as string)).not.toThrow();
    const row = db.prepare("SELECT COUNT(*) AS count FROM store_members").get() as unknown as {
      count: number;
    };
    expect(row.count).toBe(2);
  });

  it("falla un segundo owner de la misma tienda por el índice parcial y un user_id repetido en otra tienda", () => {
    const db = migratedDatabase();
    // user-c es nuevo: el único conflicto posible es el owner único parcial de store-a.
    expect(() => db.exec(insertMember("member-x", "store-a", "user-c", "owner"))).toThrow(
      /UNIQUE constraint failed: store_members\.store_id/,
    );
    // user-b ya es miembro de store-b: choca con UNIQUE(user_id).
    expect(() => db.exec(insertMember("member-y", "store-a", "user-b", "editor"))).toThrow(
      /UNIQUE constraint failed: store_members\.user_id/,
    );
    // Un editor nuevo entra sin problema; repetir (store_id, user_id) falla.
    expect(() => db.exec(insertMember("member-z", "store-a", "user-c", "editor"))).not.toThrow();
    expect(() => db.exec(insertMember("member-w", "store-a", "user-a", "editor"))).toThrow(
      /UNIQUE constraint failed/,
    );
  });

  it("rechaza roles y estados fuera del CHECK", () => {
    const db = migratedDatabase();
    expect(() => db.exec(insertMember("member-bad", "store-a", "user-c", "admin"))).toThrow(
      /CHECK constraint failed/,
    );
    expect(() =>
      db.exec(insertInvitation("inv-owner", "store-a", "x@example.test", "owner", "pending", "NULL")),
    ).toThrow(/CHECK constraint failed/);
    expect(() =>
      db.exec(insertInvitation("inv-status", "store-a", "x@example.test", "reader", "cancelled", "NULL")),
    ).toThrow(/CHECK constraint failed/);
  });

  it("impide dos invitaciones pending por (store_id, email) y permite otras tiendas o estados", () => {
    const db = migratedDatabase();
    expect(() =>
      db.exec(insertInvitation("inv-1", "store-a", "editor@example.test", "editor", "accepted", "2")),
    ).not.toThrow();
    expect(() =>
      db.exec(insertInvitation("inv-2", "store-a", "editor@example.test", "reader", "revoked", "NULL")),
    ).not.toThrow();
    expect(() =>
      db.exec(insertInvitation("inv-3", "store-a", "editor@example.test", "editor", "pending", "NULL")),
    ).not.toThrow();
    expect(() =>
      db.exec(insertInvitation("inv-4", "store-a", "editor@example.test", "reader", "pending", "NULL")),
    ).toThrow(/UNIQUE constraint failed: store_invitations\.store_id/);
    expect(() =>
      db.exec(insertInvitation("inv-5", "store-b", "editor@example.test", "reader", "pending", "NULL")),
    ).not.toThrow();
  });

  it("cascade al borrar la tienda y sin cascade al borrar un usuario miembro", () => {
    const db = migratedDatabase();
    db.exec(insertMember("member-c", "store-a", "user-c", "editor"));
    db.exec(insertInvitation("inv-1", "store-a", "editor@example.test", "editor", "pending", "NULL"));

    // user-c es miembro: la FK sin cascade impide borrar la cuenta huérfana.
    expect(() => db.exec("DELETE FROM store_users WHERE id = 'user-c'")).toThrow(
      /FOREIGN KEY constraint failed/,
    );
    db.exec("DELETE FROM store_members WHERE id = 'member-c'");
    expect(() => db.exec("DELETE FROM store_users WHERE id = 'user-c'")).not.toThrow();

    db.exec("DELETE FROM store WHERE id = 'store-a'");
    const members = db
      .prepare("SELECT COUNT(*) AS count FROM store_members WHERE store_id = 'store-a'")
      .get() as unknown as { count: number };
    const invitations = db
      .prepare("SELECT COUNT(*) AS count FROM store_invitations WHERE store_id = 'store-a'")
      .get() as unknown as { count: number };
    expect(members.count).toBe(0);
    expect(invitations.count).toBe(0);
  });
});

/**
 * Issue #128 (E05): `store_users` pasa a cuentas por tienda. Recreación de
 * tabla sobre datos previos, backfill desde `store_members.store_id`, fallo
 * visible sin membresía, preservación de FKs y verificación del índice nuevo.
 */
describe("migración de store_users a cuentas por tienda (issue #128)", () => {
  type StoreUserRow = {
    id: string;
    store_id: string;
    email: string;
    email_verified: number;
    name: string;
    image: string | null;
    created_at: number;
    updated_at: number;
  };

  function applyMigrationInTransaction(db: DatabaseSync, statements: string[]) {
    db.exec("BEGIN");
    try {
      for (const statement of statements) db.exec(statement);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  function databaseBeforeStoreUsersStoreId() {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    for (const entry of migrationEntries) {
      if (entry === storeUsersStoreIdMigration) break;
      applyMigrationInTransaction(db, entry.statements);
    }
    db.exec(`
      INSERT INTO store_users (id, email, email_verified, name, image, created_at, updated_at) VALUES
        ('user-a', 'a@example.test', 1, 'A', NULL, 1000, 1001),
        ('user-b', 'b@example.test', 0, 'B', 'avatar-b', 2000, 2001),
        ('user-c', 'c@example.test', 1, 'C', NULL, 3000, 3001);
      INSERT INTO store (id, owner_id, slug, name, status, suspended_by, suspended_reason, suspended_at, theme_id, primary_color, color_mode_default, currency, plan, whatsapp_number, whatsapp_message_template, address, phone, bio, logo_key, favicon_key, apple_touch_icon_key, created_at, updated_at) VALUES
        ('store-a', 'user-a', 'store-a', 'Store A', 'active', NULL, NULL, NULL, 'tema', '#000000', 'light', 'USD', 'free', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 1111, 1111),
        ('store-b', 'user-b', 'store-b', 'Store B', 'active', NULL, NULL, NULL, 'tema', '#000000', 'light', 'USD', 'free', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2222, 2222);
      INSERT INTO store_members (id, store_id, user_id, role, created_at, updated_at) VALUES
        ('member-a', 'store-a', 'user-a', 'owner', 1, 1),
        ('member-b', 'store-b', 'user-b', 'owner', 2, 2),
        ('member-c', 'store-a', 'user-c', 'editor', 3, 3);
      INSERT INTO store_sessions (id, user_id, token, expires_at, ip_address, user_agent, created_at, updated_at) VALUES
        ('session-a', 'user-a', 'token-a', 9999, NULL, NULL, 10, 10),
        ('session-c', 'user-c', 'token-c', 9999, NULL, NULL, 30, 30);
      INSERT INTO store_accounts (id, user_id, account_id, provider_id, password, access_token, refresh_token, id_token, access_token_expires_at, refresh_token_expires_at, scope, created_at, updated_at) VALUES
        ('account-a', 'user-a', 'user-a', 'credential', 'hash-a', NULL, NULL, NULL, NULL, NULL, NULL, 10, 10),
        ('account-c', 'user-c', 'user-c', 'credential', 'hash-c', NULL, NULL, NULL, NULL, NULL, NULL, 30, 30);
      INSERT INTO store_invitations (id, store_id, email, role, token_hash, status, expires_at, invited_by, created_at, accepted_at) VALUES
        ('inv-a', 'store-a', 'invitee@example.test', 'editor', 'hash-inv-a', 'pending', 9999, 'user-a', 20, NULL);
    `);
    return db;
  }

  function migratedStoreUsersDatabase() {
    if (!storeUsersStoreIdMigration) {
      throw new Error("No hay migración que añada store_id a store_users");
    }
    const db = databaseBeforeStoreUsersStoreId();
    applyMigrationInTransaction(db, storeUsersStoreIdMigration.statements);
    return db;
  }

  const insertStoreUser = (
    db: DatabaseSync,
    id: string,
    storeId: string | null,
    email: string,
  ) => {
    if (storeId === null) {
      db.exec(
        `INSERT INTO store_users (id, email, email_verified, name, image, created_at, updated_at)
         VALUES ('${id}', '${email}', 0, 'N', NULL, 1, 1)`,
      );
      return;
    }
    db.exec(
      `INSERT INTO store_users (id, store_id, email, email_verified, name, image, created_at, updated_at)
       VALUES ('${id}', '${storeId}', '${email}', 0, 'N', NULL, 1, 1)`,
    );
  };

  it("declara store_id sin FK a store y UNIQUE(store_id, email), con índice por store_id", () => {
    expect(storeUsersStoreIdMigration).toBeDefined();
    const migrationText = storeUsersStoreIdMigration?.statements.join("\n") ?? "";
    expect(migrationText).toContain("`store_id` text NOT NULL");
    expect(migrationText).toContain(
      "CREATE UNIQUE INDEX `store_users_store_email_uq` ON `store_users` (`store_id`,`email`);",
    );
    expect(migrationText).toContain(
      "CREATE INDEX `store_users_store_id_idx` ON `store_users` (`store_id`);",
    );
    expect(migrationText).not.toMatch(/REFERENCES\s+`?store`?/);
  });

  it("aplica limpia desde cero y verifica el índice nuevo con datos de prueba", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    for (const entry of migrationEntries) {
      applyMigrationInTransaction(db, entry.statements);
    }

    const columns = db.prepare("PRAGMA table_info(store_users)").all() as unknown as Array<{
      name: string;
      notnull: number;
    }>;
    expect(columns.find((column) => column.name === "store_id")?.notnull).toBe(1);

    const indexes = db.prepare("PRAGMA index_list(store_users)").all() as unknown as Array<{
      name: string;
      unique: number;
    }>;
    expect(indexes.find((index) => index.name === "store_users_store_email_uq")?.unique).toBe(1);
    expect(indexes.some((index) => index.name === "store_users_email_unique")).toBe(false);
    expect(indexes.some((index) => index.name === "store_users_store_id_idx")).toBe(true);

    // Mismo correo en tiendas distintas: aceptado (no hay FK a store).
    expect(() => insertStoreUser(db, "u-1", "store-a", "same@example.test")).not.toThrow();
    expect(() => insertStoreUser(db, "u-2", "store-b", "same@example.test")).not.toThrow();
    // Mismo correo en la misma tienda: rechazado por UNIQUE(store_id, email).
    expect(() => insertStoreUser(db, "u-3", "store-a", "same@example.test")).toThrow(
      /UNIQUE constraint failed: store_users\.store_id, store_users\.email/,
    );
    // store_id es obligatorio (sin fallback ni NULL).
    expect(() => insertStoreUser(db, "u-4", null, "null-store@example.test")).toThrow(
      /NOT NULL constraint failed: store_users\.store_id/,
    );
  });

  it("sobre datos previos hace backfill desde store_members y preserva filas, sesiones cuentas y FKs", () => {
    const db = migratedStoreUsersDatabase();

    const users = db
      .prepare(
        "SELECT id, store_id, email, email_verified, name, image, created_at, updated_at FROM store_users ORDER BY id",
      )
      .all() as unknown as StoreUserRow[];
    expect(users.map((user) => ({ ...user }))).toEqual([
      {
        id: "user-a",
        store_id: "store-a",
        email: "a@example.test",
        email_verified: 1,
        name: "A",
        image: null,
        created_at: 1000,
        updated_at: 1001,
      },
      {
        id: "user-b",
        store_id: "store-b",
        email: "b@example.test",
        email_verified: 0,
        name: "B",
        image: "avatar-b",
        created_at: 2000,
        updated_at: 2001,
      },
      {
        id: "user-c",
        store_id: "store-a",
        email: "c@example.test",
        email_verified: 1,
        name: "C",
        image: null,
        created_at: 3000,
        updated_at: 3001,
      },
    ]);

    const sessions = db
      .prepare("SELECT id, user_id, token FROM store_sessions ORDER BY id")
      .all() as unknown as Array<{ id: string; user_id: string; token: string }>;
    expect(sessions.map((row) => ({ ...row }))).toEqual([
      { id: "session-a", user_id: "user-a", token: "token-a" },
      { id: "session-c", user_id: "user-c", token: "token-c" },
    ]);
    const accounts = db
      .prepare("SELECT id, user_id, password FROM store_accounts ORDER BY id")
      .all() as unknown as Array<{ id: string; user_id: string; password: string }>;
    expect(accounts.map((row) => ({ ...row }))).toEqual([
      { id: "account-a", user_id: "user-a", password: "hash-a" },
      { id: "account-c", user_id: "user-c", password: "hash-c" },
    ]);
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);

    // Mismo correo en otra tienda aceptado; repetido en store-a rechazado.
    expect(() => insertStoreUser(db, "user-a-store-b", "store-b", "a@example.test")).not.toThrow();
    expect(() => insertStoreUser(db, "user-a-dup", "store-a", "a@example.test")).toThrow(
      /UNIQUE constraint failed: store_users\.store_id, store_users\.email/,
    );

    // FKs preservadas: owner y membresía sin cascade; sesiones/cuentas con cascade.
    expect(() => db.exec("DELETE FROM store_users WHERE id = 'user-b'")).toThrow(
      /FOREIGN KEY constraint failed/,
    );
    expect(() => db.exec("DELETE FROM store_users WHERE id = 'user-c'")).toThrow(
      /FOREIGN KEY constraint failed/,
    );
    db.exec("DELETE FROM store WHERE id = 'store-a'");
    const remainingMembers = db
      .prepare("SELECT COUNT(*) AS count FROM store_members WHERE store_id = 'store-a'")
      .get() as unknown as { count: number };
    const remainingInvitations = db
      .prepare("SELECT COUNT(*) AS count FROM store_invitations WHERE store_id = 'store-a'")
      .get() as unknown as { count: number };
    expect(remainingMembers.count).toBe(0);
    expect(remainingInvitations.count).toBe(0);

    // user-a ya no es owner de ninguna tienda: su borrado cae en cascada a sesión y cuenta.
    expect(() => db.exec("DELETE FROM store_users WHERE id = 'user-a'")).not.toThrow();
    const remainingSessions = db
      .prepare("SELECT COUNT(*) AS count FROM store_sessions WHERE user_id = 'user-a'")
      .get() as unknown as { count: number };
    const remainingAccounts = db
      .prepare("SELECT COUNT(*) AS count FROM store_accounts WHERE user_id = 'user-a'")
      .get() as unknown as { count: number };
    expect(remainingSessions.count).toBe(0);
    expect(remainingAccounts.count).toBe(0);
  });

  it("falla de forma visible si un store_users no tiene membresía y revierte sin dejar tablas temporales", () => {
    const db = databaseBeforeStoreUsersStoreId();
    // user-c se queda sin membresía: el backfill no puede inventar store_id.
    db.exec("DELETE FROM store_members WHERE user_id = 'user-c'");

    expect(() => {
      if (!storeUsersStoreIdMigration) {
        throw new Error("No hay migración que añada store_id a store_users");
      }
      applyMigrationInTransaction(db, storeUsersStoreIdMigration.statements);
    }).toThrow(/NOT NULL constraint failed: .*store_id/);

    const columns = db.prepare("PRAGMA table_info(store_users)").all() as unknown as Array<{
      name: string;
    }>;
    expect(columns.map((column) => column.name)).not.toContain("store_id");
    const temporaryTables = db
      .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name LIKE '\\_\\_%' ESCAPE '\\'")
      .all() as unknown as Array<{ name: string }>;
    expect(temporaryTables).toEqual([]);
  });
});

/**
 * Issue #152 (E06): agregados diarios por (tienda, producto, día UTC). Se
 * aplican todas las migraciones en SQLite real y se prueban las constraints
 * negativas, la clave de idempotencia del cron (#153) y la cascada.
 */
describe("migración de product_stats_daily (issue #152)", () => {
  const statsMigration = migrationEntries.find((entry) =>
    entry.statements.some((statement) => statement.includes("CREATE TABLE `product_stats_daily`")),
  );

  function migratedDatabase() {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    for (const entry of migrationEntries) {
      for (const statement of entry.statements) db.exec(statement);
    }
    db.exec(`
      INSERT INTO store_users (id, store_id, email, email_verified, name, image, created_at, updated_at) VALUES
        ('user-a', 'store-a', 'a@example.test', 1, 'A', NULL, 1, 1),
        ('user-b', 'store-b', 'b@example.test', 1, 'B', NULL, 1, 1);
      INSERT INTO store (id, owner_id, slug, name, status, suspended_by, suspended_reason, suspended_at, theme_id, primary_color, color_mode_default, currency, plan, whatsapp_number, whatsapp_message_template, address, phone, bio, logo_key, favicon_key, apple_touch_icon_key, created_at, updated_at) VALUES
        ('store-a', 'user-a', 'store-a', 'Store A', 'active', NULL, NULL, NULL, 'tema', '#000000', 'light', 'USD', 'free', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 1, 1),
        ('store-b', 'user-b', 'store-b', 'Store B', 'active', NULL, NULL, NULL, 'tema', '#000000', 'light', 'USD', 'free', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 1, 1);
      INSERT INTO product (id, store_id, category_id, name, slug, description, price_minor, is_active, is_deleted, sort_order, created_at, updated_at) VALUES
        ('prod-a1', 'store-a', NULL, 'A1', 'a1', NULL, 100, 1, 0, 0, 1, 1),
        ('prod-a2', 'store-a', NULL, 'A2', 'a2', NULL, 100, 1, 0, 1, 1, 1),
        ('prod-b1', 'store-b', NULL, 'B1', 'b1', NULL, 100, 1, 0, 0, 1, 1);
    `);
    return db;
  }

  const insertStats = (
    db: DatabaseSync,
    id: string,
    storeId: string,
    productId: string,
    date: string,
    counts: [number, number, number] = [1, 0, 0],
  ) =>
    db.exec(
      `INSERT INTO product_stats_daily (id, store_id, product_id, date, product_views, add_to_cart, whatsapp_orders, created_at, updated_at)
       VALUES ('${id}', '${storeId}', '${productId}', '${date}', ${counts[0]}, ${counts[1]}, ${counts[2]}, 1, 1)`,
    );

  const countRows = (db: DatabaseSync, where: string) =>
    (
      db.prepare(`SELECT COUNT(*) AS count FROM product_stats_daily WHERE ${where}`).get() as unknown as {
        count: number;
      }
    ).count;

  it("se genera como migración propia, aditiva y sin DEFAULT", () => {
    expect(statsMigration).toBeDefined();
    expect(statsMigration?.file).toMatch(/^0006_/);
    const text = statsMigration?.statements.join("\n") ?? "";
    expect(text).not.toMatch(/\bDEFAULT\b/i);
    expect(text).not.toMatch(/DROP TABLE|ALTER TABLE/i);
    expect(text).toContain(
      "CREATE INDEX `product_stats_daily_store_date_idx` ON `product_stats_daily` (`store_id`,`date`);",
    );
  });

  it("acepta un agregado válido y rechaza conteos negativos, fechas mal formadas y nulos", () => {
    const db = migratedDatabase();

    expect(() => insertStats(db, "s-1", "store-a", "prod-a1", "2026-12-01", [3, 2, 1])).not.toThrow();
    expect(() => insertStats(db, "s-2", "store-a", "prod-a1", "2026-12-02", [-1, 0, 0])).toThrow(
      /CHECK constraint failed/,
    );
    expect(() => insertStats(db, "s-3", "store-a", "prod-a1", "2026-12-03", [0, -1, 0])).toThrow(
      /CHECK constraint failed/,
    );
    expect(() => insertStats(db, "s-4", "store-a", "prod-a1", "2026-12-04", [0, 0, -1])).toThrow(
      /CHECK constraint failed/,
    );
    expect(() => insertStats(db, "s-5", "store-a", "prod-a1", "2026-12-5")).toThrow(/CHECK constraint failed/);
    expect(() => insertStats(db, "s-6", "store-a", "prod-a1", "2026-12-05T00:00")).toThrow(
      /CHECK constraint failed/,
    );
    expect(() =>
      db.exec(
        `INSERT INTO product_stats_daily (id, store_id, product_id, date, add_to_cart, whatsapp_orders, created_at, updated_at)
         VALUES ('s-7', 'store-a', 'prod-a1', '2026-12-07', 0, 0, 1, 1)`,
      ),
    ).toThrow(/NOT NULL constraint failed: product_stats_daily\.product_views/);
  });

  it("UNIQUE(store_id, product_id, date) rechaza duplicados y permite el UPSERT idempotente del cron", () => {
    const db = migratedDatabase();
    insertStats(db, "s-1", "store-a", "prod-a1", "2026-12-01", [1, 1, 1]);

    expect(() => insertStats(db, "s-2", "store-a", "prod-a1", "2026-12-01")).toThrow(
      /UNIQUE constraint failed: product_stats_daily\.store_id, product_stats_daily\.product_id, product_stats_daily\.date/,
    );
    expect(() => insertStats(db, "s-3", "store-a", "prod-a1", "2026-12-02")).not.toThrow();
    expect(() => insertStats(db, "s-4", "store-a", "prod-a2", "2026-12-01")).not.toThrow();

    db.exec(`
      INSERT INTO product_stats_daily (id, store_id, product_id, date, product_views, add_to_cart, whatsapp_orders, created_at, updated_at)
      VALUES ('s-5', 'store-a', 'prod-a1', '2026-12-01', 9, 8, 7, 2, 2)
      ON CONFLICT (store_id, product_id, date) DO UPDATE SET
        product_views = excluded.product_views,
        add_to_cart = excluded.add_to_cart,
        whatsapp_orders = excluded.whatsapp_orders,
        updated_at = excluded.updated_at;
    `);
    const row = db
      .prepare(
        "SELECT id, product_views, add_to_cart, whatsapp_orders FROM product_stats_daily WHERE product_id = 'prod-a1' AND date = '2026-12-01'",
      )
      .get() as unknown as { id: string; product_views: number; add_to_cart: number; whatsapp_orders: number };
    expect({ ...row }).toEqual({ id: "s-1", product_views: 9, add_to_cart: 8, whatsapp_orders: 7 });
  });

  it("rechaza tienda o producto inexistentes y cae en cascada al borrar producto o tienda", () => {
    const db = migratedDatabase();
    expect(() => insertStats(db, "s-x", "store-z", "prod-a1", "2026-12-01")).toThrow(
      /FOREIGN KEY constraint failed/,
    );
    expect(() => insertStats(db, "s-y", "store-a", "prod-z", "2026-12-01")).toThrow(
      /FOREIGN KEY constraint failed/,
    );

    insertStats(db, "s-1", "store-a", "prod-a1", "2026-12-01");
    insertStats(db, "s-2", "store-a", "prod-a2", "2026-12-01");
    insertStats(db, "s-3", "store-b", "prod-b1", "2026-12-01");

    db.exec("DELETE FROM product WHERE id = 'prod-a1'");
    expect(countRows(db, "product_id = 'prod-a1'")).toBe(0);
    expect(countRows(db, "store_id = 'store-a'")).toBe(1);

    db.exec("DELETE FROM store_members WHERE store_id = 'store-a'");
    db.exec("DELETE FROM store WHERE id = 'store-a'");
    expect(countRows(db, "store_id = 'store-a'")).toBe(0);
    expect(countRows(db, "store_id = 'store-b'")).toBe(1);
  });
});
