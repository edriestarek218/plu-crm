import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Session } from "@/server/access";
import { dispatchPendingAiJob, queueAiSuggestion } from "@/server/crm/ai-handling";
import { listInbox, setHandlingMode } from "@/server/crm/inbox";
import { makeInboxWorkbook } from "@/server/crm/inbox-excel";
import { processNextGrokIntake } from "@/server/crm/grok-intake-worker";
import { receiveWhatsAppWebhook, sendWhatsAppReply } from "@/server/crm/whatsapp";
import { db, sql as appSql } from "@/server/db";
import { aiDispatchJobs, conversations, organizationMemberships, roles, userRoles, users } from "@/server/db/schema";
import { TENANT_GRANTS } from "@/server/permissions";
import { currentDb, withTenant } from "@/server/tenant";
import { globalRoles } from "@/test/roles";

const databaseUrl = process.env.DATABASE_URL ?? "";
const PHONE_NUMBER_ID = "m1-safety-number";
let admin: ReturnType<typeof postgres>;
let devOrg = "";
let owner: Session;
const fetchSpy = vi.fn<typeof fetch>(async () => new Response("{}", { status: 200 }));

const GUARDED_TABLES = [
  "customers",
  "contacts",
  "leads",
  "tickets",
  "ticket_events",
  "ticket_field_provenance",
  "ticket_conversation_links",
  "external_order_refs",
  "ai_dispatch_jobs",
] as const;

async function counts() {
  const result: Record<string, number> = {};
  for (const table of GUARDED_TABLES) {
    const [row] = await admin.unsafe<{ n: number }[]>(`select count(*)::int as n from ${table}`);
    result[table] = row.n;
  }
  const [outbound] = await admin<{ n: number }[]>`select count(*)::int as n from messages where direction = 'out'`;
  result["messages.out"] = outbound.n;
  return result;
}

