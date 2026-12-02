import { and, asc, desc, eq, ilike, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { customFields } from "./customers";
import { getCustomer } from "./customers";
import {
  channels,
  communicationIdentities,
  conversationCounters,
  conversationEvents,
  conversationReads,
  conversationStatuses,
  conversations,
  customerActivities,
  customers,
  employees,
  identityLinkEvents,
  messages,
  notifications,
} from "../db/schema";
import { finishIdempotency, noteChange, reserveIdempotency } from "../ops/changes";
import { currentDb, withTenant } from "../tenant";

const PAGE = 25;

async function actorEmployee(session: Session) {
  const [employee] = await currentDb().select().from(employees).where(eq(employees.userId, session.userId)).limit(1);
  return employee ?? null;
}

async function conversationScope(session: Session) {
  if (hasGrant(session, "crm.conversations", "tenant")) return undefined;
  const employee = await actorEmployee(session);
  if (!employee) return sql`false`;
  if (hasGrant(session, "crm.conversations", "department") && employee.departmentId) {
    return or(eq(conversations.assignedEmployeeId, employee.id), eq(conversations.departmentId, employee.departmentId));
  }
  return eq(conversations.assignedEmployeeId, employee.id);
}

function canRead(session: Session) {
  return Boolean(session.organizationId) && hasGrant(session, "crm.conversations", "read");
}

async function nextConversationNumber(organizationId: string) {
  await currentDb().insert(conversationCounters).values({ organizationId, nextValue: 1 }).onConflictDoUpdate({
    target: conversationCounters.organizationId,
    set: { nextValue: sql`${conversationCounters.nextValue} + 1` },
  });
  const [row] = await currentDb().select().from(conversationCounters).where(eq(conversationCounters.organizationId, organizationId)).limit(1);
  return `CN-${String(row?.nextValue ?? 1).padStart(5, "0")}`;
}

async function notify(session: Session, userId: string | null, kind: string, recordId: string, body: string, version: number) {
  if (!userId || userId === session.userId) return;
  const [employee] = await currentDb().select({ userId: employees.userId }).from(employees).where(eq(employees.id, userId)).limit(1);
  if (!employee?.userId) return;
  await currentDb().insert(notifications).values({
    userId: employee.userId,
    kind,
    recordType: "conversation",
    recordId,
    body,
    dedupeKey: `${kind}:${recordId}:${employee.userId}:${version}`,
  }).onConflictDoNothing();
}

export async function listChannels(session: Session) {
  if (!session.organizationId || !hasGrant(session, "crm.channels", "read")) return [];
  return withTenant(session, () => currentDb().select().from(channels).orderBy(asc(channels.name)));
}

export async function createConversation(session: Session, input: { subject: string; customerId?: string; channelId?: string; departmentId?: string; priority?: string; participantKey?: string; idempotencyKey?: string }) {
  if (!session.organizationId || !hasGrant(session, "crm.conversations", "write")) return { ok: false as const, error: "Forbidden" };
  const subject = input.subject.trim();
  if (!subject) return { ok: false as const, error: "Enter a subject." };
  return withTenant(session, async () => {
    const channelRows = await currentDb().select().from(channels).where(eq(channels.channelType, "local"));
    const channel = input.channelId ? channelRows.find((row) => row.id === input.channelId) ?? (await currentDb().select().from(channels).where(eq(channels.id, input.channelId)).limit(1))[0] : channelRows[0];
    if (!channel || channel.connectionState !== "local" || !channel.enabled) return { ok: false as const, error: "Only the local recorded channel can be used. Other channels are disconnected." };
    if (input.customerId) {
      const allowed = await getCustomer(session, input.customerId);
      if (!allowed) return { ok: false as const, error: "Choose a customer you can access." };
    }
    let identityId: string | null = null;
    if (input.participantKey?.trim()) {
      const [identity] = await currentDb().insert(communicationIdentities).values({
        channelId: channel.id,
        customerId: input.customerId || null,
        participantKey: input.participantKey.trim(),
        displayLabel: input.participantKey.trim(),
        matchStatus: input.customerId ? "linked" : "unresolved",
        sourceNote: "Entered while recording a conversation.",
      }).onConflictDoNothing().returning();
      if (identity) identityId = identity.id;
      else {
        const [existing] = await currentDb().select().from(communicationIdentities).where(and(eq(communicationIdentities.channelId, channel.id), eq(communicationIdentities.participantKey, input.participantKey.trim()))).limit(1);
        identityId = existing?.id ?? null;
        if (existing && input.customerId && existing.customerId && existing.customerId !== input.customerId) {
          return { ok: false as const, error: "That identity is already linked to another customer. Review it before continuing." };
        }
      }
    }
    const reserved = await reserveIdempotency(session, "conversation.create", input.idempotencyKey, `${subject}|${input.customerId ?? ""}`);
    if (!reserved.fresh) {
      if (reserved.conflict || !reserved.recordId) return { ok: false as const, error: "This conversation request was already submitted with different details." };
      const [prior] = await currentDb().select().from(conversations).where(eq(conversations.id, reserved.recordId)).limit(1);
      return { ok: true as const, id: reserved.recordId, businessNumber: prior?.businessNumber ?? "" };
    }
    const businessNumber = await nextConversationNumber(session.organizationId!);
    const [created] = await currentDb().insert(conversations).values({
      businessNumber,
      channelId: channel.id,
      customerId: input.customerId || null,
      identityId,
      departmentId: input.departmentId || null,
      subject,
      priority: ["low", "high", "urgent"].includes(input.priority ?? "") ? input.priority! : "normal",
      createdBy: session.userId,
    }).returning();
    await finishIdempotency(session, "conversation.create", input.idempotencyKey, created.id);
    await noteChange("conversation", created.id, "created", 1);
    await currentDb().insert(conversationEvents).values({ conversationId: created.id, kind: "status", toValue: "new", actorId: session.userId, reason: "Created" });
    if (created.customerId) {
      await currentDb().insert(customerActivities).values({ customerId: created.customerId, kind: "system", eventType: "conversation.created", body: created.businessNumber, actorId: session.userId });
    }
    return { ok: true as const, id: created.id, businessNumber: created.businessNumber };
  });
}

export async function listInbox(session: Session, query: { q?: string; view?: string; channel?: string; department?: string; assigned?: string; priority?: string; page?: number }) {
  if (!canRead(session)) return null;
  return withTenant(session, async () => {
    const visible = await conversationScope(session);
    const filters = [];
    if (visible) filters.push(visible);
    const view = query.view || "all";
    if (view === "archived") filters.push(sql`${conversations.archivedAt} is not null`);
    else filters.push(isNull(conversations.archivedAt));
    if (view === "open") filters.push(eq(conversations.status, "open"));
    if (view === "pending") filters.push(eq(conversations.status, "pending"));
    if (view === "resolved") filters.push(eq(conversations.status, "resolved"));
    if (view === "unassigned") filters.push(isNull(conversations.assignedEmployeeId));
    if (view === "mine") {
      const employee = await actorEmployee(session);
      if (!employee) filters.push(sql`false`);
      else filters.push(eq(conversations.assignedEmployeeId, employee.id));
    }
    if (query.channel) filters.push(eq(conversations.channelId, query.channel));
    if (query.department) filters.push(eq(conversations.departmentId, query.department));
    if (query.assigned) filters.push(eq(conversations.assignedEmployeeId, query.assigned));
    if (query.priority) filters.push(eq(conversations.priority, query.priority));
    if (query.q?.trim()) {
      const pattern = `%${query.q.trim()}%`;
      filters.push(or(ilike(conversations.subject, pattern), ilike(conversations.businessNumber, pattern), ilike(customers.displayName, pattern))!);
    }
    const where = filters.length ? and(...filters) : undefined;
    const page = Math.max(1, query.page ?? 1);
    const rows = await currentDb().select({ conversation: conversations, customerName: customers.displayName, channelName: channels.name, connectionState: channels.connectionState })
      .from(conversations)
      .leftJoin(customers, eq(customers.id, conversations.customerId))
      .innerJoin(channels, eq(channels.id, conversations.channelId))
      .where(where)
      .orderBy(desc(conversations.lastActivityAt))
      .limit(PAGE)
      .offset((page - 1) * PAGE);
    const [count] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(conversations).leftJoin(customers, eq(customers.id, conversations.customerId)).where(where);
    const ids = rows.map((row) => row.conversation.id);
    const unread = new Map<string, number>();
    const previews = new Map<string, string>();
    if (ids.length) {
      const incoming = await currentDb().select({
        conversationId: messages.conversationId,
        n: sql<number>`count(*)::int`,
      }).from(messages)
        .leftJoin(conversationReads, and(eq(conversationReads.conversationId, messages.conversationId), eq(conversationReads.userId, session.userId)))
        .where(and(
          inArray(messages.conversationId, ids),
          eq(messages.direction, "in"),
          eq(messages.recordingState, "recorded"),
          sql`(${conversationReads.lastReadAt} is null or ${messages.createdAt} > ${conversationReads.lastReadAt})`,
        ))
        .groupBy(messages.conversationId);
      for (const row of incoming) unread.set(row.conversationId, row.n);
      const latest = await currentDb().execute(sql`
        select distinct on (conversation_id) conversation_id, body
        from messages
        where conversation_id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
          and recording_state = 'recorded' and direction <> 'internal'
        order by conversation_id, created_at desc
      `);
      const previewRows = "rows" in latest ? latest.rows as { conversation_id: string; body: string }[] : [];
      for (const row of previewRows) previews.set(row.conversation_id, String(row.body).slice(0, 80));
    }
    let listed = rows;
    if (view === "unread") listed = rows.filter((row) => (unread.get(row.conversation.id) ?? 0) > 0);
    return { rows: listed.map((row) => ({ ...row, unread: unread.get(row.conversation.id) ?? 0, preview: previews.get(row.conversation.id) ?? "" })), page, total: count?.n ?? 0, pageCount: Math.max(1, Math.ceil((count?.n ?? 0) / PAGE)) };
  });
}

export async function getConversation(session: Session, id: string, before?: string) {
  if (!canRead(session) || !hasGrant(session, "crm.messages", "read")) return null;
  return withTenant(session, async () => {
    const visible = await conversationScope(session);
    const [row] = await currentDb().select({ conversation: conversations, customerName: customers.displayName, channelName: channels.name, connectionState: channels.connectionState })
      .from(conversations)
      .leftJoin(customers, eq(customers.id, conversations.customerId))
      .innerJoin(channels, eq(channels.id, conversations.channelId))
      .where(and(eq(conversations.id, id), visible))
      .limit(1);
    if (!row) return null;
    const messageFilters = [eq(messages.conversationId, id)];
    if (before) messageFilters.push(lt(messages.createdAt, new Date(before)));
    const history = await currentDb().select().from(messages).where(and(...messageFilters)).orderBy(desc(messages.createdAt)).limit(50);
    const events = await currentDb().select().from(conversationEvents).where(eq(conversationEvents.conversationId, id)).orderBy(desc(conversationEvents.createdAt));
    const statuses = await currentDb().select().from(conversationStatuses).where(eq(conversationStatuses.enabled, true)).orderBy(asc(conversationStatuses.sortOrder));
    const custom = await customFields(session, "conversation", id);
    const newestIncoming = history.find((item) => item.direction === "in" && item.recordingState === "recorded");
    if (newestIncoming && !before) {
      const [read] = await currentDb().select().from(conversationReads).where(and(eq(conversationReads.conversationId, id), eq(conversationReads.userId, session.userId))).limit(1);
      if (!read?.lastReadAt || read.lastReadAt < newestIncoming.createdAt) {
        await currentDb().insert(conversationReads).values({ conversationId: id, userId: session.userId, lastReadAt: new Date() }).onConflictDoUpdate({
          target: [conversationReads.conversationId, conversationReads.userId],
          set: { lastReadAt: new Date() },
        });
      }
    }
    return { ...row, messages: history.slice().reverse(), events, statuses, custom };
  });
}

export async function recordMessage(session: Session, input: { conversationId: string; direction: string; body: string; draft?: boolean; externalRef?: string; provenance?: string; idempotencyKey?: string }) {
  if (!hasGrant(session, "crm.messages", "write")) return { ok: false as const, error: "Forbidden" };
  const direction = input.direction === "in" ? "in" : "out";
  if (input.draft && direction !== "out") return { ok: false as const, error: "A draft is an outgoing note that has not been sent." };
  const body = input.body.trim();
  if (!body) return { ok: false as const, error: "Enter the communication." };
  return withTenant(session, async () => {
    const visible = await conversationScope(session);
    const [conversation] = await currentDb().select().from(conversations).where(and(eq(conversations.id, input.conversationId), visible)).limit(1);
    if (!conversation) return { ok: false as const, error: "Forbidden" };
    const reserved = await reserveIdempotency(session, "message.record", input.idempotencyKey, `${conversation.id}|${direction}|${body}`);
    if (!reserved.fresh) {
      if (reserved.conflict || !reserved.recordId) return { ok: false as const, error: "This message request was already submitted with different details." };
      return { ok: true as const, id: reserved.recordId, delivered: false as const };
    }
    if (input.externalRef) {
      const [existing] = await currentDb().select({ id: messages.id }).from(messages).where(eq(messages.externalRef, input.externalRef)).limit(1);
      if (existing) return { ok: false as const, error: "That external reference is already recorded." };
    }
    const [created] = await currentDb().insert(messages).values({
      conversationId: conversation.id,
      direction,
      recordingState: input.draft ? "draft" : "recorded",
      externalDelivery: "",
      externalRef: input.externalRef ?? "",
      body,
      provenance: input.provenance || (input.draft ? "Local draft. Not delivered." : "Recorded locally. Not delivered by a provider."),
      senderLabel: direction === "out" ? "Staff" : "Participant",
      createdBy: session.userId,
    }).returning();
    await finishIdempotency(session, "message.record", input.idempotencyKey, created.id);
    await noteChange("message", created.id, "recorded", 1);
    if (!input.draft) {
      await currentDb().update(conversations).set({ lastMessageAt: created.createdAt, lastActivityAt: created.createdAt, updatedAt: new Date() }).where(eq(conversations.id, conversation.id));
      if (conversation.customerId) {
        await currentDb().insert(customerActivities).values({ customerId: conversation.customerId, kind: "system", eventType: "message.recorded", body: direction === "in" ? "Incoming communication recorded." : "Outgoing communication recorded locally.", actorId: session.userId });
      }
    }
    return { ok: true as const, id: created.id, delivered: false as const };
  });
}

export async function assignConversation(session: Session, id: string, employeeId: string, version: number) {
  if (!hasGrant(session, "crm.conversations", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const visible = await conversationScope(session);
    const [current] = await currentDb().select().from(conversations).where(and(eq(conversations.id, id), visible)).limit(1);
    if (!current) return { ok: false as const, error: "Forbidden" };
    const me = await actorEmployee(session);
    const claimingSelf = Boolean(me && employeeId === me.id);
    if (!claimingSelf && !hasGrant(session, "crm.conversations", "assign")) return { ok: false as const, error: "Forbidden" };
    const [updated] = await currentDb().update(conversations).set({
      assignedEmployeeId: employeeId || null,
      assignmentVersion: sql`${conversations.assignmentVersion} + 1`,
      lastActivityAt: new Date(),
      updatedAt: new Date(),
    }).where(and(eq(conversations.id, id), eq(conversations.assignmentVersion, version))).returning();
    if (!updated) return { ok: false as const, error: "Someone else updated this assignment. Refresh and try again." };
    await currentDb().insert(conversationEvents).values({ conversationId: id, kind: "assignment", fromEmployeeId: current.assignedEmployeeId, toEmployeeId: employeeId || null, actorId: session.userId, reason: claimingSelf ? "Claimed" : "Reassigned" });
    await notify(session, employeeId || null, "conversation.assigned", id, updated.businessNumber, updated.assignmentVersion);
    return { ok: true as const };
  });
}

export async function setConversationStatus(session: Session, id: string, status: string, version: number) {
  if (!hasGrant(session, "crm.conversations", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [allowed] = await currentDb().select().from(conversationStatuses).where(and(eq(conversationStatuses.key, status), eq(conversationStatuses.enabled, true))).limit(1);
    if (!allowed) return { ok: false as const, error: "That status is not available." };
    if ((allowed.kind === "resolved" || allowed.kind === "archived") && !hasGrant(session, "crm.conversations", "resolve")) return { ok: false as const, error: "Forbidden" };
    const visible = await conversationScope(session);
    const [current] = await currentDb().select().from(conversations).where(and(eq(conversations.id, id), visible)).limit(1);
    if (!current) return { ok: false as const, error: "Forbidden" };
    const [updated] = await currentDb().update(conversations).set({
      status,
      resolvedAt: allowed.kind === "resolved" ? new Date() : null,
      archivedAt: allowed.kind === "archived" ? new Date() : null,
      assignmentVersion: sql`${conversations.assignmentVersion} + 1`,
      lastActivityAt: new Date(),
      updatedAt: new Date(),
    }).where(and(eq(conversations.id, id), eq(conversations.assignmentVersion, version))).returning();
    if (!updated) return { ok: false as const, error: "Someone else updated this conversation. Refresh and try again." };
    await currentDb().insert(conversationEvents).values({ conversationId: id, kind: "status", fromValue: current.status, toValue: status, actorId: session.userId, reason: status === "open" && current.status === "resolved" ? "Reopened" : "Status changed" });
    return { ok: true as const };
  });
}

export async function linkConversationCustomer(session: Session, id: string, customerId: string) {
  if (!hasGrant(session, "crm.conversations", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const allowed = await getCustomer(session, customerId);
    if (!allowed) return { ok: false as const, error: "Choose a customer you can access." };
    const visible = await conversationScope(session);
    const [current] = await currentDb().select().from(conversations).where(and(eq(conversations.id, id), visible)).limit(1);
    if (!current) return { ok: false as const, error: "Forbidden" };
    await currentDb().update(conversations).set({ customerId, updatedAt: new Date() }).where(eq(conversations.id, id));
    if (current.identityId) {
      const [identity] = await currentDb().select().from(communicationIdentities).where(eq(communicationIdentities.id, current.identityId)).limit(1);
      await currentDb().update(communicationIdentities).set({ customerId, matchStatus: "linked", updatedAt: new Date() }).where(eq(communicationIdentities.id, current.identityId));
      await currentDb().insert(identityLinkEvents).values({ identityId: current.identityId, fromCustomerId: identity?.customerId ?? null, toCustomerId: customerId, actorId: session.userId, reason: "Linked from the conversation." });
    }
    return { ok: true as const };
  });
}

export async function conversationsForCustomer(session: Session, customerId: string) {
  if (!canRead(session)) return [];
  return withTenant(session, async () => {
    const visible = await conversationScope(session);
    return currentDb().select().from(conversations).where(and(eq(conversations.customerId, customerId), visible)).orderBy(desc(conversations.lastActivityAt));
  });
}

export async function inboxMetrics(session: Session) {
  if (!canRead(session)) return null;
  return withTenant(session, async () => {
    const visible = await conversationScope(session);
    const where = and(isNull(conversations.archivedAt), visible);
    const employee = await actorEmployee(session);
    const [row] = await currentDb().select({
      open: sql<number>`count(*) filter (where ${conversations.status} in ('new', 'open'))::int`,
      unassigned: sql<number>`count(*) filter (where ${conversations.assignedEmployeeId} is null)::int`,
      mine: sql<number>`count(*) filter (where ${conversations.assignedEmployeeId} = ${employee?.id ?? "00000000-0000-0000-0000-000000000000"})::int`,
    }).from(conversations).where(where);
    const [unread] = await currentDb().select({ n: sql<number>`count(distinct ${messages.conversationId})::int` }).from(messages)
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .leftJoin(conversationReads, and(eq(conversationReads.conversationId, messages.conversationId), eq(conversationReads.userId, session.userId)))
      .where(and(where, eq(messages.direction, "in"), eq(messages.recordingState, "recorded"), sql`(${conversationReads.lastReadAt} is null or ${messages.createdAt} > ${conversationReads.lastReadAt})`));
    return { open: row?.open ?? 0, unassigned: row?.unassigned ?? 0, mine: row?.mine ?? 0, unread: unread?.n ?? 0 };
  });
}

export async function listNotifications(session: Session) {
  if (!session.organizationId || !hasGrant(session, "crm.notifications", "read")) return [];
  return withTenant(session, () => currentDb().select().from(notifications).where(eq(notifications.userId, session.userId)).orderBy(desc(notifications.createdAt)).limit(50));
}

export async function markNotificationRead(session: Session, id: string) {
  if (!hasGrant(session, "crm.notifications", "read")) return;
  await withTenant(session, () => currentDb().update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.id, id), eq(notifications.userId, session.userId))));
}

export async function findMessageByExternalRef(externalRef: string) {
  if (!externalRef) return [];
  return currentDb().select().from(messages).where(eq(messages.externalRef, externalRef));
}
