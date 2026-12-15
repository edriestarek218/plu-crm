import type { Session } from "../access";
import { commitImport } from "../import-workbook";
import { recalculateAll } from "../invoices";
import { withTenant } from "../tenant";
import { rebuildReconciliation, syncFinanceExceptions } from "../finance/controls";
import { confirmExchangeImport } from "../exchange/service";
import { runCampaignSend } from "../marketing/outreach";
import { finishJob, guardFence, renewLease, updateJobProgress, type ClaimedJob } from "./queue";

export async function executeClaimedJob(job: ClaimedJob) {
  const fence = Number(job.fence_token);
  const session = {
    userId: job.actor_id,
    organizationId: job.organization_id,
    email: "",
    name: "",
    roles: [],
    organizationName: null,
    synthetic: false,
    grants: ["import:commit", "finance.invoices:import", "finance.reconciliation:write", "formula:publish", "finance.calculations:configure", "finance.invoices:read", "sales.orders:read", "sales.orders:write"],
  } as Session;
  await renewLease(job.organization_id, job.id, fence);
  const beat = setInterval(() => {
    void renewLease(job.organization_id, job.id, fence);
  }, 15_000);
  try {
    await updateJobProgress(job.organization_id, job.id, fence, 5);
    // Campaign sends commit per recipient (see runCampaignSend), so they cannot run inside one tenant transaction.
    if (job.job_type === "campaign.send") await runCampaignSend(job.organization_id, String(job.payload.sendId ?? ""));
    else await withTenant(session, async () => {
      if (job.job_type === "finance.recalculate") {
        await recalculateAll();
        await syncFinanceExceptions();
      } else if (job.job_type === "finance.import") {
        const exchangeJobId = String(job.payload.exchangeJobId ?? "");
        const batchId = String(job.payload.batchId ?? "");
        if (exchangeJobId) await confirmExchangeImport(session, exchangeJobId);
        else if (batchId) await commitImport(session, batchId, undefined, { synchronous: true });
      } else if (job.job_type === "finance.reconcile") {
        await rebuildReconciliation(session);
      }
      await guardFence(job.id, fence);
    });
    await finishJob(job.organization_id, job.id, "completed", "", fence);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The job failed.";
    if (message !== "The worker no longer owns this job.") await finishJob(job.organization_id, job.id, "failed", message, fence);
  } finally {
    clearInterval(beat);
  }
}
