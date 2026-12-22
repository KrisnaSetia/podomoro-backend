import crypto from "crypto";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../src/app";
import { db, pgClient } from "../src/config/db";
import { supabaseAdmin } from "../src/config/supabase";
import {
  boundDevices,
  branches,
  deviceActivationCodes,
  posBranchLocks,
  stores,
  users,
} from "../src/db/schema";

const testOwnerAuthId = crypto.randomUUID();
const fakeAal2Token = jwt.sign({ sub: testOwnerAuthId, aal: "aal2" }, "test");
const fakeAal1Token = jwt.sign({ sub: testOwnerAuthId, aal: "aal1" }, "test");

let storeId = "";
let branch1Id = "";
let ownerDeviceToken = "";
let ownerAppToken = "";
let ownerDevice2Id = "";
let posDeviceToken = "";
let posDeviceId = "";
let kasirAppToken = "";

beforeAll(() => {
  vi.spyOn(supabaseAdmin.auth, "getUser").mockImplementation(async (token) => {
    if (token === fakeAal2Token || token === fakeAal1Token) {
      return {
        data: {
          user: { id: testOwnerAuthId, email: "owner.test@purnakas.id" },
        },
        error: null,
      } as never;
    }
    return { data: { user: null }, error: { message: "invalid" } } as never;
  });
});

afterAll(async () => {
  if (storeId) {
    await db.delete(posBranchLocks).where(eq(posBranchLocks.storeId, storeId));
    await db
      .delete(deviceActivationCodes)
      .where(eq(deviceActivationCodes.storeId, storeId));
    await db.delete(boundDevices).where(eq(boundDevices.storeId, storeId));
    await db.delete(users).where(eq(users.storeId, storeId));
    await db.delete(branches).where(eq(branches.storeId, storeId));
    await db.delete(stores).where(eq(stores.id, storeId));
  }
  await pgClient.end();
});

