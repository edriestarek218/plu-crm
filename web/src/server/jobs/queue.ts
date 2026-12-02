import { and, eq, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { db } from "../db";
import { jobs } from "../db/schema";
import { currentDb, withTenant } from "../tenant";

export async function enqueueJob(session: Session, jobType: string, idempotencyKey: string) {
  if (!session.organizationId) return { ok: false as const, error: "Forbidden" };
  const allowed = jobType === "finance.recalculate" ? hasGrant(session, "formula", "publish") : hasGrant(session, "organization.users", "read");
  if (!allowed) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [created] = await currentDb().insert(jobs).values({
      actorId: session.userId,
      jobType,
      idempotencyKey,
      status: "queued",
    }).onConflictDoNothing().returning();
    if (created) return { ok: true as const, id: created.id, status: created.status };
    const [existing] = await currentDb().select().from(jobs).where(and(eq(jobs.jobType, jobType), eq(jobs.idempotencyKey, idempotencyKey))).limit(1);
    if (!existing) return { ok: false as const, error: "This job could not be queued." };
    return { ok: true as const, id: existing.id, status: existing.status };
  });
}

export async function listJobs(session: Session) {
  if (!session.organizationId || (!hasGrant(session, "organization.users", "read") && !hasGrant(session, "formula", "publish"))) return null;
  return withTenant(session, async () => currentDb().select().from(jobs).orderBy(sql`${jobs.createdAt} desc`).limit(50));
}

export async function claimNextJob(organizationId: string) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.current_org', ${organizationId}::text, true)`);
    const claimed = await tx.execute(sql`
      update jobs set
        status = 'processing',
        attempts = attempts + 1,
        started_at = coalesce(started_at, now()),
        lease_until = now() + interval '60 seconds'
      where id = (
        select id from jobs
        where organization_id = app_current_org()
          and (status = 'queued' or (status = 'processing' and lease_until < now()))
        order by created_at
        for update skip locked
        limit 1
      )
      returning id, job_type, actor_id, organization_id, attempts
    `);
    const rows = (Array.isArray(claimed) ? claimed : []) as { id: string; job_type: string; actor_id: string; organization_id: string; attempts: number }[];
    return rows[0] ?? null;
  });
}

export async function finishJob(organizationId: string, id: string, status: "completed" | "failed" | "cancelled", error = "") {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.current_org', ${organizationId}, true)`);
    await tx.update(jobs).set({
      status,
      error,
      progress: status === "completed" ? 100 : null,
      finishedAt: new Date(),
      leaseUntil: null,
    }).where(eq(jobs.id, id));
  });
}
