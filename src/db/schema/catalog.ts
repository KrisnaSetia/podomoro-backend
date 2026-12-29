import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  decimal,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { stores } from "./auth";
import { suppliers } from "./partners";

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    name: varchar("name", { length: 80 }).notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [unique("uq_categories_store_name").on(table.storeId, table.name)],
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    supplierId: uuid("supplier_id").references(() => suppliers.id, {
      onDelete: "set null",
    }),
    barcode: varchar("barcode", { length: 64 }),
    imageUrl: text("image_url"),
    name: varchar("name", { length: 180 }).notNull(),
    brand: varchar("brand", { length: 80 }),
    isBulk: boolean("is_bulk").notNull().default(false),
    hasVariants: boolean("has_variants").notNull().default(false),
    costStatus: varchar("cost_status", { length: 16 }).notNull().default("set"),
    parentUnitConfig: jsonb("parent_unit_config").$type<Record<
      string,
      unknown
    > | null>(),
    minStockBase: decimal("min_stock_base", { precision: 15, scale: 4 })
      .notNull()
      .default("0"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "chk_products_cost_status",
      sql`${table.costStatus} IN ('set', 'pending')`,
    ),
    index("idx_products_store_active").on(table.storeId, table.isActive),
    uniqueIndex("uq_products_store_lower_name").on(
      table.storeId,
      sql`lower(btrim(${table.name}))`,
    ),
  ],
);

export const productUnits = pgTable(
  "product_units",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 60 }).notNull(),
    shortLabel: varchar("short_label", { length: 24 }).notNull(),
    baseReferenceLabel: varchar("base_reference_label", { length: 40 }),
    conversion: decimal("conversion", { precision: 15, scale: 4 }).notNull(),
    barcode: varchar("barcode", { length: 64 }),
    price: decimal("price", { precision: 15, scale: 2 }).notNull().default("0"),
    costPrice: decimal("cost_price", { precision: 15, scale: 4 })
      .notNull()
      .default("0"),
    isMandatoryTemplate: boolean("is_mandatory_template")
      .notNull()
      .default(false),
    isParentUnitRow: boolean("is_parent_unit_row").notNull().default(false),
  },
  (table) => [
    index("idx_product_units_barcode")
      .on(table.barcode)
      .where(sql`${table.barcode} IS NOT NULL AND ${table.barcode} <> ''`),
  ],
);

export const productVariants = pgTable(
  "product_variants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    unitId: uuid("unit_id")
      .notNull()
      .references(() => productUnits.id, { onDelete: "cascade" }),
    variantName: varchar("variant_name", { length: 80 }).notNull(),
    barcode: varchar("barcode", { length: 64 }),
    price: decimal("price", { precision: 15, scale: 2 }).notNull(),
    baseCost: decimal("base_cost", { precision: 15, scale: 4 })
      .notNull()
      .default("0"),
    isPriceOverridden: boolean("is_price_overridden").notNull().default(false),
  },
  (table) => [
    index("idx_product_variants_barcode")
      .on(table.barcode)
      .where(sql`${table.barcode} IS NOT NULL AND ${table.barcode} <> ''`),
  ],
);

export const productBundles = pgTable("product_bundles", {
  id: uuid("id").defaultRandom().primaryKey(),
  productId: uuid("product_id")
    .notNull()
    .references(() => products.id, { onDelete: "cascade" }),
  unitId: uuid("unit_id")
    .notNull()
    .references(() => productUnits.id, { onDelete: "cascade" }),
  label: varchar("label", { length: 80 }).notNull(),
  quantityInUnit: decimal("quantity_in_unit", {
    precision: 15,
    scale: 4,
  }).notNull(),
  baseUnitsDeducted: decimal("base_units_deducted", {
    precision: 15,
    scale: 4,
  }).notNull(),
  price: decimal("price", { precision: 15, scale: 2 }).notNull(),
  normalPrice: decimal("normal_price", { precision: 15, scale: 2 }).notNull(),
  costPrice: decimal("cost_price", { precision: 15, scale: 4 })
    .notNull()
    .default("0"),
});
