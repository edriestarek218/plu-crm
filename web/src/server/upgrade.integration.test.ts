import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, expect, it } from "vitest";

const databaseUrl = process.env.DATABASE_URL ?? "";
const upgradeUrl = databaseUrl.replace(/\/plu_test$/, "/plu_upgrade");
let admin: ReturnType<typeof postgres> | undefined;

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to upgrade-test ${databaseUrl}`);
  const maintainer = postgres(databaseUrl.replace(/\/plu_test$/, "/postgres"), { max: 1 });
  await maintainer`select pg_terminate_backend(pid) from pg_stat_activity where datname = 'plu_upgrade' and pid <> pg_backend_pid()`;
  await maintainer.unsafe("DROP DATABASE IF EXISTS plu_upgrade");
  await maintainer.unsafe("CREATE DATABASE plu_upgrade");
  await maintainer.end({ timeout: 5 });
  admin = postgres(upgradeUrl, { max: 1 });
  try {
    await admin.unsafe("CREATE ROLE plu_app LOGIN PASSWORD 'plu-app-dev-password' NOSUPERUSER NOBYPASSRLS NOCREATEDB");
  } catch (error) {
    if (!String(error).includes("already exists")) throw error;
  }
  const init = readFileSync(new URL("../../drizzle/0000_init.sql", import.meta.url), "utf8");
  const provenance = readFileSync(new URL("../../drizzle/0001_foundation_provenance.sql", import.meta.url), "utf8");
  await admin.unsafe(init);
  await admin.unsafe(provenance);
  await admin.unsafe(`
    CREATE SCHEMA IF NOT EXISTS drizzle;
    CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    );
    INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('0000', 1796217235892), ('0001', 1796219257852);
  `);
  await admin`
    insert into users (email, name, password_hash) values ('preserved@plu.local', 'Preserved', 'x')
  `;
  await admin`
    insert into sales_invoices (department, invoice_number, amount, source_sheet, source_row)
    values ('Flowers', '#INV-PRESERVED', 12.5000, 'Ossos Flowers Import — LIVE', 2)
  `;
  await admin`
    insert into datasets (key, name) values ('sales_invoice', 'Ossos sales invoices')
  `;
  await admin`
    insert into fields (dataset_id, key, data_type, source_kind, label, description, sort_order)
    select id, 'ososs_customer_id', 'text', 'imported', 'Ossos Customer ID', '', 10 from datasets where key = 'sales_invoice'
  `;
  await admin`
    insert into page_configs (page_key, dataset_id, title)
    select 'finance.sales-invoices', id, 'Ossos sales invoice import' from datasets where key = 'sales_invoice'
  `;
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
}, 60_000);

afterAll(async () => {
  await admin?.end({ timeout: 5 });
});

it("keeps existing invoice rows and assigns them to the first tenant", async () => {
  const rows = await admin!<{ invoice_number: string; amount: string; organization_id: string }[]>`
    select invoice_number, amount::text, organization_id
    from sales_invoices
    where invoice_number = '#INV-PRESERVED'
  `;
  expect(rows).toHaveLength(1);
  expect(rows[0].amount).toBe("12.5000");
  const orgs = await admin!<{ id: string }[]>`select id from organizations where key = 'plu-dev'`;
  expect(rows[0].organization_id).toBe(orgs[0].id);
  const users = await admin!<{ email: string }[]>`select email from users where email = 'preserved@plu.local'`;
  expect(users).toHaveLength(1);
  const isolation = await admin!<{ key: string }[]>`select key from organizations where key = 'isolation-lab'`;
  expect(isolation).toHaveLength(1);
  const named = await admin!<{ label: string; title: string; dataset_name: string }[]>`
    select fields.label, page_configs.title, datasets.name as dataset_name
    from fields
    join datasets on datasets.id = fields.dataset_id
    join page_configs on page_configs.dataset_id = datasets.id
    where fields.key = 'ososs_customer_id'
  `;
  expect(named[0].label).toBe("External customer ID");
  expect(named[0].title).toBe("Sales invoices");
  expect(named[0].dataset_name).toBe("Sales invoices");
  await admin!`
    update sales_invoices
    set ososs_customer_id = 'CUST-1', ososs_provisional_net_profit = 3.5
    where invoice_number = '#INV-PRESERVED'
  `;
  const synced = await admin!<{ external_customer_id: string; imported_provisional_net: string; amount: string; ososs_customer_id: string }[]>`
    select external_customer_id, imported_provisional_net::text, amount::text, ososs_customer_id
    from sales_invoices where invoice_number = '#INV-PRESERVED'
  `;
  expect(synced[0].ososs_customer_id).toBe("CUST-1");
  expect(synced[0].external_customer_id).toBe("CUST-1");
  expect(synced[0].imported_provisional_net).toBe("3.5000");
  expect(synced[0].amount).toBe("12.5000");
});
