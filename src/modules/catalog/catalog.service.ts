import { and, asc, eq, ilike, inArray, isNull, or } from "drizzle-orm";
import type { z } from "zod";
import { db } from "../../config/db";
import { suppliers } from "../../db/schema";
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

export async function deleteCategory(storeId: string, id: string) {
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

  const [units, variants, bundles] = await Promise.all([
    db.select().from(productUnits).where(inArray(productUnits.productId, ids)),
    db
      .select()
      .from(productVariants)
      .where(inArray(productVariants.productId, ids)),
    db
      .select()
      .from(productBundles)
      .where(inArray(productBundles.productId, ids)),
  ]);

  return productRows.map((p) => {
    const pUnits = units.filter((u) => u.productId === p.id);
    const pVariants = variants.filter((v) => v.productId === p.id);
    const pBundles = bundles.filter((b) => b.productId === p.id);
    return { ...p, ...sanitizeForRole(role, pUnits, pVariants, pBundles) };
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

    // shortcut: ganti seluruh units/variants/bundles bila dikirim di PATCH; upgrade ke diff-by-id bila perlu mempertahankan unitId lama
    if (input.units) {
      await tx
        .delete(productBundles)
        .where(eq(productBundles.productId, productId));
      await tx
        .delete(productVariants)
        .where(eq(productVariants.productId, productId));
      await tx
        .delete(productUnits)
        .where(eq(productUnits.productId, productId));

      const insertedUnits = await tx
        .insert(productUnits)
        .values(
          input.units.map((u) => ({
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
          })),
        )
        .returning();

      if (input.variants?.length) {
        await tx.insert(productVariants).values(
          input.variants.map((v) => {
            const unit = insertedUnits[v.unitIndex];
            if (!unit)
              throw new AppError(
                400,
                "VALIDATION_ERROR",
                "unitIndex varian tidak valid.",
              );
            return {
              productId,
              unitId: unit.id,
              variantName: v.variantName,
              barcode: v.barcode ?? null,
              price: v.price.toFixed(2),
              baseCost: v.baseCost.toFixed(4),
              isPriceOverridden: v.isPriceOverridden,
            };
          }),
        );
      }

      if (input.bundles?.length) {
        await tx.insert(productBundles).values(
          input.bundles.map((b) => {
            const unit = insertedUnits[b.unitIndex];
            if (!unit)
              throw new AppError(
                400,
                "VALIDATION_ERROR",
                "unitIndex bundle tidak valid.",
              );
            return {
              productId,
              unitId: unit.id,
              label: b.label,
              quantityInUnit: b.quantityInUnit.toFixed(4),
              baseUnitsDeducted: b.baseUnitsDeducted.toFixed(4),
              price: b.price.toFixed(2),
              normalPrice: b.normalPrice.toFixed(2),
              costPrice: b.costPrice.toFixed(4),
            };
          }),
        );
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
