import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Session } from "../access";
import { appDatabaseUrl, sql as appSql } from "../db";
import { channels, conversations, customers, externalOrderRefs, integrationOutbox, messages, whatsappOrderRequests } from "../db/schema";
import { currentDb, withOrganization } from "../tenant";
import { listWhatsAppOrderRequests, reviewWhatsAppOrderRequest, syncWhatsAppOrderDraft } from "./whatsapp-orders";

const stamp = randomUUID();
const orgId = randomUUID();
const otherOrgId = randomUUID();
const flowersId = randomUUID();
const eventsId = randomUUID();
const employeeId = randomUUID();
const users = { owner: randomUUID(), sales: randomUUID(), manager: randomUUID(), visitor: randomUUID() };
const baseGrants = ["sales.orders:read", "crm.conversations:read", "crm.messages:read"];
let admin: ReturnType<typeof postgres> | undefined;

function session(user: keyof typeof users, organizationId = orgId): Session {
  const extra = user === "owner" ? ["sales.orders:write", "crm.conversations:tenant", "crm.leads:tenant"]
    : user === "sales" ? ["sales.orders:write"]
      : user === "manager" ? ["crm.conversations:department", "crm.leads:department"] : [];
  return {
    userId: users[user], email: `${user}-${stamp}@whatsapp-order.test`, name: user, roles: [user],
    organizationId, organizationName: "WhatsApp order test", synthetic: true,
    grants: user === "visitor" ? ["crm.conversations:read"] : [...baseGrants, ...extra],
  };
}

beforeAll(async () => {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  if ([databaseUrl, appDatabaseUrl()].some((value) => !value || new URL(value).pathname !== "/plu_test")) {
    throw new Error("WhatsApp order integration tests require isolated plu_test URLs for both database roles.");
  }
  admin = postgres(databaseUrl, { max: 1 });
  const [identity] = await admin<{ database: string }[]>`select current_database() as database`;
  if (identity.database !== "plu_test") throw new Error("Refusing to migrate a non-test database.");
  const db = drizzle(admin);
  // Serialize this suite's bootstrap if launched twice against the same isolated database.
  await admin`select pg_advisory_lock(230023)`;
  try {
    await migrate(db, { migrationsFolder: "drizzle" });
  } finally {
    await admin`select pg_advisory_unlock(230023)`;
  }
  await admin.begin(async (tx) => {
    await tx`insert into organizations (id, key, name) values
      (${orgId}, ${`wa-request-${stamp}`}, 'Order test'), (${otherOrgId}, ${`wa-request-other-${stamp}`}, 'Other order test')`;
    await tx`insert into roles (code, label) values ('owner', 'Owner') on conflict do nothing`;
    for (const actor of Object.keys(users) as (keyof typeof users)[]) {
      await tx`insert into users (id, email, name, password_hash) values (${users[actor]}, ${session(actor).email}, ${actor}, 'not-used')`;
      await tx`insert into user_roles (user_id, role_id) select ${users[actor]}, id from roles where code = 'owner'`;
    }
    for (const tenantId of [orgId, otherOrgId]) {
      await tx`select set_config('app.current_org', ${tenantId}, true)`;
      await tx`insert into permission_grants (organization_id, role_id, resource, action)
        select ${tenantId}, id, 'sales.orders', 'read' from roles where code = 'owner'`;
      for (const id of Object.values(users)) {
        await tx`insert into organization_memberships (organization_id, user_id) values (${tenantId}, ${id})`;
      }
    }
    await tx`select set_config('app.current_org', ${orgId}, true)`;
    await tx`insert into departments (id, organization_id, key, name) values
      (${flowersId}, ${orgId}, 'flowers', 'Flowers'), (${eventsId}, ${orgId}, 'events', 'Events')`;
    await tx`insert into employees (id, organization_id, user_id, department_id, display_name)
      values (${employeeId}, ${orgId}, ${users.manager}, ${flowersId}, 'Flowers manager'),
      (${randomUUID()}, ${orgId}, ${users.sales}, ${flowersId}, 'Sales staff')`;
  });
}, 60_000);

afterAll(async () => {
  await admin?.end({ timeout: 5 });
  await appSql.end({ timeout: 5 });
});

async function thread(options: { tenant?: string; department?: string; channel?: string; customerId?: string; assigned?: string } = {}) {
  const tenant = options.tenant ?? orgId;
  return withOrganization(tenant, async () => {
    const channel = options.channel ?? "whatsapp";
    await currentDb().insert(channels).values({ key: channel, name: channel, channelType: channel }).onConflictDoNothing();
    const [existing] = await currentDb().select({ id: channels.id }).from(channels).where(eq(channels.key, channel));
    const [created] = await currentDb().insert(conversations).values({
      channelId: existing.id, businessNumber: `WA-TEST-${randomUUID()}`, departmentId: options.department,
      assignedEmployeeId: options.assigned, customerId: options.customerId,
    }).returning();
    return created.id;
  });
}

