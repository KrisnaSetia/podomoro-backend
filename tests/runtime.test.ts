import { X509Certificate } from "node:crypto";
import { describe, expect, it } from "vitest";
import { databaseConfig, parseOrigins } from "../src/config/runtime";

describe("Vercel database configuration", () => {
  const pooler =
    "postgresql://postgres.demo@aws-1-eu-west-1.pooler.supabase.com:5432/postgres";
  it("uses the transaction pool, small per-instance limits, and the application schema", () => {
    const config = databaseConfig(pooler, true);
    const url = new URL(config.url);
    expect(url.port).toBe("6543");
    expect(url.searchParams.get("search_path")).toBe("purnakas");
    expect(config.options).toMatchObject({
      max: 6,
      max_pipeline: 1,
      prepare: false,
      idle_timeout: 5,
      connect_timeout: 8,
      query_timeout: 15,
      queue_timeout: 10,
      cancel_timeout: 3,
      max_lifetime: 300,
      fetch_types: false,
      ssl: { rejectUnauthorized: true, servername: url.hostname },
    });
    const ca = new X509Certificate(config.options.ssl!.ca);
    expect(ca.ca).toBe(true);
    expect(ca.subject).toContain("Supabase Root 2021 CA");
    expect(Date.parse(ca.validTo)).toBeGreaterThan(Date.now());
  });
  it("does not read the local sslrootcert or accept an insecure TLS override for Supabase", () => {
    const config = databaseConfig(
      pooler +
        "?sslrootcert=not-present.crt&sslmode=disable&ssl=false&search_path=custom",
      true,
    );
    expect(config.options.ssl?.rejectUnauthorized).toBe(true);
    expect(config.url).not.toContain("ssl");
    expect(new URL(config.url).searchParams.get("search_path")).toBe("custom");
  });
  it("does not rewrite the session pooler on a local server or the direct host on Vercel", () => {
    expect(new URL(databaseConfig(pooler, false).url).port).toBe("5432");
    expect(
      new URL(
        databaseConfig(
          "postgres://db.example.supabase.co:5432/postgres",
          true,
        ).url,
      ).port,
    ).toBe("5432");
  });
  it("preserves local PostgreSQL settings", () => {
    const url = "postgres://127.0.0.1:55481/postgres";
    expect(databaseConfig(url, false)).toEqual({
      url,
      options: { prepare: false },
    });
  });
});
describe("CORS allowlist", () => {
  it("defaults to local dev only and no production origins", () => {
    expect(parseOrigins(undefined, false)).toEqual(["http://localhost:3000"]);
    expect(parseOrigins(undefined, true)).toEqual([]);
  });
  it("normalizes exact origins and supports old semicolon-separated settings", () => {
    expect(
      parseOrigins(
        " https://POS.example.test/;http://localhost:5173,https://pos.example.test ",
        true,
      ),
    ).toEqual(["https://pos.example.test", "http://localhost:5173"]);
  });
  it.each([
    "*",
    "https://*.vercel.app",
    "https://pos.example.test/logout",
    "https://pos.example.test?q=1",
    "http://pos.example.test",
    "null",
  ])("rejects invalid production origin %s", (origin) => {
    expect(() => parseOrigins(origin, true)).toThrow(/CORS_ORIGIN/);
  });
});
