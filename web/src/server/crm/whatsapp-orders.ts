import { and, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { hasGrant, type Session } from "../access";
import { channels, conversations, customers, employees, messages, whatsappOrderRequests as requests } from "../db/schema";
import { CONFLICT } from "../ops/changes";
import { currentDb, withTenant } from "../tenant";
import { conversationScope } from "./inbox";

export const WHATSAPP_ORDER_DEPARTMENTS = ["Flowers", "Events", "Other"] as const;
export const WHATSAPP_ORDER_CUSTOMER_KINDS = ["business", "individual", "unknown"] as const;
export const WHATSAPP_ORDER_STATUSES = ["requested", "reviewed", "closed"] as const;
type Request = typeof requests.$inferSelect;
type Tx = Parameters<Parameters<ReturnType<typeof currentDb>["transaction"]>[0]>[0];
const whereMessageIsInbound = and(eq(messages.direction, "in"), eq(messages.recordingState, "recorded"));
const previous = alias(messages, "previous_order_message");

function tidy(value: string | undefined, limit: number) {
  return value?.trim().slice(0, limit) || undefined;
}

function suggestedFields(fields: Record<string, string>) {
  const department = WHATSAPP_ORDER_DEPARTMENTS.find((value) => value === fields.department?.trim());
  const customerKind = WHATSAPP_ORDER_CUSTOMER_KINDS.find((value) => value === fields.customer_kind?.trim());
  return {
    department,
    customerKind,
    requestedProduct: tidy(fields.product, 500),
    quantity: tidy(fields.quantity, 100),
    deliveryDate: tidy(fields.delivery_date, 100),
    city: tidy(fields.city, 200),
    budget: tidy(fields.budget, 100),
    budgetCurrency: tidy(fields.budget_currency, 32),
    summary: tidy(fields.summary, 4_000),
    requirements: tidy(fields.requirements, 8_000),
  };
}

function knownKind(kind: string | null | undefined): Request["customerKind"] {
  return kind === "business" || kind === "individual" ? kind : "unknown";
}

async function lockConversation(tx: Tx, organizationId: string, conversationId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`whatsapp-order-request:${organizationId}:${conversationId}`}, 0))`);
}

// Use provider message time first and persisted receipt order for same-second messages.
// Historical messages without a receipt sequence use the UUID as a deterministic fallback.
const receipt = sql`coalesce(${messages.receiptSequence}, -1)`;
async function isLaterMessage(tx: Tx, messageId: string, previousId: string) {
  const [row] = await tx.select({
    later: sql<boolean>`(${messages.createdAt}, ${receipt}, ${messages.id})
      > (${previous.createdAt}, coalesce(${previous.receiptSequence}, -1), ${previous.id})`,
  }).from(messages)
    .innerJoin(previous, and(eq(previous.id, previousId), eq(previous.conversationId, messages.conversationId), eq(previous.organizationId, messages.organizationId)))
    .where(eq(messages.id, messageId));
  return row?.later === true;
}

/** Call inside the authenticated WhatsApp worker/webhook's organization context. */
export async function syncWhatsAppOrderDraft(input: {
  organizationId: string;
  conversationId: string;
  messageId: string;
  fields: Record<string, string>;
  adapterKey: string;
  customerId?: string | null;
}): Promise<void> {
  if (input.fields.intent === "support") return;
  if (input.fields.intent !== "order_request" && ![
    "department", "customer_kind", "product", "quantity", "delivery_date", "city", "budget", "requirements",
  ].some((key) => input.fields[key]?.trim())) return;
  await currentDb().transaction(async (tx) => {
    await lockConversation(tx, input.organizationId, input.conversationId);
    const [source] = await tx.select({ customerId: conversations.customerId }).from(messages)
      .innerJoin(conversations, and(eq(conversations.id, messages.conversationId), eq(conversations.organizationId, messages.organizationId)))
      .innerJoin(channels, and(eq(channels.id, conversations.channelId), eq(channels.organizationId, conversations.organizationId)))
      .where(and(
        eq(messages.id, input.messageId), eq(messages.conversationId, input.conversationId),
        eq(messages.organizationId, input.organizationId), eq(channels.key, "whatsapp"), whereMessageIsInbound,
      ));
    if (!source) return;

    const conversation = and(eq(requests.organizationId, input.organizationId), eq(requests.conversationId, input.conversationId));
    const [open] = await tx.select().from(requests).where(and(conversation, eq(requests.status, "requested")));
    if (open) {
      if (!await isLaterMessage(tx, input.messageId, open.latestMessageId)) return;
    } else {
      if (input.fields.intent !== "order_request") return;
      const [lastClosed] = await tx.select({ messageId: requests.closedThroughMessageId }).from(requests)
        .where(and(conversation, sql`${requests.closedAt} is not null`)).orderBy(desc(requests.closedAt), desc(requests.id)).limit(1);
      if (lastClosed?.messageId && !await isLaterMessage(tx, input.messageId, lastClosed.messageId)) return;
    }

    const suggested = suggestedFields(input.fields);
    const linkedId = open?.customerId ?? source.customerId ?? input.customerId;
    const [linked] = linkedId ? await tx.select({ id: customers.id, kind: customers.kind }).from(customers)
      .where(and(eq(customers.id, linkedId), eq(customers.organizationId, input.organizationId))) : [];
    const details = {
      ...suggested,
      latestMessageId: input.messageId,
      customerId: linked?.id ?? null,
      customerKind: linked ? knownKind(linked.kind) : suggested.customerKind,
      adapterKey: tidy(input.adapterKey, 200) ?? "unknown",
    };
    if (open) {
      // Undefined extraction fields are omitted by Drizzle, preserving useful earlier hints.
      await tx.update(requests).set({ ...details, updatedAt: sql`clock_timestamp()`, recordVersion: open.recordVersion + 1 })
        .where(and(eq(requests.id, open.id), eq(requests.status, "requested"), eq(requests.recordVersion, open.recordVersion)));
    } else {
      await tx.insert(requests).values({
        ...details,
        organizationId: input.organizationId,
        conversationId: input.conversationId,
        sourceMessageId: input.messageId,
      }).onConflictDoNothing();
    }
  });
}

function canReadRequests(session: Session) {
  return Boolean(session.organizationId) && hasGrant(session, "sales.orders", "read") && hasGrant(session, "crm.conversations", "read");
}

/** Apply inside `withTenant` to a request query that joins `conversations`. */
export async function whatsappOrderRequestScope(session: Session) {
  if (!canReadRequests(session)) return sql`false`;
  const visible = await conversationScope(session);
  const tenant = eq(requests.organizationId, session.organizationId!);
  // Department-scoped Sales users keep that boundary even for unassigned inbox conversations.
  // AI-suggested classifications are never authorization attributes.
  if (hasGrant(session, "crm.leads", "department") && !hasGrant(session, "crm.leads", "tenant")) {
    const [employee] = await currentDb().select({ departmentId: employees.departmentId }).from(employees)
      .where(and(eq(employees.userId, session.userId), eq(employees.organizationId, session.organizationId!))).limit(1);
    return and(tenant, visible, employee?.departmentId ? eq(conversations.departmentId, employee.departmentId) : sql`false`);
  }
  return and(tenant, visible);
}

export type WhatsAppOrderRequestQuery = {
  customerKind?: Request["customerKind"];
  department?: NonNullable<Request["department"]> | "unknown";
  status?: Request["status"];
  limit?: number;
  offset?: number;
};

const effectiveDepartment = sql<Request["department"]>`coalesce(${requests.reviewedDepartment}, ${requests.department})`;
const effectiveKind = sql<Request["customerKind"]>`coalesce(${requests.reviewedCustomerKind},
  case when ${customers.id} is null then ${requests.customerKind}
    when ${customers.kind} in ('business', 'individual') then ${customers.kind} else 'unknown' end)`;

/** Scoped, deterministic page of requests, including both proposed and human-reviewed fields. Null means access denied. */
export async function listWhatsAppOrderRequests(session: Session, query: WhatsAppOrderRequestQuery = {}) {
  if (!canReadRequests(session)) return null;
  return withTenant(session, async () => {
    const scope = await whatsappOrderRequestScope(session);
    const limit = Number.isSafeInteger(query.limit) ? Math.min(500, Math.max(1, query.limit!)) : 50;
    const offset = Number.isSafeInteger(query.offset) ? Math.max(0, query.offset!) : 0;
    const rows = await currentDb().select({
      request: requests,
      department: effectiveDepartment,
      customerKind: effectiveKind,
      conversationNumber: conversations.businessNumber,
      linkedCustomerKind: sql<Request["customerKind"] | null>`case when ${customers.id} is not null then
        case when ${customers.kind} in ('business', 'individual') then ${customers.kind} else 'unknown' end end`,
    }).from(requests)
      .innerJoin(conversations, and(eq(conversations.id, requests.conversationId), eq(conversations.organizationId, requests.organizationId)))
      .leftJoin(customers, and(eq(customers.id, requests.customerId), eq(customers.organizationId, requests.organizationId)))
      .where(and(
        scope,
        query.customerKind ? sql`${effectiveKind} = ${query.customerKind}` : undefined,
        query.department === "unknown" ? sql`${effectiveDepartment} is null` : query.department ? sql`${effectiveDepartment} = ${query.department}` : undefined,
        query.status ? eq(requests.status, query.status) : undefined,
      )).orderBy(desc(requests.updatedAt), desc(requests.id)).limit(limit).offset(offset);
    const canOpenSource = hasGrant(session, "crm.messages", "read");
    return rows.map(({ request, ...row }) => ({
      ...request,
      suggestedDepartment: request.department,
      capturedCustomerKind: request.customerKind,
      ...row,
      canOpenSource,
    }));
  });
}

export async function reviewWhatsAppOrderRequest(session: Session, input: {
  id: string;
  expectedVersion: number;
  decision: string;
  department?: string;
  customerKind?: string;
  productReference?: string;
}) {
  if (!canReadRequests(session) || !hasGrant(session, "sales.orders", "write")) return { ok: false as const, error: "Forbidden" };
  if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(input.id) || !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1
      || (input.decision !== "reviewed" && input.decision !== "closed")) {
    return { ok: false as const, error: "Invalid request review." };
  }
  const decision = input.decision;
  return withTenant(session, () => currentDb().transaction(async (tx) => {
    const orgId = session.organizationId!;
    const findVisible = (scope: Awaited<ReturnType<typeof whatsappOrderRequestScope>>) => tx.select({ request: requests, linkedKind: customers.kind }).from(requests)
      .innerJoin(conversations, and(eq(conversations.id, requests.conversationId), eq(conversations.organizationId, requests.organizationId)))
      .leftJoin(customers, and(eq(customers.id, requests.customerId), eq(customers.organizationId, requests.organizationId)))
      .where(and(eq(requests.id, input.id), scope));
    const [initial] = await findVisible(await whatsappOrderRequestScope(session));
    if (!initial) return { ok: false as const, error: "Order request not found." };
    await lockConversation(tx, orgId, initial.request.conversationId);
    const [current] = await findVisible(await whatsappOrderRequestScope(session));
    if (!current) return { ok: false as const, error: "Order request not found." };
    const { request, linkedKind } = current;
    if (request.status !== "requested" || request.recordVersion !== input.expectedVersion) {
      return { ok: false as const, error: CONFLICT };
    }
    const department = WHATSAPP_ORDER_DEPARTMENTS.find((value) => value === input.department);
    const customerKind = linkedKind !== null ? knownKind(linkedKind) : WHATSAPP_ORDER_CUSTOMER_KINDS.find((value) => value === input.customerKind);
    const productReference = input.productReference?.trim();
    if (decision === "reviewed" && (!department || !customerKind || !productReference || productReference.length > 500)) {
      return { ok: false as const, error: "Choose a department and customer type, and confirm a product reference of up to 500 characters." };
    }
    // Fence off all inbound messages already in this thread, even those with pending extraction jobs.
    const [lastInbound] = await tx.select({ id: messages.id }).from(messages)
      .where(and(eq(messages.organizationId, orgId), eq(messages.conversationId, request.conversationId), whereMessageIsInbound))
      .orderBy(desc(messages.createdAt), desc(receipt), desc(messages.id)).limit(1);
    const [saved] = await tx.update(requests).set({
      status: decision,
      reviewedDepartment: decision === "reviewed" ? department : null,
      reviewedCustomerKind: decision === "reviewed" ? customerKind : null,
      reviewedProductReference: decision === "reviewed" ? productReference : null,
      reviewedBy: session.userId,
      closedAt: sql`clock_timestamp()`,
      closedThroughMessageId: lastInbound?.id ?? request.latestMessageId,
      updatedAt: sql`clock_timestamp()`,
      recordVersion: request.recordVersion + 1,
    }).where(and(
      eq(requests.id, request.id), eq(requests.organizationId, orgId),
      eq(requests.status, "requested"), eq(requests.recordVersion, request.recordVersion),
    )).returning({ id: requests.id });
    return saved ? { ok: true as const, id: saved.id } : { ok: false as const, error: CONFLICT };
  }));
}
