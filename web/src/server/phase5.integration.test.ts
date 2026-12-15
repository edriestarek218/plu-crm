import { createHash, createHmac } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => { jar.set(name, value); },
    delete: (name: string) => { jar.delete(name); },
  }),
  headers: async () => new Headers({ "user-agent": "vitest", "x-forwarded-for": "203.0.113.9, 10.0.0.1" }),
}));

import { GET as integrationCustomers } from "@/app/api/integration/v1/customers/route";
import type { Session } from "@/server/access";
import { backupStatus, pruneBackups, queueBackup, runDueBackup, type CommandRunner } from "@/server/admin/backups";
import { logoForSession, logoType, saveBranding } from "@/server/admin/branding";
import { createCustomRole } from "@/server/admin/directory";
import { accessHistory, liveSessions, revokeSession } from "@/server/admin/security";
import { authenticate, getSession, setSession } from "@/server/auth";
import { sql as appSql } from "@/server/db";
import { attachmentDisposition, cleanFileName, contentTypeFor, createFolder, deleteFile, fileForDownload, filesForRecord, listFolders, setFolderGrant, storageDir, uploadFile } from "@/server/files";
import { backoffMs, deliverOutbox, outboxStatus, retryFailedOutbox } from "@/server/integration/outbox-delivery";
import { createToken, revokeToken, sessionFromToken } from "@/server/integration/tokens";
import { createLab, type Lab } from "@/test/lab";

let lab: Lab;
let customer = "";
const pdf = (name: string) => new File(["%PDF-1.4 test"], name, { type: "application/pdf" });

beforeAll(async () => {
  process.env.PLU_FILE_STORAGE_DIR = await mkdtemp(path.join(os.tmpdir(), "plu-p5-files-"));
  process.env.PLU_BACKUP_DIR = await mkdtemp(path.join(os.tmpdir(), "plu-p5-backups-"));
  lab = await createLab("phase5");
  customer = await lab.customer("Phase five customer", "seller");
});

afterAll(async () => {
  await lab?.close();
});

const owner = () => lab.people.owner.session;
const seller = () => lab.people.seller.session;
const roleId = async (code: string) => (await lab.admin<{ id: string }[]>`select id from roles where code = ${code}`)[0].id;

