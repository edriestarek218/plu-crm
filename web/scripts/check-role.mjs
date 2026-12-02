import postgres from "postgres";

const sql = postgres("postgresql://plu:plu-dev-password@localhost:5433/plu", { max: 1 });
const rows = await sql`
  SELECT current_user AS u, r.rolsuper, r.rolbypassrls, r.rolcreatedb
  FROM pg_roles r
  WHERE r.rolname = current_user
`;
console.log(JSON.stringify(rows));
await sql.end();
