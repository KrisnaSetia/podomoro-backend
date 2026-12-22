import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  decimal,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const stores = pgTable("stores", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 120 }).notNull().unique(),
  logoUrl: text("logo_url"),
  ownerName: varchar("owner_name", { length: 120 }).notNull(),
  ownerEmail: varchar("owner_email", { length: 160 }).notNull(),
  ownerPhone: varchar("owner_phone", { length: 30 }),
  maxCustomAmount: decimal("max_custom_amount", { precision: 15, scale: 2 })
    .notNull()
    .default("50000"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const branches = pgTable(
  "branches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    code: varchar("code", { length: 16 }).notNull(),
    shortCode: varchar("short_code", { length: 16 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    city: varchar("city", { length: 80 }),
    address: text("address").notNull(),
    phone: varchar("phone", { length: 30 }),
    isMainBranch: boolean("is_main_branch").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    receiptPaperSize: varchar("receipt_paper_size", { length: 8 })
      .notNull()
      .default("58mm"),
    receiptHeaderNote: text("receipt_header_note"),
    receiptFooterNote: text("receipt_footer_note")
      .notNull()
      .default("Terima kasih telah berbelanja"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [unique("uq_branches_store_code").on(table.storeId, table.code)],
);

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    authUserId: uuid("auth_user_id").unique(),
    username: varchar("username", { length: 60 }).notNull(),
    email: varchar("email", { length: 160 }),
    fullName: varchar("full_name", { length: 120 }).notNull(),
    role: varchar("role", { length: 16 }).notNull(),
    branchId: uuid("branch_id").references(() => branches.id),
    pinHash: text("pin_hash").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_users_store_username").on(table.storeId, table.username),
    uniqueIndex("uq_users_store_owner")
      .on(table.storeId)
      .where(sql`${table.role} = 'owner'`),
    check("chk_users_role", sql`${table.role} IN ('owner', 'admin', 'kasir')`),
    index("idx_users_store_active").on(table.storeId, table.isActive),
  ],
);

export const boundDevices = pgTable(
  "bound_devices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    deviceType: varchar("device_type", { length: 20 })
      .notNull()
      .default("branch_pos"),
    deviceTokenHash: text("device_token_hash").notNull().unique(),
    name: varchar("name", { length: 120 }).notNull(),
    boundByLabel: varchar("bound_by_label", { length: 120 }).notNull(),
    activeUserId: uuid("active_user_id").references(() => users.id),
    boundAt: timestamp("bound_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastActiveAt: timestamp("last_active_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "chk_bound_devices_type",
      sql`${table.deviceType} IN ('owner_personal', 'branch_pos')`,
    ),
    index("idx_devices_store_active")
      .on(table.storeId, table.branchId)
      .where(sql`${table.revokedAt} IS NULL`),
  ],
);

export const deviceActivationCodes = pgTable("device_activation_codes", {
  id: uuid("id").defaultRandom().primaryKey(),
  storeId: uuid("store_id")
    .notNull()
    .references(() => stores.id),
  branchId: uuid("branch_id")
    .notNull()
    .references(() => branches.id),
  code: varchar("code", { length: 16 }).notNull().unique(),
  deviceLabel: varchar("device_label", { length: 120 }),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  usedByDeviceId: uuid("used_by_device_id").references(() => boundDevices.id),
});

export const posBranchLocks = pgTable(
  "pos_branch_locks",
  {
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => boundDevices.id),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastHeartbeatAt: timestamp("last_heartbeat_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.storeId, table.branchId] })],
);
