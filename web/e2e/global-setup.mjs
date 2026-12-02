import { execSync } from "node:child_process";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const databaseUrl = "postgresql://plu:plu-dev-password@localhost:5433/plu_e2e";

export default async function globalSetup() {
  const maintainer = postgres("postgresql://plu:plu-dev-password@localhost:5433/postgres", { max: 1 });
  const found = await maintainer`select 1 from pg_database where datname = 'plu_e2e'`;
  if (found.length === 0) await maintainer.unsafe("CREATE DATABASE plu_e2e");
  await maintainer.end({ timeout: 5 });
  const admin = postgres(databaseUrl, { max: 1 });
  try {
    await admin.unsafe("CREATE ROLE plu_app LOGIN PASSWORD 'plu-app-dev-password' NOSUPERUSER NOBYPASSRLS NOCREATEDB");
  } catch (error) {
    if (!String(error).includes("already exists")) throw error;
  }
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  await admin.end({ timeout: 5 });
  execSync("npx tsx src/server/db/seed.ts", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: databaseUrl, PLU_SEED_FIXTURES: "1" },
  });
}
