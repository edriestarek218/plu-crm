import { spawn } from "node:child_process";
import { mkdir, readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { and, desc, eq, gt, inArray, lt } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { db } from "../db";
import { backupRuns } from "../db/schema";

export type CommandRunner = (command: string, args: string[], env: NodeJS.ProcessEnv) => Promise<{ code: number; stderr: string }>;

const spawnRunner: CommandRunner = (command, args, env) => new Promise((resolve) => {
  const child = spawn(command, args, { env, stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  child.on("error", (error) => resolve({ code: -1, stderr: error.message }));
  child.on("close", (code) => resolve({ code: code ?? -1, stderr }));
});

export function backupDir() {
  return process.env.PLU_BACKUP_DIR || path.join(process.cwd(), "storage", "backups");
}

function retentionDays() {
  const days = Number(process.env.PLU_BACKUP_RETENTION_DAYS || 14);
  return Number.isFinite(days) && days > 0 ? days : 14;
}

/** libpq variables from the maintainer DATABASE_URL, so the password never appears in the process arguments. A plu_app dump would be cut short by RLS. */
function pgEnv(): NodeJS.ProcessEnv {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://plu:plu-dev-password@localhost:5433/plu");
  return {
    ...process.env,
    PGHOST: url.hostname, PGPORT: url.port || "5432", PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1),
  };
}

export async function backupStatus(session: Session) {
  if (!hasGrant(session, "organization.backups", "read")) return null;
  return db.select().from(backupRuns).orderBy(desc(backupRuns.createdAt)).limit(20);
}

/** Queues a backup for the worker. Backups cover every tenant, so only organization.backups:run may ask for one. */
export async function queueBackup(session: Session) {
  if (!hasGrant(session, "organization.backups", "run")) return { ok: false as const, error: "Forbidden" };
  const [queued] = await db.insert(backupRuns).values({ trigger: "manual", triggeredBy: session.userId, status: "queued" }).onConflictDoNothing().returning({ id: backupRuns.id });
  return queued ? { ok: true as const, id: queued.id } : { ok: false as const, error: "A backup is already queued or running." };
}

/** Deletes plu-*.dump files older than the retention period. */
export async function pruneBackups(now = new Date()) {
  const cutoff = now.getTime() - retentionDays() * 86_400_000;
  let removed = 0;
  for (const name of await readdir(backupDir()).catch(() => [] as string[])) {
    if (!/^plu-[\w-]+\.dump$/.test(name)) continue;
    const full = path.join(backupDir(), name);
    if ((await stat(full)).mtimeMs < cutoff) {
      await unlink(full);
      removed += 1;
    }
  }
  return removed;
}

/** Worker tick: runs a queued manual backup, or the daily one when none succeeded in 24 h. Returns the finished run, or null. */
export async function runDueBackup(runner: CommandRunner = spawnRunner, now = new Date()) {
  const hour = 3_600_000;
  await db.update(backupRuns).set({ status: "failed", finishedAt: now, error: "Interrupted: the worker stopped during the backup." })
    .where(and(eq(backupRuns.status, "running"), lt(backupRuns.startedAt, new Date(now.getTime() - 6 * hour))));
  let [run] = await db.update(backupRuns).set({ status: "running", startedAt: now }).where(eq(backupRuns.status, "queued")).returning();
  if (!run) {
    // Daily when nothing succeeded in 24 h; after a failure the next attempt waits an hour.
    const [recentSuccess] = await db.select({ id: backupRuns.id }).from(backupRuns).where(and(inArray(backupRuns.status, ["running", "succeeded"]), gt(backupRuns.createdAt, new Date(now.getTime() - 24 * hour)))).limit(1);
    const [recentFailure] = await db.select({ id: backupRuns.id }).from(backupRuns).where(and(eq(backupRuns.status, "failed"), gt(backupRuns.createdAt, new Date(now.getTime() - hour)))).limit(1);
    if (recentSuccess || recentFailure) return null;
    [run] = await db.insert(backupRuns).values({ trigger: "schedule", status: "running", startedAt: now, createdAt: now }).onConflictDoNothing().returning();
    if (!run) return null;
  }
  const fileName = `plu-${now.toISOString().replace(/[:.]/g, "-")}.dump`;
  const full = path.join(backupDir(), fileName);
  let error = "";
  try {
    await mkdir(backupDir(), { recursive: true });
    const result = await runner("pg_dump", ["--format=custom", "--no-owner", "--file", full], pgEnv());
    if (result.code !== 0) error = result.stderr.trim().slice(0, 1000) || `pg_dump exited with code ${result.code}.`;
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "The backup failed.";
  }
  if (error) {
    await unlink(full).catch(() => {});
    [run] = await db.update(backupRuns).set({ status: "failed", finishedAt: new Date(), fileName, error }).where(eq(backupRuns.id, run.id)).returning();
    return run;
  }
  const size = (await stat(full)).size;
  [run] = await db.update(backupRuns).set({ status: "succeeded", finishedAt: new Date(), fileName, sizeBytes: size }).where(eq(backupRuns.id, run.id)).returning();
  await pruneBackups(now);
  return run;
}
