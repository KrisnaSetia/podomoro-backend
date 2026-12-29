import "dotenv/config";
import { z } from "zod";
import { parseOrigins } from "./runtime";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).optional(),
  VERCEL: z.enum(["0", "1"]).optional(),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().trim().min(1),
  DIRECT_DATABASE_URL: z.string().trim().min(1).optional(),
  SUPABASE_URL: z.string().trim().url(),
  SUPABASE_ANON_KEY: z.string().trim().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().trim().min(1),
  JWT_SECRET: z.string().trim().min(16),
  CORS_ORIGIN: z.string().optional(),
  SUPABASE_STORAGE_BUCKET: z.string().trim().min(1).default("purnakas-assets"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const invalid = parsed.error.issues.map((issue) => issue.path.join("."));
  throw new Error(
    "Missing or invalid environment variables: " + invalid.join(", "),
  );
}
const isVercel = parsed.data.VERCEL === "1";
const nodeEnv = isVercel
  ? "production"
  : (parsed.data.NODE_ENV ?? "development");
if (nodeEnv === "production" && parsed.data.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters in production.");
}
export const env = { ...parsed.data, NODE_ENV: nodeEnv };
export const corsOrigins = parseOrigins(
  env.CORS_ORIGIN,
  nodeEnv === "production",
);
