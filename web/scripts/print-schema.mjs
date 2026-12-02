import postgres from "postgres";

const sql = postgres("postgresql://plu:plu-dev-password@localhost:5433/plu", { max: 1 });
const tables = await sql`
  select c.table_name, c.column_name, c.data_type, c.is_nullable, c.column_default
  from information_schema.columns c
  where c.table_schema = 'public'
  order by c.table_name, c.ordinal_position
`;
const policies = await sql`
  select tablename, policyname, cmd, qual, with_check
  from pg_policies
  where schemaname = 'public'
  order by tablename, policyname
`;
const roles = await sql`
  select rolname, rolsuper, rolbypassrls from pg_roles where rolname in ('plu', 'plu_app')
`;
console.log(JSON.stringify({ roles, tableCount: new Set(tables.map((row) => row.table_name)).size, tables, policies }, null, 2));
await sql.end({ timeout: 5 });
