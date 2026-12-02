import { sql } from "../server/db";
import { recalculateAll } from "../server/invoices";

async function main() {
  await recalculateAll();
  await sql.end();
  console.log("Recalculated published invoice formulas.");
}

main();
