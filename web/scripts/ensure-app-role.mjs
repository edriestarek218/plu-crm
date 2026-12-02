import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL ?? "postgresql://plu:plu-dev-password@localhost:5433/plu";
const sql = postgres(databaseUrl, { max: 1 });

try {
  await sql.unsafe("CREATE ROLE plu_app LOGIN PASSWORD 'plu-app-dev-password' NOSUPERUSER NOBYPASSRLS NOCREATEDB");
  console.log("Created plu_app.");
} catch (error) {
  if (!String(error).includes("already exists")) throw error;
  console.log("plu_app already exists.");
} finally {
  await sql.end({ timeout: 5 });
}
