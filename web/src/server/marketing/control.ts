import { and, desc, eq, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { auditEvents, departments, leadAttributions, leads, marketingCampaigns, marketingSpend } from "../db/schema";
import { CONFLICT } from "../ops/changes";
import { currentDb, withTenant } from "../tenant";

export const CAMPAIGN_STATUSES = ["planned", "running", "ended"] as const;

const CODE = /^[A-Za-z0-9][A-Za-z0-9._-]{1,39}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const MONEY = /^\d{1,14}(\.\d{1,4})?$/;

function paidValue(value: string | undefined) {
  if (value === "paid") return true;
  if (value === "organic") return false;
  return null;
}

/** Cost per lead uses finance-verified spend and marketing-verified attributions only; anything else stays unknown. */
export function costPerLead(verifiedSpend: number, verifiedSpendRows: number, attributedLeads: number) {
  if (verifiedSpendRows === 0 || attributedLeads === 0) return null;
  return Math.round((verifiedSpend / attributedLeads) * 100) / 100;
}

export async function listCampaigns(session: Session) {
  if (!session.organizationId || !hasGrant(session, "marketing.campaigns", "read")) return null;
  return withTenant(session, async () => {
    const campaigns = await currentDb().select().from(marketingCampaigns).orderBy(desc(marketingCampaigns.createdAt)).limit(500);
    const spend = await currentDb().select({
      campaignId: marketingSpend.campaignId,
      entered: sql<string>`coalesce(sum(${marketingSpend.amount}), 0)::text`,
      verified: sql<string>`coalesce(sum(${marketingSpend.amount}) filter (where ${marketingSpend.financeVerified}), 0)::text`,
      verifiedRows: sql<number>`(count(*) filter (where ${marketingSpend.financeVerified}))::int`,
      pending: sql<number>`(count(*) filter (where not ${marketingSpend.financeVerified}))::int`,
    }).from(marketingSpend).groupBy(marketingSpend.campaignId);
    const attributed = await currentDb().select({ campaignId: leadAttributions.campaignId, n: sql<number>`count(*)::int` }).from(leadAttributions).groupBy(leadAttributions.campaignId);
    const departmentRows = await currentDb().select({ name: departments.name }).from(departments);
    const rows = campaigns.map((campaign) => {
      const money = spend.find((row) => row.campaignId === campaign.id);
      const leadsCount = attributed.find((row) => row.campaignId === campaign.id)?.n ?? 0;
      const verified = Number(money?.verified ?? 0);
      return {
        ...campaign,
        spendEntered: Number(money?.entered ?? 0),
        spendVerified: verified,
        spendPending: money?.pending ?? 0,
        attributedLeads: leadsCount,
        costPerLead: costPerLead(verified, money?.verifiedRows ?? 0, leadsCount),
      };
    });
    return { rows, departments: [...new Set(departmentRows.map((row) => row.name))] };
  });
}

export async function saveCampaign(session: Session, input: {
  code: string; name: string; channel?: string; paid?: string; department?: string; startDate?: string; endDate?: string; budget?: string; status?: string;
}) {
  if (!session.organizationId || !hasGrant(session, "marketing.campaigns", "write")) return { ok: false as const, error: "Forbidden" };
  const code = input.code.trim();
  if (!CODE.test(code)) return { ok: false as const, error: "Campaign ID: 2–40 letters, digits, dots, dashes or underscores." };
  if (!input.name.trim()) return { ok: false as const, error: "Enter the campaign name." };
  const paid = paidValue(input.paid);
  if (paid === null) return { ok: false as const, error: "Choose paid or organic." };
  if (input.startDate && !DATE.test(input.startDate)) return { ok: false as const, error: "The start date is not a valid date." };
  if (input.endDate && !DATE.test(input.endDate)) return { ok: false as const, error: "The end date is not a valid date." };
  if (input.startDate && input.endDate && input.endDate < input.startDate) return { ok: false as const, error: "The end date is before the start date." };
  const budget = input.budget?.trim() ?? "";
  if (budget && !MONEY.test(budget)) return { ok: false as const, error: "The budget must be a number, without currency signs." };
  const status = input.status?.trim() || "planned";
  if (!(CAMPAIGN_STATUSES as readonly string[]).includes(status)) return { ok: false as const, error: "Unknown campaign status." };
  return withTenant(session, async () => {
    const values = {
      name: input.name.trim(), channel: input.channel?.trim() ?? "", paid, department: input.department?.trim() ?? "",
      startDate: input.startDate || null, endDate: input.endDate || null, budget: budget || null, status,
    };
    const [existing] = await currentDb().select().from(marketingCampaigns).where(eq(marketingCampaigns.code, code)).limit(1);
    if (existing) {
      await currentDb().update(marketingCampaigns).set({ ...values, recordVersion: sql`${marketingCampaigns.recordVersion} + 1`, updatedAt: new Date() }).where(eq(marketingCampaigns.id, existing.id));
      await currentDb().insert(auditEvents).values({ actorId: session.userId, action: "campaign.updated", entity: "marketing_campaign", entityId: existing.id, before: { budget: existing.budget, status: existing.status }, after: { budget: values.budget, status } });
      return { ok: true as const, id: existing.id };
    }
    const [created] = await currentDb().insert(marketingCampaigns).values({ code, ...values, createdBy: session.userId }).returning();
    await currentDb().insert(auditEvents).values({ actorId: session.userId, action: "campaign.created", entity: "marketing_campaign", entityId: created.id, after: { code, budget: values.budget } });
    return { ok: true as const, id: created.id };
  });
}

export async function listSpend(session: Session) {
  if (!session.organizationId || !hasGrant(session, "marketing.spend", "read")) return null;
  return withTenant(session, async () => {
    return currentDb().select({ spend: marketingSpend, code: marketingCampaigns.code, name: marketingCampaigns.name })
      .from(marketingSpend).innerJoin(marketingCampaigns, eq(marketingCampaigns.id, marketingSpend.campaignId))
      .orderBy(desc(marketingSpend.month), marketingCampaigns.code).limit(500);
  });
}

/** Entering spend again for the same campaign and month replaces the unverified figure. Verified spend is closed. */
export async function recordSpend(session: Session, input: { campaignId: string; month: string; amount: string; evidence: string }) {
  if (!session.organizationId || !hasGrant(session, "marketing.spend", "write")) return { ok: false as const, error: "Forbidden" };
  if (!MONTH.test(input.month)) return { ok: false as const, error: "Choose the spend month." };
  const amount = input.amount.trim();
  if (!MONEY.test(amount)) return { ok: false as const, error: "Actual spend must be a number, without currency signs." };
  if (!input.evidence.trim()) return { ok: false as const, error: "Spend evidence (platform export or invoice reference) is required." };
  const month = `${input.month}-01`;
  return withTenant(session, async () => {
    const [campaign] = await currentDb().select({ id: marketingCampaigns.id }).from(marketingCampaigns).where(eq(marketingCampaigns.id, input.campaignId)).limit(1);
    if (!campaign) return { ok: false as const, error: "Choose a campaign." };
    const [existing] = await currentDb().select().from(marketingSpend).where(and(eq(marketingSpend.campaignId, campaign.id), eq(marketingSpend.month, month))).limit(1);
    if (existing?.financeVerified) return { ok: false as const, error: "Finance already verified this month's spend. It cannot be changed here." };
    if (existing) {
      await currentDb().update(marketingSpend).set({ amount, evidence: input.evidence.trim(), enteredBy: session.userId, recordVersion: sql`${marketingSpend.recordVersion} + 1`, updatedAt: new Date() }).where(eq(marketingSpend.id, existing.id));
      await currentDb().insert(auditEvents).values({ actorId: session.userId, action: "marketing_spend.updated", entity: "marketing_spend", entityId: existing.id, before: { amount: existing.amount }, after: { amount } });
      return { ok: true as const, id: existing.id };
    }
    const [created] = await currentDb().insert(marketingSpend).values({ campaignId: campaign.id, month, amount, evidence: input.evidence.trim(), enteredBy: session.userId }).returning();
    await currentDb().insert(auditEvents).values({ actorId: session.userId, action: "marketing_spend.recorded", entity: "marketing_spend", entityId: created.id, after: { amount, month } });
    return { ok: true as const, id: created.id };
  });
}

export async function verifySpend(session: Session, input: { id: string; expectedVersion: number }) {
  if (!session.organizationId || !hasGrant(session, "marketing.spend", "verify")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [row] = await currentDb().select().from(marketingSpend).where(eq(marketingSpend.id, input.id)).limit(1);
    if (!row) return { ok: false as const, error: "Spend entry not found." };
    if (row.enteredBy === session.userId) return { ok: false as const, error: "Someone other than the person who entered the spend verifies it." };
    const [updated] = await currentDb().update(marketingSpend).set({ financeVerified: true, verifiedBy: session.userId, verifiedAt: new Date(), recordVersion: sql`${marketingSpend.recordVersion} + 1`, updatedAt: new Date() })
      .where(and(eq(marketingSpend.id, row.id), eq(marketingSpend.recordVersion, input.expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await currentDb().insert(auditEvents).values({ actorId: session.userId, action: "marketing_spend.verified", entity: "marketing_spend", entityId: row.id, before: { financeVerified: false }, after: { financeVerified: true, amount: row.amount } });
    return { ok: true as const };
  });
}

export async function listAttributions(session: Session) {
  if (!session.organizationId || !hasGrant(session, "marketing.campaigns", "read")) return null;
  return withTenant(session, async () => {
    return currentDb().select({ attribution: leadAttributions, lead: leads.businessNumber, title: leads.title, campaign: marketingCampaigns.code })
      .from(leadAttributions).innerJoin(leads, eq(leads.id, leadAttributions.leadId))
      .leftJoin(marketingCampaigns, eq(marketingCampaigns.id, leadAttributions.campaignId))
      .orderBy(desc(leadAttributions.verifiedAt)).limit(500);
  });
}

/** Lead Registry entry: the verified acquisition source replaces any earlier one for the same lead. */
export async function attributeLead(session: Session, input: { leadNumber: string; campaignId?: string; source: string; channel?: string; paid?: string; evidence: string }) {
  if (!session.organizationId || !hasGrant(session, "marketing.attribution", "write")) return { ok: false as const, error: "Forbidden" };
  if (!input.leadNumber.trim()) return { ok: false as const, error: "Enter the Lead ID." };
  if (!input.source.trim()) return { ok: false as const, error: "Enter the verified acquisition source." };
  if (!input.evidence.trim()) return { ok: false as const, error: "Attribution evidence is required." };
  return withTenant(session, async () => {
    const [lead] = await currentDb().select({ id: leads.id }).from(leads).where(eq(leads.businessNumber, input.leadNumber.trim())).limit(1);
    if (!lead) return { ok: false as const, error: "No lead with that Lead ID." };
    const campaignId = input.campaignId?.trim() || null;
    if (campaignId) {
      const [campaign] = await currentDb().select({ id: marketingCampaigns.id }).from(marketingCampaigns).where(eq(marketingCampaigns.id, campaignId)).limit(1);
      if (!campaign) return { ok: false as const, error: "That campaign was not found." };
    }
    const values = { campaignId, source: input.source.trim(), channel: input.channel?.trim() ?? "", paid: paidValue(input.paid), evidence: input.evidence.trim(), verifiedBy: session.userId, verifiedAt: new Date() };
    const [existing] = await currentDb().select().from(leadAttributions).where(eq(leadAttributions.leadId, lead.id)).limit(1);
    if (existing) {
      await currentDb().update(leadAttributions).set({ ...values, recordVersion: sql`${leadAttributions.recordVersion} + 1` }).where(eq(leadAttributions.id, existing.id));
      await currentDb().insert(auditEvents).values({ actorId: session.userId, action: "lead_attribution.updated", entity: "lead", entityId: lead.id, before: { source: existing.source, campaignId: existing.campaignId }, after: { source: values.source, campaignId } });
      return { ok: true as const, id: existing.id };
    }
    const [created] = await currentDb().insert(leadAttributions).values({ leadId: lead.id, ...values }).returning();
    await currentDb().insert(auditEvents).values({ actorId: session.userId, action: "lead_attribution.verified", entity: "lead", entityId: lead.id, after: { source: values.source, campaignId } });
    return { ok: true as const, id: created.id };
  });
}
