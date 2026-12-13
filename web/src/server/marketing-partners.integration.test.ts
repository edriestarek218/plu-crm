import bcrypt from "bcryptjs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Session } from "@/server/access";
import { sql as appSql } from "@/server/db";
import { attributeLead, costPerLead, listCampaigns, listSpend, recordSpend, saveCampaign, verifySpend } from "@/server/marketing/control";
import { caseState, confirmPartnerStep, createPartnerCase, listPartnerCases, setPartnerException } from "@/server/partners/control";
import { TENANT_GRANTS } from "@/server/permissions";

const databaseUrl = process.env.DATABASE_URL ?? "";
const stamp = Date.now().toString(36);
let org = "";
let otherOrg = "";
const people: Record<string, Session> = {};

function sessionFor(userId: string, name: string, role: keyof typeof TENANT_GRANTS, organizationId: string): Session {
  return {
    userId, email: `${name}@mkt-${stamp}.plu`, name, roles: [role], organizationId, organizationName: "Marketing lab", synthetic: true,
    grants: TENANT_GRANTS[role].map(([resource, action]) => `${resource}:${action}`),
  };
}

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to run marketing tests against ${databaseUrl}`);
  const admin = postgres(databaseUrl, { max: 1 });
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const [created] = await admin<{ id: string }[]>`insert into organizations (key, name) values (${`mkt-lab-${stamp}`}, 'Marketing lab') returning id`;
  const [other] = await admin<{ id: string }[]>`insert into organizations (key, name) values (${`mkt-other-${stamp}`}, 'Other lab') returning id`;
  org = created.id;
  otherOrg = other.id;
  const passwordHash = await bcrypt.hash("test-password", 4);
  const accounts: Array<[string, keyof typeof TENANT_GRANTS, string]> = [
    ["owner", "owner", org], ["finance", "finance", org], ["finance2", "finance", org], ["marketing", "marketing", org], ["leader", "sales_manager", org],
    ["seller", "sales", org], ["ops", "operations_member", org], ["outsider", "owner", otherOrg],
  ];
  for (const code of ["owner", "finance", "marketing", "sales", "sales_manager", "operations_member"]) {
    await admin`insert into roles (code, label) values (${code}, ${code}) on conflict (code) do nothing`;
  }
  const roleRows = await admin<{ id: string; code: string }[]>`select id, code from roles where organization_id is null`;
  const roleId = Object.fromEntries(roleRows.map((row) => [row.code, row.id]));
  for (const [organizationId, roles] of [[org, ["owner", "finance", "marketing", "sales", "sales_manager", "operations_member"]], [otherOrg, ["owner"]]] as const) {
    for (const role of roles) {
      for (const [resource, action] of TENANT_GRANTS[role]) {
        await admin`insert into permission_grants (organization_id, role_id, resource, action) values (${organizationId}, ${roleId[role]}, ${resource}, ${action}) on conflict do nothing`;
      }
    }
  }
  for (const [name, role, organizationId] of accounts) {
    const [user] = await admin<{ id: string }[]>`insert into users (email, name, password_hash) values (${`${name}@mkt-${stamp}.plu`}, ${name}, ${passwordHash}) returning id`;
    await admin`insert into organization_memberships (organization_id, user_id) values (${organizationId}, ${user.id})`;
    await admin`insert into user_roles (user_id, role_id) values (${user.id}, ${roleId[role]})`;
    people[name] = sessionFor(user.id, name, role, organizationId);
  }
  await admin`select set_config('app.current_org', ${org}, false)`;
  const [customer] = await admin<{ id: string }[]>`insert into customers (organization_id, display_name) values (${org}, 'Lab customer') returning id`;
  const [pipeline] = await admin<{ id: string }[]>`insert into pipelines (organization_id, key, name) values (${org}, 'lab', 'Lab') returning id`;
  const [stage] = await admin<{ id: string }[]>`insert into pipeline_stages (organization_id, pipeline_id, key, name) values (${org}, ${pipeline.id}, 'new', 'New') returning id`;
  for (const number of ["MK-L1", "MK-L2"]) {
    await admin`insert into leads (organization_id, business_number, customer_id, pipeline_id, stage_id, title) values (${org}, ${number}, ${customer.id}, ${pipeline.id}, ${stage.id}, ${number})`;
  }
  await admin`insert into sales_invoices (organization_id, department, invoice_number, lead_id, source_sheet) values (${org}, 'Flowers', 'INV-PC-1', 'FL-LEAD-77', 'test')`;
  await admin.end({ timeout: 5 });
}, 60_000);

afterAll(async () => {
  await appSql.end({ timeout: 5 });
});

describe("marketing campaigns, spend and attribution", () => {
  it("keeps cost per lead blank until finance verifies spend and marketing verifies sources", async () => {
    expect(costPerLead(0, 0, 3)).toBeNull();
    expect(costPerLead(500, 1, 0)).toBeNull();
    expect(costPerLead(1000, 1, 3)).toBe(333.33);

    expect((await saveCampaign(people.seller, { code: "FL-IG-1", name: "Instagram", paid: "paid" })).ok).toBe(false);
    expect(await saveCampaign(people.marketing, { code: "FL-IG-1", name: "Instagram", paid: "paid", budget: "12,000" })).toMatchObject({ ok: false });
    expect(await saveCampaign(people.marketing, { code: "FL-IG-1", name: "Instagram", paid: "maybe" })).toMatchObject({ ok: false });
    const campaign = await saveCampaign(people.marketing, { code: "FL-IG-1", name: "Instagram December", channel: "Instagram", paid: "paid", department: "Flowers", budget: "12000", status: "running" });
    expect(campaign.ok).toBe(true);
    const campaignId = campaign.ok ? campaign.id : "";

    expect(await recordSpend(people.marketing, { campaignId, month: "2026-12", amount: "900", evidence: "" })).toMatchObject({ ok: false });
    expect((await recordSpend(people.marketing, { campaignId, month: "2026-12", amount: "900", evidence: "Meta export 12-26" })).ok).toBe(true);
    expect((await recordSpend(people.marketing, { campaignId, month: "2026-12", amount: "1000", evidence: "Meta export 12-26 v2" })).ok).toBe(true);
    expect(await attributeLead(people.marketing, { leadNumber: "MK-L1", campaignId, source: "Instagram ad", paid: "paid", evidence: "utm_campaign=fl-ig-1" })).toMatchObject({ ok: true });
    expect(await attributeLead(people.marketing, { leadNumber: "MK-L2", campaignId, source: "Instagram ad", evidence: "platform lead 4411" })).toMatchObject({ ok: true });
    expect(await attributeLead(people.marketing, { leadNumber: "NOPE", source: "x", evidence: "y" })).toMatchObject({ ok: false });

    let row = (await listCampaigns(people.marketing))!.rows.find((item) => item.code === "FL-IG-1")!;
    expect(row).toMatchObject({ spendEntered: 1000, spendVerified: 0, attributedLeads: 2, costPerLead: null });

    const [entry] = (await listSpend(people.finance))!;
    expect(entry.spend.amount).toBe("1000.0000");
    expect(await verifySpend(people.marketing, { id: entry.spend.id, expectedVersion: entry.spend.recordVersion })).toMatchObject({ ok: false, error: "Forbidden" });
    expect(await verifySpend(people.finance, { id: entry.spend.id, expectedVersion: entry.spend.recordVersion - 1 })).toMatchObject({ ok: false, conflict: true });
    expect(await verifySpend(people.finance, { id: entry.spend.id, expectedVersion: entry.spend.recordVersion })).toMatchObject({ ok: true });
    expect(await recordSpend(people.marketing, { campaignId, month: "2026-12", amount: "1", evidence: "late change" })).toMatchObject({ ok: false });

    row = (await listCampaigns(people.owner))!.rows.find((item) => item.code === "FL-IG-1")!;
    expect(row).toMatchObject({ spendVerified: 1000, attributedLeads: 2, costPerLead: 500 });

    expect((await recordSpend(people.owner, { campaignId, month: "2027-01", amount: "50", evidence: "owner entry" })).ok).toBe(true);
    const ownerEntry = (await listSpend(people.owner))!.find((item) => item.spend.month === "2027-01-01")!;
    expect(await verifySpend(people.owner, { id: ownerEntry.spend.id, expectedVersion: ownerEntry.spend.recordVersion })).toMatchObject({ ok: false });

    expect(await listCampaigns(people.ops)).toBeNull();
    expect((await listCampaigns(people.outsider))!.rows).toHaveLength(0);
  });
});

describe("partner control", () => {
  it("closes a case only after four role-owned confirmations, in order, with separated people", async () => {
    expect(await createPartnerCase(people.ops, { month: "2026-12", partner: "Cafe", invoiceRef: "INV-PC-1" })).toMatchObject({ ok: false, error: "Forbidden" });
    expect(await createPartnerCase(people.leader, { month: "2026-12", partner: "Cafe", invoiceRef: "" })).toMatchObject({ ok: false });
    const created = await createPartnerCase(people.leader, { month: "2026-12", partner: "Cafe Nile", invoiceRef: "INV-PC-1", partnerItem: "Gift box" });
    expect(created).toMatchObject({ ok: true, number: "PC-0001" });
    const id = created.ok ? created.id : "";
    const current = async () => (await listPartnerCases(people.owner))!.find((row) => row.id === id)!;
    expect((await current()).leadRef).toBe("FL-LEAD-77");

    expect(await confirmPartnerStep(people.leader, { id, expectedVersion: (await current()).recordVersion, step: "reconciliation" })).toMatchObject({ ok: false });
    expect(await confirmPartnerStep(people.finance, { id, expectedVersion: (await current()).recordVersion, step: "coordination" })).toMatchObject({ ok: false, error: "Forbidden" });
    expect(await confirmPartnerStep(people.ops, { id, expectedVersion: (await current()).recordVersion, step: "finance" })).toMatchObject({ ok: false, error: "Forbidden" });
    expect(await confirmPartnerStep(people.leader, { id, expectedVersion: (await current()).recordVersion, step: "coordination" })).toMatchObject({ ok: true, closed: false });
    expect(await confirmPartnerStep(people.ops, { id, expectedVersion: (await current()).recordVersion, step: "warehouse" })).toMatchObject({ ok: true });
    expect(await confirmPartnerStep(people.finance, { id, expectedVersion: (await current()).recordVersion, step: "finance" })).toMatchObject({ ok: true });
    expect(await confirmPartnerStep(people.finance, { id, expectedVersion: (await current()).recordVersion, step: "finance" })).toMatchObject({ ok: false });

    expect(await setPartnerException(people.ops, { id, expectedVersion: (await current()).recordVersion, exception: "Gift count short by 2" })).toMatchObject({ ok: true });
    expect(await confirmPartnerStep(people.finance, { id, expectedVersion: (await current()).recordVersion, step: "reconciliation" })).toMatchObject({ ok: false });
    expect(await confirmPartnerStep(people.finance2, { id, expectedVersion: (await current()).recordVersion, step: "reconciliation" })).toMatchObject({ ok: true, closed: false });
    expect((await current())).toMatchObject({ confirmations: 4, openException: true, closed: false });

    expect(await setPartnerException(people.ops, { id, expectedVersion: (await current()).recordVersion, resolve: true, note: "recounted" })).toMatchObject({ ok: false, error: "Forbidden" });
    expect(await setPartnerException(people.leader, { id, expectedVersion: (await current()).recordVersion, resolve: true, note: "" })).toMatchObject({ ok: false });
    expect(await setPartnerException(people.leader, { id, expectedVersion: (await current()).recordVersion, resolve: true, note: "Two boxes delivered next day" })).toMatchObject({ ok: true });
    expect(await current()).toMatchObject({ closed: true, overdue: false });

    expect(await listPartnerCases(people.marketing)).toBeNull();
    expect(await listPartnerCases(people.outsider)).toHaveLength(0);
  });

  it("marks an unclosed case overdue after its month ends", () => {
    const open = { coordinationAt: new Date(), financeAt: null, warehouseAt: null, reconciliationAt: null, exception: "", exceptionResolvedAt: null, month: "2026-11-01" };
    expect(caseState(open, "2026-11-30")).toMatchObject({ due: "2026-11-30", overdue: false, confirmations: 1 });
    expect(caseState(open, "2026-12-01")).toMatchObject({ overdue: true, closed: false });
  });
});
