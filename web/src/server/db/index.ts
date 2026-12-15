import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { appPasswordFallbackAllowed } from "../dev-defaults";

const superuserUrl = process.env.DATABASE_URL ?? "postgresql://plu:plu-dev-password@localhost:5433/plu";

export function appDatabaseUrl() {
  if (process.env.APP_DATABASE_URL) return process.env.APP_DATABASE_URL;
  if (!appPasswordFallbackAllowed()) throw new Error("APP_DATABASE_URL must be set in production; the plu_app development password is not used there.");
  const url = new URL(superuserUrl);
  url.username = "plu_app";
  url.password = "plu-app-dev-password";
  return url.toString();
}

const globalForDb = globalThis as unknown as { pluSql?: ReturnType<typeof postgres> };

const configured = Number(process.env.PLU_POOL_MAX ?? "");
const max = Number.isFinite(configured) && configured > 0 ? configured : /\/plu_test(_[a-z0-9]+)?$/.test(superuserUrl) ? 1 : 10;
export const sql = globalForDb.pluSql ?? postgres(appDatabaseUrl(), {
  max,
  idle_timeout: 20,
  connect_timeout: 10,
  max_lifetime: 60 * 30,
});
if (process.env.NODE_ENV !== "production") globalForDb.pluSql = sql;

export const db = drizzle(sql, { schema });
