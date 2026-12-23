import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL empty"),
  DIRECT_DATABASE_URL: z.string().min(1).optional(),
  SUPABASE_URL: z.string().url("SUPABASE_URL not valid"),
  SUPABASE_ANON_KEY: z.string().min(1, "SUPABASE_ANON_KEY empty"),
  SUPABASE_SERVICE_ROLE_KEY: z
    .string()
    .min(1, "SUPABASE_SERVICE_ROLE_KEY empty"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET minimum 16 characters"),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  SUPABASE_STORAGE_BUCKET: z.string().min(1).default("purnakas-assets"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
  throw new Error(`Invalid variables configuration:\n${details}`);
}

export const env = parsed.data;

export const corsOrigins = env.CORS_ORIGIN.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