describe("Fase 2 — Auth, Device Binding, RBAC & POS Lock", () => {
  it("menolak Supabase JWT yang masih aal1 dengan 401 MFA_REQUIRED", async () => {
    const res = await request(app)
      .get("/api/v1/auth/owner-context")
      .set("Authorization", `Bearer ${fakeAal1Token}`);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("MFA_REQUIRED");
  });

  it("onboarding POST /stores/register membuat toko, cabang, owner & owner_personal device #1", async () => {
    const res = await request(app)
      .post("/api/v1/stores/register")
      .set("Authorization", `Bearer ${fakeAal2Token}`)
      .send({
        username: "owner_test",
        pin: "123456",
        ownerName: "Owner Test",
        ownerEmail: "owner.test@purnakas.id",
        storeName: `TOKO TEST ${Date.now()}`,
        deviceType: "owner_personal",
        branches: [{ name: "Cabang Pusat", address: "Jl. Test 1" }],
      });

    expect(res.status).toBe(201);
    storeId = res.body.data.store.id;
    branch1Id = res.body.data.branches[0].id;
    ownerDeviceToken = res.body.data.deviceToken;
    ownerAppToken = res.body.data.appToken;

    // Seed 1 akun kasir untuk test blokir owner_personal & POS lock
    await db.insert(users).values({
      storeId,
      username: "kasir_test",
      fullName: "Kasir Test",
      role: "kasir",
      branchId: branch1Id,
      pinHash: await bcrypt.hash("222222", 10),
    });
  });

  it("membatasi maksimal 2 perangkat owner_personal aktif (ke-3 ditolak 409 OWNER_DEVICE_LIMIT_REACHED)", async () => {
    const bind2 = await request(app)
      .post("/api/v1/devices/bind-owner")
      .set("Authorization", `Bearer ${fakeAal2Token}`)
      .send({ branchId: branch1Id, deviceType: "owner_personal" });
    expect(bind2.status).toBe(201);
    ownerDevice2Id = bind2.body.data.device.id;

    const bind3 = await request(app)
      .post("/api/v1/devices/bind-owner")
      .set("Authorization", `Bearer ${fakeAal2Token}`)
      .send({ branchId: branch1Id, deviceType: "owner_personal" });
    expect(bind3.status).toBe(409);
    expect(bind3.body.error.code).toBe("OWNER_DEVICE_LIMIT_REACHED");
  });

  it("owner_personal hanya tampilkan owner di /devices/me/accounts dan tolak kasir 403 saat login", async () => {
    const accountsRes = await request(app)
      .get("/api/v1/devices/me/accounts")
      .set("X-Device-Token", ownerDeviceToken);
    expect(accountsRes.status).toBe(200);
    expect(
      accountsRes.body.data.accounts.every(
        (a: { role: string }) => a.role === "owner",
      ),
    ).toBe(true);

    const kasirLogin = await request(app)
      .post("/api/v1/auth/account-login")
      .set("X-Device-Token", ownerDeviceToken)
      .send({ username: "kasir_test", pin: "222222" });
    expect(kasirLogin.status).toBe(403);
  });

  it("activation code sekali pakai: sukses jadi branch_pos, reuse ditolak 409", async () => {
    const gen = await request(app)
      .post("/api/v1/devices/activation-codes")
      .set("Authorization", `Bearer ${ownerAppToken}`)
      .send({ branchId: branch1Id, deviceLabel: "Kasir Depan" });
    expect(gen.status).toBe(201);
    const code = gen.body.data.code.code;

    const act1 = await request(app)
      .post("/api/v1/devices/activate")
      .send({ code });
    expect(act1.status).toBe(201);
    expect(act1.body.data.device.deviceType).toBe("branch_pos");
    posDeviceToken = act1.body.data.deviceToken;
    posDeviceId = act1.body.data.device.id;

    const actReuse = await request(app)
      .post("/api/v1/devices/activate")
      .send({ code });
    expect(actReuse.status).toBe(409);
  });

  it("activation code yang sudah expired ditolak 409", async () => {
    await db.insert(deviceActivationCodes).values({
      storeId,
      branchId: branch1Id,
      code: "EXP999",
      createdByUserId: (
        await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.storeId, storeId))
          .limit(1)
      )[0].id,
      expiresAt: new Date(Date.now() - 60_000),
    });

    const res = await request(app)
      .post("/api/v1/devices/activate")
      .send({ code: "EXP999" });
    expect(res.status).toBe(409);
  });

  it("POS lock conflict: kasir lock cabang -> owner ditolak 409 POS_BRANCH_LOCKED", async () => {
    const loginKasir = await request(app)
      .post("/api/v1/auth/account-login")
      .set("X-Device-Token", posDeviceToken)
      .send({ username: "kasir_test", pin: "222222" });
    expect(loginKasir.status).toBe(200);
    kasirAppToken = loginKasir.body.data.appToken;

    const lockKasir = await request(app)
      .post("/api/v1/pos/locks/acquire")
      .set("Authorization", `Bearer ${kasirAppToken}`)
      .send({ branchId: branch1Id });
    expect(lockKasir.status).toBe(200);

    const lockOwner = await request(app)
      .post("/api/v1/pos/locks/acquire")
      .set("Authorization", `Bearer ${ownerAppToken}`)
      .send({ branchId: branch1Id });
    expect(lockOwner.status).toBe(409);
    expect(lockOwner.body.error.code).toBe("POS_BRANCH_LOCKED");
  });

  it("Remote Revoke memutus akses kasir (401 DEVICE_REVOKED), melepas POS lock, & membebaskan kuota owner_personal", async () => {
    const revokePos = await request(app)
      .post(`/api/v1/devices/${posDeviceId}/revoke`)
      .set("Authorization", `Bearer ${ownerAppToken}`);
    expect(revokePos.status).toBe(200);

    const afterRevoke = await request(app)
      .get("/api/v1/pos/locks")
      .set("Authorization", `Bearer ${kasirAppToken}`);
    expect(afterRevoke.status).toBe(401);
    expect(afterRevoke.body.error.code).toBe("DEVICE_REVOKED");

    // Lock POS sudah terlepas -> Owner sekarang bisa acquire
    const lockOwner = await request(app)
      .post("/api/v1/pos/locks/acquire")
      .set("Authorization", `Bearer ${ownerAppToken}`)
      .send({ branchId: branch1Id });
    expect(lockOwner.status).toBe(200);

    // Revoke owner_personal #2 -> kuota kembali tersedia
    const revokeOwner2 = await request(app)
      .post(`/api/v1/devices/${ownerDevice2Id}/revoke`)
      .set("Authorization", `Bearer ${ownerAppToken}`);
    expect(revokeOwner2.status).toBe(200);
  });
});
