import "dotenv/config";
import { defineConfig } from "drizzle-kit";

function resolveMigrationUrl(rawUrl: string | undefined): string {
  if (!rawUrl) return "";
  try {
    const url = new URL(rawUrl);
    const isSupabase =
      url.hostname.endsWith(".pooler.supabase.com") ||
      /^db\.[a-z0-9-]+\.supabase\.co$/.test(url.hostname);
    if (
      isSupabase &&
      !url.searchParams.has("search_path") &&
      !url.searchParams.has("options")
    ) {
      url.searchParams.set("search_path", "purnakas");
    }
    return url.href;
  } catch {
    return rawUrl;
  }
}

export default defineConfig({
  out: "./src/db/migrations",
  schema: "./src/db/schema/index.ts",
  dialect: "postgresql",
  dbCredentials: {
    url: resolveMigrationUrl(
      process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL,
    ),
  },
});
