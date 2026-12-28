import { and, asc, eq, ilike, inArray, isNull, or } from "drizzle-orm";
import type { z } from "zod";
import { db } from "../../config/db";
import {
  suppliers,
  branches,
  stocks,
  stockMovements,
  users,
} from "../../db/schema";
import {
  categories,
  productBundles,
  products,
  productUnits,
  productVariants,
} from "../../db/schema";
import type { UserRole } from "../../types/express";
import { AppError } from "../../utils/appError";
import type {
  categorySchema,
  createProductSchema,
  listProductsQuerySchema,
  updateProductSchema,
} from "./catalog.schema";

// Hard rule: strip HPP untuk role kasir
function sanitizeForRole<
  U extends { costPrice: string },
  V extends { baseCost: string },
  B extends { costPrice: string },
>(role: UserRole, units: U[], variants: V[], bundles: B[]) {
  if (role !== "kasir") return { units, variants, bundles };
  return {
    units: units.map(({ costPrice: _c, ...rest }) => rest),
    variants: variants.map(({ baseCost: _b, ...rest }) => rest),
    bundles: bundles.map(({ costPrice: _c, ...rest }) => rest),
  };
}

async function assertCatalogRefs(
  storeId: string,
  categoryId?: string,
  supplierId?: string | null,
) {
  if (categoryId) {
    const [cat] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          eq(categories.id, categoryId),
          eq(categories.storeId, storeId),
          isNull(categories.deletedAt),
        ),
      )
      .limit(1);
    if (!cat) throw new AppError(404, "NOT_FOUND", "Kategori tidak ditemukan.");
  }
  if (supplierId) {
    const [sup] = await db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(
        and(
          eq(suppliers.id, supplierId),
          eq(suppliers.storeId, storeId),
          isNull(suppliers.deletedAt),
        ),
      )
      .limit(1);
    if (!sup) throw new AppError(404, "NOT_FOUND", "Supplier tidak ditemukan.");
  }
}

// --- Categories ---
export async function listCategories(storeId: string) {
  const rows = await db
    .select()
    .from(categories)
    .where(and(eq(categories.storeId, storeId), isNull(categories.deletedAt)))
    .orderBy(asc(categories.name));
  return { categories: rows };
}

export async function createCategory(
  storeId: string,
  input: z.infer<typeof categorySchema>,
) {
  const [dup] = await db
    .select({ id: categories.id, deletedAt: categories.deletedAt })
    .from(categories)
    .where(
      and(eq(categories.storeId, storeId), eq(categories.name, input.name)),
    )
    .limit(1);

  if (dup && !dup.deletedAt) {
    throw new AppError(409, "CONFLICT", "Kategori sudah ada.");
  }
  if (dup && dup.deletedAt) {
    const [restored] = await db
      .update(categories)
      .set({ deletedAt: null })
      .where(eq(categories.id, dup.id))
      .returning();
    return { category: restored };
  }

  const [category] = await db
    .insert(categories)
    .values({ storeId, name: input.name })
    .returning();
  return { category };
}

export async function renameCategory(
  storeId: string,
  id: string,
  name: string,
) {
  return db.transaction(async (tx) => {
    const [old] = await tx
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.storeId, storeId),
          eq(categories.id, id),
          isNull(categories.deletedAt),
        ),
      )
      .for("update");
    if (!old) throw new AppError(404, "NOT_FOUND", "Kategori tidak ditemukan.");
    if (old.name === name) return { category: old };
    const [duplicate] = await tx
      .select()
      .from(categories)
      .where(and(eq(categories.storeId, storeId), eq(categories.name, name)));
    if (duplicate)
      throw new AppError(409, "CONFLICT", "Nama kategori sudah digunakan.");
    const [category] = await tx
      .update(categories)
      .set({ name })
      .where(and(eq(categories.storeId, storeId), eq(categories.id, id)))
      .returning();
    const contacts = await tx
      .select()
      .from(suppliers)
      .where(eq(suppliers.storeId, storeId));
    for (const contact of contacts) {
      if (contact.categories.includes(old.name))
        await tx
          .update(suppliers)
          .set({
            categories: contact.categories.map((c) =>
              c === old.name ? name : c,
            ),
          })
          .where(
            and(eq(suppliers.id, contact.id), eq(suppliers.storeId, storeId)),
          );
    }
    return { category };
  });
}

export async function deleteCategory(storeId: string, id: string) {
  const [linked] = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.storeId, storeId), eq(products.categoryId, id)))
    .limit(1);
  if (linked)
    throw new AppError(
      409,
      "CONFLICT",
      "Pindahkan barang ke kategori lain sebelum menghapus kategori ini.",
    );
  const [row] = await db
    .update(categories)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(categories.id, id),
        eq(categories.storeId, storeId),
        isNull(categories.deletedAt),
      ),
    )
    .returning({ id: categories.id });
  if (!row) throw new AppError(404, "NOT_FOUND", "Kategori tidak ditemukan.");
  return { deleted: true };
}

