"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { organizations } from "@/server/db/schema";
import { assignConversation, canReplyToConversationId, createConversation, linkConversationCustomer, markNotificationRead, recordMessage, setConversationStatus, setHandlingMode, takeOverConversation } from "@/server/crm/inbox";
import { addInternalNote, createTicket, createTicketTask, linkTicketConversation, updateTicket } from "@/server/crm/tickets";
import { sendWhatsAppReply } from "@/server/crm/whatsapp";
import { sendEmailReply } from "@/server/crm/email";
import { currentDb, withTenant } from "@/server/tenant";

async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

function destination(formData: FormData, fallback: string) {
  const value = String(formData.get("return") ?? fallback);
  return value.startsWith("/") && !value.startsWith("//") ? value : fallback;
}

function withNote(path: string, key: string, value: string) {
  const join = path.includes("?") ? "&" : "?";
  return `${path}${join}${key}=${encodeURIComponent(value)}`;
}

export async function createConversationAction(formData: FormData) {
  const session = await requireUser();
  const result = await createConversation(session, {
    subject: String(formData.get("subject") ?? ""),
    customerId: String(formData.get("customerId") ?? ""),
    departmentId: String(formData.get("departmentId") ?? ""),
    priority: String(formData.get("priority") ?? ""),
    participantKey: String(formData.get("participantKey") ?? ""),
  });
  if (!result.ok) redirect(`/crm/inbox/new?error=${encodeURIComponent(result.error)}`);
  redirect(`/crm/inbox/${result.id}`);
}

export async function recordMessageAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("conversationId") ?? "");
  const result = await recordMessage(session, {
    conversationId: id,
    direction: String(formData.get("direction") ?? "out"),
    body: String(formData.get("body") ?? ""),
    draft: formData.get("draft") === "yes",
  });
  if (!result.ok) redirect(withNote(`/crm/inbox/${id}`, "error", result.error));
  redirect(`/crm/inbox/${id}?saved=1`);
}

export async function sendWhatsAppReplyAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("conversationId") ?? "");
  const result = await sendWhatsAppReply(session, {
    conversationId: id,
    body: String(formData.get("body") ?? ""),
    idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
  });
  if (!result.ok) redirect(withNote(`/crm/inbox/${id}`, "error", result.error));
  redirect(`/crm/inbox/${id}?sent=1`);
}

export type InboxSendResult = { ok: true; notice: string } | { ok: false; error: string };

/**
 * Composer submit. Returns a result instead of redirecting so the draft text survives an error.
 * Delivery is never simulated: only a configured, connected WhatsApp channel sends externally;
 * everything else is recorded locally and labelled as not delivered.
 */
export async function sendInboxMessageAction(formData: FormData): Promise<InboxSendResult> {
  const session = await requireUser();
  const conversationId = String(formData.get("conversationId") ?? "");
  const body = String(formData.get("body") ?? "");
  const idempotencyKey = String(formData.get("idempotencyKey") ?? "");
  const internal = formData.get("internal") === "yes";
  const draft = formData.get("draft") === "yes" && !internal;
  const transport = String(formData.get("transport") ?? "local");
  const version = Number(formData.get("version") ?? "");
  if (!conversationId) return { ok: false, error: "Select a conversation first." };
  if (!body.trim()) return { ok: false, error: "Enter a message." };

  if (!internal && !draft && transport === "whatsapp") {
    // sendWhatsAppReply verifies the channel and configuration; ownership is enforced here.
    if (!(await canReplyToConversationId(session, conversationId))) {
      return { ok: false, error: "Only the assigned employee can reply. Claim or take over first." };
    }
    const sent = await sendWhatsAppReply(session, { conversationId, body, idempotencyKey });
    if (!sent.ok) return { ok: false, error: sent.error };
    revalidatePath("/crm/inbox");
    return { ok: true, notice: "Sent to WhatsApp. Delivery status updates as WhatsApp reports it." };
  }

  if (!internal && !draft && transport === "email") {
    // sendEmailReply checks EMAIL_ENABLED, the channel and ownership.
    const sent = await sendEmailReply(session, { conversationId, body, idempotencyKey });
    if (!sent.ok) return { ok: false, error: sent.error };
    revalidatePath("/crm/inbox");
    return { ok: true, notice: "Sent by email." };
  }

  const result = await recordMessage(session, {
    conversationId,
    direction: "out",
    body,
    internal,
    draft,
    idempotencyKey,
    expectedOwnershipVersion: Number.isFinite(version) ? version : undefined,
  });
  if (!result.ok) return { ok: false, error: result.error };
  revalidatePath("/crm/inbox");
  return { ok: true, notice: internal ? "Internal note saved. The customer cannot see it." : draft ? "Draft saved. It was not sent." : "Recorded locally. Nothing was delivered to the customer." };
}

export async function assignConversationAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const back = destination(formData, `/crm/inbox/${id}`);
  const result = await assignConversation(session, id, String(formData.get("employeeId") ?? ""), Number(formData.get("version") ?? "0"));
  if (!result.ok) redirect(withNote(back, "error", result.error));
  redirect(withNote(back, "saved", "1"));
}

