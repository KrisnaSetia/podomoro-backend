import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "./env";
import { databaseConfig } from "./runtime";

const isVercel = env.VERCEL === "1";
const connection = databaseConfig(env.DATABASE_URL, isVercel);
export const pgClient = postgres(connection.url, connection.options);
if (isVercel) {
  attachDatabasePool(pgClient);
}
export const db = drizzle({ client: pgClient });
