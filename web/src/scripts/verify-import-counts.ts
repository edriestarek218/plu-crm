import postgres from "postgres";

async function main() {
  const admin = postgres(process.env.DATABASE_URL ?? "postgresql://plu:plu-dev-password@localhost:5433/plu", { max: 1 });
  const org = (await admin<{ id: string }[]>`select id from organizations where key = 'plu-dev'`)[0]?.id;
  if (!org) throw new Error("missing org");
  await admin`select set_config('app.current_org', ${org}, false)`;
  const counts = {
    invoices: (await admin`select count(*)::int as n from sales_invoices`)[0].n,
    flowers: (await admin`select count(*)::int as n from sales_invoices where department = 'Flowers'`)[0].n,
    events: (await admin`select count(*)::int as n from sales_invoices where department = 'Events'`)[0].n,
    amountSum: (await admin`select coalesce(sum(amount),0)::text as n from sales_invoices`)[0].n,
    payroll: (await admin`select count(*)::int as n from owner_payroll_rows`)[0].n,
    monthEnd: (await admin`select count(*)::int as n from owner_month_end_rows`)[0].n,
    chocolate: (await admin`select count(*)::int as n from chocolate_sales_lines`)[0].n,
    openExceptions: (await admin`select count(*)::int as n from finance_exceptions where status = 'open'`)[0].n,
    calculations: (await admin`select count(*)::int as n from current_calculations`)[0].n,
    expected: (await admin`select count(*)::int as n from expected_invoices`)[0].n,
  };
  console.log(JSON.stringify(counts, null, 2));
  await admin.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