const sentAt = new Date("2026-12-01T10:00:00Z");
async function inbound(conversationId: string, options: { id?: string; direction?: string; tenant?: string; date?: Date } = {}) {
  return withOrganization(options.tenant ?? orgId, async () => {
    const [row] = await currentDb().insert(messages).values({
      id: options.id, conversationId, direction: options.direction ?? "in", createdAt: options.date ?? sentAt,
    }).returning({ id: messages.id });
    return row.id;
  });
}

function apply(conversationId: string, messageId: string, fields: Record<string, string>, options: { tenant?: string; customerId?: string } = {}) {
  const organizationId = options.tenant ?? orgId;
  return withOrganization(organizationId, () => syncWhatsAppOrderDraft({
    organizationId, conversationId, messageId, fields, customerId: options.customerId, adapterKey: "test-extraction",
  }));
}

async function requestsFor(conversationId: string) {
  return (await listWhatsAppOrderRequests(session("owner")))?.filter((row) => row.conversationId === conversationId) ?? [];
}

it("creates only from valid WhatsApp order intent and deduplicates concurrent retries", async () => {
  const [customer] = await withOrganization(orgId, () => currentDb().insert(customers)
    .values({ displayName: "Venue", kind: "business" }).returning());
  const conversation = await thread({ customerId: customer.id });
  const other = await thread({ channel: "local" });
  const source = await inbound(conversation);
  const outbound = await inbound(conversation, { direction: "out" });
  const localMessage = await inbound(other);
  await apply(conversation, source, { intent: "greeting" });
  await apply(conversation, outbound, { intent: "order_request" });
  await apply(conversation, localMessage, { intent: "order_request" });
  await apply(other, localMessage, { intent: "order_request" });
  expect(await requestsFor(conversation)).toEqual([]);
  expect(await requestsFor(other)).toEqual([]);

  await Promise.all(Array.from({ length: 5 }, () => apply(conversation, source, {
    intent: "order_request", department: "Unrecognized", customer_kind: "individual", product: "Fresh roses", sku: "INVENTED",
  })));
  const rows = await requestsFor(conversation);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    sourceMessageId: source, latestMessageId: source, customerId: customer.id, customerKind: "business",
    requestedProduct: "Fresh roses", department: null, reviewedProductReference: null, recordVersion: 1, status: "requested",
  });
  const untouched = await withOrganization(orgId, async () => [
    await currentDb().select().from(externalOrderRefs),
    await currentDb().select().from(integrationOutbox),
  ]);
  expect(untouched).toEqual([[], []]);
});

it("enriches only from newer sources and uses receipt order for equal timestamps", async () => {
  const conversation = await thread();
  const [smallerId, largerId] = [randomUUID(), randomUUID()].sort();
  const first = await inbound(conversation, { id: largerId });
  const later = await inbound(conversation, { id: smallerId });
  const deliveredLate = await inbound(conversation, { date: new Date(sentAt.getTime() - 1_000) });
  await apply(conversation, first, { intent: "order_request", city: "Cairo", product: "Roses", quantity: "5" });
  await apply(conversation, later, { intent: "follow_up", product: "Tulips", quantity: "12 stems", department: "Flowers", budget_currency: "EGP" });
  await apply(conversation, first, { intent: "order_request", product: "Old retry" });
  await apply(conversation, deliveredLate, { intent: "order_request", product: "Old provider message" });
  await apply(conversation, later, { intent: "order_request", product: "Same-source retry" });
  const [row] = await requestsFor(conversation);
  expect(row).toMatchObject({
    sourceMessageId: first, latestMessageId: later, requestedProduct: "Tulips", quantity: "12 stems", city: "Cairo",
    budgetCurrency: "EGP", department: "Flowers", recordVersion: 2,
  });
});

it("keeps the newest draft details when different source jobs race", async () => {
  const conversation = await thread();
  const older = await inbound(conversation);
  const newer = await inbound(conversation);
  await Promise.all([
    apply(conversation, newer, { intent: "order_request", product: "Newest" }),
    apply(conversation, older, { intent: "order_request", product: "Older" }),
  ]);
  expect(await requestsFor(conversation)).toMatchObject([{ latestMessageId: newer, requestedProduct: "Newest" }]);
});

