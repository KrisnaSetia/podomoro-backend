import { supabaseRootCa } from "./supabaseRootCa";

export function parseOrigins(
  raw: string | undefined,
  production: boolean,
): string[] {
  const allow = new Set<string>();
  const entries = raw ?? (production ? "" : "http://localhost:3000");
  for (const entry of entries.split(/[,;]/)) {
    const value = entry.trim();
    if (!value) continue;
    const parsed = URL.parse(value);
    if (
      !parsed ||
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.hostname.includes("*") ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    ) {
      throw new Error("CORS_ORIGIN must contain exact HTTP(S) origins.");
    }
    if (
      production &&
      parsed.protocol !== "https:" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)
    ) {
      throw new Error("CORS_ORIGIN requires HTTPS outside localhost.");
    }
    allow.add(parsed.origin);
  }
  return [...allow];
}

export function databaseConfig(connectionString: string, serverless: boolean) {
  const url = URL.parse(connectionString);
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error("DATABASE_URL must be a PostgreSQL connection URL.");
  }
  const sharedPooler = url.hostname.endsWith(".pooler.supabase.com");
  const supabase =
    sharedPooler || /^db\.[a-z0-9-]+\.supabase\.co$/.test(url.hostname);
  if (supabase) {
    // Postgres.js reads sslrootcert synchronously, even with an explicit ssl option.
    // The app trusts the bundled public CA. Drizzle Kit keeps its own migration URL.
    url.searchParams.delete("sslrootcert");
    url.searchParams.delete("sslmode");
    url.searchParams.delete("ssl");
    if (!url.searchParams.has("search_path"))
      url.searchParams.set("search_path", "purnakas");
    if (serverless && sharedPooler) url.port = "6543";
  }
  return {
    url: url.href,
    options: {
      prepare: false,
      ...(supabase
        ? {
            ssl: {
              ca: supabaseRootCa,
              rejectUnauthorized: true,
              servername: url.hostname,
            },
          }
        : {}),
      ...(serverless
        ? {
            max: 6,
            max_pipeline: 1,
            idle_timeout: 5,
            connect_timeout: 8,
            query_timeout: 15,
            queue_timeout: 10,
            cancel_timeout: 3,
            max_lifetime: 300,
            fetch_types: false,
          }
        : {}),
    },
  };
}
