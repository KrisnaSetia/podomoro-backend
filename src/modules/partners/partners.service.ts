import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import type { z } from "zod";
import { db } from "../../config/db";
import {
  branches,
  customers,
  transactions,
  transactionReturns,
  supplierCompanies,
  suppliers,
} from "../../db/schema";
import { AppError } from "../../utils/appError";
import type {
  createCustomerSchema,
  supplierCompanySchema,
  supplierSchema,
  updateCustomerSchema,
  updateSupplierSchema,
} from "./partners.schema";

// --- Supplier Companies ---
export async function listSupplierCompanies(storeId: string) {
  const companies = await db
    .select()
    .from(supplierCompanies)
    .where(
      and(
        eq(supplierCompanies.storeId, storeId),
        isNull(supplierCompanies.deletedAt),
      ),
    )
    .orderBy(asc(supplierCompanies.name));
  return { companies };
}

export async function createSupplierCompany(
  storeId: string,
  input: z.infer<typeof supplierCompanySchema>,
) {
  const [dup] = await db
    .select({
      id: supplierCompanies.id,
      deletedAt: supplierCompanies.deletedAt,
    })
    .from(supplierCompanies)
    .where(
      and(
        eq(supplierCompanies.storeId, storeId),
        eq(supplierCompanies.name, input.name),
      ),
    )
    .limit(1);

  if (dup && !dup.deletedAt) {
    throw new AppError(409, "CONFLICT", "Nama perusahaan supplier sudah ada.");
  }
  if (dup && dup.deletedAt) {
    const [restored] = await db
      .update(supplierCompanies)
      .set({ deletedAt: null })
      .where(eq(supplierCompanies.id, dup.id))
      .returning();
    return { company: restored };
  }

  const [company] = await db
    .insert(supplierCompanies)
    .values({ storeId, name: input.name })
    .returning();
  return { company };
}

export async function updateSupplierCompany(
  storeId: string,
  id: string,
  input: z.infer<typeof supplierCompanySchema>,
) {
  const [dup] = await db
    .select({ id: supplierCompanies.id })
    .from(supplierCompanies)
    .where(
      and(
        eq(supplierCompanies.storeId, storeId),
        eq(supplierCompanies.name, input.name),
        ne(supplierCompanies.id, id),
      ),
    )
    .limit(1);
  if (dup)
    throw new AppError(409, "CONFLICT", "Nama perusahaan supplier sudah ada.");

  return db.transaction(async (tx) => {
    const [company] = await tx
      .update(supplierCompanies)
      .set({ name: input.name })
      .where(
        and(
          eq(supplierCompanies.id, id),
          eq(supplierCompanies.storeId, storeId),
          isNull(supplierCompanies.deletedAt),
        ),
      )
      .returning();
    if (!company)
      throw new AppError(
        404,
        "NOT_FOUND",
        "Perusahaan supplier tidak ditemukan.",
      );
    await tx
      .update(suppliers)
      .set({ companyName: company.name })
      .where(and(eq(suppliers.storeId, storeId), eq(suppliers.companyId, id)));
    return { company };
  });
}

export async function deleteSupplierCompany(storeId: string, id: string) {
  const [row] = await db
    .update(supplierCompanies)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(supplierCompanies.id, id),
        eq(supplierCompanies.storeId, storeId),
        isNull(supplierCompanies.deletedAt),
      ),
    )
    .returning({ id: supplierCompanies.id });
  if (!row)
    throw new AppError(
      404,
      "NOT_FOUND",
      "Perusahaan supplier tidak ditemukan.",
    );
  return { deleted: true };
}

// --- Suppliers ---
export async function listSuppliers(storeId: string) {
  const rows = await db
    .select()
    .from(suppliers)
    .where(and(eq(suppliers.storeId, storeId), isNull(suppliers.deletedAt)))
    .orderBy(asc(suppliers.companyName));
  return { suppliers: rows };
}

async function assertCompanyInStore(
  storeId: string,
  companyId: string | null | undefined,
) {
  if (!companyId) return;
  const [row] = await db
    .select({ id: supplierCompanies.id })
    .from(supplierCompanies)
    .where(
      and(
        eq(supplierCompanies.id, companyId),
        eq(supplierCompanies.storeId, storeId),
        isNull(supplierCompanies.deletedAt),
      ),
    )
    .limit(1);
  if (!row)
    throw new AppError(
      404,
      "NOT_FOUND",
      "Perusahaan supplier tidak ditemukan.",
    );
}

