import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

describe("Vercel Express entry point", () => {
  let app: typeof import("../src/app").default;
  const origin = "https://pos.example.test";
  beforeAll(async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("JWT_SECRET", randomUUID());
    vi.stubEnv("CORS_ORIGIN", origin + "/");
    vi.stubEnv("DATABASE_URL", "postgres://127.0.0.1:1/postgres");
    vi.stubEnv("SUPABASE_URL", "https://example.test");
    vi.stubEnv("SUPABASE_ANON_KEY", randomUUID());
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", randomUUID());
    app = (await import("../src/app")).default;
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await (await import("../src/config/db")).pgClient.end({ timeout: 1 });
  });

  it("enables production checks even with a development NODE_ENV", async () => {
    expect((await import("../src/config/env")).env.NODE_ENV).toBe("production");
  });

  it("accepts the POS preflight with device and app tokens", async () => {
    await request(app)
      .options("/api/v1/branches")
      .set("Origin", origin)
      .set("Access-Control-Request-Method", "PATCH")
      .set("Access-Control-Request-Headers", "Authorization,X-Device-Token")
      .expect("Access-Control-Allow-Origin", origin)
      .expect("Access-Control-Allow-Headers", /X-Device-Token/)
      .expect(204);
  });

  it("denies a different origin without reflecting it", async () => {
    const res = await request(app)
      .options("/api/v1/branches")
      .set("Origin", "https://other.example.test")
      .expect(403);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("requires authentication and keeps private responses and request parameters out of caches and logs", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const marker = randomUUID();
    await request(app)
      .get("/api/v1/branches?search=" + marker)
      .set("Origin", origin)
      .expect("Cache-Control", "private, no-store")
      .expect(401);
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain(marker);
  });
});
