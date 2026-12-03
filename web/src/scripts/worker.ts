process.env.PLU_POOL_MAX = process.env.PLU_POOL_MAX ?? "2";
process.env.PLU_STATEMENT_TIMEOUT = "0";

async function main() {
  const { default: postgres } = await import("postgres");
  const { appDatabaseUrl } = await import("../server/db");
  const { claimNextJob } = await import("../server/jobs/queue");
  const { executeClaimedJob } = await import("../server/jobs/run");

  const maintainerUrl = process.env.DATABASE_URL ?? "postgresql://plu:plu-dev-password@localhost:5433/plu";
  const admin = postgres(maintainerUrl, { max: 1 });
  const organizations = await admin<{ id: string }[]>`select id from organizations`;
  await admin.end({ timeout: 5 });

  let ran = 0;
  for (const organization of organizations) {
    const job = await claimNextJob(organization.id);
    if (!job) continue;
    ran += 1;
    await executeClaimedJob(job);
  }
  console.log(JSON.stringify({ processed: ran, pool: "worker", max: Number(process.env.PLU_POOL_MAX), listener: appDatabaseUrl().includes("plu_app") }));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
