import { spawn, execSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import os from "node:os";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { SignJWT } from "jose";

const maintainerUrl = "postgresql://plu:plu-dev-password@localhost:5433/postgres";
const databaseUrl = "postgresql://plu:plu-dev-password@localhost:5433/plu_load";
const secret = new TextEncoder().encode(process.env.AUTH_SECRET ?? "dev-only-plu-auth-secret-change-me");
const port = 3101;
const base = `http://127.0.0.1:${port}`;
const levels = [1, 5, 10, 15, 30, 50];
const phase09 = process.argv.includes("--phase09");
const soakMinutes = Number(process.argv.find((arg) => arg.startsWith("--soak-minutes="))?.split("=")[1] ?? "0");
const pathsByRole = {
  finance: ["/finance", "/finance/invoices", "/finance/exceptions", "/finance/reports", "/finance/signoff", "/finance/chocolate"],
  sales: ["/", "/crm/customers", "/crm/leads", "/analytics"],
  customer_support: ["/", "/crm/tickets", "/crm/inbox"],
  manager: ["/", "/crm/customers", "/analytics"],
  employee: ["/", "/crm/tasks"],
};
if (phase09) {
  pathsByRole.sales = ["/", "/crm/customers", "/crm/leads", "/analytics", "/sales", "/sales/orders", "/sales/evidence", "/sales/handover", "/sales/targets"];
  pathsByRole.manager = ["/", "/crm/customers", "/analytics", "/sales", "/sales/orders", "/sales/evidence"];
  pathsByRole.employee = ["/", "/crm/tasks", "/sales"];
  pathsByRole.finance = ["/finance", "/finance/invoices", "/finance/exceptions", "/finance/reports", "/sales/orders"];
}
const rolePlan = [
  "finance", "sales", "customer_support", "manager", "employee",
];

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[index] * 10) / 10;
}

function summarize(samples, errors, elapsedMs) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    requests: samples.length,
    errors: errors.length,
    errorSample: errors.slice(0, 8),
    elapsedMs,
    throughputPerSecond: Math.round((samples.length / (elapsedMs / 1000)) * 10) / 10,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
  };
}

async function prepareDatabase() {
  const maintainer = postgres(maintainerUrl, { max: 1 });
  const found = await maintainer`select 1 from pg_database where datname = 'plu_load'`;
  if (found.length === 0) await maintainer.unsafe("CREATE DATABASE plu_load");
  await maintainer.end({ timeout: 5 });
  const admin = postgres(databaseUrl, { max: 1 });
  try {
    await admin.unsafe("CREATE ROLE plu_app LOGIN PASSWORD 'plu-app-dev-password' NOSUPERUSER NOBYPASSRLS NOCREATEDB");
  } catch (error) {
    if (!String(error).includes("already exists")) throw error;
  }
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  await admin.end({ timeout: 5 });
  execSync("npx tsx src/server/db/seed.ts", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: databaseUrl, PLU_SEED_FIXTURES: "1" },
  });
  const sql = postgres(databaseUrl, { max: 1 });
  const [org] = await sql`select id from organizations where key = 'plu-dev'`;
  const roles = await sql`select id, code from roles`;
  const roleId = Object.fromEntries(roles.map((role) => [role.code, role.id]));
  const existing = await sql`select count(*)::int as n from users where email like 'load-%@plu.local'`;
  if (Number(existing[0].n) < 50) {
    for (let index = 1; index <= 50; index += 1) {
      const role = rolePlan[(index - 1) % rolePlan.length];
      const email = `load-${String(index).padStart(2, "0")}@plu.local`;
      const [user] = await sql`
        insert into users (email, name, password_hash, active)
        values (${email}, ${`Load ${index}`}, 'load-not-a-login', true)
        on conflict (email) do update set active = true
        returning id
      `;
      await sql`
        insert into user_roles (user_id, role_id) values (${user.id}, ${roleId[role]})
        on conflict do nothing
      `;
      await sql`
        insert into organization_memberships (organization_id, user_id) values (${org.id}, ${user.id})
        on conflict do nothing
      `;
    }
  }
  const invoices = await sql`select count(*)::int as n from sales_invoices where source_sheet = 'load harness'`;
  if (Number(invoices[0].n) < 4000) {
    await sql`
      insert into sales_invoices (
        organization_id, department, invoice_number, lead_id, order_date, amount,
        material_packaging_cost, actual_delivery_expense, other_direct_expenses, source_sheet, source_row
      )
      select ${org.id}, 'Flowers', 'LOAD-' || g, 'L-' || g, '2024-06-15', 100, 10, 5, 1, 'load harness', g
      from generate_series(1, 4000) g
    `;
  }
  const [actor] = await sql`select id from users where email = 'finance@plu.local'`;
  await sql`delete from jobs where job_type = 'finance.recalculate' and idempotency_key = 'load-recalc'`;
  await sql`
    insert into jobs (organization_id, actor_id, job_type, status, payload, idempotency_key)
    values (${org.id}, ${actor.id}, 'finance.recalculate', 'queued', '{}'::jsonb, 'load-recalc')
  `;
  const accounts = await sql`
    select u.id, u.email, u.name, r.code
    from users u
    join user_roles ur on ur.user_id = u.id
    join roles r on r.id = ur.role_id
    where u.email like 'load-%@plu.local'
    order by u.email
  `;
  const sessions = [];
  for (const account of accounts) {
    const [session] = await sql`
      insert into auth_sessions (user_id, expires_at)
      values (${account.id}, now() + interval '12 hours')
      returning id
    `;
    const token = await new SignJWT({ email: account.email, name: account.name, sid: session.id })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(account.id)
      .setExpirationTime("12h")
      .sign(secret);
    sessions.push({
      email: account.email,
      role: account.code,
      cookie: `plu_session=${token}; plu_org=${org.id}`,
      paths: pathsByRole[account.code] ?? ["/"],
    });
  }
  await sql.end({ timeout: 5 });
  return sessions;
}

