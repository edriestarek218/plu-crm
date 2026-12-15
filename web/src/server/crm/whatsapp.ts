import { createHmac, timingSafeEqual } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { sql as pg } from "../db";
import { campaignRecipients, channels, communicationIdentities, conversationEvents, conversations, customerActivities, employees, messages } from "../db/schema";
import { finishIdempotency, noteChange, releaseIdempotency, reserveIdempotency } from "../ops/changes";
import { currentDb, withOrganization, withTenant } from "../tenant";
import { whatsappManualReplyEnabled, whatsappReceiveEnabled } from "./features";
import { canReplyToConversation, conversationScope, nextConversationNumber } from "./inbox";
import { processInboundWhatsAppTicket } from "./whatsapp-tickets";

type WebhookMessage = {
  id?: string;
  from?: string;
  from_user_id?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  reaction?: { emoji?: string };
  location?: { name?: string; address?: string; latitude?: number; longitude?: number };
} & Record<string, unknown>;

type WebhookStatus = { id?: string; status?: string; errors?: { code?: number; title?: string; message?: string }[] };

type WebhookValue = {
  metadata?: { phone_number_id?: string };
  contacts?: { wa_id?: string; user_id?: string; profile?: { name?: string } }[];
  messages?: WebhookMessage[];
  statuses?: WebhookStatus[];
};

export type WhatsAppWebhook = { object?: string; entry?: { changes?: { field?: string; value?: WebhookValue }[] }[] };

const DELIVERY_RANK: Record<string, number> = { accepted: 0, sent: 1, delivered: 2, read: 3 };
const MAX_TEXT = 4096;

function config() {
  return {
    // Live Meta delivery is opt-in. Empty credentials keep WhatsApp disconnected.
    enabled: process.env.WHATSAPP_ENABLED === "true",
    token: process.env.WHATSAPP_ACCESS_TOKEN ?? "",
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? "",
    appSecret: process.env.META_APP_SECRET ?? "",
    verifyToken: process.env.WEBHOOK_VERIFY_TOKEN ?? "",
    graphVersion: process.env.WHATSAPP_GRAPH_VERSION || "v21.0",
    organizationKey: process.env.WHATSAPP_ORGANIZATION_KEY || "plu-dev",
  };
}

export function whatsappConfigured() {
  const settings = config();
  return settings.enabled && Boolean(settings.token && settings.phoneNumberId && settings.appSecret && settings.verifyToken);
}

export function whatsappReceiveReady() {
  const settings = config();
  return whatsappReceiveEnabled() && Boolean(settings.phoneNumberId && settings.appSecret && settings.verifyToken);
}

export function whatsappManualReplyReady() {
  return whatsappConfigured() && whatsappManualReplyEnabled();
}

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function verifySubscription(mode: string | null, token: string | null) {
  return whatsappReceiveReady() && mode === "subscribe" && safeEqual(token ?? "", config().verifyToken);
}

export function verifySignature(rawBody: Buffer, header: string | null) {
  if (!whatsappReceiveReady() || !header?.startsWith("sha256=")) return false;
  const expected = `sha256=${createHmac("sha256", config().appSecret).update(rawBody).digest("hex")}`;
  return safeEqual(header, expected);
}

function describeIncoming(message: WebhookMessage) {
  const type = message.type ?? "unknown";
  if (type === "text") return message.text?.body ?? "";
  if (type === "button") return message.button?.text ?? "";
  if (type === "interactive") return message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title ?? "[interactive]";
  if (type === "reaction") return `[reaction] ${message.reaction?.emoji ?? ""}`.trim();
  if (type === "location") {
    const place = [message.location?.name, message.location?.address].filter(Boolean).join(", ");
    return `[location] ${place || `${message.location?.latitude ?? ""}, ${message.location?.longitude ?? ""}`}`;
  }
  const media = message[type] as { caption?: string; filename?: string } | undefined;
  const detail = media?.caption || media?.filename || "";
  return detail ? `[${type}] ${detail}` : `[${type}]`;
}

async function whatsappChannel() {
  const [channel] = await currentDb().select().from(channels).where(eq(channels.key, "whatsapp")).limit(1);
  if (!channel) throw new Error("The WhatsApp channel row is missing. Run the database migrations.");
  if (!channel.enabled || channel.connectionState !== "connected") {
    await currentDb().update(channels).set({ enabled: true, connectionState: "connected", capabilities: ["receive", "send", "delivery_status"] }).where(eq(channels.id, channel.id));
  }
  return channel;
}

