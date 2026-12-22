CREATE TABLE "bound_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"store_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"device_type" varchar(20) DEFAULT 'branch_pos' NOT NULL,
	"device_token_hash" text NOT NULL UNIQUE,
	"name" varchar(120) NOT NULL,
	"bound_by_label" varchar(120) NOT NULL,
	"active_user_id" uuid,
	"bound_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_active_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "chk_bound_devices_type" CHECK ("device_type" IN ('owner_personal', 'branch_pos'))
);
--> statement-breakpoint
CREATE TABLE "branches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"store_id" uuid NOT NULL,
	"code" varchar(16) NOT NULL,
	"short_code" varchar(16) NOT NULL,
	"name" varchar(120) NOT NULL,
	"city" varchar(80),
	"address" text NOT NULL,
	"phone" varchar(30),
	"is_main_branch" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"receipt_paper_size" varchar(8) DEFAULT '58mm' NOT NULL,
	"receipt_header_note" text,
	"receipt_footer_note" text DEFAULT 'Terima kasih telah berbelanja' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_branches_store_code" UNIQUE("store_id","code")
);
--> statement-breakpoint
CREATE TABLE "device_activation_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"store_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"code" varchar(16) NOT NULL UNIQUE,
	"device_label" varchar(120),
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"used_by_device_id" uuid
);
--> statement-breakpoint
CREATE TABLE "pos_branch_locks" (
	"store_id" uuid,
	"branch_id" uuid,
	"user_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_heartbeat_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pos_branch_locks_pkey" PRIMARY KEY("store_id","branch_id")
);
--> statement-breakpoint
CREATE TABLE "stores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"name" varchar(120) NOT NULL UNIQUE,
	"logo_url" text,
	"owner_name" varchar(120) NOT NULL,
	"owner_email" varchar(160) NOT NULL,
	"owner_phone" varchar(30),
	"max_custom_amount" numeric(15,2) DEFAULT '50000' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"store_id" uuid NOT NULL,
	"auth_user_id" uuid UNIQUE,
	"username" varchar(60) NOT NULL,
	"email" varchar(160),
	"full_name" varchar(120) NOT NULL,
	"role" varchar(16) NOT NULL,
	"branch_id" uuid,
	"pin_hash" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_users_store_username" UNIQUE("store_id","username"),
	CONSTRAINT "chk_users_role" CHECK ("role" IN ('owner', 'admin', 'kasir'))
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"store_id" uuid NOT NULL,
	"origin_branch_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"phone" varchar(30),
	"type" varchar(20) DEFAULT 'Eceran' NOT NULL,
	"segment" varchar(20) DEFAULT 'Reguler' NOT NULL,
	"initial_monthly_spend" numeric(15,2) DEFAULT '0' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_customers_type" CHECK ("type" IN ('Eceran', 'Grosir', 'Langganan')),
	CONSTRAINT "chk_customers_segment" CHECK ("segment" IN ('Reguler', 'Langganan', 'VIP'))
);
--> statement-breakpoint
CREATE TABLE "supplier_companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"store_id" uuid NOT NULL,
	"name" varchar(140) NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "uq_supplier_companies_store_name" UNIQUE("store_id","name")
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"store_id" uuid NOT NULL,
	"company_id" uuid,
	"company_name" varchar(140) NOT NULL,
	"sales_name" varchar(120) NOT NULL,
	"whatsapp" varchar(30),
	"visit_days" varchar(120),
	"categories" jsonb DEFAULT '[]' NOT NULL,
	"notes" text,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"store_id" uuid NOT NULL,
	"name" varchar(80) NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "uq_categories_store_name" UNIQUE("store_id","name")
);
--> statement-breakpoint
CREATE TABLE "product_bundles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"product_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"label" varchar(80) NOT NULL,
	"quantity_in_unit" numeric(15,4) NOT NULL,
	"base_units_deducted" numeric(15,4) NOT NULL,
	"price" numeric(15,2) NOT NULL,
	"normal_price" numeric(15,2) NOT NULL,
	"cost_price" numeric(15,4) DEFAULT '0' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"product_id" uuid NOT NULL,
	"label" varchar(60) NOT NULL,
	"short_label" varchar(24) NOT NULL,
	"base_reference_label" varchar(40),
	"conversion" numeric(15,4) NOT NULL,
	"barcode" varchar(64),
	"price" numeric(15,2) DEFAULT '0' NOT NULL,
	"cost_price" numeric(15,4) DEFAULT '0' NOT NULL,
	"is_mandatory_template" boolean DEFAULT false NOT NULL,
	"is_parent_unit_row" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"product_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"variant_name" varchar(80) NOT NULL,
	"barcode" varchar(64),
	"price" numeric(15,2) NOT NULL,
	"base_cost" numeric(15,4) DEFAULT '0' NOT NULL,
	"is_price_overridden" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"store_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"supplier_id" uuid,
	"barcode" varchar(64),
	"image_url" text,
	"name" varchar(180) NOT NULL,
	"brand" varchar(80),
	"is_bulk" boolean DEFAULT false NOT NULL,
	"has_variants" boolean DEFAULT false NOT NULL,
	"cost_status" varchar(16) DEFAULT 'set' NOT NULL,
	"parent_unit_config" jsonb,
	"min_stock_base" numeric(15,4) DEFAULT '0' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_products_cost_status" CHECK ("cost_status" IN ('set', 'pending'))
);
--> statement-breakpoint
CREATE TABLE "admin_review_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"store_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"category" varchar(32) NOT NULL,
	"title" varchar(160) NOT NULL,
	"detail" text NOT NULL,
	"actor_name" varchar(120) NOT NULL,
	"reference" varchar(80),
	"resolved" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_admin_review_flags_category" CHECK ("category" IN ('offline_custom_limit', 'offline_stock_shortage', 'transfer_shortage'))
);
--> statement-breakpoint
CREATE TABLE "discount_presets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"store_id" uuid NOT NULL,
	"label" varchar(100) NOT NULL,
	"type" varchar(16) NOT NULL,
	"value" numeric(15,2) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "chk_discount_presets_type" CHECK ("type" IN ('amount', 'percent'))
);
--> statement-breakpoint
CREATE TABLE "transaction_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"transaction_id" uuid NOT NULL,
	"product_id" uuid,
	"unit_id" varchar(64),
	"variant_id" uuid,
	"variant_name" varchar(80),
	"item_name" varchar(180) NOT NULL,
	"unit_label" varchar(60),
	"qty" numeric(15,4) NOT NULL,
	"unit_price" numeric(15,2) NOT NULL,
	"standard_unit_price" numeric(15,2) NOT NULL,
	"internal_unit_cost" numeric(15,4) DEFAULT '0' NOT NULL,
	"base_units_per_qty" numeric(15,4) DEFAULT '0' NOT NULL,
	"is_custom" boolean DEFAULT false NOT NULL,
	"is_bulk" boolean DEFAULT false NOT NULL,
	"is_bundle" boolean DEFAULT false NOT NULL,
	"is_negotiated" boolean DEFAULT false NOT NULL,
	"negotiated_pack_qty" numeric(15,4),
	"negotiated_pack_price" numeric(15,2),
	"returned_qty" numeric(15,4) DEFAULT '0' NOT NULL,
	"transfer_from_branch_id" uuid,
	"transfer_requested_base_units" numeric(15,4) DEFAULT '0' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transaction_returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"transaction_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"cashier_name" varchar(120) NOT NULL,
	"logged_in_cashier_name" varchar(120),
	"item_names" jsonb NOT NULL,
	"refund_amount" numeric(15,2) NOT NULL,
	"is_full_void" boolean DEFAULT false NOT NULL,
	"is_resellable" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"store_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"receipt_number" varchar(40) NOT NULL,
	"cashier_user_id" uuid NOT NULL,
	"cashier_name" varchar(120) NOT NULL,
	"logged_in_cashier_name" varchar(120),
	"customer_id" uuid,
	"subtotal" numeric(15,2) NOT NULL,
	"discount_amount" numeric(15,2) DEFAULT '0' NOT NULL,
	"discount_label" varchar(120),
	"total_savings" numeric(15,2) DEFAULT '0' NOT NULL,
	"total" numeric(15,2) NOT NULL,
	"payment_method" varchar(20) NOT NULL,
	"amount_paid" numeric(15,2) NOT NULL,
	"change_amount" numeric(15,2) NOT NULL,
	"reference_number" varchar(80),
	"revision_count" integer DEFAULT 1 NOT NULL,
	"status" varchar(20) DEFAULT 'lunas' NOT NULL,
	"offline_created_at" timestamp with time zone,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_transactions_store_receipt" UNIQUE("store_id","receipt_number"),
	CONSTRAINT "chk_transactions_payment_method" CHECK ("payment_method" IN ('tunai', 'transfer_qris')),
	CONSTRAINT "chk_transactions_status" CHECK ("status" IN ('lunas', 'retur_sebagian', 'void'))
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"store_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_name" varchar(80) DEFAULT '' NOT NULL,
	"type" varchar(24) NOT NULL,
	"delta_base" numeric(15,4) NOT NULL,
	"balance_after_base" numeric(15,4) NOT NULL,
	"reference" varchar(80) NOT NULL,
	"actor_name" varchar(120) NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_stock_movements_type" CHECK ("type" IN ('saldo_awal', 'penjualan', 'penerimaan', 'transfer_keluar', 'transfer_masuk', 'retur'))
);
--> statement-breakpoint
CREATE TABLE "stock_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"store_id" uuid NOT NULL,
	"transfer_code" varchar(40) NOT NULL UNIQUE,
	"transaction_id" uuid NOT NULL,
	"receipt_number" varchar(40) NOT NULL,
	"from_branch_id" uuid NOT NULL,
	"to_branch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_name" varchar(80) DEFAULT '' NOT NULL,
	"unit_id" uuid,
	"unit_label" varchar(60) NOT NULL,
	"unit_conversion" numeric(15,4),
	"qty" numeric(15,4) NOT NULL,
	"total_base_units" numeric(15,4) NOT NULL,
	"status" varchar(16) NOT NULL,
	"requested_by" varchar(120) NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_stock_transfers_status" CHECK ("status" IN ('BERHASIL', 'REFUND'))
);
--> statement-breakpoint
CREATE TABLE "stocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"store_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_name" varchar(80) DEFAULT '' NOT NULL,
	"qty_base" numeric(15,4) DEFAULT '0' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_stocks_branch_product_variant" UNIQUE("branch_id","product_id","variant_name")
);
--> statement-breakpoint
CREATE INDEX "idx_devices_store_active" ON "bound_devices" ("store_id","branch_id") WHERE "revoked_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_users_store_owner" ON "users" ("store_id") WHERE "role" = 'owner';--> statement-breakpoint
CREATE INDEX "idx_users_store_active" ON "users" ("store_id","is_active");--> statement-breakpoint
CREATE INDEX "idx_product_units_barcode" ON "product_units" ("barcode") WHERE "barcode" IS NOT NULL AND "barcode" <> '';--> statement-breakpoint
CREATE INDEX "idx_product_variants_barcode" ON "product_variants" ("barcode") WHERE "barcode" IS NOT NULL AND "barcode" <> '';--> statement-breakpoint
CREATE INDEX "idx_products_store_active" ON "products" ("store_id","is_active");--> statement-breakpoint
CREATE INDEX "idx_transactions_store_branch_date" ON "transactions" ("store_id","branch_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_movements_store_branch_date" ON "stock_movements" ("store_id","branch_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_transfers_store_status" ON "stock_transfers" ("store_id","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_stocks_store_branch" ON "stocks" ("store_id","branch_id","product_id");--> statement-breakpoint
ALTER TABLE "bound_devices" ADD CONSTRAINT "bound_devices_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "bound_devices" ADD CONSTRAINT "bound_devices_branch_id_branches_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id");--> statement-breakpoint
ALTER TABLE "bound_devices" ADD CONSTRAINT "bound_devices_active_user_id_users_id_fkey" FOREIGN KEY ("active_user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "device_activation_codes" ADD CONSTRAINT "device_activation_codes_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "device_activation_codes" ADD CONSTRAINT "device_activation_codes_branch_id_branches_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id");--> statement-breakpoint
ALTER TABLE "device_activation_codes" ADD CONSTRAINT "device_activation_codes_created_by_user_id_users_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "device_activation_codes" ADD CONSTRAINT "device_activation_codes_used_by_device_id_bound_devices_id_fkey" FOREIGN KEY ("used_by_device_id") REFERENCES "bound_devices"("id");--> statement-breakpoint
ALTER TABLE "pos_branch_locks" ADD CONSTRAINT "pos_branch_locks_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "pos_branch_locks" ADD CONSTRAINT "pos_branch_locks_branch_id_branches_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id");--> statement-breakpoint
ALTER TABLE "pos_branch_locks" ADD CONSTRAINT "pos_branch_locks_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "pos_branch_locks" ADD CONSTRAINT "pos_branch_locks_device_id_bound_devices_id_fkey" FOREIGN KEY ("device_id") REFERENCES "bound_devices"("id");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_branch_id_branches_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id");--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_origin_branch_id_branches_id_fkey" FOREIGN KEY ("origin_branch_id") REFERENCES "branches"("id");--> statement-breakpoint
ALTER TABLE "supplier_companies" ADD CONSTRAINT "supplier_companies_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_company_id_supplier_companies_id_fkey" FOREIGN KEY ("company_id") REFERENCES "supplier_companies"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "product_bundles" ADD CONSTRAINT "product_bundles_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_bundles" ADD CONSTRAINT "product_bundles_unit_id_product_units_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "product_units"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_units" ADD CONSTRAINT "product_units_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_unit_id_product_units_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "product_units"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_categories_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_supplier_id_suppliers_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "admin_review_flags" ADD CONSTRAINT "admin_review_flags_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "admin_review_flags" ADD CONSTRAINT "admin_review_flags_branch_id_branches_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id");--> statement-breakpoint
ALTER TABLE "discount_presets" ADD CONSTRAINT "discount_presets_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "transaction_items" ADD CONSTRAINT "transaction_items_transaction_id_transactions_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "transaction_items" ADD CONSTRAINT "transaction_items_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id");--> statement-breakpoint
ALTER TABLE "transaction_items" ADD CONSTRAINT "transaction_items_variant_id_product_variants_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id");--> statement-breakpoint
ALTER TABLE "transaction_items" ADD CONSTRAINT "transaction_items_transfer_from_branch_id_branches_id_fkey" FOREIGN KEY ("transfer_from_branch_id") REFERENCES "branches"("id");--> statement-breakpoint
ALTER TABLE "transaction_returns" ADD CONSTRAINT "transaction_returns_transaction_id_transactions_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_branch_id_branches_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_cashier_user_id_users_id_fkey" FOREIGN KEY ("cashier_user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_branch_id_branches_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id");--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_transaction_id_transactions_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id");--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_from_branch_id_branches_id_fkey" FOREIGN KEY ("from_branch_id") REFERENCES "branches"("id");--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_to_branch_id_branches_id_fkey" FOREIGN KEY ("to_branch_id") REFERENCES "branches"("id");--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id");--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_unit_id_product_units_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "product_units"("id");--> statement-breakpoint
ALTER TABLE "stocks" ADD CONSTRAINT "stocks_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "stocks" ADD CONSTRAINT "stocks_branch_id_branches_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id");--> statement-breakpoint
ALTER TABLE "stocks" ADD CONSTRAINT "stocks_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id");