function inbound(id: string, from: string, body: string, name = "Safety Sender", sentAt = Date.now()) {
  return {
    entry: [{
      changes: [{
        field: "messages",
        value: {
          metadata: { phone_number_id: PHONE_NUMBER_ID },
          contacts: [{ wa_id: from, profile: { name } }],
          messages: [{ id, from, timestamp: String(Math.floor(sentAt / 1000)), type: "text", text: { body } }],
        },
      }],
    }],
  };
}

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to run WhatsApp safety tests against ${databaseUrl}`);
  admin = postgres(databaseUrl, { max: 1, onnotice: () => {} });
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const [org] = await admin<{ id: string }[]>`select id from organizations where key = 'plu-dev'`;
  devOrg = org.id;
  await admin`select set_config('app.current_org', ${devOrg}, false)`;
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;

  const passwordHash = await bcrypt.hash("test-password", 4);
  let [role] = await db.select().from(roles).where(eq(roles.code, "owner")).limit(1);
  if (!role) [role] = await globalRoles(["owner"]);
  const email = "wa-safety-owner@m1.plu";
  let [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user) [user] = await db.insert(users).values({ email, name: "Safety Owner", passwordHash }).returning();
  await db.insert(userRoles).values({ userId: user.id, roleId: role.id }).onConflictDoNothing();
  await db.insert(organizationMemberships).values({ organizationId: devOrg, userId: user.id }).onConflictDoNothing();
  owner = {
    userId: user.id,
    email,
    name: "Safety Owner",
    roles: ["owner"],
    organizationId: devOrg,
    organizationName: "PLU",
    synthetic: true,
    grants: TENANT_GRANTS.owner.map(([resource, action]) => `${resource}:${action}`),
  };
});

afterAll(async () => {
  await admin?.end({ timeout: 5 });
});

beforeEach(() => {
  vi.stubEnv("WHATSAPP_RECEIVE_ENABLED", "true");
  vi.stubEnv("WHATSAPP_ORDER_INTAKE_ENABLED", "false");
  vi.stubEnv("WHATSAPP_GROK_ENABLED", "false");
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", PHONE_NUMBER_ID);
  vi.stubEnv("META_APP_SECRET", "safety-secret");
  vi.stubEnv("WEBHOOK_VERIFY_TOKEN", "safety-verify");
  vi.stubEnv("WHATSAPP_ORGANIZATION_KEY", "plu-dev");
  vi.stubEnv("EXTRACTION_ONLY_MODE", "");
  // Every switch that previously allowed autonomous behaviour is on; extraction-only must still win.
  vi.stubEnv("WHATSAPP_AUTO_TICKET_ENABLED", "true");
  vi.stubEnv("AI_EXTRACTION_ENABLED", "true");
  vi.stubEnv("AI_TICKET_POPULATION_ENABLED", "true");
  vi.stubEnv("AI_AUTO_REPLY_ENABLED", "true");
  vi.stubEnv("AI_COPILOT_ENABLED", "true");
  vi.stubEnv("GROQ_ENABLED", "true");
  vi.stubEnv("GROQ_API_KEY", "not-a-real-key");
  vi.stubEnv("WHATSAPP_ENABLED", "true");
  vi.stubEnv("WHATSAPP_MANUAL_REPLY_ENABLED", "true");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "not-a-real-token");
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("persists an inbound message from an unknown sender without creating any business record or reply", async () => {
  const before = await counts();
  const from = `2010${Date.now().toString().slice(-8)}`;
  const messageId = `wamid.safety.unknown.${Date.now()}`;
  const result = await receiveWhatsAppWebhook(inbound(messageId, from, "I need a bouquet delivery tomorrow in Cairo with budget 500 EGP"));
  expect(result.received).toBe(1);

  const after = await counts();
  expect(after).toEqual(before);
  expect(fetchSpy).not.toHaveBeenCalled();

  const [stored] = await admin<{ id: string; conversation_id: string; direction: string }[]>`select id, conversation_id, direction from messages where external_ref = ${messageId}`;
  expect(stored.direction).toBe("in");
  const [conversation] = await admin<{ customer_id: string | null; handling_mode: string }[]>`select customer_id, handling_mode from conversations where id = ${stored.conversation_id}`;
  expect(conversation.customer_id).toBeNull();
  const [job] = await admin<{ status: string; ticket_id: string | null; adapter_key: string; extracted_json: Record<string, string> }[]>`
    select status, ticket_id, adapter_key, extracted_json from ticket_extraction_jobs where message_id = ${stored.id}`;
  expect(job.status).toBe("staged");
  expect(job.ticket_id).toBeNull();
  expect(job.adapter_key).toBe("rules");
  expect(job.extracted_json.request_type).toBe("bouquet");
  expect(job.extracted_json["match.customer_id"]).toBeUndefined();

  const replay = await receiveWhatsAppWebhook(inbound(messageId, from, "duplicate delivery"));
  expect(replay.received).toBe(0);
  expect(await counts()).toEqual(before);
});

it("matches a known customer by phone without modifying the customer or linking the conversation", async () => {
  const phone = `2011${Date.now().toString().slice(-8)}`;
  const [known] = await admin<{ id: string }[]>`
    insert into customers (organization_id, display_name, phone, phone_normalized)
    values (${devOrg}, 'Known Safety Customer', ${`+${phone}`}, ${`+${phone}`}) returning id`;
  const [customerBefore] = await admin`select * from customers where id = ${known.id}`;
  const before = await counts();

  const messageId = `wamid.safety.known.${Date.now()}`;
  const result = await receiveWhatsAppWebhook(inbound(messageId, phone, "Please change my order to red roses", "Different Profile Name"));
  expect(result.received).toBe(1);

  expect(await counts()).toEqual(before);
  expect(fetchSpy).not.toHaveBeenCalled();
  const [customerAfter] = await admin`select * from customers where id = ${known.id}`;
  expect(customerAfter).toEqual(customerBefore);

  const [stored] = await admin<{ id: string; conversation_id: string }[]>`select id, conversation_id from messages where external_ref = ${messageId}`;
  const [conversation] = await admin<{ customer_id: string | null }[]>`select customer_id from conversations where id = ${stored.conversation_id}`;
  expect(conversation.customer_id).toBeNull();
  const [job] = await admin<{ extracted_json: Record<string, string>; ticket_id: string | null }[]>`select extracted_json, ticket_id from ticket_extraction_jobs where message_id = ${stored.id}`;
  expect(job.ticket_id).toBeNull();
  expect(job.extracted_json["match.customer_id"]).toBe(known.id);
  expect(job.extracted_json["match.basis"]).toBe("phone");
});

it("rejects AI handling modes, AI suggestions and AI dispatch while preserving human handling", async () => {
  const messageId = `wamid.safety.ai.${Date.now()}`;
  await receiveWhatsAppWebhook(inbound(messageId, `2012${Date.now().toString().slice(-8)}`, "hello"));
  const [stored] = await admin<{ conversation_id: string }[]>`select conversation_id from messages where external_ref = ${messageId}`;
  const conversationId = stored.conversation_id;
  const version = async () => (await admin<{ v: number }[]>`select assignment_version as v from conversations where id = ${conversationId}`)[0].v;

  for (const mode of ["ai_handling", "ai_copilot"]) {
    const rejected = await setHandlingMode(owner, conversationId, mode, await version());
    expect(rejected).toEqual({ ok: false, error: "That handling mode is not available." });
  }
  const human = await setHandlingMode(owner, conversationId, "human_handling", await version());
  expect(human.ok).toBe(true);

  const suggestion = await queueAiSuggestion(owner, conversationId);
  expect(suggestion.ok).toBe(false);

  // A legacy pending job (from before Milestone 1) cannot be dispatched either.
  await admin`update conversations set handling_mode = 'ai_handling' where id = ${conversationId}`;
  const [legacy] = await admin<{ id: string }[]>`
    insert into ai_dispatch_jobs (organization_id, conversation_id, expected_ownership_version, status, suggestion_body, adapter_key, created_by)
    values (${devOrg}, ${conversationId}, ${await version()}, 'pending', 'legacy suggestion', 'fake', ${owner.userId})
    returning id`;
  const outboundBefore = (await counts())["messages.out"];
  const dispatched = await dispatchPendingAiJob(owner, legacy.id, true);
  expect(dispatched.ok).toBe(false);
  expect((await counts())["messages.out"]).toBe(outboundBefore);
  const [job] = await withTenant(owner, () => currentDb().select().from(aiDispatchJobs).where(and(eq(aiDispatchJobs.id, legacy.id))));
  expect(job.status).toBe("pending");
  expect(fetchSpy).not.toHaveBeenCalled();
  await admin`update conversations set handling_mode = 'human_handling' where id = ${conversationId}`;
  expect(await withTenant(owner, () => currentDb().select().from(conversations).where(eq(conversations.id, conversationId)))).toHaveLength(1);
});

it("shows the latest message as the inbox preview", async () => {
  const from = `2013${Date.now().toString().slice(-8)}`;
  await receiveWhatsAppWebhook(inbound(`wamid.safety.preview.1.${Date.now()}`, from, "first message", "Preview Sender", Date.now() - 60_000));
  await receiveWhatsAppWebhook(inbound(`wamid.safety.preview.2.${Date.now()}`, from, "latest preview text", "Preview Sender"));
  const listed = await listInbox(owner, { view: "all", q: from });
  expect(listed).not.toBeNull();
  const row = listed!.rows.find((item) => item.conversation.subject.includes(from));
  expect(row?.preview).toBe("latest preview text");
});

it("queues Grok after receiving WhatsApp, deduplicates replay and exports the scoped order request", async () => {
  vi.stubEnv("WHATSAPP_ORDER_INTAKE_ENABLED", "true");
  vi.stubEnv("WHATSAPP_GROK_ENABLED", "true");
  vi.stubEnv("XAI_API_KEY", "synthetic-key");
  vi.stubEnv("XAI_MODEL", "test-model");
  const timestamp = Date.now();
  const from = `2014${timestamp.toString().slice(-8)}`;
  const messageId = `wamid.safety.grok.${timestamp}`;
  const body = "I need a bouquet for our company";
  const payload = inbound(messageId, from, body);
  const before = await counts();
  expect((await receiveWhatsAppWebhook(payload)).received).toBe(1);
  expect((await receiveWhatsAppWebhook(payload)).received).toBe(0);
  expect(fetchSpy).not.toHaveBeenCalled();
  const [stored] = await admin<{ conversation_id: string }[]>`select conversation_id from messages where external_ref = ${messageId}`;
  const orders = () => admin<{ department: string; customer_kind: string; status: string; requested_product: string }[]>`
    select department, customer_kind, status, requested_product from whatsapp_order_requests where conversation_id = ${stored.conversation_id}`;
  expect(await orders()).toHaveLength(0);

  fetchSpy.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: JSON.stringify({
    intent: "order_request", department: "Flowers", customer_kind: "business", product: "A bouquet",
    quantity: "", delivery_date: "", city: "", budget: "", budget_currency: "", summary: "Business bouquet request.",
  }) } }] }));
  expect(await processNextGrokIntake(devOrg)).toBe(true);
  expect(await processNextGrokIntake(devOrg)).toBe(false);
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  expect(await orders()).toEqual([{ department: "Flowers", customer_kind: "business", status: "requested", requested_product: "A bouquet" }]);
  expect(await counts()).toEqual(before);

  const report = await makeInboxWorkbook(owner, stored.conversation_id);
  expect(report.status).toBe(200);
  const workbook = new ExcelJS.Workbook();
  if (report.status !== 200 || !report.bytes) throw new Error("Missing inbox workbook");
  await workbook.xlsx.load(new Uint8Array(report.bytes).buffer);
  expect(workbook.getWorksheet("Messages")?.getCell("F2").value).toBe(body);
  expect(workbook.getWorksheet("Extraction")?.getCell("C2").value).toBe("grok:test-model");
  expect(workbook.getWorksheet("Order requests")?.getCell("I2").value).toBe("");
  expect((await makeInboxWorkbook({ ...owner, grants: owner.grants.filter((grant) => grant !== "crm.conversations:export") }, stored.conversation_id)).status).toBe(403);
});

it("keeps the message and stages a request using local rules when Grok is unavailable", async () => {
  vi.stubEnv("WHATSAPP_ORDER_INTAKE_ENABLED", "true");
  vi.stubEnv("WHATSAPP_GROK_ENABLED", "true");
  vi.stubEnv("XAI_API_KEY", "synthetic-key");
  const timestamp = Date.now();
  const id = `wamid.safety.grok-failure.${timestamp}`;
  await receiveWhatsAppWebhook(inbound(id, `2015${timestamp.toString().slice(-8)}`, "عايزه بوكيه بكره"));
  fetchSpy.mockResolvedValueOnce(new Response("", { status: 503 }));
  expect(await processNextGrokIntake(devOrg)).toBe(true);
  const [row] = await admin<{ adapter_key: string; error_text: string; status: string }[]>`
    select j.adapter_key,j.error_text,r.status from ticket_extraction_jobs j
    join whatsapp_order_requests r on r.source_message_id=j.message_id where j.external_message_ref=${id}`;
  expect(row).toMatchObject({ adapter_key: "rules", status: "requested" });
  expect(row.error_text).toContain("Grok extraction failed");
});

it("allows a retry with the same idempotency key after WhatsApp rejects a send", async () => {
  const from = `2011${Date.now().toString().slice(-8)}`;
  const messageId = `wamid.safety.retry.${Date.now()}`;
  expect((await receiveWhatsAppWebhook(inbound(messageId, from, "Please call me back"))).received).toBe(1);
  const [stored] = await admin<{ conversation_id: string }[]>`select conversation_id from messages where external_ref = ${messageId}`;
  let [employee] = await admin<{ id: string }[]>`select id from employees where user_id = ${owner.userId} and organization_id = ${devOrg}`;
  if (!employee) [employee] = await admin<{ id: string }[]>`insert into employees (organization_id, user_id, display_name) values (${devOrg}, ${owner.userId}, 'Safety Owner') returning id`;
  await admin`update conversations set assigned_employee_id = ${employee.id} where id = ${stored.conversation_id}`;
  await admin`update channels set connection_state = 'connected' where key = 'whatsapp' and organization_id = ${devOrg}`;
  fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 190, message: "expired" } }), { status: 401 }));
  fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ messages: [{ id: `wamid.out.${Date.now()}` }] }), { status: 200 }));
  const input = { conversationId: stored.conversation_id, body: "We will call you shortly.", idempotencyKey: `retry-${Date.now()}` };
  const first = await sendWhatsAppReply(owner, input);
  expect(first.ok).toBe(false);
  const second = await sendWhatsAppReply(owner, input);
  expect(second).toMatchObject({ ok: true });
  expect((await sendWhatsAppReply(owner, input))).toMatchObject({ ok: false, error: "This message was already sent." });
});