// --- Products ---
async function hydrateProducts(
  productRows: (typeof products.$inferSelect)[],
  role: UserRole,
) {
  if (productRows.length === 0) return [];
  const ids = productRows.map((p) => p.id);

  const [units, variants, bundles, categoryRows] = await Promise.all([
    db.select().from(productUnits).where(inArray(productUnits.productId, ids)),
    db
      .select()
      .from(productVariants)
      .where(inArray(productVariants.productId, ids)),
    db
      .select()
      .from(productBundles)
      .where(inArray(productBundles.productId, ids)),
    db
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.storeId, productRows[0].storeId),
          isNull(categories.deletedAt),
        ),
      ),
  ]);

  return productRows.map((p) => {
    const pUnits = units.filter((u) => u.productId === p.id);
    const pVariants = variants.filter((v) => v.productId === p.id);
    const pBundles = bundles.filter((b) => b.productId === p.id);
    const categoryName = categoryRows.find((c) => c.id === p.categoryId)?.name;
    return {
      ...p,
      categoryName,
      ...(role === "kasir" ? { parentUnitConfig: null } : {}),
      ...sanitizeForRole(role, pUnits, pVariants, pBundles),
    };
  });
}

export async function listProducts(
  storeId: string,
  role: UserRole,
  query: z.infer<typeof listProductsQuerySchema>,
) {
  const conditions = [eq(products.storeId, storeId)];
  if (query.categoryId)
    conditions.push(eq(products.categoryId, query.categoryId));
  if (query.activeOnly === "true") conditions.push(eq(products.isActive, true));
  if (query.search) {
    const q = `%${query.search}%`;
    conditions.push(or(ilike(products.name, q), ilike(products.barcode, q))!);
  }

  const rows = await db
    .select()
    .from(products)
    .where(and(...conditions))
    .orderBy(asc(products.name));

  return { products: await hydrateProducts(rows, role) };
}

export async function createProduct(
  storeId: string,
  input: z.infer<typeof createProductSchema>,
  userId: string,
) {
  await assertCatalogRefs(storeId, input.categoryId, input.supplierId);
  const product = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(products)
      .values({
        storeId,
        categoryId: input.categoryId,
        supplierId: input.supplierId ?? null,
        barcode: input.barcode ?? null,
        imageUrl: input.imageUrl ?? null,
        name: input.name,
        brand: input.brand ?? null,
        isBulk: input.isBulk,
        hasVariants: input.hasVariants,
        costStatus: input.costStatus,
        parentUnitConfig: input.parentUnitConfig ?? null,
        minStockBase: input.minStockBase.toFixed(4),
      })
      .returning();

    const insertedUnits = await tx
      .insert(productUnits)
      .values(
        input.units.map((u) => ({
          productId: created.id,
          label: u.label,
          shortLabel: u.shortLabel,
          baseReferenceLabel: u.baseReferenceLabel ?? null,
          conversion: u.conversion.toFixed(4),
          barcode: u.barcode ?? null,
          price: u.price.toFixed(2),
          costPrice: u.costPrice.toFixed(4),
          isMandatoryTemplate: u.isMandatoryTemplate,
          isParentUnitRow: u.isParentUnitRow,
        })),
      )
      .returning();

    const insertedVariants =
      input.variants.length > 0
        ? await tx
            .insert(productVariants)
            .values(
              input.variants.map((v) => {
                const unit = insertedUnits[v.unitIndex];
                if (!unit)
                  throw new AppError(
                    400,
                    "VALIDATION_ERROR",
                    "unitIndex varian tidak valid.",
                  );
                return {
                  productId: created.id,
                  unitId: unit.id,
                  variantName: v.variantName,
                  barcode: v.barcode ?? null,
                  price: v.price.toFixed(2),
                  baseCost: v.baseCost.toFixed(4),
                  isPriceOverridden: v.isPriceOverridden,
                };
              }),
            )
            .returning()
        : [];

    const insertedBundles =
      input.bundles.length > 0
        ? await tx
            .insert(productBundles)
            .values(
              input.bundles.map((b) => {
                const unit = insertedUnits[b.unitIndex];
                if (!unit)
                  throw new AppError(
                    400,
                    "VALIDATION_ERROR",
                    "unitIndex bundle tidak valid.",
                  );
                return {
                  productId: created.id,
                  unitId: unit.id,
                  label: b.label,
                  quantityInUnit: b.quantityInUnit.toFixed(4),
                  baseUnitsDeducted: b.baseUnitsDeducted.toFixed(4),
                  price: b.price.toFixed(2),
                  normalPrice: b.normalPrice.toFixed(2),
                  costPrice: b.costPrice.toFixed(4),
                };
              }),
            )
            .returning()
        : [];

    if (input.initialStock.length) {
      const [actor] = await tx
        .select()
        .from(users)
        .where(and(eq(users.storeId, storeId), eq(users.id, userId)));
      const active = await tx
        .select()
        .from(branches)
        .where(and(eq(branches.storeId, storeId), eq(branches.isActive, true)));
      for (const row of input.initialStock) {
        if (
          !active.some((b) => b.id === row.branchId) ||
          (input.hasVariants
            ? !insertedVariants.some((v) => v.variantName === row.variantName)
            : !!row.variantName)
        )
          throw new AppError(
            400,
            "VALIDATION_ERROR",
            "Cabang atau varian saldo awal tidak sesuai.",
          );
        const qty = row.qtyBase.toFixed(4);
        const location = {
          storeId,
          branchId: row.branchId,
          productId: created.id,
          variantName: row.variantName,
        };
        await tx.insert(stocks).values({ ...location, qtyBase: qty });
        await tx
          .insert(stockMovements)
          .values({
            ...location,
            type: "saldo_awal",
            deltaBase: qty,
            balanceAfterBase: qty,
            reference: "Saldo awal",
            actorName: actor.fullName,
          });
      }
    }
    return {
      ...created,
      units: insertedUnits,
      variants: insertedVariants,
      bundles: insertedBundles,
    };
  });

  return { product };
}