describe("pure helpers", () => {
  it("keeps only the display name of an upload and derives the type from an allowlisted extension", () => {
    expect(cleanFileName("..\\..\\etc/passwd.pdf")).toBe("passwd.pdf");
    expect(cleanFileName("a\u0000b.txt")).toBe("ab.txt");
    expect(contentTypeFor("Report.PDF")).toBe("application/pdf");
    expect(contentTypeFor("page.html")).toBeNull();
    expect(contentTypeFor("logo.svg")).toBeNull();
    expect(contentTypeFor("noextension")).toBeNull();
    expect(attachmentDisposition('عقد "x".pdf')).toBe(`attachment; filename="___ _x_.pdf"; filename*=UTF-8''${encodeURIComponent('عقد "x".pdf')}`);
  });

  it("recognises logos by magic bytes and refuses SVG", () => {
    expect(logoType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(logoType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(logoType(Buffer.from("RIFF0000WEBPVP8 ", "latin1"))).toBe("image/webp");
    expect(logoType(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
  });

  it("backs off 30 s × 2^attempts up to 6 hours", () => {
    expect([backoffMs(0), backoffMs(1), backoffMs(3)]).toEqual([30_000, 60_000, 240_000]);
    expect(backoffMs(20)).toBe(6 * 3_600_000);
  });
});

describe("RLS on roles (B106)", () => {
  it("keeps global roles readable, hides other tenants' roles, protects global rows and still loads custom roles at sign-in", async () => {
    const created = await createCustomRole(owner(), { label: "Files clerk", grants: ["files:read"] });
    if (!created.ok) throw new Error(created.error);
    await lab.admin`insert into user_roles (user_id, role_id) values (${lab.people.quiet.userId}, ${created.id})`;
    const [other] = await lab.admin<{ id: string }[]>`insert into organizations (key, name) values (${`p5-other-${Date.now()}`}, 'Other') returning id`;
    await lab.admin`insert into roles (code, label, organization_id) values (${`custom.other.${Date.now()}`}, 'Other role', ${other.id})`;

    const visible = await appSql.begin(async (tx) => {
      await tx`select set_config('app.current_org', ${lab.org}, true)`;
      const rows = await tx<{ code: string; organization_id: string | null }[]>`select code, organization_id from roles`;
      const changed = await tx`update roles set label = 'tampered' where code = 'owner'`;
      return { rows, changed: changed.count };
    });
    expect(visible.rows.some((row) => row.code === "owner")).toBe(true);
    expect(visible.rows.some((row) => row.code === created.code)).toBe(true);
    expect(visible.rows.every((row) => row.organization_id === null || row.organization_id === lab.org)).toBe(true);
    expect(visible.changed).toBe(0);

    const outside = await appSql<{ code: string }[]>`select code from roles where organization_id is not null`;
    expect(outside).toEqual([]);

    const session = await authenticate(lab.people.quiet.session.email, "test-password");
    expect(session?.roles).toEqual(expect.arrayContaining(["sales", created.code]));
  });
});

describe("access history and sessions (B104)", () => {
  it("records sign-in success and failure with IP and user agent, never the password", async () => {
    const meta = { ip: "198.51.100.7", userAgent: "phase5-browser" };
    expect(await authenticate(owner().email, "test-password", meta)).not.toBeNull();
    expect(await authenticate(owner().email, "wrong-password-p5", meta)).toBeNull();
    expect(await authenticate("nobody-p5@example.test", "typed-a-secret-p5", meta)).toBeNull();

    const rows = await lab.admin<{ action: string; organization_id: string | null; entity_id: string; after: Record<string, string> }[]>`
      select action, organization_id, entity_id, after from audit_events where action like 'auth.%' and (organization_id = ${lab.org} or organization_id is null)`;
    const mine = rows.filter((row) => row.organization_id === lab.org && row.entity_id === lab.people.owner.userId);
    expect(mine.find((row) => row.action === "auth.login.succeeded")?.after).toMatchObject(meta);
    expect(mine.find((row) => row.action === "auth.login.failed")?.after).toMatchObject({ reason: "bad_password", ...meta });
    const unknown = rows.find((row) => row.organization_id === null && row.after.reason === "unknown_account");
    expect(unknown?.entity_id).toBe("unknown");
    const everything = JSON.stringify(rows);
    expect(everything).not.toContain("wrong-password-p5");
    expect(everything).not.toContain("typed-a-secret-p5");
    expect(everything).not.toContain("nobody-p5");

    expect((await accessHistory(owner()))?.some((row) => row.action === "auth.login.failed")).toBe(true);
    expect(await accessHistory(seller())).toBeNull();
  });

  it("lists live sessions with IP and user agent and makes a revoked session's next request unauthenticated", async () => {
    jar.clear();
    await setSession({ ...owner() });
    const live = await getSession();
    expect(live?.userId).toBe(lab.people.owner.userId);
    const sessions = await liveSessions(owner());
    const row = sessions?.find((item) => item.id === live!.sessionId);
    expect(row).toMatchObject({ ip: "203.0.113.9", userAgent: "vitest" });
    expect(await liveSessions(seller())).toBeNull();

    expect(await revokeSession(seller(), live!.sessionId!)).toMatchObject({ ok: false });
    expect(await revokeSession(owner(), "not-a-uuid")).toMatchObject({ ok: false });
    expect(await revokeSession(owner(), live!.sessionId!)).toEqual({ ok: true });
    expect(await getSession()).toBeNull();
    expect((await accessHistory(owner()))?.some((event) => event.action === "auth.session.revoked")).toBe(true);
  });

  it("refuses revoking a session of someone outside the organization", async () => {
    const [stranger] = await lab.admin<{ id: string }[]>`insert into users (email, name, password_hash) values (${`stranger-${Date.now()}@p5.plu`}, 'Stranger', 'x') returning id`;
    const [foreign] = await lab.admin<{ id: string }[]>`insert into auth_sessions (user_id, expires_at) values (${stranger.id}, now() + interval '1 hour') returning id`;
    expect(await revokeSession(owner(), foreign.id)).toMatchObject({ ok: false });
    expect((await lab.admin<{ revoked_at: Date | null }[]>`select revoked_at from auth_sessions where id = ${foreign.id}`)[0].revoked_at).toBeNull();
  });

  it("treats a token without a session id as signed out", async () => {
    const token = await new SignJWT({ email: owner().email }).setProtectedHeader({ alg: "HS256" }).setSubject(owner().userId).setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.AUTH_SECRET ?? "dev-only-plu-auth-secret-change-me"));
    jar.set("plu_session", token);
    expect(await getSession()).toBeNull();
    jar.clear();
  });
});

describe("brand settings (O77)", () => {
  it("validates colours and logos and stores the logo under a uuid name", async () => {
    expect(await saveBranding(owner(), { productName: "Acme", primaryColor: "#12zz00", accentColor: "" })).toMatchObject({ ok: false });
    expect(await saveBranding(seller(), { productName: "Acme", primaryColor: "", accentColor: "" })).toMatchObject({ ok: false, error: "Forbidden" });
    const svg = new File(["<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>"], "logo.png", { type: "image/png" });
    expect(await saveBranding(owner(), { productName: "Acme", primaryColor: "", accentColor: "", logo: svg })).toMatchObject({ ok: false });
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])], "logo.png");
    expect(await saveBranding(owner(), { productName: "Acme Flowers", primaryColor: "#AABBCC", accentColor: "#c6ac79", logo: png })).toEqual({ ok: true });
    const [row] = await lab.admin<{ product_name: string; primary_color: string; logo_file: string }[]>`select product_name, primary_color, logo_file from brand_settings where organization_id = ${lab.org}`;
    expect(row).toMatchObject({ product_name: "Acme Flowers", primary_color: "#aabbcc" });
    const logo = await logoForSession(owner());
    expect(logo).toEqual({ path: path.join(storageDir(), row.logo_file), contentType: "image/png" });
    expect(existsSync(logo!.path)).toBe(true);
  });
});

