import postgres from "postgres";

const url = process.env.DATABASE_URL ?? "postgresql://plu:plu-dev-password@localhost:5433/plu";
const database = new URL(url).pathname.replace(/^\//, "");
if (database !== "plu") {
  throw new Error(`Refusing to clear samples in ${database}`);
}
const sql = postgres(url, { max: 1 });
const removed = await sql`
  with doomed as (
    select id from sales_invoices where invoice_number like '#INV-SAMPLE-%'
  ),
  snapshots as (
    delete from calculation_snapshots where invoice_id in (select id from doomed)
  ),
  calculations as (
    delete from current_calculations where invoice_id in (select id from doomed)
  )
  delete from sales_invoices where id in (select id from doomed)
  returning invoice_number
`;
const remaining = await sql`select count(*)::int as count from sales_invoices`;
const labels = await sql`select key, label from fields where key in ('ososs_customer_id', 'ososs_provisional_net_profit') order by key`;
console.log(JSON.stringify({ removed: removed.length, remaining: remaining[0].count, labels }, null, 2));
await sql.end({ timeout: 5 });