it("records explicit decisions, fences off pending messages and allows a new request in the same thread", async () => {
  const conversation = await thread();
  const source = await inbound(conversation);
  const pending = await inbound(conversation);
  await apply(conversation, source, { intent: "order_request", customer_kind: "business", department: "Flowers", product: "Bouquet" });
  const [row] = await requestsFor(conversation);
  const review = { id: row.id, expectedVersion: row.recordVersion, decision: "reviewed", customerKind: "individual", department: "Other" };
  expect((await reviewWhatsAppOrderRequest(session("owner"), review)).ok).toBe(false);
  expect((await reviewWhatsAppOrderRequest(session("owner"), { ...review, expectedVersion: 99, productReference: "Catalogue name verified" })).ok).toBe(false);
  expect((await reviewWhatsAppOrderRequest(session("owner"), { ...review, productReference: "Catalogue name verified" })).ok).toBe(true);

  await apply(conversation, pending, { intent: "order_request", department: "Events", product: "Delayed extraction" });
  await apply(conversation, source, { intent: "order_request", product: "Retry" });
  expect(await requestsFor(conversation)).toMatchObject([{
    id: row.id, status: "reviewed", department: "Other", customerKind: "individual", latestMessageId: source,
    reviewedProductReference: "Catalogue name verified", closedThroughMessageId: pending,
  }]);

  const next = await inbound(conversation);
  await apply(conversation, next, { intent: "order_request", product: "Next order" });
  const results = await requestsFor(conversation);
  expect(results).toHaveLength(2);
  expect(results.find((item) => item.sourceMessageId === next)).toMatchObject({ status: "requested", requestedProduct: "Next order" });
  expect((await listWhatsAppOrderRequests(session("owner"), { status: "reviewed", department: "Other", customerKind: "individual" }))?.map((item) => item.id)).toContain(row.id);
});

it("enforces tenant, department, assignee, and review-grant boundaries", async () => {
  const flower = await thread({ department: flowersId, assigned: employeeId });
  const event = await thread({ department: eventsId });
  const foreign = await thread({ tenant: otherOrgId });
  await apply(flower, await inbound(flower), { intent: "order_request", department: "Events" });
  await apply(event, await inbound(event), { intent: "order_request", department: "Flowers" });
  await apply(foreign, await inbound(foreign, { tenant: otherOrgId }), { intent: "order_request" }, { tenant: otherOrgId });
  const managerRows = await listWhatsAppOrderRequests(session("manager"));
  const salesRows = await listWhatsAppOrderRequests(session("sales"));
  expect(managerRows?.map((row) => row.conversationId)).toContain(flower);
  expect(managerRows?.map((row) => row.conversationId)).not.toContain(event);
  expect(salesRows?.map((row) => row.conversationId)).not.toContain(flower);
  expect(salesRows?.map((row) => row.conversationId)).toContain(event);
  expect(await listWhatsAppOrderRequests(session("visitor"))).toBeNull();
  expect((await listWhatsAppOrderRequests(session("owner")))?.map((row) => row.conversationId)).not.toContain(foreign);
  expect((await listWhatsAppOrderRequests(session("owner", otherOrgId)))?.map((row) => row.conversationId)).toContain(foreign);
  const [row] = await requestsFor(flower);
  expect((await reviewWhatsAppOrderRequest(session("manager"), { id: row.id, expectedVersion: row.recordVersion, decision: "closed" })).ok).toBe(false);
  expect((await reviewWhatsAppOrderRequest(session("sales"), { id: row.id, expectedVersion: row.recordVersion, decision: "closed" })).ok).toBe(false);
  expect((await reviewWhatsAppOrderRequest(session("owner"), { id: row.id, expectedVersion: row.recordVersion, decision: "closed" })).ok).toBe(true);
});

it("keeps request writes in the caller's transaction and applies RLS", async () => {
  const conversationId = await thread();
  const messageId = await inbound(conversationId);
  await expect(withOrganization(orgId, async () => {
    await syncWhatsAppOrderDraft({ organizationId: orgId, conversationId, messageId, fields: { intent: "order_request" }, adapterKey: "test" });
    expect(await currentDb().select().from(whatsappOrderRequests).where(eq(whatsappOrderRequests.conversationId, conversationId))).toHaveLength(1);
    throw new Error("test rollback");
  })).rejects.toThrow("test rollback");
  expect(await requestsFor(conversationId)).toHaveLength(0);
  await apply(conversationId, messageId, { intent: "order_request" });
  const count = await withOrganization(otherOrgId, () => currentDb().select({ count: sql<number>`count(*)::int` })
    .from(whatsappOrderRequests).where(eq(whatsappOrderRequests.conversationId, conversationId)));
  expect(count).toEqual([{ count: 0 }]);
});