export async function createSupplier(
  storeId: string,
  input: z.infer<typeof supplierSchema>,
) {
  await assertCompanyInStore(storeId, input.companyId);

  const [supplier] = await db
    .insert(suppliers)
    .values({
      storeId,
      companyId: input.companyId ?? null,
      companyName: input.companyName,
      salesName: input.salesName,
      whatsapp: input.whatsapp ?? null,
      visitDays: input.visitDays ?? null,
      categories: input.categories,
      notes: input.notes ?? null,
    })
    .returning();
  return { supplier };
}

export async function updateSupplier(
  storeId: string,
  id: string,
  input: z.infer<typeof updateSupplierSchema>,
) {
  await assertCompanyInStore(storeId, input.companyId);

  const [supplier] = await db
    .update(suppliers)
    .set(input)
    .where(
      and(
        eq(suppliers.id, id),
        eq(suppliers.storeId, storeId),
        isNull(suppliers.deletedAt),
      ),
    )
    .returning();
  if (!supplier)
    throw new AppError(404, "NOT_FOUND", "Supplier tidak ditemukan.");
  return { supplier };
}

export async function deleteSupplier(storeId: string, id: string) {
  const [row] = await db
    .update(suppliers)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(suppliers.id, id),
        eq(suppliers.storeId, storeId),
        isNull(suppliers.deletedAt),
      ),
    )
    .returning({ id: suppliers.id });
  if (!row) throw new AppError(404, "NOT_FOUND", "Supplier tidak ditemukan.");
  return { deleted: true };
}

// --- Customers (tanpa piutang) ---
export async function listCustomers(storeId: string, includeTotals = false) {
  const rows = await db
    .select()
    .from(customers)
    .where(eq(customers.storeId, storeId))
    .orderBy(asc(customers.name));
  if (!includeTotals || !rows.length) return { customers: rows };
  // Aggregate separately from the paginated receipt list. Group refunds per receipt first.
  const refunds = db
    .select({
      transactionId: transactionReturns.transactionId,
      amount: sql<string>`sum(${transactionReturns.refundAmount})`.as(
        "refund_total",
      ),
    })
    .from(transactionReturns)
    .innerJoin(
      transactions,
      eq(transactions.id, transactionReturns.transactionId),
    )
    .where(eq(transactions.storeId, storeId))
    .groupBy(transactionReturns.transactionId)
    .as("refunds");
  const totals = await db
    .select({
      id: transactions.customerId,
      trxCount: sql<number>`count(*)::int`,
      netSpend:
        sql<number>`sum(${transactions.total} - coalesce(${refunds.amount},0))`.mapWith(
          Number,
        ),
    })
    .from(transactions)
    .leftJoin(refunds, eq(transactions.id, refunds.transactionId))
    .where(
      and(eq(transactions.storeId, storeId), ne(transactions.status, "void")),
    )
    .groupBy(transactions.customerId);
  const byCustomer = new Map(totals.map((t) => [t.id, t]));
  return {
    customers: rows.map((c) => ({
      ...c,
      trxCount: byCustomer.get(c.id)?.trxCount ?? 0,
      netSpend: byCustomer.get(c.id)?.netSpend ?? 0,
    })),
  };
}

export async function createCustomer(
  storeId: string,
  input: z.infer<typeof createCustomerSchema>,
) {
  const [branch] = await db
    .select({ id: branches.id })
    .from(branches)
    .where(
      and(eq(branches.id, input.originBranchId), eq(branches.storeId, storeId)),
    )
    .limit(1);
  if (!branch)
    throw new AppError(404, "NOT_FOUND", "Cabang asal tidak ditemukan.");

  const [customer] = await db
    .insert(customers)
    .values({
      storeId,
      originBranchId: input.originBranchId,
      name: input.name,
      phone: input.phone ?? null,
      type: input.type,
      segment: input.segment,
      initialMonthlySpend: input.initialMonthlySpend.toFixed(2),
    })
    .returning();
  return { customer };
}

export async function updateCustomer(
  storeId: string,
  id: string,
  input: z.infer<typeof updateCustomerSchema>,
) {
  const [customer] = await db
    .update(customers)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.type !== undefined ? { type: input.type } : {}),
      ...(input.segment !== undefined ? { segment: input.segment } : {}),
      ...(input.initialMonthlySpend !== undefined
        ? { initialMonthlySpend: input.initialMonthlySpend.toFixed(2) }
        : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    })
    .where(and(eq(customers.id, id), eq(customers.storeId, storeId)))
    .returning();
  if (!customer)
    throw new AppError(404, "NOT_FOUND", "Pelanggan tidak ditemukan.");
  return { customer };
}