describe("file uploads with folder grants (B90)", () => {
  it("enforces folder grants, the type allowlist, the size limit and record scope, and stores files by uuid", async () => {
    expect(await createFolder(seller(), "Nope")).toMatchObject({ ok: false });
    const folder = await createFolder(owner(), "Contracts");
    if (!folder.ok) throw new Error(folder.error);
    expect(await createFolder(owner(), "contracts")).toMatchObject({ ok: false });
    expect(await listFolders(seller())).toEqual([]);

    const sales = await roleId("sales");
    expect(await setFolderGrant(owner(), folder.id, sales, "read")).toEqual({ ok: true });
    expect((await listFolders(seller()))?.map((row) => row.access)).toEqual(["read"]);
    expect(await uploadFile(seller(), { folderId: folder.id, file: pdf("quote.pdf") })).toMatchObject({ ok: false });

    await setFolderGrant(owner(), folder.id, sales, "write");
    for (const name of ["page.html", "logo.svg", "run.exe"]) {
      expect(await uploadFile(seller(), { folderId: folder.id, file: pdf(name) })).toMatchObject({ ok: false });
    }
    process.env.PLU_FILE_MAX_MB = "0.000001";
    expect(await uploadFile(seller(), { folderId: folder.id, file: pdf("big.pdf") })).toMatchObject({ ok: false });
    delete process.env.PLU_FILE_MAX_MB;
    // eventseller holds the same role but cannot see seller's customer.
    expect(await uploadFile(lab.people.eventseller.session, { folderId: folder.id, file: pdf("x.pdf"), customerId: customer })).toMatchObject({ ok: false, error: "The customer was not found." });

    const uploaded = await uploadFile(seller(), { folderId: folder.id, file: pdf("../../evil.pdf"), customerId: customer });
    if (!uploaded.ok) throw new Error(uploaded.error);
    const [row] = await lab.admin<{ original_name: string; storage_key: string; sha256: string; content_type: string }[]>`select original_name, storage_key, sha256, content_type from stored_files where id = ${uploaded.id}`;
    expect(row).toMatchObject({ original_name: "evil.pdf", content_type: "application/pdf", sha256: createHash("sha256").update("%PDF-1.4 test").digest("hex") });
    expect(await readdir(storageDir())).toContain(row.storage_key);
    expect(existsSync(path.join(storageDir(), "..", "..", "evil.pdf"))).toBe(false);

    expect((await fileForDownload(seller(), uploaded.id))?.path).toBe(path.join(storageDir(), row.storage_key));
    expect(await fileForDownload(lab.people.finance.session, uploaded.id)).toBeNull();
    const linked = await filesForRecord(seller(), { customerId: customer });
    expect(linked?.files.map((file) => file.id)).toEqual([uploaded.id]);
    expect(linked?.uploadFolders.map((item) => item.id)).toEqual([folder.id]);
    expect(await filesForRecord(lab.people.eventseller.session, { customerId: customer })).toBeNull();

    expect(await deleteFile(lab.people.finance.session, uploaded.id)).toMatchObject({ ok: false });
    expect(await deleteFile(seller(), uploaded.id)).toMatchObject({ ok: true });
    expect(await fileForDownload(seller(), uploaded.id)).toBeNull();
  });
});

