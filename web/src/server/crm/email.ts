import { createHash, timingSafeEqual } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import nodemailer from "nodemailer";
import { hasGrant, type Session } from "../access";
import { sql as pg } from "../db";
import { channels, communicationIdentities, conversationEvents, conversations, customerActivities, customers, employees, messages } from "../db/schema";
import { finishIdempotency, noteChange, releaseIdempotency, reserveIdempotency } from "../ops/changes";
import { currentDb, withOrganization, withTenant } from "../tenant";
import { canReplyToConversation, conversationScope, nextConversationNumber } from "./inbox";

export const EMAIL_DISABLED = "Email sending is off. Set EMAIL_ENABLED=true, SMTP_URL and EMAIL_FROM to send email.";
const ADDRESS = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const MAX_TEXT = 100_000;

function config() {
  return {
    enabled: process.env.EMAIL_ENABLED === "true",
    smtpUrl: process.env.SMTP_URL ?? "",
    from: process.env.EMAIL_FROM ?? "",
    inboundSecret: process.env.EMAIL_INBOUND_SECRET ?? "",
    organizationKey: process.env.EMAIL_ORGANIZATION_KEY || "plu-dev",
  };
}

export function emailReady() {
  const settings = config();
  return settings.enabled && Boolean(settings.smtpUrl && settings.from);
}

/** "Name <a@b.c>" or "a@b.c" to a lowercase address, or "" when it is not one. */
export function emailAddress(value: unknown) {
  if (typeof value !== "string") return "";
  const address = (value.match(/<([^>]+)>/)?.[1] ?? value).trim().toLowerCase();
  return ADDRESS.test(address) ? address : "";
}

/** Sends one plain-text email. Refuses when email is off, so nothing is dropped silently. */
export async function sendEmail(input: { to: string; subject: string; text: string; inReplyTo?: string }) {
  if (!emailReady()) return { ok: false as const, error: EMAIL_DISABLED };
  const settings = config();
  try {
    // shortcut: one SMTP connection per message, fine for small campaigns; pool the transport if sends grow to thousands.
    const info = await nodemailer.createTransport(settings.smtpUrl).sendMail({
      from: settings.from,
      to: input.to,
      subject: input.subject,
      text: input.text,
      ...(input.inReplyTo ? { inReplyTo: input.inReplyTo, references: input.inReplyTo } : {}),
    });
    return { ok: true as const, id: String(info.messageId ?? "") };
  } catch (error) {
    return { ok: false as const, error: `The mail server refused the message: ${error instanceof Error ? error.message : "no reason given"}` };
  }
}

/** Timing-safe check of the x-plu-inbound-secret header. An unset secret refuses everything. */
export function inboundSecretValid(header: string | null) {
  const secret = config().inboundSecret;
  if (!secret || !header) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header), digest(secret));
}

async function emailChannel() {
  await currentDb().insert(channels).values({ key: "email", name: "Email", channelType: "email", enabled: true, connectionState: "connected", capabilities: ["receive", "send"] })
    .onConflictDoNothing();
  const [channel] = await currentDb().select().from(channels).where(eq(channels.key, "email")).limit(1);
  if (!channel.enabled || channel.connectionState !== "connected") {
    await currentDb().update(channels).set({ enabled: true, connectionState: "connected", capabilities: ["receive", "send"] }).where(eq(channels.id, channel.id));
  }
  return channel;
}

async function identityFor(channelId: string, address: string) {
  const [existing] = await currentDb().select().from(communicationIdentities).where(and(eq(communicationIdentities.channelId, channelId), eq(communicationIdentities.participantKey, address))).limit(1);
  if (existing) return existing;
  // Link only when exactly one live customer has this address; an ambiguous match stays for a person to resolve.
  const matches = await currentDb().select({ id: customers.id }).from(customers)
    .where(and(eq(customers.emailNormalized, address), isNull(customers.archivedAt), isNull(customers.mergedIntoId))).limit(2);
  const customerId = matches.length === 1 ? matches[0].id : null;
  const [created] = await currentDb().insert(communicationIdentities).values({
    channelId,
    participantKey: address,
    customerId,
    displayLabel: address,
    matchStatus: customerId ? "matched" : "unresolved",
    sourceNote: customerId ? "Linked by email address on the first incoming email." : "First seen on an incoming email.",
  }).returning();
  return created;
}

async function openConversationFor(organizationId: string, channelId: string, identity: typeof communicationIdentities.$inferSelect, subject: string) {
  const [open] = await currentDb().select().from(conversations)
    .where(and(eq(conversations.identityId, identity.id), isNull(conversations.archivedAt), isNull(conversations.resolvedAt)))
    .orderBy(desc(conversations.lastActivityAt)).limit(1);
  if (open) return open;
  const [created] = await currentDb().insert(conversations).values({
    businessNumber: await nextConversationNumber(organizationId),
    channelId,
    customerId: identity.customerId,
    identityId: identity.id,
    subject: subject || "(no subject)",
  }).returning();
  await currentDb().insert(conversationEvents).values({ conversationId: created.id, kind: "status", toValue: "new", reason: "Received by email" });
  await noteChange("conversation", created.id, "created", 1);
  if (created.customerId) {
    await currentDb().insert(customerActivities).values({ customerId: created.customerId, kind: "system", eventType: "conversation.created", body: created.businessNumber });
  }
  return created;
}

export type InboundEmail = { from?: unknown; to?: unknown; subject?: unknown; text?: unknown; messageId?: unknown };

