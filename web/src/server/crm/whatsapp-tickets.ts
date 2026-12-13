import { createHash } from "node:crypto";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import {
  communicationIdentities,
  conversations,
  customerActivities,
  customers,
  messages,
  ticketConversationLinks,
  ticketCounters,
  ticketEvents,
  ticketExtractionJobs,
  ticketFieldProvenance,
  tickets,
} from "../db/schema";
import { noteChange } from "../ops/changes";
import { currentDb } from "../tenant";
import { normalizePhone } from "./identity";
import { classifyOrderText, grokOrderIntakeConfig } from "./grok-order-intake";
import { syncWhatsAppOrderDraft } from "./whatsapp-orders";
import {
  aiExtractionEnabled,
  aiTicketPopulationEnabled,
  groqLiveEnabled,
  whatsappAutoTicketEnabled,
  whatsappExtractionEnabled,
  whatsappOrderIntakeEnabled,
} from "./features";

const REQUIRED_FIELDS = ["request_type", "delivery_date", "city", "budget"] as const;

export type ExtractedRequirements = {
  fields: Record<string, string>;
  missing: string[];
  subject: string;
  description: string;
  followUpQuestion: string;
};

export type TicketAutomationResult = {
  ticketId: string | null;
  created: boolean;
  updated: boolean;
  extractionJobId: string | null;
  skipped: boolean;
  reason: string;
};

function fingerprint(parts: string[]) {
  return createHash("sha256").update(parts.join("|")).digest("hex");
}

function heuristicExtract(body: string, profileName: string | undefined): ExtractedRequirements {
  const text = body.trim();
  const normalizedDigits = text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
  const fields: Record<string, string> = {};

  if (/\b(order|bouquet|arrangement|delivery|wedding|event|gift)\b/i.test(text)) {
    fields.request_type = (text.match(/\b(order|bouquet|arrangement|delivery|wedding|event|gift)\b/i)?.[1] ?? "order").toLowerCase();
  }
  if (/(?:بوكيه|بوكية|باقة|ورد)/.test(text)) fields.request_type = "bouquet";
  const dateMatch = text.match(/\b(20\d{2}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}|tomorrow|today|next week)\b/i);
  if (dateMatch) fields.delivery_date = dateMatch[1];
  const arabicDate = text.match(/(?:بكره|بكرة|غدا|غداً|النهارده|اليوم|الأسبوع الجاي)/);
  if (arabicDate) fields.delivery_date = arabicDate[0];
  const cityMatch = text.match(/\b(?:in|to|at)\s+([A-Za-z][A-Za-z\s-]{2,40})\b/);
  if (cityMatch) fields.city = cityMatch[1].trim();
  const budgetMatch = normalizedDigits.match(/(?:budget|SAR|USD|\$)\s*:?\s*([0-9]+(?:\.[0-9]+)?)/i) ?? normalizedDigits.match(/\b([0-9]+(?:\.[0-9]+)?)\s*(?:SAR|USD)\b/i);
  if (budgetMatch) fields.budget = budgetMatch[1];
  const egyptianBudget = normalizedDigits.match(/([0-9]+(?:\.[0-9]+)?)\s*(?:جنيهات|جنيها|جنيه|EGP)(?:\s|$)/i);
  if (egyptianBudget) {
    fields.budget = egyptianBudget[1];
    fields.budget_currency = "EGP";
  }
  if (/(?:احمر|أحمر|حمرا|حمراء)/.test(text)) fields.color = "red";
  if (profileName) fields.customer_name = profileName;

  const missing = REQUIRED_FIELDS.filter((key) => !fields[key]);
  const subject = fields.request_type
    ? `WhatsApp ${fields.request_type}${fields.city ? ` — ${fields.city}` : ""}`
    : text.slice(0, 80) || "WhatsApp request";
  const followUpQuestion = missing.length
    ? `To complete your request, please share: ${missing.join(", ")}.`
    : "";
  return {
    fields,
    missing,
    subject,
    description: text,
    followUpQuestion,
  };
}

