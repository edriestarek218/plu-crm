import { setTimeout as delay } from "node:timers/promises";

process.env.PLU_POOL_MAX = process.env.PLU_POOL_MAX ?? "2";
process.env.PLU_STATEMENT_TIMEOUT = "0";

async function main() {
  const { default: postgres } = await import("postgres");
  const { appDatabaseUrl } = await import("../server/db");
  const { processNextGrokIntake } = await import("../server/crm/grok-intake-worker");
  const { claimNextJob } = await import("../server/jobs/queue");
  const { executeClaimedJob } = await import("../server/jobs/run");
  const { runDueBackup } = await import("../server/admin/backups");
  const { deliverOutbox } = await import("../server/integration/outbox-delivery");

  const maintainerUrl = process.env.DATABASE_URL ?? "postgresql://plu:plu-dev-password@localhost:5433/plu";
  const admin = postgres(maintainerUrl, { max: 1, connect_timeout: 5 });
  const watch = process.argv.includes("--watch");
  const whatsappOnly = process.argv.includes("--whatsapp-only");
  let stopping = false;
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => { stopping = true; });
  }
  try {
    if (watch) console.log(whatsappOnly ? "WhatsApp extraction worker ready." : "Background worker ready.");
    do {
      try {
        const organizations = await admin<{ id: string }[]>`select id from organizations`;
        let ran = 0;
        // Platform maintenance runs in every mode, so the Compose WhatsApp worker also takes the daily backup.
        if (await runDueBackup()) ran += 1;
        for (const organization of organizations) {
          if (stopping) break;
          if (await processNextGrokIntake(organization.id)) ran += 1;
          ran += await deliverOutbox(organization.id);
          if (whatsappOnly) continue;
          const job = await claimNextJob(organization.id);
          if (!job) continue;
          ran += 1;
          await executeClaimedJob(job);
        }
        if (ran || !watch) console.log(JSON.stringify({ processed: ran, pool: "worker", max: Number(process.env.PLU_POOL_MAX), listener: appDatabaseUrl().includes("plu_app") }));
        if (watch && !ran && !stopping) await delay(2500);
      } catch (error) {
        if (!watch) throw error;
        console.error("Background worker cycle failed; retrying.");
        if (!stopping) await delay(5000);
      }
    } while (watch && !stopping);
  } finally {
    await admin.end({ timeout: 5 });
    const { sql } = await import("../server/db");
    await sql.end({ timeout: 5 });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
