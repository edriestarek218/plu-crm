import { createHmac } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { integrationOutbox } from "../db/schema";
import { currentDb, withOrganization, withTenant } from "../tenant";

const MAX_ATTEMPTS = 8;

/** 30 s × 2^attempts, capped at 6 h. */
export function backoffMs(attempts: number) {
  return Math.min(30_000 * 2 ** attempts, 6 * 3_600_000);
}

// shortcut: one webhook endpoint per deployment (PLU_OUTBOX_WEBHOOK_URL); move to a per-organization endpoint table when a second tenant integrates.
/** Worker tick for one organization: posts due outbox rows to the webhook. Returns how many were attempted. */
export async function deliverOutbox(organizationId: string, fetchImpl: typeof fetch = fetch) {
  const url = process.env.PLU_OUTBOX_WEBHOOK_URL;
  if (!url) return 0;
  // Claim with a 5-minute lease so the HTTP calls happen outside the transaction.
  const rows = await withOrganization(organizationId, async () => {
    const result = await currentDb().execute<{ id: string }>(sql`
      update integration_outbox set next_attempt_at = now() + interval '5 minutes'
      where id in (select id from integration_outbox where delivery_status = 'pending' and next_attempt_at <= now() order by created_at limit 20 for update skip locked)
      returning id`);
    const ids = [...result].map((row) => row.id);
    return ids.length ? currentDb().select().from(integrationOutbox).where(inArray(integrationOutbox.id, ids)) : [];
  });
  for (const row of rows) {
    const body = JSON.stringify({
      id: row.id, organizationId: row.organizationId, eventType: row.eventType, entityType: row.entityType, entityId: row.entityId,
      entityVersion: row.entityVersion, correlationId: row.correlationId, payload: row.payload, createdAt: row.createdAt,
    });
    const headers: Record<string, string> = { "content-type": "application/json", "x-plu-event": row.eventType, "x-plu-delivery": row.id };
    if (process.env.PLU_OUTBOX_WEBHOOK_SECRET) headers["x-plu-signature"] = `sha256=${createHmac("sha256", process.env.PLU_OUTBOX_WEBHOOK_SECRET).update(body).digest("hex")}`;
    let error = "";
    try {
      const response = await fetchImpl(url, { method: "POST", headers, body, signal: AbortSignal.timeout(10_000) });
      if (!response.ok) error = `HTTP ${response.status}`;
    } catch (caught) {
      error = caught instanceof Error ? caught.message : "Delivery failed.";
    }
    const attempts = row.attempts + 1;
    await withOrganization(organizationId, async () => {
      await currentDb().update(integrationOutbox).set(error
        ? { attempts, lastError: error.slice(0, 500), deliveryStatus: attempts >= MAX_ATTEMPTS ? "failed" : "pending", nextAttemptAt: new Date(Date.now() + backoffMs(attempts)) }
        : { attempts, lastError: "", deliveryStatus: "delivered", deliveredAt: new Date() }).where(eq(integrationOutbox.id, row.id));
    });
  }
  return rows.length;
}

/** Counts by delivery status and the latest undelivered rows. Payloads are not shown. */
export async function outboxStatus(session: Session) {
  if (!session.organizationId || !hasGrant(session, "integration.tokens", "admin")) return null;
  return withTenant(session, async () => {
    const counts = await currentDb().select({ status: integrationOutbox.deliveryStatus, count: sql<number>`count(*)::int` }).from(integrationOutbox).groupBy(integrationOutbox.deliveryStatus);
    const problems = await currentDb().select({
      id: integrationOutbox.id, eventType: integrationOutbox.eventType, entityType: integrationOutbox.entityType, status: integrationOutbox.deliveryStatus,
      attempts: integrationOutbox.attempts, lastError: integrationOutbox.lastError, nextAttemptAt: integrationOutbox.nextAttemptAt,
    }).from(integrationOutbox).where(and(sql`${integrationOutbox.deliveryStatus} <> 'delivered'`, sql`${integrationOutbox.attempts} > 0`))
      .orderBy(desc(integrationOutbox.nextAttemptAt)).limit(20);
    return { configured: Boolean(process.env.PLU_OUTBOX_WEBHOOK_URL), counts: Object.fromEntries(counts.map((row) => [row.status, row.count])), problems };
  });
}

export async function retryFailedOutbox(session: Session) {
  if (!session.organizationId || !hasGrant(session, "integration.tokens", "admin")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    await currentDb().update(integrationOutbox).set({ deliveryStatus: "pending", attempts: 0, nextAttemptAt: new Date() }).where(eq(integrationOutbox.deliveryStatus, "failed"));
    return { ok: true as const };
  });
}