/** Structured extractor. Live Groq stays off unless GROQ_ENABLED + key are set. */
export async function extractRequirements(body: string, profileName?: string): Promise<ExtractedRequirements & { adapterKey: string }> {
  if (!aiExtractionEnabled()) {
    const base = heuristicExtract(body, profileName);
    return { ...base, adapterKey: "rules" };
  }
  if (groqLiveEnabled()) {
    // Live Groq adapter is bounded behind feature flags and is not invoked without approval keys.
    // Fallback remains deterministic until the live adapter is explicitly accepted.
    const base = heuristicExtract(body, profileName);
    return { ...base, adapterKey: "groq-fallback-rules" };
  }
  const base = heuristicExtract(body, profileName);
  return { ...base, adapterKey: "fake" };
}

async function nextTicketNumber(organizationId: string) {
  await currentDb().insert(ticketCounters).values({ organizationId, nextValue: 1 }).onConflictDoUpdate({
    target: ticketCounters.organizationId,
    set: { nextValue: sql`${ticketCounters.nextValue} + 1` },
  });
  const [row] = await currentDb().select().from(ticketCounters).where(eq(ticketCounters.organizationId, organizationId)).limit(1);
  return `TK-${String(row?.nextValue ?? 1).padStart(5, "0")}`;
}

function senderPhoneNumber(senderPhone: string | undefined) {
  const phone = senderPhone ? normalizePhone(senderPhone.startsWith("+") ? senderPhone : `+${senderPhone}`) : null;
  return { phone, comparable: phone?.replace(/[^\d]/g, "") ?? "" };
}

/** Read-only: finds an existing customer for the sender. Never inserts or updates. */
export async function matchInboundCustomer(waId: string, senderPhone: string | undefined) {
  const [linked] = await currentDb().select({ customer: customers }).from(communicationIdentities)
    .innerJoin(customers, eq(customers.id, communicationIdentities.customerId))
    .where(eq(communicationIdentities.participantKey, waId)).limit(1);
  if (linked) return { customer: linked.customer, basis: "linked_identity" as const };
  const { phone, comparable } = senderPhoneNumber(senderPhone);
  if (phone) {
    const [existing] = await currentDb().select().from(customers).where(
      or(
        eq(customers.phoneNormalized, phone),
        eq(customers.phoneNormalized, comparable),
        eq(customers.phoneNormalized, `+${comparable}`),
      ),
    ).limit(1);
    if (existing) return { customer: existing, basis: "phone" as const };
  }
  return null;
}

async function resolveOrRegisterCustomer(organizationId: string, waId: string, profileName: string | undefined, senderPhone: string | undefined) {
  const matched = await matchInboundCustomer(waId, senderPhone);
  if (matched) return matched.customer;
  const { phone, comparable } = senderPhoneNumber(senderPhone);
  const [created] = await currentDb().insert(customers).values({
    displayName: profileName?.trim() || (phone ? `WhatsApp +${comparable}` : "WhatsApp customer"),
    phone,
    phoneNormalized: phone,
    acquisitionSource: "whatsapp",
  }).returning();
  return created;
}

async function openTicketForConversation(organizationId: string, conversationId: string, customerId: string | null) {
  const [linked] = await currentDb().select({ ticket: tickets })
    .from(ticketConversationLinks)
    .innerJoin(tickets, eq(tickets.id, ticketConversationLinks.ticketId))
    .where(and(
      eq(ticketConversationLinks.conversationId, conversationId),
      isNull(tickets.archivedAt),
      isNull(tickets.closedAt),
      inArray(tickets.status, ["new", "open", "progress", "waiting", "reopened"]),
    ))
    .orderBy(desc(tickets.updatedAt))
    .limit(1);
  if (linked) return { ticket: linked.ticket, created: false };

  const [byConversation] = await currentDb().select().from(tickets).where(and(
    eq(tickets.conversationId, conversationId),
    isNull(tickets.archivedAt),
    isNull(tickets.closedAt),
  )).orderBy(desc(tickets.updatedAt)).limit(1);
  if (byConversation) return { ticket: byConversation, created: false };

  const ticketNumber = await nextTicketNumber(organizationId);
  const [created] = await currentDb().insert(tickets).values({
    ticketNumber,
    subject: "WhatsApp request",
    description: "",
    customerId,
    conversationId,
    source: "whatsapp",
    status: "new",
    priority: "normal",
    extractionStatus: "pending",
  }).returning();
  await currentDb().insert(ticketConversationLinks).values({ ticketId: created.id, conversationId }).onConflictDoNothing();
  await currentDb().insert(ticketEvents).values({ ticketId: created.id, kind: "status", toValue: "new", reason: "Auto-created from WhatsApp" });
  await noteChange("ticket", created.id, "created", 1);
  if (customerId) {
    await currentDb().insert(customerActivities).values({
      customerId,
      kind: "system",
      eventType: "ticket.created",
      body: created.ticketNumber,
    });
  }
  return { ticket: created, created: true };
}

