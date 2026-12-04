import { AsyncLocalStorage } from "node:async_hooks";
import { sql as drizzleSql } from "drizzle-orm";
import { AccessError, type Session } from "./access";
import { db, sql } from "./db";

type Database = typeof db;

const tenantStore = new AsyncLocalStorage<{ organizationId: string; database: Database }>();

export function currentDb(): Database {
  return tenantStore.getStore()?.database ?? db;
}

export async function withTenant<T>(session: Session, fn: () => Promise<T>): Promise<T> {
  if (!session.organizationId) throw new AccessError();
  const existing = tenantStore.getStore();
  if (existing) {
    if (existing.organizationId !== session.organizationId) throw new AccessError();
    return fn();
  }
  const allowed = await sql<{ ok: number }[]>`
    select 1 as ok
    from app_user_access(${session.userId}::uuid)
    where organization_id = ${session.organizationId}::uuid
    limit 1
  `;
  if (allowed.length === 0) throw new AccessError();
  return db.transaction(async (tx) => {
    await tx.execute(drizzleSql`select set_config('app.current_org', ${session.organizationId}, true)`);
    const timeout = process.env.PLU_STATEMENT_TIMEOUT ?? "90s";
    if (timeout !== "0") await tx.execute(drizzleSql`select set_config('statement_timeout', ${timeout}, true)`);
    return tenantStore.run({ organizationId: session.organizationId!, database: tx as unknown as Database }, fn);
  });
}

// For callers with no user session, such as provider webhooks. The caller must authenticate the request first.
export async function withOrganization<T>(organizationId: string, fn: () => Promise<T>): Promise<T> {
  if (tenantStore.getStore()) throw new AccessError();
  return db.transaction(async (tx) => {
    await tx.execute(drizzleSql`select set_config('app.current_org', ${organizationId}, true)`);
    return tenantStore.run({ organizationId, database: tx as unknown as Database }, fn);
  });
}
