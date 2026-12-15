import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Session } from "../access";
import { changeEvents, idempotencyKeys } from "../db/schema";
import { currentDb } from "../tenant";

export const CONFLICT = "Someone else saved this record. Reload it, keep your notes, and apply the change again.";

export async function noteChange(entityType: string, recordId: string, changeType: string, recordVersion = 1) {
  await currentDb().insert(changeEvents).values({ entityType, recordId, changeType, recordVersion });
}

export async function reserveIdempotency(session: Session, operation: string, key: string | undefined, requestHash: string) {
  const idempotencyKey = key?.trim() ?? "";
  if (!idempotencyKey) return { fresh: true as const };
  const [created] = await currentDb().insert(idempotencyKeys).values({
    actorId: session.userId,
    operation,
    idempotencyKey,
    requestHash,
  }).onConflictDoNothing().returning();
  if (created) return { fresh: true as const, key: idempotencyKey, operation };
  const [existing] = await currentDb().select().from(idempotencyKeys).where(and(
    eq(idempotencyKeys.actorId, session.userId),
    eq(idempotencyKeys.operation, operation),
    eq(idempotencyKeys.idempotencyKey, idempotencyKey),
  )).limit(1);
  if (!existing || existing.requestHash !== requestHash) {
    return { fresh: false as const, conflict: true as const, recordId: null };
  }
  return { fresh: false as const, conflict: false as const, recordId: existing.recordId };
}

export async function finishIdempotency(session: Session, operation: string, key: string | undefined, recordId: string) {
  if (!key?.trim()) return;
  await currentDb().update(idempotencyKeys).set({ recordId }).where(and(
    eq(idempotencyKeys.actorId, session.userId),
    eq(idempotencyKeys.operation, operation),
    eq(idempotencyKeys.idempotencyKey, key.trim()),
  ));
}

/** Frees a reservation that never produced a record, so the same request can be retried after a failure. */
export async function releaseIdempotency(session: Session, operation: string, key: string | undefined) {
  if (!key?.trim()) return;
  await currentDb().delete(idempotencyKeys).where(and(
    eq(idempotencyKeys.actorId, session.userId),
    eq(idempotencyKeys.operation, operation),
    eq(idempotencyKeys.idempotencyKey, key.trim()),
    isNull(idempotencyKeys.recordId),
  ));
}

export function nextVersion() {
  return sql`record_version + 1`;
}

export async function changesSince(since: Date) {
  return currentDb().select({
    id: changeEvents.id,
    entityType: changeEvents.entityType,
    recordId: changeEvents.recordId,
    changeType: changeEvents.changeType,
    recordVersion: changeEvents.recordVersion,
    createdAt: changeEvents.createdAt,
  }).from(changeEvents).where(gt(changeEvents.createdAt, since)).orderBy(changeEvents.createdAt).limit(50);
}
