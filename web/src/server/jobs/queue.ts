import { and, eq, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { db } from "../db";
import { jobs } from "../db/schema";
import { currentDb, withTenant } from "../tenant";

const LEASE = "60 seconds";

export type ClaimedJob = {
  id: string;
  job_type: string;
  actor_id: string;
  organization_id: string;
  attempts: number;
  fence_token: number;
  payload: Record<string, unknown>;
};

function canQueue(session: Session, jobType: string) {
  if (jobType === "finance.recalculate") return hasGrant(session, "formula", "publish") || hasGrant(session, "finance.calculations", "configure");
  if (jobType === "finance.import") return hasGrant(session, "import", "commit") || hasGrant(session, "finance.invoices", "import");
  if (jobType === "finance.reconcile") return hasGrant(session, "finance.reconciliation", "write");
  if (jobType === "campaign.send") return hasGrant(session, "marketing.sends", "write");
  return hasGrant(session, "organization.users", "read");
}

export function canReadJobs(session: Session) {
  return canQueue(session, "finance.recalculate") || canQueue(session, "finance.import") || canQueue(session, "finance.reconcile") || hasGrant(session, "organization.users", "read");
}

export async function enqueueJob(session: Session, jobType: string, idempotencyKey: string, payload: Record<string, unknown> = {}) {
  if (!session.organizationId || !canQueue(session, jobType)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [created] = await currentDb().insert(jobs).values({
      actorId: session.userId,
      jobType,
      idempotencyKey,
      payload,
      status: "queued",
    }).onConflictDoNothing().returning();
    if (created) return { ok: true as const, id: created.id, status: created.status };
    const [existing] = await currentDb().select().from(jobs).where(and(eq(jobs.jobType, jobType), eq(jobs.idempotencyKey, idempotencyKey))).limit(1);
    if (!existing) return { ok: false as const, error: "This job could not be queued." };
    return { ok: true as const, id: existing.id, status: existing.status };
  });
}

export async function listJobs(session: Session) {
  if (!session.organizationId || !canReadJobs(session)) return null;
  return withTenant(session, async () => currentDb().select().from(jobs).orderBy(sql`${jobs.createdAt} desc`).limit(50));
}

function asRows(result: unknown): ClaimedJob[] {
  if (Array.isArray(result)) return result as ClaimedJob[];
  if (result && typeof result === "object" && Array.isArray((result as { rows?: ClaimedJob[] }).rows)) return (result as { rows: ClaimedJob[] }).rows;
  return [];
}

export async function claimNextJob(organizationId: string) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.current_org', ${organizationId}::text, true)`);
    await tx.execute(sql`
      update jobs set
        status = 'failed',
        error = 'Retry limit reached before the job could be recovered.',
        lease_until = null,
        finished_at = now()
      where organization_id = app_current_org()
        and status = 'processing'
        and lease_until < now()
        and attempts >= max_attempts
    `);
    const claimed = await tx.execute(sql`
      update jobs set
        status = 'processing',
        attempts = attempts + 1,
        fence_token = fence_token + 1,
        started_at = coalesce(started_at, now()),
        lease_until = now() + interval '${sql.raw(LEASE)}'
      where id = (
        select id from jobs
        where organization_id = app_current_org()
          and attempts < max_attempts
          and (
            status = 'queued'
            or (status = 'processing' and lease_until < now())
          )
        order by created_at
        for update skip locked
        limit 1
      )
      returning id, job_type, actor_id, organization_id, attempts, fence_token, payload
    `);
    return asRows(claimed)[0] ?? null;
  });
}

export async function renewLease(organizationId: string, id: string, fence: number) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.current_org', ${organizationId}::text, true)`);
    const renewed = await tx.execute(sql`
      update jobs set lease_until = now() + interval '${sql.raw(LEASE)}'
      where id = ${id}::uuid
        and fence_token = ${fence}
        and status = 'processing'
      returning id
    `);
    return asRows(renewed).length > 0;
  });
}

export async function guardFence(id: string, fence: number) {
  const locked = await currentDb().execute(sql`
    select id from jobs
    where id = ${id}::uuid and fence_token = ${fence} and status = 'processing'
    for update
  `);
  if (asRows(locked).length === 0) throw new Error("The worker no longer owns this job.");
}

export async function updateJobProgress(organizationId: string, id: string, fence: number, progress: number) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.current_org', ${organizationId}::text, true)`);
    await tx.execute(sql`
      update jobs set progress = ${Math.max(0, Math.min(99, progress))}
      where id = ${id}::uuid and fence_token = ${fence} and status = 'processing'
    `);
  });
}

export async function finishJob(
  organizationId: string,
  id: string,
  status: "completed" | "failed" | "cancelled",
  error = "",
  fence = 0,
) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.current_org', ${organizationId}::text, true)`);
    const finished = await tx.execute(sql`
      update jobs set
        status = ${status},
        error = ${error},
        progress = ${status === "completed" ? 100 : sql`progress`},
        finished_at = now(),
        lease_until = null
      where id = ${id}::uuid
        and fence_token = ${fence}
        and status = 'processing'
      returning id
    `);
    return { ok: asRows(finished).length > 0 };
  });
}

export async function cancelJob(session: Session, id: string) {
  if (!session.organizationId || !canReadJobs(session)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [job] = await currentDb().select().from(jobs).where(eq(jobs.id, id)).limit(1);
    if (!job) return { ok: false as const, error: "The job was not found." };
    if (job.actorId !== session.userId && !hasGrant(session, "organization.users", "write") && !hasGrant(session, "formula", "publish")) {
      return { ok: false as const, error: "Forbidden" };
    }
    if (job.status === "queued") {
      const [cancelled] = await currentDb().update(jobs).set({ status: "cancelled", finishedAt: new Date(), leaseUntil: null }).where(and(eq(jobs.id, id), eq(jobs.status, "queued"))).returning();
      return cancelled ? { ok: true as const } : { ok: false as const, error: "The job is no longer queued." };
    }
    if (job.status !== "processing") return { ok: false as const, error: "This job can no longer be cancelled." };
    const [cancelled] = await currentDb().update(jobs).set({
      status: "cancelled",
      finishedAt: new Date(),
      leaseUntil: null,
      fenceToken: sql`${jobs.fenceToken} + 1`,
    }).where(and(eq(jobs.id, id), eq(jobs.status, "processing"), eq(jobs.fenceToken, job.fenceToken))).returning();
    if (!cancelled) return { ok: false as const, error: "The job changed before it could be cancelled." };
    return { ok: true as const };
  });
}