async function runLevel(users, seconds) {
  const samples = [];
  const errors = [];
  const started = performance.now();
  const deadline = Date.now() + seconds * 1000;
  await Promise.all(users.map(async (user) => {
    let turn = 0;
    while (Date.now() < deadline) {
      const path = user.paths[turn % user.paths.length];
      turn += 1;
      const mark = performance.now();
      try {
        const response = await fetch(`${base}${path}`, { headers: { cookie: user.cookie }, redirect: "manual", signal: AbortSignal.timeout(15000) });
        await response.arrayBuffer();
        const ms = performance.now() - mark;
        samples.push(ms);
        const location = response.headers.get("location") ?? "";
        if (response.status >= 500 || location.includes("/login")) errors.push({ path, status: response.status, location, role: user.role });
      } catch (error) {
        samples.push(performance.now() - mark);
        errors.push({ path, role: user.role, error: error instanceof Error ? error.message : "request failed" });
      }
    }
  }));
  return summarize(samples, errors, performance.now() - started);
}

function sampleServer(pid) {
  try {
    const raw = execSync(
      `powershell -NoProfile -Command "(Get-Process -Id ${pid} | Select-Object WorkingSet64,CPU | ConvertTo-Json -Compress)"`,
      { encoding: "utf8" },
    );
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function sampleDatabase() {
  const sql = postgres(databaseUrl, { max: 1 });
  const [activity] = await sql`
    select count(*)::int as connections,
      count(*) filter (where wait_event_type is not null)::int as waiting
    from pg_stat_activity where datname = 'plu_load'
  `;
  const [locks] = await sql`select count(*)::int as waiting from pg_locks where not granted`;
  await sql.end({ timeout: 5 });
  return { connections: activity.connections, sessionsWaiting: activity.waiting, locksWaiting: locks.waiting };
}

function waitForExit(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve(child.exitCode);
      return;
    }
    child.once("exit", (code) => resolve(code));
  });
}

