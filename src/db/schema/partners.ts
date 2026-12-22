import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  decimal,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { branches, stores } from "./auth";

export const supplierCompanies = pgTable(
  "supplier_companies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    name: varchar("name", { length: 140 }).notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    unique("uq_supplier_companies_store_name").on(table.storeId, table.name),
  ],
);

export const suppliers = pgTable("suppliers", {
  id: uuid("id").defaultRandom().primaryKey(),
  storeId: uuid("store_id")
    .notNull()
    .references(() => stores.id),
  companyId: uuid("company_id").references(() => supplierCompanies.id, {
    onDelete: "set null",
  }),
  companyName: varchar("company_name", { length: 140 }).notNull(),
  salesName: varchar("sales_name", { length: 120 }).notNull(),
  whatsapp: varchar("whatsapp", { length: 30 }),
  visitDays: varchar("visit_days", { length: 120 }),
  categories: jsonb("categories").$type<string[]>().notNull().default([]),
  notes: text("notes"),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    originBranchId: uuid("origin_branch_id")
      .notNull()
      .references(() => branches.id),
    name: varchar("name", { length: 120 }).notNull(),
    phone: varchar("phone", { length: 30 }),
    type: varchar("type", { length: 20 }).notNull().default("Eceran"),
    segment: varchar("segment", { length: 20 }).notNull().default("Reguler"),
    initialMonthlySpend: decimal("initial_monthly_spend", {
      precision: 15,
      scale: 2,
    })
      .notNull()
      .default("0"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "chk_customers_type",
      sql`${table.type} IN ('Eceran', 'Grosir', 'Langganan')`,
    ),
    check(
      "chk_customers_segment",
      sql`${table.segment} IN ('Reguler', 'Langganan', 'VIP')`,
    ),
  ],
);