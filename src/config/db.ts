import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "./env";
import { databaseConfig } from "./runtime";

const connection = databaseConfig(env.DATABASE_URL, env.VERCEL === "1");
export const pgClient = postgres(connection.url, connection.options);
export const db = drizzle({ client: pgClient });