async function main() {
  const sessions = await prepareDatabase();
  const server = spawn("npx", ["next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: process.cwd(),
    shell: true,
    env: { ...process.env, NODE_ENV: "production", DATABASE_URL: databaseUrl },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let ready = false;
  server.stdout.on("data", (chunk) => {
    if (String(chunk).includes("Ready")) ready = true;
  });
  server.stderr.on("data", (chunk) => {
    const text = String(chunk);
    if (text.includes("Ready") || text.includes("started")) ready = true;
  });
  const readyDeadline = Date.now() + 60_000;
  while (!ready && Date.now() < readyDeadline) {
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) ready = true;
    } catch {
      ready = false;
    }
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!ready) {
    server.kill();
    throw new Error("The production server did not become ready.");
  }
  const results = [];
  const selectedLevels = process.argv.includes("--mixed-only") || soakMinutes > 0 ? [] : levels;
  for (const users of selectedLevels) {
    const before = sampleServer(server.pid);
    const databaseBefore = await sampleDatabase();
    const report = await runLevel(sessions.slice(0, users), users >= 30 ? 20 : 15);
    const after = sampleServer(server.pid);
    const databaseAfter = await sampleDatabase();
    results.push({
      users,
      ...report,
      databaseBefore,
      databaseAfter,
      serverWorkingSetBefore: before?.WorkingSet64 ?? null,
      serverWorkingSetAfter: after?.WorkingSet64 ?? null,
      serverCpuSecondsBefore: before?.CPU ?? null,
      serverCpuSecondsAfter: after?.CPU ?? null,
    });
    console.log(JSON.stringify({ users, requests: report.requests, errors: report.errors, p50: report.p50, p95: report.p95, p99: report.p99 }));
  }
  let mutations = null;
  if (phase09 && soakMinutes === 0 && !process.argv.includes("--mixed-only")) {
    const writers = sessions.filter((session) => session.role === "sales").slice(0, 15);
    const samples = [];
    const errors = [];
    const started = performance.now();
    await Promise.all(writers.map(async (user, index) => {
      for (let n = 0; n < 8; n += 1) {
        const mark = performance.now();
        const externalOrderId = `LOAD-${index}-${n}-${Date.now()}`;
        try {
          const response = await fetch(`${base}/api/integration/v1/orders`, {
            method: "POST",
            headers: { cookie: user.cookie, "content-type": "application/json", "Idempotency-Key": externalOrderId },
            body: JSON.stringify({ sourceSystem: "load", externalOrderId, department: "Flowers" }),
            signal: AbortSignal.timeout(15000),
          });
          await response.arrayBuffer();
          samples.push(performance.now() - mark);
          if (response.status >= 400) errors.push({ status: response.status });
        } catch (error) {
          samples.push(performance.now() - mark);
          errors.push({ error: error instanceof Error ? error.message : "request failed" });
        }
      }
    }));
    mutations = { ...summarize(samples, errors, performance.now() - started), writers: writers.length };
    console.log(JSON.stringify({ mutations: true, requests: mutations.requests, errors: mutations.errors, p50: mutations.p50, p95: mutations.p95, p99: mutations.p99 }));
  }
  let soak = null;
  if (soakMinutes > 0) {
    const started = performance.now();
    const deadline = Date.now() + soakMinutes * 60 * 1000;
    const users = sessions.slice(0, 15);
    const windows = [];
    while (Date.now() < deadline) {
      const remaining = Math.max(1, Math.round((deadline - Date.now()) / 1000));
      const window = await runLevel(users, Math.min(60, remaining));
      const database = await sampleDatabase();
      const row = { requests: window.requests, errors: window.errors, p50: window.p50, p95: window.p95, p99: window.p99, connections: database.connections, locksWaiting: database.locksWaiting, sessionsWaiting: database.sessionsWaiting };
      windows.push(row);
      console.log(JSON.stringify({ soakWindow: windows.length, ...row }));
    }
    soak = { minutes: soakMinutes, windows, elapsedMs: performance.now() - started, database: await sampleDatabase() };
  }
  let mixed = null;
  let workerCode = null;
  let workerLog = "";
  let mixedDatabase = null;
  const workerStarted = Date.now();
  if (soakMinutes === 0) {
    const worker = spawn("npx", ["tsx", "src/scripts/worker.ts"], {
      cwd: process.cwd(),
      shell: true,
      env: { ...process.env, DATABASE_URL: databaseUrl, PLU_POOL_MAX: "2", PLU_STATEMENT_TIMEOUT: "0" },
    });
    worker.stdout?.on("data", (chunk) => { workerLog += String(chunk); });
    worker.stderr?.on("data", (chunk) => { workerLog += String(chunk); });
    const workerDone = waitForExit(worker);
    mixed = await runLevel(sessions.slice(0, 15), 20);
    workerCode = await workerDone;
    mixedDatabase = await sampleDatabase();
  }
  const output = {
    measuredAt: new Date().toISOString(),
    host: { cpus: os.cpus().length, memoryBytes: os.totalmem(), platform: os.platform() },
    database: "plu_load",
    invoicesAddedForLoad: 4000,
    accounts: sessions.length,
    levels: results,
    mixed: mixed ? { ...mixed, workerExit: workerCode, workerMs: Date.now() - workerStarted, workerLog: workerLog.slice(-2000), database: mixedDatabase } : null,
    mutations,
    soak,
    readPaths: phase09 ? "phase09" : "phase07",
  };
  const fileName = soakMinutes > 0 ? "phase09-http-load-soak.json" : process.argv.includes("--mixed-only") ? "phase07-http-load-mixed.json" : phase09 ? "phase09-http-load.json" : "phase07-http-load.json";
  await writeFile(new URL(`../../docs/${fileName}`, import.meta.url), JSON.stringify(output, null, 2));
  if (process.platform === "win32" && server.pid) {
    spawn("taskkill", ["/pid", String(server.pid), "/T", "/F"], { shell: true, stdio: "ignore" });
  } else {
    server.kill();
  }
  console.log(`wrote plu/docs/${fileName}`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
