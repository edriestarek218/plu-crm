import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { campaignRecipients, campaignSends, customerGroups, customers, departments, marketingAudiences, marketingSettings, messageTemplates } from "../db/schema";
import { customerFilters } from "../crm/customers";
import { emailReady, EMAIL_DISABLED, sendEmail } from "../crm/email";
import { sendWhatsAppTemplate, whatsappConfigured } from "../crm/whatsapp";
import { enqueueJob } from "../jobs/queue";
import { CONFLICT } from "../ops/changes";
import { currentDb, withOrganization, withTenant } from "../tenant";

export const CHANNELS = ["whatsapp", "email"] as const;
export const TEMPLATE_CATEGORIES = ["marketing", "utility", "authentication"] as const;
export const TEMPLATE_STATUSES = ["draft", "submitted", "approved", "rejected"] as const;
export const AUDIENCE_FILTERS = ["kind", "status", "department", "assigned", "group", "q"] as const;
type Channel = (typeof CHANNELS)[number];

const WHATSAPP_NAME = /^[a-z0-9_]{1,512}$/;
const LANGUAGE = /^[a-z]{2,3}(_[A-Z]{2})?$/;
const WHATSAPP_OFF = "WhatsApp campaigns are off. The owner must turn them on, and WHATSAPP_ENABLED with the WhatsApp credentials must be set.";

const isChannel = (value: string): value is Channel => (CHANNELS as readonly string[]).includes(value);

// ---------- Templates (O75) ----------

export async function listTemplates(session: Session) {
  if (!session.organizationId || !hasGrant(session, "marketing.templates", "read")) return null;
  return withTenant(session, () => currentDb().select().from(messageTemplates).orderBy(asc(messageTemplates.channel), asc(messageTemplates.name)));
}

/** Creates or edits a template. Any edit returns it to draft, because the provider approved the old text. */
export async function saveTemplate(session: Session, input: { id?: string; channel: string; name: string; language: string; category: string; subject?: string; body: string; expectedVersion?: number }) {
  if (!session.organizationId || !hasGrant(session, "marketing.templates", "write")) return { ok: false as const, error: "Forbidden" };
  const name = input.name.trim();
  const language = input.language.trim();
  const body = input.body.trim();
  const subject = input.subject?.trim() ?? "";
  if (!isChannel(input.channel)) return { ok: false as const, error: "Choose WhatsApp or email." };
  if (!(TEMPLATE_CATEGORIES as readonly string[]).includes(input.category)) return { ok: false as const, error: "Choose a category." };
  if (input.channel === "whatsapp" ? !WHATSAPP_NAME.test(name) : !name) {
    return { ok: false as const, error: input.channel === "whatsapp" ? "Enter the template name exactly as registered with WhatsApp: lowercase letters, digits and _." : "Enter a name." };
  }
  if (!LANGUAGE.test(language)) return { ok: false as const, error: "Enter a language code such as en, ar or en_US." };
  if (!body) return { ok: false as const, error: "Enter the message body." };
  if (input.channel === "email" && !subject) return { ok: false as const, error: "Email templates need a subject." };
  const values = { channel: input.channel, name, language, category: input.category, subject, body };
  return withTenant(session, async () => {
    if (input.id) {
      const [updated] = await currentDb().update(messageTemplates).set({ ...values, status: "draft", statusNote: "", recordVersion: sql`${messageTemplates.recordVersion} + 1`, updatedAt: new Date() })
        .where(and(eq(messageTemplates.id, input.id), eq(messageTemplates.recordVersion, input.expectedVersion ?? -1))).returning({ id: messageTemplates.id });
      return updated ? { ok: true as const, id: updated.id } : { ok: false as const, conflict: true, error: CONFLICT };
    }
    const [created] = await currentDb().insert(messageTemplates).values({ ...values, createdBy: session.userId }).onConflictDoNothing().returning({ id: messageTemplates.id });
    return created ? { ok: true as const, id: created.id } : { ok: false as const, error: "A template with this channel, name and language already exists." };
  });
}

/** Draft and submitted need write; recording the provider's approved or rejected decision needs approve. */
export async function setTemplateStatus(session: Session, id: string, status: string, note: string, expectedVersion: number) {
  if (!(TEMPLATE_STATUSES as readonly string[]).includes(status)) return { ok: false as const, error: "Choose a status." };
  const grant = status === "approved" || status === "rejected" ? "approve" : "write";
  if (!session.organizationId || !hasGrant(session, "marketing.templates", grant)) return { ok: false as const, error: "Forbidden" };
  if (status === "rejected" && !note.trim()) return { ok: false as const, error: "Give the rejection reason." };
  return withTenant(session, async () => {
    const [updated] = await currentDb().update(messageTemplates).set({ status, statusNote: note.trim(), recordVersion: sql`${messageTemplates.recordVersion} + 1`, updatedAt: new Date() })
      .where(and(eq(messageTemplates.id, id), eq(messageTemplates.recordVersion, expectedVersion))).returning({ id: messageTemplates.id });
    return updated ? { ok: true as const } : { ok: false as const, conflict: true, error: CONFLICT };
  });
}

