import { technicalSession } from "@/test/technical-session";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, expect, it } from "vitest";
import { hasGrant, type Session } from "@/server/access";
import { createMember, createTeam, setMemberActive } from "@/server/admin/directory";
import { claimNextJob, enqueueJob, finishJob } from "@/server/jobs/queue";
import { generateTemporaryPassword } from "@/server/ops/passwords";
import { createCustomer, saveContact, updateCustomer } from "@/server/crm/customers";
import { writeCrmRow } from "@/server/crm/exchange";
import { assignConversation, createConversation, getConversation, inboxMetrics, listInbox, recordMessage } from "@/server/crm/inbox";
import { createLead, getLead } from "@/server/crm/leads";
import { createTicket, getTicket, listTickets, ticketBoard, ticketMetrics, ticketsForCustomer, updateTicket } from "@/server/crm/tickets";
import { createTicketTask } from "@/server/crm/tickets";
import { db, sql as appSql } from "@/server/db";
import { channels, customers, employees, messages, organizationMemberships, organizations, permissionGrants, roles, tickets, userRoles, users } from "@/server/db/schema";
import { TENANT_GRANTS } from "@/server/permissions";
import { currentDb, withTenant } from "@/server/tenant";

const databaseUrl = process.env.DATABASE_URL ?? "";
let devOrg = "";
let owner: Session;
let sales: Session;
let finance: Session;
let support: Session;
let lab: Session;
let salesEmployee = "";
let supportEmployee = "";

