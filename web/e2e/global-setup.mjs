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

  execSync("npx tsx src/server/db/seed.ts", {
    stdio: "inherit",
    env: { ...process.env, APP_DATABASE_URL: databaseUrl.replace("plu:plu-dev-password","plu_app:plu-app-dev-password"), DATABASE_URL: databaseUrl, PLU_SEED_FIXTURES: "1" },
  });
  try {
    await admin.begin(async tx => {
      const [user] = await tx`insert into users (email,name,password_hash) select 'studio@plu.local','Studio',password_hash from users where email='owner@plu.local'
        on conflict(email) do update set password_hash=excluded.password_hash returning id`;
      await tx`insert into user_roles (user_id,role_id) select ${user.id},id from roles where code='scortech_technical' on conflict do nothing`;
      await tx`insert into organization_memberships (user_id,organization_id) select ${user.id},app_organization_id('plu-dev') on conflict do nothing`;
    });
  } finally {await admin.end({timeout:5});}
}