describe("backups (B105)", () => {
  const writes: CommandRunner = async (_command, args) => {
    await writeFile(args[args.indexOf("--file") + 1], "dump-bytes");
    return { code: 0, stderr: "" };
  };

  it("queues only with the run grant, runs pg_dump through the injected runner and records the result", async () => {
    expect(await queueBackup(seller())).toMatchObject({ ok: false, error: "Forbidden" });
    expect(await queueBackup(owner())).toMatchObject({ ok: true });
    expect(await queueBackup(owner())).toMatchObject({ ok: false });

    const calls: Array<{ command: string; args: string[]; env: NodeJS.ProcessEnv }> = [];
    const now = new Date();
    const run = await runDueBackup(async (command, args, env) => { calls.push({ command, args, env }); return writes(command, args, env); }, now);
    expect(run).toMatchObject({ status: "succeeded", trigger: "manual", sizeBytes: 10 });
    expect(existsSync(path.join(process.env.PLU_BACKUP_DIR!, run!.fileName))).toBe(true);
    expect(calls[0].command).toBe("pg_dump");
    expect(calls[0].args).toContain("--format=custom");
    expect(calls[0].env.PGDATABASE).toBe(new URL(process.env.DATABASE_URL ?? "").pathname.slice(1));
    expect(calls[0].args.join(" ")).not.toContain(calls[0].env.PGPASSWORD!);

    expect(await runDueBackup(writes, now)).toBeNull();
    const failed = (await queueBackup(owner()), await runDueBackup(async () => ({ code: 1, stderr: "connection refused" }), new Date(now.getTime() + 1000)));
    expect(failed).toMatchObject({ status: "failed", error: "connection refused" });
    expect(existsSync(path.join(process.env.PLU_BACKUP_DIR!, failed!.fileName))).toBe(false);

    expect(await runDueBackup(writes, new Date(now.getTime() + 30 * 60_000))).toBeNull();
    expect(await runDueBackup(writes, new Date(now.getTime() + 25 * 3_600_000))).toMatchObject({ status: "succeeded", trigger: "schedule" });
    expect((await backupStatus(owner()))?.length).toBe(3);
    expect(await backupStatus(seller())).toBeNull();
  });

  it("prunes only plu-*.dump files older than the retention", async () => {
    const dir = process.env.PLU_BACKUP_DIR!;
    const old = new Date(Date.now() - 20 * 86_400_000);
    for (const name of ["plu-old.dump", "notes.txt"]) {
      await writeFile(path.join(dir, name), "x");
      await utimes(path.join(dir, name), old, old);
    }
    await writeFile(path.join(dir, "plu-new.dump"), "x");
    expect(await pruneBackups()).toBe(1);
    const left = await readdir(dir);
    expect(left).toEqual(expect.arrayContaining(["notes.txt", "plu-new.dump"]));
    expect(left).not.toContain("plu-old.dump");
  });
});

describe("integration tokens (O81)", () => {
  it("issues a hashed token, authenticates the integration API with it and stops after revocation", async () => {
    expect(await createToken(seller(), { name: "ERP", scopes: ["crm.customers:read"] })).toMatchObject({ ok: false, error: "Forbidden" });
    expect(await createToken(owner(), { name: "ERP", scopes: ["finance.invoices:read"] })).toMatchObject({ ok: false });
    const limited: Session = { ...owner(), grants: owner().grants.filter((grant) => grant !== "sales.orders:write") };
    expect(await createToken(limited, { name: "ERP", scopes: ["sales.orders:write"] })).toMatchObject({ ok: false });

    const created = await createToken(owner(), { name: "ERP", scopes: ["crm.customers:read"] });
    if (!created.ok) throw new Error(created.error);
    const [stored] = await lab.admin<{ token_hash: string; token_prefix: string; last_used_at: Date | null }[]>`select token_hash, token_prefix, last_used_at from integration_tokens where id = ${created.id}`;
    expect(stored.token_hash).toBe(createHash("sha256").update(created.token).digest("hex"));
    expect(stored.token_hash).not.toContain(created.token);
    expect(created.token.startsWith(stored.token_prefix)).toBe(true);
    expect(stored.last_used_at).toBeNull();

    const tokenSession = await sessionFromToken(created.token);
    expect(tokenSession).toMatchObject({ organizationId: lab.org, grants: ["crm.customers:read"], userId: lab.people.owner.userId });
    expect((await lab.admin<{ last_used_at: Date | null }[]>`select last_used_at from integration_tokens where id = ${created.id}`)[0].last_used_at).not.toBeNull();

    const call = (authorization?: string) => integrationCustomers(new Request("http://plu.test/api/integration/v1/customers?displayName=Nobody", { headers: authorization ? { authorization } : {} }));
    expect((await call(`Bearer ${created.token}`)).status).toBe(200);
    // A bad bearer token never falls back to the browser cookie.
    jar.clear();
    await setSession({ ...owner() });
    expect((await call("Bearer plu_not-a-real-token")).status).toBe(401);
    expect((await call()).status).toBe(200);
    jar.clear();

    expect(await revokeToken(owner(), created.id)).toEqual({ ok: true });
    expect(await sessionFromToken(created.token)).toBeNull();
    expect((await call(`Bearer ${created.token}`)).status).toBe(401);
  });

  it("narrows a token's scopes to what its creator still holds", async () => {
    const finance = await roleId("finance");
    const holder: Session = { ...lab.people.finance.session, grants: [...lab.people.finance.session.grants, "integration.tokens:admin", "sales.orders:write"] };
    await lab.admin`delete from permission_grants where organization_id = ${lab.org} and role_id = ${finance} and resource = 'sales.orders' and action = 'write'`;
    await lab.admin`insert into permission_grants (organization_id, role_id, resource, action) values (${lab.org}, ${finance}, 'sales.orders', 'write')`;
    const created = await createToken(holder, { name: "Courier", scopes: ["sales.orders:write"] });
    if (!created.ok) throw new Error(created.error);
    expect((await sessionFromToken(created.token))?.grants).toEqual(["sales.orders:write"]);
    await lab.admin`delete from permission_grants where organization_id = ${lab.org} and role_id = ${finance} and resource = 'sales.orders' and action = 'write'`;
    expect((await sessionFromToken(created.token))?.grants).toEqual([]);
  });
});