export async function updateProduct(
  storeId: string,
  productId: string,
  input: z.infer<typeof updateProductSchema>,
) {
  await assertCatalogRefs(storeId, input.categoryId, input.supplierId);
  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(products)
      .where(and(eq(products.id, productId), eq(products.storeId, storeId)))
      .limit(1);
    if (!existing)
      throw new AppError(404, "NOT_FOUND", "Produk tidak ditemukan.");

    const [row] = await tx
      .update(products)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.brand !== undefined ? { brand: input.brand } : {}),
        ...(input.barcode !== undefined ? { barcode: input.barcode } : {}),
        ...(input.categoryId !== undefined
          ? { categoryId: input.categoryId }
          : {}),
        ...(input.supplierId !== undefined
          ? { supplierId: input.supplierId }
          : {}),
        ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
        ...(input.isBulk !== undefined ? { isBulk: input.isBulk } : {}),
        ...(input.hasVariants !== undefined
          ? { hasVariants: input.hasVariants }
          : {}),
        ...(input.costStatus !== undefined
          ? { costStatus: input.costStatus }
          : {}),
        ...(input.parentUnitConfig !== undefined
          ? { parentUnitConfig: input.parentUnitConfig }
          : {}),
        ...(input.minStockBase !== undefined
          ? { minStockBase: input.minStockBase.toFixed(4) }
          : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(products.id, productId), eq(products.storeId, storeId)))
      .returning();

    for (const [unitId, price] of Object.entries(input.unitPriceMap ?? {})) {
      const changed = input.variantName
        ? await tx
            .update(productVariants)
            .set({ price: price.toFixed(2), isPriceOverridden: true })
            .where(
              and(
                eq(productVariants.productId, productId),
                eq(productVariants.unitId, unitId),
                eq(productVariants.variantName, input.variantName),
              ),
            )
            .returning()
        : await tx
            .update(productUnits)
            .set({ price: price.toFixed(2) })
            .where(
              and(
                eq(productUnits.productId, productId),
                eq(productUnits.id, unitId),
              ),
            )
            .returning();
      if (!changed.length)
        throw new AppError(
          404,
          "NOT_FOUND",
          "Satuan atau varian tidak ditemukan.",
        );
    }

    if (input.units) {
      // Retain IDs used in receipts, stock transfers and unsynced carts.
      const oldUnits = await tx
        .select()
        .from(productUnits)
        .where(eq(productUnits.productId, productId));
      const oldVariants = await tx
        .select()
        .from(productVariants)
        .where(eq(productVariants.productId, productId));
      const oldBundles = await tx
        .select()
        .from(productBundles)
        .where(eq(productBundles.productId, productId));
      const used = new Set<string>();
      const unitIds: string[] = [];
      for (const u of input.units) {
        const old =
          oldUnits.find((o) => o.id === u.id && !used.has(o.id)) ??
          oldUnits.find((o) => o.label === u.label && !used.has(o.id));
        const values = {
          productId,
          label: u.label,
          shortLabel: u.shortLabel,
          baseReferenceLabel: u.baseReferenceLabel ?? null,
          conversion: u.conversion.toFixed(4),
          barcode: u.barcode ?? null,
          price: u.price.toFixed(2),
          costPrice: u.costPrice.toFixed(4),
          isMandatoryTemplate: u.isMandatoryTemplate,
          isParentUnitRow: u.isParentUnitRow,
        };
        const [unit] = old
          ? await tx
              .update(productUnits)
              .set(values)
              .where(
                and(
                  eq(productUnits.productId, productId),
                  eq(productUnits.id, old.id),
                ),
              )
              .returning()
          : await tx.insert(productUnits).values(values).returning();
        used.add(unit.id);
        unitIds.push(unit.id);
      }
      for (const v of input.variants ?? []) {
        const unitId = unitIds[v.unitIndex];
        if (!unitId)
          throw new AppError(
            400,
            "VALIDATION_ERROR",
            "Satuan varian tidak valid.",
          );
        const old =
          oldVariants.find((o) => o.id === v.id) ??
          oldVariants.find(
            (o) => o.variantName === v.variantName && o.unitId === unitId,
          );
        const values = {
          productId,
          unitId,
          variantName: v.variantName,
          barcode: v.barcode ?? null,
          price: v.price.toFixed(2),
          baseCost: v.baseCost.toFixed(4),
          isPriceOverridden: v.isPriceOverridden,
        };
        if (old) {
          used.add(old.id);
          await tx
            .update(productVariants)
            .set(values)
            .where(
              and(
                eq(productVariants.productId, productId),
                eq(productVariants.id, old.id),
              ),
            );
        } else await tx.insert(productVariants).values(values);
      }
      for (const b of input.bundles ?? []) {
        const unitId = unitIds[b.unitIndex];
        if (!unitId)
          throw new AppError(
            400,
            "VALIDATION_ERROR",
            "Satuan bundle tidak valid.",
          );
        const values = {
          productId,
          unitId,
          label: b.label,
          quantityInUnit: b.quantityInUnit.toFixed(4),
          baseUnitsDeducted: b.baseUnitsDeducted.toFixed(4),
          price: b.price.toFixed(2),
          normalPrice: b.normalPrice.toFixed(2),
          costPrice: b.costPrice.toFixed(4),
        };
        const old = oldBundles.find((o) => o.id === b.id);
        if (old) {
          used.add(old.id);
          await tx
            .update(productBundles)
            .set(values)
            .where(
              and(
                eq(productBundles.productId, productId),
                eq(productBundles.id, old.id),
              ),
            );
        } else await tx.insert(productBundles).values(values);
      }
      const balances = await tx
        .select()
        .from(stocks)
        .where(
          and(eq(stocks.storeId, storeId), eq(stocks.productId, productId)),
        );
      if (
        balances.some(
          (b) =>
            Number(b.qtyBase) !== 0 &&
            (row.hasVariants
              ? !input.variants?.some((v) => v.variantName === b.variantName)
              : !!b.variantName),
        )
      )
        throw new AppError(
          409,
          "CONFLICT",
          "Varian dengan sisa stok tidak dapat dihapus atau diganti nama.",
        );
      try {
        for (const b of oldBundles)
          if (!used.has(b.id))
            await tx
              .delete(productBundles)
              .where(
                and(
                  eq(productBundles.productId, productId),
                  eq(productBundles.id, b.id),
                ),
              );
        for (const v of oldVariants)
          if (!used.has(v.id))
            await tx
              .delete(productVariants)
              .where(
                and(
                  eq(productVariants.productId, productId),
                  eq(productVariants.id, v.id),
                ),
              );
        for (const u of oldUnits)
          if (!used.has(u.id))
            await tx
              .delete(productUnits)
              .where(
                and(
                  eq(productUnits.productId, productId),
                  eq(productUnits.id, u.id),
                ),
              );
      } catch (e) {
        if ((e as { cause?: { code?: string } }).cause?.code === "23503")
          throw new AppError(
            409,
            "CONFLICT",
            "Satuan atau varian sudah digunakan dalam transaksi.",
          );
        throw e;
      }
    }

    return row;
  });

  const [hydrated] = await hydrateProducts([updated], "owner");
  return { product: hydrated };
}

export async function toggleProductActive(storeId: string, productId: string) {
  const [existing] = await db
    .select()
    .from(products)
    .where(and(eq(products.id, productId), eq(products.storeId, storeId)))
    .limit(1);
  if (!existing)
    throw new AppError(404, "NOT_FOUND", "Produk tidak ditemukan.");

  const [product] = await db
    .update(products)
    .set({ isActive: !existing.isActive, updatedAt: new Date() })
    .where(and(eq(products.id, productId), eq(products.storeId, storeId)))
    .returning();

  return { product };
}