async function identityFor(channelId: string, participantKey: string, profileName: string | undefined, phone: string | undefined) {
  const label = phone
    ? profileName ? `${profileName} (+${phone})` : `+${phone}`
    : profileName ? `${profileName} (WhatsApp)` : `WhatsApp user ${participantKey.slice(-4)}`;
  const [created] = await currentDb().insert(communicationIdentities).values({
    channelId,
    participantKey,
    displayLabel: label,
    matchStatus: "unresolved",
    sourceNote: phone ? "First seen on an incoming WhatsApp message." : "WhatsApp business-scoped user ID; phone not provided.",
  }).onConflictDoNothing().returning();
  if (created) return created;
  const [existing] = await currentDb().select().from(communicationIdentities).where(and(eq(communicationIdentities.channelId, channelId), eq(communicationIdentities.participantKey, participantKey))).limit(1);
  if (!existing) throw new Error("The WhatsApp identity could not be stored.");
  return existing;
}

async function openConversationFor(organizationId: string, channelId: string, identity: typeof communicationIdentities.$inferSelect) {
  const [open] = await currentDb().select().from(conversations)
    .where(and(eq(conversations.identityId, identity.id), isNull(conversations.archivedAt), isNull(conversations.resolvedAt)))
    .orderBy(desc(conversations.lastActivityAt))
    .limit(1);
  if (open) return open;
  const businessNumber = await nextConversationNumber(organizationId);
  const [created] = await currentDb().insert(conversations).values({
    businessNumber,
    channelId,
    customerId: identity.customerId,
    identityId: identity.id,
    subject: `WhatsApp: ${identity.displayLabel}`,
  }).returning();
  await currentDb().insert(conversationEvents).values({ conversationId: created.id, kind: "status", toValue: "new", reason: "Received from WhatsApp" });
  await noteChange("conversation", created.id, "created", 1);
  if (created.customerId) {
    await currentDb().insert(customerActivities).values({ customerId: created.customerId, kind: "system", eventType: "conversation.created", body: created.businessNumber });
  }
  return created;
}

async function storeIncoming(organizationId: string, channelId: string, message: WebhookMessage, profileName: string | undefined) {
  const participantKey = message.from || message.from_user_id;
  if (!message.id || !participantKey) return false;
  // The caller's organization transaction holds this lock through customer,
  // conversation, message, and ticket creation for this sender.
  await currentDb().execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${organizationId}:${participantKey}`}, 0))`);
  const [duplicate] = await currentDb().select({ id: messages.id }).from(messages).where(eq(messages.externalRef, message.id)).limit(1);
  if (duplicate) return false;
  const identity = await identityFor(channelId, participantKey, profileName, message.from);
  const conversation = await openConversationFor(organizationId, channelId, identity);
  const sentAt = message.timestamp ? new Date(Number(message.timestamp) * 1000) : new Date();
  const body = describeIncoming(message);
  const [created] = await currentDb().insert(messages).values({
    conversationId: conversation.id,
    direction: "in",
    recordingState: "recorded",
    externalDelivery: "received",
    externalRef: message.id,
    messageType: message.type ?? "unknown",
    body,
    senderLabel: profileName || (message.from ? `+${message.from}` : `WhatsApp user ${participantKey.slice(-4)}`),
    provenance: "Received through the WhatsApp Cloud API.",
    createdAt: sentAt,
  }).onConflictDoNothing().returning();
  if (!created) return false;
  await currentDb().update(conversations).set({ lastMessageAt: sentAt, lastActivityAt: new Date(), updatedAt: new Date() }).where(eq(conversations.id, conversation.id));
  await noteChange("message", created.id, "recorded", 1);
  if (conversation.customerId) {
    await currentDb().insert(customerActivities).values({ customerId: conversation.customerId, kind: "system", eventType: "message.recorded", body: "Incoming WhatsApp message received." });
  }
  await processInboundWhatsAppTicket({
    organizationId,
    conversationId: conversation.id,
    messageId: created.id,
    externalRef: message.id,
    body,
    messageType: message.type,
    waId: participantKey,
    phone: message.from,
    profileName,
  });
  return true;
}