export async function takeOverConversationAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const back = destination(formData, `/crm/inbox?c=${id}`);
  const result = await takeOverConversation(session, id, Number(formData.get("version") ?? "0"));
  if (!result.ok) redirect(withNote(back, "error", result.error));
  redirect(withNote(back, "saved", "1"));
}

export async function setHandlingModeAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const back = destination(formData, `/crm/inbox?c=${id}`);
  const result = await setHandlingMode(session, id, String(formData.get("mode") ?? ""), Number(formData.get("version") ?? "0"));
  if (!result.ok) redirect(withNote(back, "error", result.error));
  redirect(withNote(back, "saved", "1"));
}

export async function setConversationStatusAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const back = destination(formData, `/crm/inbox/${id}`);
  const result = await setConversationStatus(session, id, String(formData.get("status") ?? ""), Number(formData.get("version") ?? "0"));
  if (!result.ok) redirect(withNote(back, "error", result.error));
  redirect(withNote(back, "saved", "1"));
}

export async function linkConversationCustomerAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const back = destination(formData, `/crm/inbox/${id}`);
  const result = await linkConversationCustomer(session, id, String(formData.get("customerId") ?? ""));
  if (!result.ok) redirect(withNote(back, "error", result.error));
  redirect(withNote(back, "saved", "1"));
}

export async function createTicketAction(formData: FormData) {
  const session = await requireUser();
  const result = await createTicket(session, {
    subject: String(formData.get("subject") ?? ""),
    description: String(formData.get("description") ?? ""),
    customerId: String(formData.get("customerId") ?? ""),
    conversationId: String(formData.get("conversationId") ?? ""),
    leadId: String(formData.get("leadId") ?? ""),
    categoryId: String(formData.get("categoryId") ?? ""),
    priority: String(formData.get("priority") ?? ""),
    departmentId: String(formData.get("departmentId") ?? ""),
    dueOn: String(formData.get("dueOn") ?? ""),
    idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
  });
  const back = destination(formData, "/crm/tickets/new");
  if (!result.ok) redirect(withNote(back, "error", result.error));
  redirect(`/crm/tickets/${result.id}`);
}

export async function updateTicketAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const result = await updateTicket(session, id, {
    priority: String(formData.get("priority") ?? ""),
    status: String(formData.get("status") ?? ""),
    summary: String(formData.get("summary") ?? ""),
    reason: String(formData.get("reason") ?? ""),
    assignedEmployeeId: formData.has("assignedEmployeeId") ? String(formData.get("assignedEmployeeId") ?? "") : undefined,
    dueOn: formData.has("dueOn") ? String(formData.get("dueOn") ?? "") : undefined,
    version: Number(formData.get("version") ?? "0"),
  });
  if (!result.ok) redirect(withNote(`/crm/tickets/${id}`, "error", result.error));
  redirect(`/crm/tickets/${id}?saved=1`);
}

export async function addServiceNoteAction(formData: FormData) {
  const session = await requireUser();
  const ticketId = String(formData.get("ticketId") ?? "");
  const conversationId = String(formData.get("conversationId") ?? "");
  const result = await addInternalNote(session, {
    body: String(formData.get("body") ?? ""),
    ticketId,
    conversationId,
    customerId: String(formData.get("customerId") ?? ""),
    leadId: String(formData.get("leadId") ?? ""),
  });
  const back = ticketId ? `/crm/tickets/${ticketId}` : `/crm/inbox/${conversationId}`;
  if (!result.ok) redirect(withNote(back, "error", result.error));
  redirect(`${back}?saved=1`);
}

export async function linkTicketConversationAction(formData: FormData) {
  const session = await requireUser();
  const ticketId = String(formData.get("ticketId") ?? "");
  const result = await linkTicketConversation(session, ticketId, String(formData.get("conversationId") ?? ""));
  if (!result.ok) redirect(withNote(`/crm/tickets/${ticketId}`, "error", result.error));
  redirect(`/crm/tickets/${ticketId}?saved=1`);
}

export async function createTicketTaskAction(formData: FormData) {
  const session = await requireUser();
  const ticketId = String(formData.get("ticketId") ?? "");
  const result = await createTicketTask(session, ticketId, String(formData.get("title") ?? ""));
  if (!result.ok) redirect(withNote(`/crm/tickets/${ticketId}`, "error", result.error));
  redirect(`/crm/tickets/${ticketId}?saved=1`);
}

export async function markNotificationReadAction(formData: FormData) {
  const session = await requireUser();
  await markNotificationRead(session, String(formData.get("id") ?? ""));
  redirect("/crm/notifications");
}

export async function saveTimezoneAction(formData: FormData) {
  const session = await requireUser();
  const zone = String(formData.get("timezone") ?? "").trim();
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date());
  } catch {
    redirect("/settings/organization?error=Enter%20a%20valid%20IANA%20timezone.");
  }
  if (!session.organizationId || !hasGrant(session, "organization.settings", "write")) redirect("/denied");
  await withTenant(session, () => currentDb().update(organizations).set({ reportingTimezone: zone }).where(eq(organizations.id, session.organizationId!)));
  redirect("/settings/organization?saved=1");
}