// ---------- Audiences (O72) ----------

/** Customers an audience reaches on a channel: its filters, live (not archived or merged), consenting, and reachable. */
function audienceWhere(filters: Record<string, string>, channel: Channel): SQL {
  const reachable = channel === "whatsapp"
    // WhatsApp needs an international number; the CRM never invents a country code.
    ? sql`(${customers.communicationPreferences}->>'whatsapp_marketing') = 'true' and ${customers.phoneNormalized} like '+%'`
    : sql`(${customers.communicationPreferences}->>'email_marketing') = 'true' and coalesce(${customers.emailNormalized}, '') <> ''`;
  const { kind, status, department, assigned, group, q } = filters;
  return and(isNull(customers.archivedAt), isNull(customers.mergedIntoId), reachable, ...customerFilters({ kind, status, department, assigned, group, q }))!;
}

function cleanFilters(filters: Record<string, string>) {
  return Object.fromEntries(AUDIENCE_FILTERS.map((key) => [key, filters[key]?.trim() ?? ""]).filter(([, value]) => value));
}

export async function saveAudience(session: Session, input: { id?: string; name: string; filters: Record<string, string>; expectedVersion?: number }) {
  if (!session.organizationId || !hasGrant(session, "marketing.audiences", "write")) return { ok: false as const, error: "Forbidden" };
  const name = input.name.trim();
  if (!name) return { ok: false as const, error: "Enter a name." };
  const filters = cleanFilters(input.filters);
  return withTenant(session, async () => {
    if (input.id) {
      const [updated] = await currentDb().update(marketingAudiences).set({ name, filters, recordVersion: sql`${marketingAudiences.recordVersion} + 1`, updatedAt: new Date() })
        .where(and(eq(marketingAudiences.id, input.id), eq(marketingAudiences.recordVersion, input.expectedVersion ?? -1))).returning({ id: marketingAudiences.id });
      return updated ? { ok: true as const, id: updated.id } : { ok: false as const, conflict: true, error: CONFLICT };
    }
    const [created] = await currentDb().insert(marketingAudiences).values({ name, filters, createdBy: session.userId }).onConflictDoNothing().returning({ id: marketingAudiences.id });
    return created ? { ok: true as const, id: created.id } : { ok: false as const, error: "An audience with that name already exists." };
  });
}

/** Departments and groups for the audience form; marketing has no customer grants to read them elsewhere. */
export async function audienceChoices(session: Session) {
  if (!session.organizationId || !hasGrant(session, "marketing.audiences", "read")) return { departments: [], groups: [] };
  return withTenant(session, async () => ({
    departments: await currentDb().select({ id: departments.id, name: departments.name }).from(departments).orderBy(asc(departments.name)),
    groups: await currentDb().select({ id: customerGroups.id, name: customerGroups.name }).from(customerGroups).where(isNull(customerGroups.archivedAt)).orderBy(asc(customerGroups.name)),
  }));
}

async function countAudience(filters: Record<string, string>, channel: Channel) {
  const [row] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(customers).where(audienceWhere(filters, channel));
  return row?.n ?? 0;
}

/** Audiences with the number of customers each reaches per channel. */
export async function listAudiences(session: Session) {
  if (!session.organizationId || !hasGrant(session, "marketing.audiences", "read")) return null;
  return withTenant(session, async () => {
    const rows = await currentDb().select().from(marketingAudiences).orderBy(asc(marketingAudiences.name));
    return Promise.all(rows.map(async (audience) => ({ audience, whatsapp: await countAudience(audience.filters, "whatsapp"), email: await countAudience(audience.filters, "email") })));
  });
}

// ---------- Owner switch ----------

async function whatsappCampaignsOn() {
  const [row] = await currentDb().select().from(marketingSettings).limit(1);
  return row?.whatsappCampaignsEnabled ?? false;
}

export async function getWhatsAppCampaignSwitch(session: Session) {
  if (!session.organizationId || !hasGrant(session, "marketing.sends", "read")) return null;
  return withTenant(session, whatsappCampaignsOn);
}

export async function setWhatsAppCampaignSwitch(session: Session, enabled: boolean) {
  if (!session.organizationId || !hasGrant(session, "marketing.settings", "admin")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    await currentDb().insert(marketingSettings).values({ whatsappCampaignsEnabled: enabled, updatedBy: session.userId })
      .onConflictDoUpdate({ target: marketingSettings.organizationId, set: { whatsappCampaignsEnabled: enabled, updatedBy: session.userId, updatedAt: new Date() } });
    return { ok: true as const };
  });
}

