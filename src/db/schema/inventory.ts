import { sql } from "drizzle-orm";
import {
  check,
  decimal,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { branches, stores } from "./auth";
import { products, productUnits } from "./catalog";
import { transactions } from "./sales";

export const stocks = pgTable(
  "stocks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    variantName: varchar("variant_name", { length: 80 }).notNull().default(""),
    qtyBase: decimal("qty_base", { precision: 15, scale: 4 })
      .notNull()
      .default("0"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_stocks_branch_product_variant").on(
      table.branchId,
      table.productId,
      table.variantName,
    ),
    index("idx_stocks_store_branch").on(
      table.storeId,
      table.branchId,
      table.productId,
    ),
  ],
);

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    variantName: varchar("variant_name", { length: 80 }).notNull().default(""),
    type: varchar("type", { length: 24 }).notNull(),
    deltaBase: decimal("delta_base", { precision: 15, scale: 4 }).notNull(),
    balanceAfterBase: decimal("balance_after_base", {
      precision: 15,
      scale: 4,
    }).notNull(),
    reference: varchar("reference", { length: 80 }).notNull(),
    actorName: varchar("actor_name", { length: 120 }).notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "chk_stock_movements_type",
      sql`${table.type} IN ('saldo_awal', 'penjualan', 'penerimaan', 'transfer_keluar', 'transfer_masuk', 'retur')`,
    ),
    index("idx_movements_store_branch_date").on(
      table.storeId,
      table.branchId,
      table.createdAt.desc(),
    ),
  ],
);

export const stockTransfers = pgTable(
  "stock_transfers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    transferCode: varchar("transfer_code", { length: 40 }).notNull().unique(),
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id),
    receiptNumber: varchar("receipt_number", { length: 40 }).notNull(),
    fromBranchId: uuid("from_branch_id")
      .notNull()
      .references(() => branches.id),
    toBranchId: uuid("to_branch_id")
      .notNull()
      .references(() => branches.id),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    variantName: varchar("variant_name", { length: 80 }).notNull().default(""),
    unitId: uuid("unit_id").references(() => productUnits.id),
    unitLabel: varchar("unit_label", { length: 60 }).notNull(),
    unitConversion: decimal("unit_conversion", { precision: 15, scale: 4 }),
    qty: decimal("qty", { precision: 15, scale: 4 }).notNull(),
    totalBaseUnits: decimal("total_base_units", {
      precision: 15,
      scale: 4,
    }).notNull(),
    status: varchar("status", { length: 16 }).notNull(),
    requestedBy: varchar("requested_by", { length: 120 }).notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "chk_stock_transfers_status",
      sql`${table.status} IN ('BERHASIL', 'REFUND')`,
    ),
    index("idx_transfers_store_status").on(
      table.storeId,
      table.status,
      table.createdAt.desc(),
    ),
  ],
);
