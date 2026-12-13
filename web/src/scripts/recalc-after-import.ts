import postgres from "postgres";
import { syncFinanceExceptions } from "../server/finance/controls";
import { recalculateAll } from "../server/invoices";
import { currentDb, withOrganization } from "../server/tenant";

async function main() {
  const adminUrl = process.env.DATABASE_URL ?? "postgresql://plu:plu-dev-password@localhost:5433/plu";
  const admin = postgres(adminUrl, { max: 1 });
  const rows = await admin<{ id: string }[]>`select id from organizations where key = 'plu-dev' limit 1`;
  await admin.end();
  const orgId = rows[0]?.id;
  if (!orgId) throw new Error("plu-dev missing");

  await withOrganization(orgId, async () => {
    const stats = await recalculateAll(currentDb());
    console.log("recalculate", stats);
    await syncFinanceExceptions();
    console.log("exceptions synced");
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