async function applyStatus(status: WebhookStatus) {
  if (!status.id || !status.status) return false;
  const [message] = await currentDb().select().from(messages).where(eq(messages.externalRef, status.id)).limit(1);
  if (!message) return applyCampaignStatus(status.id, status.status, status.errors?.[0]?.message || status.errors?.[0]?.title);
  if (message.externalDelivery === "failed") return false;
  if (status.status !== "failed" && (DELIVERY_RANK[status.status] ?? -1) <= (DELIVERY_RANK[message.externalDelivery] ?? -1)) return false;
  const reason = status.errors?.[0]?.message || status.errors?.[0]?.title;
  await currentDb().update(messages).set({
    externalDelivery: status.status,
    provenance: status.status === "failed" ? `${message.provenance} WhatsApp reported a failure: ${reason ?? "no reason given"}.` : message.provenance,
  }).where(eq(messages.id, message.id));
  await noteChange("message", message.id, "updated", 1);
  return true;
}

/** Campaign sends have no conversation message; their delivery status lives on the recipient row. */
async function applyCampaignStatus(externalRef: string, status: string, reason: string | undefined) {
  const [recipient] = await currentDb().select().from(campaignRecipients).where(eq(campaignRecipients.externalRef, externalRef)).limit(1);
  if (!recipient || recipient.status === "failed") return false;
  if (status !== "failed" && (DELIVERY_RANK[status] ?? -1) <= (DELIVERY_RANK[recipient.status] ?? -1)) return false;
  await currentDb().update(campaignRecipients).set({ status, error: status === "failed" ? `WhatsApp reported a failure: ${reason ?? "no reason given"}.` : recipient.error, updatedAt: new Date() })
    .where(eq(campaignRecipients.id, recipient.id));
  return true;
}

export async function receiveWhatsAppWebhook(payload: WhatsAppWebhook) {
  if (!whatsappReceiveReady()) return { received: 0, statuses: 0 };
  const settings = config();
  const [organization] = await pg<{ id: string | null }[]>`select app_organization_id(${settings.organizationKey}) as id`;
  if (!organization?.id) throw new Error(`Organization "${settings.organizationKey}" was not found. Set WHATSAPP_ORGANIZATION_KEY.`);
  const organizationId = organization.id;
  let received = 0;
  let statuses = 0;
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (change.field !== "messages" || !value || value.metadata?.phone_number_id !== settings.phoneNumberId) continue;
      await withOrganization(organizationId, async () => {
        const channel = await whatsappChannel();
        const names = new Map((value.contacts ?? []).flatMap((contact) =>
          [contact.wa_id, contact.user_id].filter((id): id is string => Boolean(id)).map((id) => [id, contact.profile?.name] as const),
        ));
        for (const message of value.messages ?? []) {
          if (await storeIncoming(organizationId, channel.id, message, names.get(message.from || message.from_user_id || ""))) received += 1;
        }
        for (const status of value.statuses ?? []) {
          if (await applyStatus(status)) statuses += 1;
        }
      });
    }
  }
  return { received, statuses };
}

type GraphError = { code?: number; message?: string; error_data?: { details?: string } };

function describeSendError(error: GraphError | undefined) {
  if (error?.code === 131047) return "More than 24 hours have passed since the customer last wrote. WhatsApp only allows approved template messages until they write again.";
  if (error?.code === 131030) return "This number is not on the test number's allowed recipient list. Add it in the Meta developer dashboard under WhatsApp, API Setup.";
  if (error?.code === 190) return "The WhatsApp access token is invalid or expired. Generate a new one and update WHATSAPP_ACCESS_TOKEN.";
  return `WhatsApp rejected the message: ${error?.error_data?.details || error?.message || "no reason given"}`;
}

function sendText(to: string, body: string) {
  return postMessage(to, { type: "text", text: { body, preview_url: false } });
}

/** Sends an approved template. `to` is the international number without the leading +. */
export function sendWhatsAppTemplate(to: string, name: string, language: string) {
  return postMessage(to, { type: "template", template: { name, language: { code: language } } });
}

