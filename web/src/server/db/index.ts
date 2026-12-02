import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const superuserUrl = process.env.DATABASE_URL ?? "postgresql://plu:plu-dev-password@localhost:5433/plu";

export function appDatabaseUrl() {
  if (process.env.APP_DATABASE_URL) return process.env.APP_DATABASE_URL;
  const url = new URL(superuserUrl);
  url.username = "plu_app";
  url.password = "plu-app-dev-password";
  return url.toString();
}

const globalForDb = globalThis as unknown as { pluSql?: ReturnType<typeof postgres> };

const max = superuserUrl.endsWith("/plu_test") ? 1 : 10;
export const sql = globalForDb.pluSql ?? postgres(appDatabaseUrl(), { max });
if (process.env.NODE_ENV !== "production") globalForDb.pluSql = sql;

export const db = drizzle(sql, { schema });
