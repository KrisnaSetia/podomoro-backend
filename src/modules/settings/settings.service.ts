import { and, asc, desc, eq } from "drizzle-orm";
import type { z } from "zod";
import { db } from "../../config/db";
import { adminReviewFlags, discountPresets, stores } from "../../db/schema";
import { toNumber } from "../../domain/unitConversion";
import { AppError } from "../../utils/appError";
import type {
  createDiscountPresetSchema,
  maxCustomAmountSchema,
  reviewFlagsQuerySchema,
  updateDiscountPresetSchema,
} from "./settings.schema";

export async function listDiscountPresets(storeId: string) {
  const presets = await db
    .select()
    .from(discountPresets)
    .where(eq(discountPresets.storeId, storeId))
    .orderBy(asc(discountPresets.label));

  return { presets };
}

export async function createDiscountPreset(
  storeId: string,
  input: z.infer<typeof createDiscountPresetSchema>,
) {
  const [preset] = await db
    .insert(discountPresets)
    .values({
      storeId,
      label: input.label,
      type: input.type,
      value: input.value.toFixed(2),
      isActive: input.isActive,
    })
    .returning();

  return { preset };
}

export async function updateDiscountPreset(
  storeId: string,
  presetId: string,
  input: z.infer<typeof updateDiscountPresetSchema>,
) {
  const [existing] = await db
    .select()
    .from(discountPresets)
    .where(
      and(
        eq(discountPresets.id, presetId),
        eq(discountPresets.storeId, storeId),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Preset diskon tidak ditemukan.");
  }

  const nextType = input.type ?? existing.type;
  const nextValue = input.value ?? toNumber(existing.value);

  if (nextType === "percent" && nextValue > 100) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Nilai diskon persen tidak boleh lebih dari 100%.",
    );
  }

  const [preset] = await db
    .update(discountPresets)
    .set({
      ...(input.label !== undefined ? { label: input.label } : {}),
      ...(input.type !== undefined ? { type: input.type } : {}),
      ...(input.value !== undefined ? { value: input.value.toFixed(2) } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    })
    .where(
      and(
        eq(discountPresets.id, presetId),
        eq(discountPresets.storeId, storeId),
      ),
    )
    .returning();

  return { preset };
}

export async function deleteDiscountPreset(storeId: string, presetId: string) {
  const [deleted] = await db
    .delete(discountPresets)
    .where(
      and(
        eq(discountPresets.id, presetId),
        eq(discountPresets.storeId, storeId),
      ),
    )
    .returning({ id: discountPresets.id });

  if (!deleted) {
    throw new AppError(404, "NOT_FOUND", "Preset diskon tidak ditemukan.");
  }

  return { deleted: true };
}

export async function updateMaxCustomAmount(
  storeId: string,
  input: z.infer<typeof maxCustomAmountSchema>,
) {
  const [updated] = await db
    .update(stores)
    .set({
      maxCustomAmount: input.amount.toFixed(2),
      updatedAt: new Date(),
    })
    .where(eq(stores.id, storeId))
    .returning({ maxCustomAmount: stores.maxCustomAmount });

  if (!updated) {
    throw new AppError(404, "NOT_FOUND", "Toko tidak ditemukan.");
  }

  return { maxCustomAmount: toNumber(updated.maxCustomAmount) };
}

export async function listAdminReviewFlags(
  storeId: string,
  query: z.infer<typeof reviewFlagsQuerySchema>,
) {
  const conds = [eq(adminReviewFlags.storeId, storeId)];
  if (query.branchId) conds.push(eq(adminReviewFlags.branchId, query.branchId));
  if (query.resolved !== undefined) {
    conds.push(eq(adminReviewFlags.resolved, query.resolved));
  }

  const reviewFlags = await db
    .select()
    .from(adminReviewFlags)
    .where(and(...conds))
    .orderBy(desc(adminReviewFlags.createdAt))
    .limit(200);

  return { reviewFlags };
}

export async function resolveAdminReviewFlag(storeId: string, flagId: string) {
  const [reviewFlag] = await db
    .update(adminReviewFlags)
    .set({ resolved: true })
    .where(
      and(
        eq(adminReviewFlags.id, flagId),
        eq(adminReviewFlags.storeId, storeId),
      ),
    )
    .returning();

  if (!reviewFlag) {
    throw new AppError(404, "NOT_FOUND", "Admin review flag tidak ditemukan.");
  }

  return { reviewFlag };
}