async function postMessage(to: string, content: Record<string, unknown>) {
  const settings = config();
  try {
    const response = await fetch(`https://graph.facebook.com/${settings.graphVersion}/${settings.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${settings.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, ...content }),
      signal: AbortSignal.timeout(15000),
    });
    const data = (await response.json().catch(() => ({}))) as { messages?: { id?: string }[]; error?: GraphError };
    const id = data.messages?.[0]?.id;
    if (response.ok && id) return { ok: true as const, id };
    return { ok: false as const, error: describeSendError(data.error) };
  } catch {
    return { ok: false as const, error: "WhatsApp could not be reached. Try again." };
  }
}

export async function sendWhatsAppReply(session: Session, input: { conversationId: string; body: string; idempotencyKey?: string; expectedOwnershipVersion?: number }) {
  if (!session.organizationId || !hasGrant(session, "crm.messages", "write")) return { ok: false as const, error: "Forbidden" };
  const body = input.body.trim();
  if (!body) return { ok: false as const, error: "Enter a message." };
  if (body.length > MAX_TEXT) return { ok: false as const, error: `WhatsApp messages can be at most ${MAX_TEXT} characters.` };
  if (!whatsappManualReplyReady()) return { ok: false as const, error: "WhatsApp manual replies are disabled. Set WHATSAPP_ENABLED=true and WHATSAPP_MANUAL_REPLY_ENABLED=true after approval." };
  const target = await withTenant(session, async () => {
    const visible = await conversationScope(session);
    const [row] = await currentDb().select({
      conversation: conversations,
      channelKey: channels.key,
      connectionState: channels.connectionState,
      recipient: communicationIdentities.participantKey,
    })
      .from(conversations)
      .innerJoin(channels, eq(channels.id, conversations.channelId))
      .leftJoin(communicationIdentities, eq(communicationIdentities.id, conversations.identityId))
      .where(and(eq(conversations.id, input.conversationId), visible))
      .limit(1);
    if (!row) return { ok: false as const, error: "Forbidden" };
    if (row.channelKey !== "whatsapp" || row.connectionState !== "connected" || !row.recipient) {
      return { ok: false as const, error: "WhatsApp is disconnected for this conversation. Record a local draft instead." };
    }
    if (!(await canReplyToConversation(session, row.conversation))) {
      return { ok: false as const, error: row.conversation.assignedEmployeeId ? "Only the assigned employee can reply. Claim or transfer first." : "Claim this conversation before sending a reply." };
    }
    if (input.expectedOwnershipVersion != null && input.expectedOwnershipVersion !== row.conversation.assignmentVersion) {
      return { ok: false as const, error: "This conversation changed while you were composing. Refresh and try again." };
    }
    const reserved = await reserveIdempotency(session, "whatsapp.send", input.idempotencyKey, `${row.conversation.id}|${body}`);
    if (!reserved.fresh) return { ok: false as const, error: reserved.recordId ? "This message was already sent." : "This message is already being sent." };
    return { ok: true as const, recipient: row.recipient, ownershipVersion: row.conversation.assignmentVersion };
  });
  if (!target.ok) return target;
  const sent = await sendText(target.recipient, body);
  if (!sent.ok) {
    await withTenant(session, () => releaseIdempotency(session, "whatsapp.send", input.idempotencyKey));
    return sent;
  }
  return withTenant(session, async () => {
    const [employee] = await currentDb().select().from(employees).where(eq(employees.userId, session.userId)).limit(1);
    const [created] = await currentDb().insert(messages).values({
      conversationId: input.conversationId,
      direction: "out",
      recordingState: "recorded",
      externalDelivery: "accepted",
      externalRef: sent.id,
      body,
      actorKind: "human",
      actorEmployeeId: employee?.id ?? null,
      ownershipVersionAtSend: target.ownershipVersion,
      senderLabel: session.name || "Staff",
      provenance: "Sent through the WhatsApp Cloud API.",
      createdBy: session.userId,
    }).returning();
    await finishIdempotency(session, "whatsapp.send", input.idempotencyKey, created.id);
    await currentDb().update(conversations).set({ lastMessageAt: created.createdAt, lastActivityAt: created.createdAt, updatedAt: new Date() }).where(eq(conversations.id, input.conversationId));
    await noteChange("message", created.id, "recorded", 1);
    const [conversation] = await currentDb().select({ customerId: conversations.customerId }).from(conversations).where(eq(conversations.id, input.conversationId)).limit(1);
    if (conversation?.customerId) {
      await currentDb().insert(customerActivities).values({ customerId: conversation.customerId, kind: "system", eventType: "message.recorded", body: "Outgoing WhatsApp message sent.", actorId: session.userId });
    }
    return { ok: true as const, id: created.id };
  });
}
