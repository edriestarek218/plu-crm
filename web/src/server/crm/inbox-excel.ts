import { and, asc, eq, inArray } from "drizzle-orm";
import ExcelJS from "exceljs";
import { hasGrant, type Session } from "../access";
import { channels, conversations, customers, messages, ticketExtractionJobs, whatsappOrderRequests } from "../db/schema";
import { currentDb, withTenant } from "../tenant";
import { conversationScope } from "./inbox";
import { whatsappOrderRequestScope } from "./whatsapp-orders";

const LIMIT = 25_000;

export function canExportInbox(session: Session) {
  return Boolean(session.organizationId) && hasGrant(session, "crm.conversations", "read") &&
    hasGrant(session, "crm.conversations", "export") && hasGrant(session, "crm.messages", "read");
}

export async function makeInboxWorkbook(session: Session, id?: string) {
  if (!canExportInbox(session)) return { status: 403 as const, error: "Forbidden" };
  const data = await withTenant(session, async () => {
    const visible = await conversationScope(session);
    const scope = and(visible, id ? eq(conversations.id, id) : undefined);
    const db = currentDb();
    const threads = await db.select({
      key: conversations.businessNumber, channel: channels.name, kind: customers.kind,
      customer: customers.displayName, subject: conversations.subject, status: conversations.status,
      handling: conversations.handlingMode, lastActivity: conversations.lastActivityAt,
    }).from(conversations)
      .innerJoin(channels, eq(channels.id, conversations.channelId))
      .leftJoin(customers, eq(customers.id, conversations.customerId))
      .where(scope).orderBy(asc(conversations.businessNumber)).limit(LIMIT + 1);
    if (threads.length > LIMIT) return { tooLarge: true as const };
    const traffic = await db.select({
      key: conversations.businessNumber, id: messages.id, direction: messages.direction, actor: messages.actorKind,
      sender: messages.senderLabel, body: messages.body, delivery: messages.externalDelivery, created: messages.createdAt,
    }).from(messages)
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .where(and(scope, eq(messages.recordingState, "recorded"), inArray(messages.direction, ["in", "out"])))
      .orderBy(asc(conversations.businessNumber), asc(messages.createdAt), asc(messages.receiptSequence), asc(messages.id)).limit(LIMIT + 1);
    if (traffic.length > LIMIT) return { tooLarge: true as const };
    const extraction = await db.select({
      key: conversations.businessNumber, messageId: messages.id, values: ticketExtractionJobs.extractedJson,
      adapter: ticketExtractionJobs.adapterKey, completed: ticketExtractionJobs.completedAt,
    }).from(ticketExtractionJobs)
      .innerJoin(conversations, eq(conversations.id, ticketExtractionJobs.conversationId))
      .innerJoin(messages, and(eq(messages.id, ticketExtractionJobs.messageId), eq(messages.conversationId, conversations.id)))
      .where(and(scope, eq(messages.direction, "in"), eq(messages.recordingState, "recorded")))
      .orderBy(asc(conversations.businessNumber), asc(messages.createdAt), asc(messages.receiptSequence), asc(ticketExtractionJobs.id)).limit(LIMIT + 1);
    const orders = hasGrant(session, "sales.orders", "read")
      ? await db.select({ key: conversations.businessNumber, order: whatsappOrderRequests, linkedCustomerId: customers.id, linkedKind: customers.kind })
        .from(whatsappOrderRequests)
        .innerJoin(conversations, and(eq(conversations.id, whatsappOrderRequests.conversationId), eq(conversations.organizationId, whatsappOrderRequests.organizationId)))
        .leftJoin(customers, and(eq(customers.id, whatsappOrderRequests.customerId), eq(customers.organizationId, whatsappOrderRequests.organizationId)))
        .where(and(scope, await whatsappOrderRequestScope(session))).orderBy(asc(conversations.businessNumber), asc(whatsappOrderRequests.createdAt)).limit(LIMIT + 1)
      : null;
    return { threads, traffic, extraction, orders, tooLarge: extraction.length > LIMIT || (orders?.length ?? 0) > LIMIT };
  });
  if (data.tooLarge || !data.threads || !data.traffic || !data.extraction) {
    return { status: 413 as const, error: "Inbox is too large for one download. Export an individual conversation." };
  }
  if (id && !data.threads.length) return { status: 404 as const, error: "Conversation unavailable" };

  const wb = new ExcelJS.Workbook();
  function sheet(name: string, headers: string[], rows: (string | null)[][]) {
    const tab = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    tab.addRow(headers).font = { bold: true };
    tab.addRows(rows.map((row) => row.map((field) => field ?? "")));
  }
  sheet("Conversations", ["Conversation", "Channel", "Customer", "Customer type", "Subject", "Status", "Handling", "Last activity (UTC)"],
    data.threads.map((row) => [row.key, row.channel, row.customer, row.kind, row.subject, row.status, row.handling, row.lastActivity.toISOString()]));
  sheet("Messages", ["Conversation", "Message ID", "Direction", "Actor", "Sender", "Text", "Provider delivery", "Recorded (UTC)"],
    data.traffic.map((row) => [row.key, row.id, row.direction, row.actor, row.sender, row.body, row.delivery, row.created.toISOString()]));
  const fields = ["intent", "department", "customer_kind", "product", "quantity", "delivery_date", "city", "budget", "budget_currency", "summary"];
  sheet("Extraction", ["Conversation", "Message ID", "Extractor", "Completed (UTC)", ...fields],
    data.extraction.map((row) => [row.key, row.messageId, row.adapter, row.completed?.toISOString() ?? "", ...fields.map((field) => row.values[field] ?? "")]));
  if (data.orders) {
    sheet("Order requests", ["Conversation", "Request ID", "Starting message", "Latest message", "Status", "Department", "Customer type",
      "Requested product", "Reviewed product reference", "Quantity", "Requested date", "Location", "Budget", "Currency", "Summary", "Requirements", "Extractor"],
      data.orders.map(({ key, order, linkedCustomerId, linkedKind }) => [
        key, order.id, order.sourceMessageId, order.latestMessageId, order.status, order.reviewedDepartment ?? order.department,
        order.reviewedCustomerKind ?? (linkedCustomerId ? (linkedKind === "business" || linkedKind === "individual" ? linkedKind : "unknown") : order.customerKind),
        order.requestedProduct, order.reviewedProductReference, order.quantity,
        order.deliveryDate, order.city, order.budget, order.budgetCurrency, order.summary, order.requirements, order.adapterKey,
      ]));
  }
  return { status: 200 as const, bytes: Buffer.from(await wb.xlsx.writeBuffer()) };
}