async function applyExtraction(
  ticketId: string,
  messageId: string,
  jobId: string,
  extraction: ExtractedRequirements,
  adapterKey: string,
) {
  if (!aiTicketPopulationEnabled() && adapterKey !== "rules") {
    // Population disabled: still store job outcome, leave human-confirmed fields alone.
  }
  const existing = await currentDb().select().from(ticketFieldProvenance).where(eq(ticketFieldProvenance.ticketId, ticketId));
  const protectedKeys = new Set(existing.filter((row) => row.confirmedByHuman || row.sourceKind === "erp").map((row) => row.fieldKey));
  const requirements: Record<string, string> = {};
  for (const row of existing) requirements[row.fieldKey] = row.fieldValue;

  for (const [key, value] of Object.entries(extraction.fields)) {
    if (!value.trim()) continue;
    if (protectedKeys.has(key)) continue;
    requirements[key] = value.trim();
    await currentDb().insert(ticketFieldProvenance).values({
      ticketId,
      fieldKey: key,
      fieldValue: value.trim(),
      sourceKind: adapterKey.startsWith("groq") ? "ai" : adapterKey === "rules" ? "rules" : "ai",
      confirmedByHuman: false,
      messageId,
      extractionJobId: jobId,
    }).onConflictDoNothing();
    await currentDb().update(ticketFieldProvenance).set({
      fieldValue: value.trim(),
      sourceKind: adapterKey.startsWith("groq") ? "ai" : adapterKey === "rules" ? "rules" : "ai",
      messageId,
      extractionJobId: jobId,
    }).where(and(
      eq(ticketFieldProvenance.ticketId, ticketId),
      eq(ticketFieldProvenance.fieldKey, key),
      eq(ticketFieldProvenance.confirmedByHuman, false),
    ));
  }

  const missing = REQUIRED_FIELDS.filter((key) => !requirements[key]);
  const [updated] = await currentDb().update(tickets).set({
    subject: extraction.subject.slice(0, 160),
    description: extraction.description.slice(0, 4000),
    requirementsJson: requirements,
    missingFieldsJson: missing,
    extractionStatus: missing.length ? "needs_info" : "complete",
    lastExtractionAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(tickets.id, ticketId)).returning();

  await currentDb().insert(ticketEvents).values({
    ticketId,
    kind: "extraction",
    toValue: updated?.extractionStatus ?? "complete",
    reason: missing.length ? `Missing: ${missing.join(", ")}` : "Requirements complete",
  });
  await noteChange("ticket", ticketId, "updated", updated?.assignmentVersion ?? 1);
  return { missing, requirements };
}

type InboundTicketInput = {
  organizationId: string;
  conversationId: string;
  messageId: string;
  externalRef: string;
  body: string;
  waId: string;
  phone?: string;
  profileName?: string;
  messageType?: string;
};

/**
 * Extraction-only intake: stages the extracted fields and any existing customer
 * match on a job with no ticket. Customers, tickets and the conversation are untouched.
 */
async function stageInboundExtraction(input: InboundTicketInput): Promise<TicketAutomationResult> {
  const requestFingerprint = fingerprint([input.organizationId, input.conversationId, input.externalRef || input.messageId, "staged-extract-v1"]);
  const [prior] = await currentDb().select({ id: ticketExtractionJobs.id }).from(ticketExtractionJobs)
    .where(eq(ticketExtractionJobs.requestFingerprint, requestFingerprint)).limit(1);
  if (prior) return { ticketId: null, created: false, updated: false, extractionJobId: prior.id, skipped: true, reason: "Duplicate extraction job" };
  const matched = await matchInboundCustomer(input.waId, input.phone);
  const extraction = await extractRequirements(input.body, input.profileName);
  const intake = whatsappOrderIntakeEnabled() && Boolean(input.body.trim()) &&
    ["text", "interactive", "button"].includes(input.messageType ?? "text");
  const pendingGrok = intake && grokOrderIntakeConfig().configured;
  const extracted: Record<string, string> = { ...extraction.fields, ...(intake ? classifyOrderText(input.body) : {}) };
  if (matched) {
    extracted["match.customer_id"] = matched.customer.id;
    extracted["match.basis"] = matched.basis;
  }
  const [job] = await currentDb().insert(ticketExtractionJobs).values({
    conversationId: input.conversationId,
    ticketId: null,
    messageId: input.messageId,
    externalMessageRef: input.externalRef,
    adapterKey: pendingGrok ? "grok-pending" : extraction.adapterKey,
    status: "staged",
    requestFingerprint,
    extractedJson: extracted,
    missingFieldsJson: extraction.missing,
    completedAt: pendingGrok ? null : new Date(),
  }).onConflictDoNothing().returning();
  if (job && intake && !pendingGrok) {
    await syncWhatsAppOrderDraft({ ...input, fields: extracted, adapterKey: "rules" });
  }
  return {
    ticketId: null,
    created: false,
    updated: false,
    extractionJobId: job?.id ?? null,
    skipped: !job,
    reason: job ? (pendingGrok ? "Queued for Grok extraction" : "Extraction staged for human review") : "Duplicate extraction job",
  };
}

/**
 * After an inbound WhatsApp message is persisted. By default (extraction-only mode)
 * this only stages extraction. The legacy path that registers customers and opens
 * tickets runs only with EXTRACTION_ONLY_MODE=false and WHATSAPP_AUTO_TICKET_ENABLED=true.
 */
export async function processInboundWhatsAppTicket(input: InboundTicketInput): Promise<TicketAutomationResult> {
  if (whatsappOrderIntakeEnabled() || !whatsappAutoTicketEnabled()) {
    if (!whatsappExtractionEnabled()) {
      return { ticketId: null, created: false, updated: false, extractionJobId: null, skipped: true, reason: "Extraction disabled" };
    }
    return stageInboundExtraction(input);
  }

  const requestFingerprint = fingerprint([input.organizationId, input.conversationId, input.externalRef || input.messageId, "ticket-extract-v1"]);
  const [priorJob] = await currentDb().select().from(ticketExtractionJobs)
    .where(and(eq(ticketExtractionJobs.organizationId, input.organizationId), eq(ticketExtractionJobs.requestFingerprint, requestFingerprint)))
    .limit(1);
  if (priorJob) {
    return {
      ticketId: priorJob.ticketId,
      created: false,
      updated: false,
      extractionJobId: priorJob.id,
      skipped: true,
      reason: "Duplicate extraction job",
    };
  }

  const customer = await resolveOrRegisterCustomer(input.organizationId, input.waId, input.profileName, input.phone);
  await currentDb().update(conversations).set({ customerId: customer.id, updatedAt: new Date() }).where(and(
    eq(conversations.id, input.conversationId),
    isNull(conversations.customerId),
  ));
  await currentDb().update(communicationIdentities).set({
    customerId: customer.id,
    matchStatus: "matched",
  }).where(and(
    eq(communicationIdentities.participantKey, input.waId),
    isNull(communicationIdentities.customerId),
  ));

  const opened = await openTicketForConversation(input.organizationId, input.conversationId, customer.id);
  const extraction = await extractRequirements(input.body, input.profileName);

  const [job] = await currentDb().insert(ticketExtractionJobs).values({
    conversationId: input.conversationId,
    ticketId: opened.ticket.id,
    messageId: input.messageId,
    externalMessageRef: input.externalRef,
    adapterKey: extraction.adapterKey,
    status: "pending",
    requestFingerprint,
  }).onConflictDoNothing().returning();

  if (!job) {
    return {
      ticketId: opened.ticket.id,
      created: opened.created,
      updated: false,
      extractionJobId: null,
      skipped: true,
      reason: "Extraction job already recorded",
    };
  }

  try {
    const applied = await applyExtraction(opened.ticket.id, input.messageId, job.id, extraction, extraction.adapterKey);
    await currentDb().update(ticketExtractionJobs).set({
      status: "completed",
      extractedJson: applied.requirements,
      missingFieldsJson: applied.missing,
      completedAt: new Date(),
    }).where(eq(ticketExtractionJobs.id, job.id));
    return {
      ticketId: opened.ticket.id,
      created: opened.created,
      updated: true,
      extractionJobId: job.id,
      skipped: false,
      reason: applied.missing.length ? "Ticket updated; missing fields remain" : "Ticket updated",
    };
  } catch (error) {
    await currentDb().update(ticketExtractionJobs).set({
      status: "failed",
      errorText: error instanceof Error ? error.message : String(error),
      completedAt: new Date(),
    }).where(eq(ticketExtractionJobs.id, job.id));
    throw error;
  }
}

/** Re-run deterministic extraction for an already persisted inbound message. */
export async function reprocessInboundWhatsAppTicketMessage(organizationId: string, messageId: string) {
  if (!whatsappAutoTicketEnabled()) throw new Error("Extraction-only mode: tickets are not updated automatically.");
  const [message] = await currentDb().select().from(messages).where(and(
    eq(messages.id, messageId),
    eq(messages.organizationId, organizationId),
    eq(messages.direction, "in"),
  )).limit(1);
  if (!message) throw new Error("Inbound message not found");
  const [job] = await currentDb().select().from(ticketExtractionJobs).where(and(
    eq(ticketExtractionJobs.messageId, messageId),
    eq(ticketExtractionJobs.organizationId, organizationId),
  )).limit(1);
  if (!job?.ticketId || job.conversationId !== message.conversationId) throw new Error("Ticket extraction job not found");
  const [ticket] = await currentDb().select({ id: tickets.id }).from(tickets).where(and(
    eq(tickets.id, job.ticketId),
    eq(tickets.organizationId, organizationId),
    eq(tickets.conversationId, message.conversationId),
  )).limit(1);
  if (!ticket) throw new Error("Ticket not found for inbound message");

  const extraction = await extractRequirements(message.body);
  const previous = job.extractedJson as Record<string, string>;
  if (Object.entries(extraction.fields).every(([key, value]) => previous[key] === value)) {
    return { updated: false, ticketId: ticket.id, missing: job.missingFieldsJson };
  }
  const applied = await applyExtraction(ticket.id, message.id, job.id, extraction, extraction.adapterKey);
  await currentDb().update(ticketExtractionJobs).set({
    status: "completed",
    adapterKey: extraction.adapterKey,
    extractedJson: applied.requirements,
    missingFieldsJson: applied.missing,
    errorText: "",
    completedAt: new Date(),
  }).where(eq(ticketExtractionJobs.id, job.id));
  return { updated: true, ticketId: ticket.id, missing: applied.missing };
}

export async function confirmTicketField(ticketId: string, fieldKey: string, fieldValue: string, actorId: string) {
  await currentDb().insert(ticketFieldProvenance).values({
    ticketId,
    fieldKey,
    fieldValue,
    sourceKind: "human",
    confirmedByHuman: true,
  }).onConflictDoNothing();
  await currentDb().update(ticketFieldProvenance).set({
    fieldValue,
    sourceKind: "human",
    confirmedByHuman: true,
  }).where(and(eq(ticketFieldProvenance.ticketId, ticketId), eq(ticketFieldProvenance.fieldKey, fieldKey)));
  const rows = await currentDb().select().from(ticketFieldProvenance).where(eq(ticketFieldProvenance.ticketId, ticketId));
  const requirements = Object.fromEntries(rows.map((row) => [row.fieldKey, row.fieldValue]));
  const missing = REQUIRED_FIELDS.filter((key) => !requirements[key]);
  await currentDb().update(tickets).set({
    requirementsJson: requirements,
    missingFieldsJson: missing,
    extractionStatus: missing.length ? "needs_info" : "complete",
    updatedAt: new Date(),
  }).where(eq(tickets.id, ticketId));
  await currentDb().insert(ticketEvents).values({
    ticketId,
    kind: "field_confirmed",
    toValue: fieldKey,
    actorId,
    reason: "Human confirmed field",
  });
}
