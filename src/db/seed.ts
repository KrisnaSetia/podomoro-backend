import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db, pgClient } from '../config/db';
import {
  branches,
  categories,
  discountPresets,
  products,
  productUnits,
  stockMovements,
  stocks,
  stores,
  supplierCompanies,
  suppliers,
  users,
} from './schema';

async function seed() {
  const existingStore = await db
    .select({ id: stores.id })
    .from(stores)
    .where(eq(stores.name, 'PODOMORO TK'))
    .limit(1);

  if (existingStore.length > 0) {
    console.log('[seed] Data demo PODOMORO TK sudah ada. Proses seed dilewati.');
    return;
  }

  await db.transaction(async (tx) => {
    // 1. Store
    const [store] = await tx
      .insert(stores)
      .values({
        name: 'PODOMORO TK',
        ownerName: 'Budi Santoso',
        ownerEmail: 'owner@podomoro.local',
        ownerPhone: '081234567890',
        maxCustomAmount: '50000.00',
      })
      .returning();

    // 2. Branches (3 Cabang)
    const insertedBranches = await tx
      .insert(branches)
      .values([
        {
          storeId: store.id,
          code: 'C1',
          shortCode: 'C1',
          name: 'Podomoro Pusat (Cabang 1)',
          city: 'Surabaya',
          address: 'Jl. Raya Darmo No. 10, Surabaya',
          phone: '031-5550001',
          isMainBranch: true,
        },
        {
          storeId: store.id,
          code: 'C2',
          shortCode: 'C2',
          name: 'Podomoro Timur (Cabang 2)',
          city: 'Surabaya',
          address: 'Jl. Arif Rahman Hakim No. 25, Surabaya',
          phone: '031-5550002',
          isMainBranch: false,
        },
        {
          storeId: store.id,
          code: 'C3',
          shortCode: 'C3',
          name: 'Podomoro Barat (Cabang 3)',
          city: 'Surabaya',
          address: 'Jl. HR Muhammad No. 88, Surabaya',
          phone: '031-5550003',
          isMainBranch: false,
        },
      ])
      .returning();

    const [c1, c2, c3] = insertedBranches;

    // 3. Users (5 Akun Demo — PIN di-hash bcryptjs)
    const [ownerPin, adminPin, kasir1Pin, kasir2Pin, kasir3Pin] = await Promise.all([
      bcrypt.hash('123456', 10),
      bcrypt.hash('111111', 10),
      bcrypt.hash('222222', 10),
      bcrypt.hash('333333', 10),
      bcrypt.hash('444444', 10),
    ]);

    await tx.insert(users).values([
      {
        storeId: store.id,
        username: 'owner_podomoro',
        email: 'owner@podomoro.local',
        fullName: 'Budi Santoso',
        role: 'owner',
        branchId: null,
        pinHash: ownerPin,
      },
      {
        storeId: store.id,
        username: 'admin_podomoro',
        fullName: 'Siti Rahmawati',
        role: 'admin',
        branchId: null,
        pinHash: adminPin,
      },
      {
        storeId: store.id,
        username: 'kasir_c1',
        fullName: 'Andi Pratama',
        role: 'kasir',
        branchId: c1.id,
        pinHash: kasir1Pin,
      },
      {
        storeId: store.id,
        username: 'kasir_c2',
        fullName: 'Dewi Lestari',
        role: 'kasir',
        branchId: c2.id,
        pinHash: kasir2Pin,
      },
      {
        storeId: store.id,
        username: 'kasir_c3',
        fullName: 'Rizky Saputra',
        role: 'kasir',
        branchId: c3.id,
        pinHash: kasir3Pin,
      },
    ]);

    // 4. Categories
    const [catSembako, catMinuman] = await tx
      .insert(categories)
      .values([
        { storeId: store.id, name: 'Sembako' },
        { storeId: store.id, name: 'Minuman' },
        { storeId: store.id, name: 'Bumbu Dapur' },
      ])
      .returning();

    // 5. Supplier Company & Supplier
    const [company] = await tx
      .insert(supplierCompanies)
      .values({ storeId: store.id, name: 'PT Sumber Makmur Distribusi' })
      .returning();

    const [supplier] = await tx
      .insert(suppliers)
      .values({
        storeId: store.id,
        companyId: company.id,
        companyName: company.name,
        salesName: 'Hendra Wijaya',
        whatsapp: '081298765432',
        visitDays: 'Senin, Kamis',
        categories: ['Sembako', 'Minuman'],
      })
      .returning();

    // 6. Produk Awal (Multi-satuan + Curah/Timbangan)
    const [prodAirMineral] = await tx
      .insert(products)
      .values({
        storeId: store.id,
        categoryId: catMinuman.id,
        supplierId: supplier.id,
        barcode: '8996001600011',
        name: 'Air Mineral 600ml',
        brand: 'Aqua',
        isBulk: false,
        hasVariants: false,
        costStatus: 'set',
        minStockBase: '24.0000',
      })
      .returning();

    await tx.insert(productUnits).values([
      {
        productId: prodAirMineral.id,
        label: 'Botol',
        shortLabel: 'btl',
        conversion: '1.0000',
        barcode: '8996001600011',
        price: '4000.00',
        costPrice: '2800.0000',
        isMandatoryTemplate: true,
      },
      {
        productId: prodAirMineral.id,
        label: 'Dus (24 Botol)',
        shortLabel: 'dus',
        baseReferenceLabel: 'Botol',
        conversion: '24.0000',
        barcode: '8996001600028',
        price: '90000.00',
        costPrice: '67200.0000',
      },
    ]);

    const [prodGula] = await tx
      .insert(products)
      .values({
        storeId: store.id,
        categoryId: catSembako.id,
        supplierId: supplier.id,
        name: 'Gula Pasir Curah',
        brand: 'Gulaku',
        isBulk: true,
        hasVariants: false,
        costStatus: 'set',
        minStockBase: '5000.0000',
      })
      .returning();

    await tx.insert(productUnits).values([
      {
        productId: prodGula.id,
        label: 'Gram',
        shortLabel: 'gr',
        conversion: '1.0000',
        price: '18.00',
        costPrice: '15.5000',
        isMandatoryTemplate: true,
      },
      {
        productId: prodGula.id,
        label: 'Kilogram',
        shortLabel: 'kg',
        baseReferenceLabel: 'Gram',
        conversion: '1000.0000',
        price: '17500.00',
        costPrice: '15500.0000',
      },
    ]);

    // 7. Stok Awal & Mutasi Saldo Awal di 3 Cabang
    for (const branch of insertedBranches) {
      await tx.insert(stocks).values([
        {
          storeId: store.id,
          branchId: branch.id,
          productId: prodAirMineral.id,
          variantName: '',
          qtyBase: '120.0000',
        },
        {
          storeId: store.id,
          branchId: branch.id,
          productId: prodGula.id,
          variantName: '',
          qtyBase: '25000.0000',
        },
      ]);

      await tx.insert(stockMovements).values([
        {
          storeId: store.id,
          branchId: branch.id,
          productId: prodAirMineral.id,
          variantName: '',
          type: 'saldo_awal',
          deltaBase: '120.0000',
          balanceAfterBase: '120.0000',
          reference: 'INIT-SEED',
          actorName: 'Budi Santoso',
          note: 'Saldo awal seed demo',
        },
        {
          storeId: store.id,
          branchId: branch.id,
          productId: prodGula.id,
          variantName: '',
          type: 'saldo_awal',
          deltaBase: '25000.0000',
          balanceAfterBase: '25000.0000',
          reference: 'INIT-SEED',
          actorName: 'Budi Santoso',
          note: 'Saldo awal seed demo',
        },
      ]);
    }

    // 8. Discount Presets
    await tx.insert(discountPresets).values([
      {
        storeId: store.id,
        label: 'Potongan Rp 2.000',
        type: 'amount',
        value: '2000.00',
      },
      {
        storeId: store.id,
        label: 'Diskon Pelanggan 5%',
        type: 'percent',
        value: '5.00',
      },
    ]);
  });

  console.log('[seed] Data demo PODOMORO TK berhasil dimasukkan.');
}

seed()
  .catch((err) => {
    console.error('[seed] Gagal menjalankan seed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pgClient.end();
  });