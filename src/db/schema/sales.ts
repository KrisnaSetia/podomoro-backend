import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  decimal,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { branches, stores, users } from "./auth";
import { products, productVariants } from "./catalog";
import { customers } from "./partners";

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    receiptNumber: varchar("receipt_number", { length: 40 }).notNull(),
    cashierUserId: uuid("cashier_user_id")
      .notNull()
      .references(() => users.id),
    cashierName: varchar("cashier_name", { length: 120 }).notNull(),
    loggedInCashierName: varchar("logged_in_cashier_name", { length: 120 }),
    customerId: uuid("customer_id").references(() => customers.id),
    subtotal: decimal("subtotal", { precision: 15, scale: 2 }).notNull(),
    discountAmount: decimal("discount_amount", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),
    discountLabel: varchar("discount_label", { length: 120 }),
    totalSavings: decimal("total_savings", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),
    total: decimal("total", { precision: 15, scale: 2 }).notNull(),
    paymentMethod: varchar("payment_method", { length: 20 }).notNull(),
    amountPaid: decimal("amount_paid", { precision: 15, scale: 2 }).notNull(),
    changeAmount: decimal("change_amount", {
      precision: 15,
      scale: 2,
    }).notNull(),
    referenceNumber: varchar("reference_number", { length: 80 }),
    revisionCount: integer("revision_count").notNull().default(1),
    status: varchar("status", { length: 20 }).notNull().default("lunas"),
    offlineCreatedAt: timestamp("offline_created_at", { withTimezone: true }),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_transactions_store_receipt").on(
      table.storeId,
      table.receiptNumber,
    ),
    check(
      "chk_transactions_payment_method",
      sql`${table.paymentMethod} IN ('tunai', 'transfer_qris')`,
    ),
    check(
      "chk_transactions_status",
      sql`${table.status} IN ('lunas', 'retur_sebagian', 'void')`,
    ),
    index("idx_transactions_store_branch_date").on(
      table.storeId,
      table.branchId,
      table.createdAt.desc(),
    ),
  ],
);

export const transactionItems = pgTable("transaction_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  transactionId: uuid("transaction_id")
    .notNull()
    .references(() => transactions.id, { onDelete: "cascade" }),
  productId: uuid("product_id").references(() => products.id),
  unitId: varchar("unit_id", { length: 64 }),
  variantId: uuid("variant_id").references(() => productVariants.id),
  variantName: varchar("variant_name", { length: 80 }),
  itemName: varchar("item_name", { length: 180 }).notNull(),
  unitLabel: varchar("unit_label", { length: 60 }),
  qty: decimal("qty", { precision: 15, scale: 4 }).notNull(),
  unitPrice: decimal("unit_price", { precision: 15, scale: 2 }).notNull(),
  standardUnitPrice: decimal("standard_unit_price", {
    precision: 15,
    scale: 2,
  }).notNull(),
  internalUnitCost: decimal("internal_unit_cost", { precision: 15, scale: 4 })
    .notNull()
    .default("0"),
  baseUnitsPerQty: decimal("base_units_per_qty", { precision: 15, scale: 4 })
    .notNull()
    .default("0"),
  isCustom: boolean("is_custom").notNull().default(false),
  isBulk: boolean("is_bulk").notNull().default(false),
  isBundle: boolean("is_bundle").notNull().default(false),
  isNegotiated: boolean("is_negotiated").notNull().default(false),
  negotiatedPackQty: decimal("negotiated_pack_qty", {
    precision: 15,
    scale: 4,
  }),
  negotiatedPackPrice: decimal("negotiated_pack_price", {
    precision: 15,
    scale: 2,
  }),
  returnedQty: decimal("returned_qty", { precision: 15, scale: 4 })
    .notNull()
    .default("0"),
  transferFromBranchId: uuid("transfer_from_branch_id").references(
    () => branches.id,
  ),
  transferRequestedBaseUnits: decimal("transfer_requested_base_units", {
    precision: 15,
    scale: 4,
  })
    .notNull()
    .default("0"),
});

export const transactionReturns = pgTable("transaction_returns", {
  id: uuid("id").defaultRandom().primaryKey(),
  transactionId: uuid("transaction_id")
    .notNull()
    .references(() => transactions.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  cashierName: varchar("cashier_name", { length: 120 }).notNull(),
  loggedInCashierName: varchar("logged_in_cashier_name", { length: 120 }),
  itemNames: jsonb("item_names").$type<string[]>().notNull(),
  refundAmount: decimal("refund_amount", { precision: 15, scale: 2 }).notNull(),
  isFullVoid: boolean("is_full_void").notNull().default(false),
  isResellable: boolean("is_resellable").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const discountPresets = pgTable(
  "discount_presets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    label: varchar("label", { length: 100 }).notNull(),
    type: varchar("type", { length: 16 }).notNull(),
    value: decimal("value", { precision: 15, scale: 2 }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
  },
  (table) => [
    check(
      "chk_discount_presets_type",
      sql`${table.type} IN ('amount', 'percent')`,
    ),
  ],
);

export const adminReviewFlags = pgTable(
  "admin_review_flags",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    category: varchar("category", { length: 32 }).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    detail: text("detail").notNull(),
    actorName: varchar("actor_name", { length: 120 }).notNull(),
    reference: varchar("reference", { length: 80 }),
    resolved: boolean("resolved").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "chk_admin_review_flags_category",
      sql`${table.category} IN ('offline_custom_limit', 'offline_stock_shortage', 'transfer_shortage')`,
    ),
  ],
);
