import postgres from "postgres";
import { appDatabaseUrl } from "../server/db";
import { claimNextJob, finishJob } from "../server/jobs/queue";
import { recalculateAll } from "../server/invoices";
import { withTenant } from "../server/tenant";
import type { Session } from "../server/access";

const maintainerUrl = process.env.DATABASE_URL ?? "postgresql://plu:plu-dev-password@localhost:5433/plu";
const admin = postgres(maintainerUrl, { max: 1 });
const organizations = await admin<{ id: string }[]>`select id from organizations`;
await admin.end({ timeout: 5 });

let ran = 0;
for (const organization of organizations) {
  const job = await claimNextJob(organization.id);
  if (!job) continue;
  ran += 1;
  try {
    if (job.job_type === "finance.recalculate") {
      const session = { userId: job.actor_id, organizationId: job.organization_id } as Session;
      await withTenant(session, async () => {
        await recalculateAll();
      });
    }
    await finishJob(job.organization_id, job.id, "completed");
  } catch (error) {
    await finishJob(job.organization_id, job.id, "failed", error instanceof Error ? error.message : "The job failed.");
  }
}
console.log(JSON.stringify({ processed: ran, pool: "app", listener: appDatabaseUrl().includes("plu_app") }));
process.exit(0);