function person(userId: string, email: string, role: keyof typeof TENANT_GRANTS, organizationId: string): Session {
  return {
    userId, email, name: role, roles: [role], organizationId, organizationName: "PLU", synthetic: true,
    grants: TENANT_GRANTS[role].map(([resource, action]) => `${resource}:${action}`),
  };
}

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to run phase 05 tests against ${databaseUrl}`);
  const admin = postgres(databaseUrl, { max: 1 });
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const orgs = await admin<{ key: string; id: string }[]>`select key, id from organizations where key in ('plu-dev', 'isolation-lab')`;
  devOrg = orgs.find((org) => org.key === "plu-dev")?.id ?? "";
  const labOrg = orgs.find((org) => org.key === "isolation-lab")?.id ?? "";
  await admin`TRUNCATE TABLE
    notifications, internal_notes, message_attachments, messages, conversation_reads, conversation_events, ticket_events, ticket_conversation_links, tickets, conversations, identity_link_events, communication_identities,
    follow_ups, tasks, document_references, lead_stage_events, leads, saved_views,
    customer_activities, customer_external_refs, contacts, customers,
    employees, organization_memberships, permission_grants, user_roles, users, roles
    RESTART IDENTITY CASCADE`;
  await admin.end({ timeout: 5 });
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;
  const passwordHash = await bcrypt.hash("test-password", 4);
  const insertedRoles = await db.insert(roles).values([{ code: "owner" }, { code: "finance" }, { code: "sales" }, { code: "customer_support" }]).returning();
  const roleId = Object.fromEntries(insertedRoles.map((role) => [role.code, role.id]));
  const inserted = await db.insert(users).values([
    { email: "owner@phase05.plu", name: "Owner", passwordHash },
    { email: "finance@phase05.plu", name: "Finance", passwordHash },
    { email: "sales@phase05.plu", name: "Sales", passwordHash },
    { email: "support@phase05.plu", name: "Support", passwordHash },
  ]).returning();
  const byEmail = Object.fromEntries(inserted.map((user) => [user.email, user]));
  await db.insert(userRoles).values(["owner", "finance", "sales", "customer_support"].map((code) => ({ userId: byEmail[`${code === "customer_support" ? "support" : code}@phase05.plu`].id, roleId: roleId[code] })));
  await db.insert(organizationMemberships).values(["owner", "finance", "sales", "support"].map((code) => ({ organizationId: devOrg, userId: byEmail[`${code}@phase05.plu`].id })));
  await db.insert(permissionGrants).values((["owner", "finance", "sales", "customer_support"] as const).flatMap((code) => TENANT_GRANTS[code].map(([resource, action]) => ({ organizationId: devOrg, roleId: roleId[code], resource, action }))));
  await appSql`select set_config('app.current_org', ${labOrg}, false)`;
  await db.insert(organizationMemberships).values({ organizationId: labOrg, userId: byEmail["owner@phase05.plu"].id });
  await db.insert(permissionGrants).values(TENANT_GRANTS.owner.map(([resource, action]) => ({ organizationId: labOrg, roleId: roleId.owner, resource, action })));
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;
  const staff = await db.insert(employees).values([
    { organizationId: devOrg, userId: byEmail["sales@phase05.plu"].id, displayName: "Sales" },
    { organizationId: devOrg, userId: byEmail["support@phase05.plu"].id, displayName: "Support" },
  ]).returning();
  salesEmployee = staff[0].id;
  supportEmployee = staff[1].id;
  owner = person(byEmail["owner@phase05.plu"].id, "owner@phase05.plu", "owner", devOrg);
  finance = person(byEmail["finance@phase05.plu"].id, "finance@phase05.plu", "finance", devOrg);
  sales = person(byEmail["sales@phase05.plu"].id, "sales@phase05.plu", "sales", devOrg);
  support = person(byEmail["support@phase05.plu"].id, "support@phase05.plu", "customer_support", devOrg);
  lab = person(byEmail["owner@phase05.plu"].id, "owner@phase05.plu", "owner", labOrg);
}, 60_000);

afterAll(async () => {
  await appSql.end({ timeout: 5 });
});

it("records local communication and an independent ticket lifecycle", async () => {
  const lead = await createLead(owner, { title: "Desk arrangement", newCustomerName: "Noor", newCustomerEmail: "noor@example.com", assignedEmployeeId: salesEmployee });
  expect(lead.ok).toBe(true);
  if (!lead.ok) return;
  const detail = await getLead(owner, lead.id);
  const customerId = detail?.lead.customerId ?? "";
  expect((await saveContact(owner, { customerId, name: "Noor desk", email: "desk@example.com", phone: "+966500000001" })).ok).toBe(true);
  const duplicate = await withTenant(owner, async () => {
    const [row] = await currentDb().select().from(customers).where(eq(customers.id, customerId)).limit(1);
    await currentDb().insert(customers).values({ displayName: "Other Noor", email: row.email, emailNormalized: row.emailNormalized, phone: row.phone, phoneNormalized: row.phoneNormalized, createdBy: owner.userId });
    return true;
  });
  expect(duplicate).toBe(true);
  expect((await createLead(owner, { title: "Unclear", newCustomerName: "Noor again", newCustomerEmail: "noor@example.com" })).ok).toBe(false);

  const conversation = await createConversation(owner, { subject: "Delivery question", customerId });
  expect(conversation.ok).toBe(true);
  if (!conversation.ok) return;
  const incoming = await recordMessage(owner, { conversationId: conversation.id, direction: "in", body: "<script>alert(1)</script>" });
  const draft = await recordMessage(owner, { conversationId: conversation.id, direction: "out", body: "We will check the van.", draft: true });
  expect(incoming.ok && draft.ok).toBe(true);
  const opened = await getConversation(owner, conversation.id);
  const storedDraft = opened?.messages.find((message) => message.recordingState === "draft");
  expect(storedDraft?.externalDelivery).toBe("");
  expect(opened?.messages.some((message) => message.body.includes("<script>"))).toBe(true);
  const salesView = await getConversation(sales, conversation.id);
  expect(salesView).not.toBeNull();
  expect(salesView?.conversation.assignedEmployeeId ?? null).toBeNull();
  expect(await getConversation(lab, conversation.id)).toBeNull();
  const claimed = await assignConversation(sales, conversation.id, salesEmployee, opened?.conversation.assignmentVersion ?? 1);
  expect(claimed.ok).toBe(true);
  const assignedStale = await assignConversation(owner, conversation.id, supportEmployee, opened?.conversation.assignmentVersion ?? 1);
  expect(assignedStale.ok).toBe(false);
  const claimedVersion = claimed.ok ? (claimed.assignmentVersion ?? (opened?.conversation.assignmentVersion ?? 1)) : (opened?.conversation.assignmentVersion ?? 1);
  const assigned = await assignConversation(owner, conversation.id, supportEmployee, claimedVersion);
  expect(assigned.ok).toBe(true);
  const again = await assignConversation(owner, conversation.id, salesEmployee, opened?.conversation.assignmentVersion ?? 1);
  expect(again.ok).toBe(false);
  expect(await getConversation(support, conversation.id)).not.toBeNull();

  const firstTicket = await createTicket(owner, { subject: "Late vase", customerId, conversationId: conversation.id, priority: "normal" });
  const secondTicket = await createTicket(owner, { subject: "Separate request", customerId, priority: "low" });
  expect(firstTicket.ok && secondTicket.ok).toBe(true);
  if (!firstTicket.ok || !secondTicket.ok) return;
  const ticket = await getTicket(owner, firstTicket.id);
  expect((await updateTicket(owner, firstTicket.id, { priority: "high", version: ticket?.ticket.assignmentVersion ?? 1 })).ok).toBe(true);
  const afterPriority = await getTicket(owner, firstTicket.id);
  expect((await updateTicket(owner, firstTicket.id, { assignedEmployeeId: supportEmployee, version: afterPriority?.ticket.assignmentVersion ?? 1 })).ok).toBe(true);
  const afterAssign = await getTicket(owner, firstTicket.id);
  expect((await updateTicket(finance, firstTicket.id, { status: "progress", version: afterAssign?.ticket.assignmentVersion ?? 1 })).ok).toBe(false);
  expect((await updateTicket(owner, firstTicket.id, { status: "progress", version: afterAssign?.ticket.assignmentVersion ?? 1 })).ok).toBe(true);
  const working = await getTicket(owner, firstTicket.id);
  expect((await updateTicket(owner, firstTicket.id, { status: "resolved", version: working?.ticket.assignmentVersion ?? 1 })).ok).toBe(false);
  expect((await updateTicket(owner, firstTicket.id, { status: "resolved", summary: "Replacement sent.", version: working?.ticket.assignmentVersion ?? 1 })).ok).toBe(true);
  const resolved = await getTicket(owner, firstTicket.id);
  expect((await updateTicket(owner, firstTicket.id, { status: "reopened", reason: "The vase arrived cracked.", version: resolved?.ticket.assignmentVersion ?? 1 })).ok).toBe(true);
  expect((await createTicketTask(owner, firstTicket.id, "Call the workshop")).ok).toBe(true);
  const history = await getTicket(owner, firstTicket.id);
  expect(history?.events.filter((event) => event.kind === "status").length).toBeGreaterThan(2);
  expect((await ticketsForCustomer(owner, customerId)).length).toBe(2);
  const metrics = await ticketMetrics(owner);
  const stored = await withTenant(owner, () => currentDb().select({ n: sql<number>`count(*)::int` }).from(tickets));
  expect(metrics?.open).toBeGreaterThan(0);
  expect(stored[0]?.n).toBe(2);
  expect(await listTickets(finance, {})).toBeNull();
  expect(hasGrant(finance, "crm.tickets", "export")).toBe(false);
  expect(hasGrant(support, "finance.invoices", "read")).toBe(false);

  const imported = await writeCrmRow(owner, "ticket", { subject: "Imported case", customer_id: customerId, priority: "normal" }, "create");
  expect(imported).toBeTruthy();
  const messageId = await writeCrmRow(owner, "message", { conversation_id: conversation.id, direction: "in", body: "Historical note", external_ref: "SRC-1" }, "create");
  expect(messageId).toBeTruthy();
  await expect(writeCrmRow(owner, "message", { conversation_id: conversation.id, direction: "in", body: "Again", external_ref: "SRC-1" }, "create")).rejects.toThrow(/already recorded/);
  const importedMessage = await withTenant(owner, () => currentDb().select().from(messages).where(eq(messages.externalRef, "SRC-1")));
  expect(importedMessage[0]?.externalDelivery).toBe("");
  expect(importedMessage[0]?.provenance).toContain("Historical import");
  const inbox = await inboxMetrics(owner);
  expect(inbox?.open).toBeGreaterThan(0);
  expect((await listInbox(owner, { q: "Delivery" }))?.total).toBe(1);
});

it("lists a thousand conversations without loading every message", async () => {
  const started = Date.now();
  await withTenant(owner, async () => {
    const [customer] = await currentDb().select().from(customers).limit(1);
    const [channel] = await currentDb().select().from(channels).where(eq(channels.key, "local")).limit(1);
    await currentDb().execute(sql`
      insert into conversations (organization_id, business_number, channel_id, customer_id, subject, status)
      select ${devOrg}, 'CN-P' || lpad(g::text, 5, '0'), ${channel.id}, ${customer.id}, 'Bench ' || g, 'open'
      from generate_series(1, 1000) g
    `);
    await currentDb().execute(sql`
      insert into messages (organization_id, conversation_id, direction, recording_state, body, provenance)
      select c.organization_id, c.id, 'in', 'recorded', 'Bench message ' || g, 'Benchmark fixture'
      from conversations c
      join generate_series(1, 10) g on true
      where c.business_number like 'CN-P%'
    `);
    await currentDb().execute(sql`
      insert into tickets (organization_id, ticket_number, customer_id, subject, status, priority)
      select ${devOrg}, 'TK-P' || lpad(g::text, 5, '0'), ${customer.id}, 'Bench ticket ' || g, 'open', 'normal'
      from generate_series(1, 1000) g
    `);
  });
  const listStarted = Date.now();
  const listed = await listInbox(owner, { q: "Bench 12" });
  const listMs = Date.now() - listStarted;
  const openStarted = Date.now();
  const opened = listed?.rows[0] ? await getConversation(owner, listed.rows[0].conversation.id) : null;
  const openMs = Date.now() - openStarted;
  const ticketStarted = Date.now();
  const found = await listTickets(owner, { q: "Bench ticket 12" });
  const ticketMs = Date.now() - ticketStarted;
  const boardStarted = Date.now();
  const board = await ticketBoard(owner, {});
  const boardMs = Date.now() - boardStarted;
  const unreadStarted = Date.now();
  const unread = await inboxMetrics(owner);
  const unreadMs = Date.now() - unreadStarted;
  const dashStarted = Date.now();
  const dash = await ticketMetrics(owner);
  const dashMs = Date.now() - dashStarted;
  console.log(`PHASE05_BENCH setup=${Date.now() - started} list=${listMs} open=${openMs} tickets=${ticketMs} board=${boardMs} unread=${unreadMs} dashboard=${dashMs} inbox=${listed?.total} unreadCount=${unread?.unread} openTickets=${dash?.open} messages=${opened?.messages.length} boardRows=${board?.rows.length}`);
  expect(listed?.rows.length).toBeGreaterThan(0);
  expect((opened?.messages.length ?? 0) <= 50).toBe(true);
  expect(found?.total).toBeGreaterThan(0);
  expect((board?.rows.length ?? 0) <= 500 * 8).toBe(true);
  expect(listMs).toBeLessThan(5000);
  expect(ticketMs).toBeLessThan(5000);
});

it("rejects a stale customer save, a conflicting repeat, and the last owner", async () => {
  const created = await createCustomer(owner, { displayName: "Versioned guest", idempotencyKey: "guest-once" });
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  const replay = await createCustomer(owner, { displayName: "Versioned guest", idempotencyKey: "guest-once" });
  expect(replay.ok && replay.id).toBe(created.id);
  expect((await createCustomer(owner, { displayName: "Different guest", idempotencyKey: "guest-once" })).ok).toBe(false);
  expect((await updateCustomer(owner, created.id, { displayName: "Versioned guest revised", expectedVersion: 1 })).ok).toBe(true);
  const stale = await updateCustomer(owner, created.id, { displayName: "Lost edit", expectedVersion: 1 });
  expect(stale.ok).toBe(false);
  expect((await setMemberActive(owner, owner.userId, false)).ok).toBe(false);
  await withTenant(owner, async () => {
    await currentDb().update(organizations).set({ activeUserLimit: 4 }).where(eq(organizations.id, devOrg));
  });
  expect((await createMember(owner, { name: "Extra", email: "extra@phase05.plu", password: "test-password", roleCode: "sales" })).ok).toBe(false);
  expect(generateTemporaryPassword()).toHaveLength(20);
  const jobKey = `phase06-${Date.now()}`;
  const queued = await enqueueJob(technicalSession(owner), "finance.recalculate", jobKey);
  expect(queued.ok).toBe(true);
  if (!queued.ok) return;
  const jobReplay = await enqueueJob(technicalSession(owner), "finance.recalculate", jobKey);
  expect(jobReplay.ok && jobReplay.id).toBe(queued.id);
  const claimed = await claimNextJob(devOrg);
  expect(claimed?.id).toBe(queued.id);
  if (claimed) await finishJob(devOrg, claimed.id, "cancelled", "", claimed.fence_token);
  expect((await createTeam(owner, `Desk ${Date.now()}`)).ok).toBe(true);
});