describe("outbox delivery (O81)", () => {
  it("retries with backoff, signs the body, marks delivery and gives up after the last attempt", async () => {
    process.env.PLU_OUTBOX_WEBHOOK_URL = "https://hooks.example.test/plu";
    process.env.PLU_OUTBOX_WEBHOOK_SECRET = "p5-test-secret";
    const [row] = await lab.admin<{ id: string }[]>`insert into integration_outbox (organization_id, event_type, entity_type, entity_id, entity_version, correlation_id, dedup_key)
      values (${lab.org}, 'order.requested', 'external_order', gen_random_uuid(), 1, 'p5', 'p5-outbox-1') returning id`;
    const state = async () => (await lab.admin<{ delivery_status: string; attempts: number; last_error: string; next_attempt_at: Date }[]>`select delivery_status, attempts, last_error, next_attempt_at from integration_outbox where id = ${row.id}`)[0];

    expect(await deliverOutbox(lab.org, async () => new Response("no", { status: 500 }))).toBe(1);
    expect(await state()).toMatchObject({ delivery_status: "pending", attempts: 1, last_error: "HTTP 500" });
    expect(new Date((await state()).next_attempt_at).getTime()).toBeGreaterThan(Date.now());
    expect(await deliverOutbox(lab.org, async () => new Response("ok"))).toBe(0);

    await lab.admin`update integration_outbox set next_attempt_at = now() - interval '1 second' where id = ${row.id}`;
    const seen: Array<{ url: string; init: RequestInit }> = [];
    expect(await deliverOutbox(lab.org, async (url, init) => { seen.push({ url: String(url), init: init! }); return new Response("ok"); })).toBe(1);
    expect(await state()).toMatchObject({ delivery_status: "delivered", attempts: 2 });
    const headers = seen[0].init.headers as Record<string, string>;
    expect(headers["x-plu-signature"]).toBe(`sha256=${createHmac("sha256", "p5-test-secret").update(String(seen[0].init.body)).digest("hex")}`);
    expect(JSON.parse(String(seen[0].init.body))).toMatchObject({ id: row.id, eventType: "order.requested" });

    await lab.admin`update integration_outbox set delivery_status = 'pending', attempts = 7, next_attempt_at = now() - interval '1 second' where id = ${row.id}`;
    await deliverOutbox(lab.org, async () => { throw new Error("network down"); });
    expect(await state()).toMatchObject({ delivery_status: "failed", attempts: 8, last_error: "network down" });
    expect((await outboxStatus(owner()))?.counts.failed).toBe(1);
    expect(await outboxStatus(seller())).toBeNull();
    expect(await retryFailedOutbox(owner())).toEqual({ ok: true });
    expect(await state()).toMatchObject({ delivery_status: "pending", attempts: 0 });
    delete process.env.PLU_OUTBOX_WEBHOOK_URL;
    delete process.env.PLU_OUTBOX_WEBHOOK_SECRET;
  });
});