// ---------- Sends (B28, B29) and analytics (O74) ----------

export type DeliveryCounts = { queued: number; sent: number; delivered: number | null; read: number | null; failed: number; skipped: number };

/** Sent includes delivered and read. Email has no delivery or read receipts, so those stay blank, not zero. */
export function deliveryCounts(channel: string, rows: { status: string; n: number }[]): DeliveryCounts {
  const n = (...statuses: string[]) => rows.filter((row) => statuses.includes(row.status)).reduce((sum, row) => sum + row.n, 0);
  const receipts = channel === "whatsapp";
  return { queued: n("queued", "sending"), sent: n("sent", "delivered", "read"), delivered: receipts ? n("delivered", "read") : null, read: receipts ? n("read") : null, failed: n("failed"), skipped: n("skipped") };
}

export async function listSends(session: Session) {
  if (!session.organizationId || !hasGrant(session, "marketing.sends", "read")) return null;
  return withTenant(session, async () => {
    const sends = await currentDb().select({ send: campaignSends, templateName: messageTemplates.name, audienceName: marketingAudiences.name, audienceFilters: marketingAudiences.filters })
      .from(campaignSends)
      .innerJoin(messageTemplates, eq(messageTemplates.id, campaignSends.templateId))
      .innerJoin(marketingAudiences, eq(marketingAudiences.id, campaignSends.audienceId))
      .orderBy(desc(campaignSends.createdAt)).limit(200);
    const counts = sends.length ? await currentDb().select({ sendId: campaignRecipients.sendId, status: campaignRecipients.status, n: sql<number>`count(*)::int` })
      .from(campaignRecipients).where(inArray(campaignRecipients.sendId, sends.map((row) => row.send.id))).groupBy(campaignRecipients.sendId, campaignRecipients.status) : [];
    return Promise.all(sends.map(async (row) => ({
      ...row,
      // The count a draft would reach right now, shown before anyone presses Send.
      reach: row.send.status === "draft" && isChannel(row.send.channel) ? await countAudience(row.audienceFilters, row.send.channel) : null,
      delivery: deliveryCounts(row.send.channel, counts.filter((count) => count.sendId === row.send.id)),
    })));
  });
}

export async function createSend(session: Session, input: { name: string; templateId: string; audienceId: string }) {
  if (!session.organizationId || !hasGrant(session, "marketing.sends", "write")) return { ok: false as const, error: "Forbidden" };
  const name = input.name.trim();
  if (!name) return { ok: false as const, error: "Enter a name." };
  return withTenant(session, async () => {
    const [template] = await currentDb().select().from(messageTemplates).where(eq(messageTemplates.id, input.templateId)).limit(1);
    const [audience] = await currentDb().select({ id: marketingAudiences.id }).from(marketingAudiences).where(eq(marketingAudiences.id, input.audienceId)).limit(1);
    if (!template || !audience) return { ok: false as const, error: "Choose a template and an audience." };
    const [created] = await currentDb().insert(campaignSends).values({ name, channel: template.channel, templateId: template.id, audienceId: audience.id, createdBy: session.userId }).returning({ id: campaignSends.id });
    return { ok: true as const, id: created.id };
  });
}

/** Snapshots the recipients and queues the send. Only an approved template on an enabled channel goes out. */
export async function queueSend(session: Session, id: string, expectedVersion: number) {
  if (!session.organizationId || !hasGrant(session, "marketing.sends", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [row] = await currentDb().select({ send: campaignSends, template: messageTemplates, filters: marketingAudiences.filters }).from(campaignSends)
      .innerJoin(messageTemplates, eq(messageTemplates.id, campaignSends.templateId))
      .innerJoin(marketingAudiences, eq(marketingAudiences.id, campaignSends.audienceId))
      .where(eq(campaignSends.id, id)).limit(1);
    if (!row) return { ok: false as const, error: "The send was not found." };
    if (row.send.status !== "draft") return { ok: false as const, error: `This send is already ${row.send.status}.` };
    if (row.template.status !== "approved") return { ok: false as const, error: "Only an approved template can be sent." };
    const channel = row.send.channel as Channel;
    if (channel === "whatsapp" && !(whatsappConfigured() && await whatsappCampaignsOn())) return { ok: false as const, error: WHATSAPP_OFF };
    if (channel === "email" && !emailReady()) return { ok: false as const, error: EMAIL_DISABLED };
    if (!(await countAudience(row.filters, channel))) return { ok: false as const, error: "Nobody in this audience can receive this channel. Nothing was queued." };
    const [updated] = await currentDb().update(campaignSends).set({ status: "queued", queuedBy: session.userId, queuedAt: new Date(), recordVersion: sql`${campaignSends.recordVersion} + 1`, updatedAt: new Date() })
      .where(and(eq(campaignSends.id, id), eq(campaignSends.status, "draft"), eq(campaignSends.recordVersion, expectedVersion))).returning({ id: campaignSends.id });
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    const inserted = await currentDb().execute(sql`
      insert into campaign_recipients (send_id, customer_id)
      select ${id}::uuid, ${customers.id} from ${customers} where ${audienceWhere(row.filters, channel)}
      on conflict do nothing`);
    const recipients = Number((inserted as unknown as { count?: number }).count ?? 0);
    const job = await enqueueJob(session, "campaign.send", id, { sendId: id });
    if (!job.ok) throw new Error(job.error);
    await currentDb().update(campaignSends).set({ recipientCount: recipients, jobId: job.id }).where(eq(campaignSends.id, id));
    return { ok: true as const, recipients };
  });
}