/** Stores an authenticated inbound email as a conversation message. A repeated messageId is stored once. */
export async function receiveInboundEmail(payload: InboundEmail) {
  const from = emailAddress(payload.from);
  const messageId = typeof payload.messageId === "string" ? payload.messageId.trim() : "";
  if (!from || !messageId) return { ok: false as const, error: "A sender address and a messageId are required." };
  const subject = typeof payload.subject === "string" ? payload.subject.trim().slice(0, 500) : "";
  const text = typeof payload.text === "string" ? payload.text.slice(0, MAX_TEXT) : "";
  const key = config().organizationKey;
  const [organization] = await pg<{ id: string | null }[]>`select app_organization_id(${key}) as id`;
  if (!organization?.id) throw new Error(`Organization "${key}" was not found. Set EMAIL_ORGANIZATION_KEY.`);
  const organizationId = organization.id;
  return withOrganization(organizationId, async () => {
    // Serializes mail from one sender so two deliveries cannot open two conversations.
    await currentDb().execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${organizationId}:email:${from}`}, 0))`);
    const externalRef = `email:${messageId}`;
    const [duplicate] = await currentDb().select({ id: messages.id }).from(messages).where(eq(messages.externalRef, externalRef)).limit(1);
    if (duplicate) return { ok: true as const, stored: false, id: duplicate.id };
    const channel = await emailChannel();
    const identity = await identityFor(channel.id, from);
    const conversation = await openConversationFor(organizationId, channel.id, identity, subject);
    const [created] = await currentDb().insert(messages).values({
      conversationId: conversation.id,
      direction: "in",
      recordingState: "recorded",
      externalDelivery: "received",
      externalRef,
      messageType: "email",
      body: subject ? `Subject: ${subject}\n\n${text}` : text,
      senderLabel: from,
      actorKind: "customer",
      provenance: "Received by email.",
    }).returning();
    await currentDb().update(conversations).set({ lastMessageAt: created.createdAt, lastActivityAt: new Date(), updatedAt: new Date() }).where(eq(conversations.id, conversation.id));
    await noteChange("message", created.id, "recorded", 1);
    if (conversation.customerId) {
      await currentDb().insert(customerActivities).values({ customerId: conversation.customerId, kind: "system", eventType: "message.recorded", body: "Incoming email received." });
    }
    return { ok: true as const, stored: true, id: created.id, conversationId: conversation.id, customerId: conversation.customerId };
  });
}

/** Replies by email from an email conversation. Same ownership and idempotency rules as WhatsApp replies. */
export async function sendEmailReply(session: Session, input: { conversationId: string; body: string; idempotencyKey?: string }) {
  if (!session.organizationId || !hasGrant(session, "crm.messages", "write")) return { ok: false as const, error: "Forbidden" };
  const body = input.body.trim();
  if (!body) return { ok: false as const, error: "Enter a message." };
  if (!emailReady()) return { ok: false as const, error: EMAIL_DISABLED };
  const target = await withTenant(session, async () => {
    const visible = await conversationScope(session);
    const [row] = await currentDb().select({ conversation: conversations, channelKey: channels.key, recipient: communicationIdentities.participantKey })
      .from(conversations)
      .innerJoin(channels, eq(channels.id, conversations.channelId))
      .leftJoin(communicationIdentities, eq(communicationIdentities.id, conversations.identityId))
      .where(and(eq(conversations.id, input.conversationId), visible)).limit(1);
    if (!row) return { ok: false as const, error: "Forbidden" };
    if (row.channelKey !== "email" || !row.recipient) return { ok: false as const, error: "This conversation has no email address to reply to." };
    if (!(await canReplyToConversation(session, row.conversation))) {
      return { ok: false as const, error: row.conversation.assignedEmployeeId ? "Only the assigned employee can reply. Claim or transfer first." : "Claim this conversation before sending a reply." };
    }
    const reserved = await reserveIdempotency(session, "email.send", input.idempotencyKey, `${row.conversation.id}|${body}`);
    if (!reserved.fresh) return { ok: false as const, error: reserved.recordId ? "This message was already sent." : "This message is already being sent." };
    const [last] = await currentDb().select({ ref: messages.externalRef }).from(messages)
      .where(and(eq(messages.conversationId, row.conversation.id), eq(messages.direction, "in"), sql`${messages.externalRef} like 'email:%'`))
      .orderBy(desc(messages.createdAt)).limit(1);
    return { ok: true as const, recipient: row.recipient, subject: row.conversation.subject, inReplyTo: last?.ref.slice("email:".length), ownershipVersion: row.conversation.assignmentVersion };
  });
  if (!target.ok) return target;
  const subject = /^re:/i.test(target.subject) ? target.subject : `Re: ${target.subject}`;
  const sent = await sendEmail({ to: target.recipient, subject, text: body, inReplyTo: target.inReplyTo });
  if (!sent.ok) {
    await withTenant(session, () => releaseIdempotency(session, "email.send", input.idempotencyKey));
    return sent;
  }
  return withTenant(session, async () => {
    const [employee] = await currentDb().select().from(employees).where(eq(employees.userId, session.userId)).limit(1);
    const [created] = await currentDb().insert(messages).values({
      conversationId: input.conversationId,
      direction: "out",
      recordingState: "recorded",
      externalDelivery: "sent",
      externalRef: sent.id ? `email:${sent.id}` : "",
      messageType: "email",
      body,
      actorKind: "human",
      actorEmployeeId: employee?.id ?? null,
      ownershipVersionAtSend: target.ownershipVersion,
      senderLabel: session.name || "Staff",
      provenance: "Sent by email.",
      createdBy: session.userId,
    }).returning();
    await finishIdempotency(session, "email.send", input.idempotencyKey, created.id);
    await currentDb().update(conversations).set({ lastMessageAt: created.createdAt, lastActivityAt: created.createdAt, updatedAt: new Date() }).where(eq(conversations.id, input.conversationId));
    await noteChange("message", created.id, "recorded", 1);
    return { ok: true as const, id: created.id };
  });
}