async function finishSend(organizationId: string, sendId: string, status: "completed" | "failed", error = "") {
  await withOrganization(organizationId, () => currentDb().update(campaignSends).set({ status, error, finishedAt: new Date(), updatedAt: new Date() }).where(eq(campaignSends.id, sendId)));
}

/**
 * Worker side of a `campaign.send` job. Each recipient is marked `sending` and committed before the provider call,
 * so a crash or retry can never message the same customer twice: a row found in `sending` is failed, not resent.
 */
export async function runCampaignSend(organizationId: string, sendId: string) {
  const setup = await withOrganization(organizationId, async () => {
    const [row] = await currentDb().select({ send: campaignSends, template: messageTemplates }).from(campaignSends)
      .innerJoin(messageTemplates, eq(messageTemplates.id, campaignSends.templateId)).where(eq(campaignSends.id, sendId)).limit(1);
    if (!row || row.send.status === "completed" || row.send.status === "failed") return null;
    await currentDb().update(campaignRecipients).set({ status: "failed", error: "The send was interrupted. It was not retried so the customer is not messaged twice.", updatedAt: new Date() })
      .where(and(eq(campaignRecipients.sendId, sendId), eq(campaignRecipients.status, "sending")));
    await currentDb().update(campaignSends).set({ status: "sending", updatedAt: new Date() }).where(eq(campaignSends.id, sendId));
    return { ...row, whatsappOn: await whatsappCampaignsOn() };
  });
  if (!setup) return;
  const { send, template } = setup;
  const blocked = template.status !== "approved" ? "The template is no longer approved."
    : send.channel === "whatsapp" && !(whatsappConfigured() && setup.whatsappOn) ? WHATSAPP_OFF
      : send.channel === "email" && !emailReady() ? EMAIL_DISABLED : "";
  if (blocked) {
    await finishSend(organizationId, sendId, "failed", blocked);
    throw new Error(blocked);
  }
  const channel = send.channel as Channel;
  for (;;) {
    const next = await withOrganization(organizationId, async () => {
      const [row] = await currentDb().select({ id: campaignRecipients.id, customerId: campaignRecipients.customerId }).from(campaignRecipients)
        .where(and(eq(campaignRecipients.sendId, sendId), eq(campaignRecipients.status, "queued"))).orderBy(asc(campaignRecipients.id)).limit(1).for("update", { skipLocked: true });
      if (!row) return null;
      // Consent and address are checked again now: a customer may have opted out since the send was queued.
      const [customer] = await currentDb().select({ phone: customers.phoneNormalized, email: customers.emailNormalized }).from(customers)
        .where(and(eq(customers.id, row.customerId), audienceWhere({}, channel))).limit(1);
      const address = channel === "whatsapp" ? customer?.phone?.slice(1) : customer?.email;
      await currentDb().update(campaignRecipients).set(address ? { status: "sending", updatedAt: new Date() } : { status: "skipped", error: "No consent or no address at send time.", updatedAt: new Date() })
        .where(eq(campaignRecipients.id, row.id));
      return { id: row.id, address };
    });
    if (!next) break;
    if (!next.address) continue;
    const sent = channel === "whatsapp"
      ? await sendWhatsAppTemplate(next.address, template.name, template.language)
      : await sendEmail({ to: next.address, subject: template.subject, text: template.body });
    await withOrganization(organizationId, () => currentDb().update(campaignRecipients).set(sent.ok
      ? { status: "sent", externalRef: sent.id, sentAt: new Date(), updatedAt: new Date() }
      : { status: "failed", error: sent.error, updatedAt: new Date() }).where(eq(campaignRecipients.id, next.id)));
  }
  await finishSend(organizationId, sendId, "completed");
}
