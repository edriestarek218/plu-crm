import bcrypt from "bcryptjs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { technicalResource, type Session } from "@/server/access";
import { sql as appSql } from "@/server/db";
import { decideDateChange, listDateChanges, listIncidents, recordIncident, requestDateChange, verifyIncident } from "@/server/operations/control";
import { landingFor, TENANT_GRANTS } from "@/server/permissions";
import { approveTarget, saveTarget, targetChoices } from "@/server/sales/operations";
import { deleteTableView, listTableViews, saveTableView } from "@/server/table-views";
import { measure } from "@/server/performance/metrics";
import { createLead, updateLead } from "@/server/crm/leads";
import { createTask } from "@/server/crm/work";
import { documentsForCustomer, documentsForLead } from "@/server/crm/documents";
import { matchCustomerReference, salesOverview } from "@/server/sales/operations";
import { withTenant } from "@/server/tenant";
import {
  employeeScorecard, getKpiSet, listKpiSets, loadDraftKpiSets, newKpiVersion, recordScorecardSnapshot, reviewScorecardSnapshot, teamScorecards, transitionKpiSet, updateKpiItem,
} from "@/server/performance/kpis";

const databaseUrl = process.env.DATABASE_URL ?? "";
const stamp = Date.now().toString(36);
const domain = `perf-${stamp}.plu`;
let org = "";
const people: Record<string, { session: Session; employeeId: string }> = {};

function grantsOf(role: keyof typeof TENANT_GRANTS) {
  return TENANT_GRANTS[role].map(([resource, action]) => `${resource}:${action}`);
}

function period(offset = 0) {
  const now = new Date();
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

const lastMonth = period(-1);

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to run performance tests against ${databaseUrl}`);
  const admin = postgres(databaseUrl, { max: 1 });
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const [created] = await admin<{ id: string }[]>`insert into organizations (key, name) values (${`perf-lab-${stamp}`}, 'Performance lab') returning id`;
  org = created.id;
  await admin`select set_config('app.current_org', ${org}, false)`;
  const [flowers] = await admin<{ id: string }[]>`insert into departments (organization_id, key, name) values (${org}, 'flowers', 'Flowers') returning id`;
  const [events] = await admin<{ id: string }[]>`insert into departments (organization_id, key, name) values (${org}, 'events', 'Events') returning id`;
  for (const code of ["owner", "finance", "sales", "sales_manager", "operations_manager", "operations_member"]) {
    await admin`insert into roles (code, label) values (${code}, ${code}) on conflict (code) do nothing`;
  }
  const roleRows = await admin<{ id: string; code: string }[]>`select id, code from roles`;
  const roleId = Object.fromEntries(roleRows.map((row) => [row.code, row.id]));
  const passwordHash = await bcrypt.hash("test-password", 4);
  const accounts: Array<[string, keyof typeof TENANT_GRANTS, string]> = [
    ["owner", "owner", events.id],
    ["finance", "finance", flowers.id],
    ["leader", "sales_manager", flowers.id],
    ["seller", "sales", flowers.id],
    ["quiet", "sales", flowers.id],
    ["eventseller", "sales", events.id],
    ["opslead", "operations_manager", events.id],
    ["opsmember", "operations_member", events.id],
  ];
  for (const role of new Set(accounts.map(([, role]) => role))) {
    for (const [resource, action] of TENANT_GRANTS[role]) {
      await admin`insert into permission_grants (organization_id, role_id, resource, action) values (${org}, ${roleId[role]}, ${resource}, ${action}) on conflict do nothing`;
    }
  }
  for (const [name, role, departmentId] of accounts) {
    const [user] = await admin<{ id: string }[]>`insert into users (email, name, password_hash) values (${`${name}@${domain}`}, ${name}, ${passwordHash}) returning id`;
    await admin`insert into organization_memberships (organization_id, user_id) values (${org}, ${user.id})`;
    await admin`insert into user_roles (user_id, role_id) values (${user.id}, ${roleId[role]})`;
    const [employee] = await admin<{ id: string }[]>`insert into employees (organization_id, user_id, department_id, display_name, confidential) values (${org}, ${user.id}, ${departmentId}, ${name}, ${role === "owner"}) returning id`;
    people[name] = {
      employeeId: employee.id,
      session: { userId: user.id, email: `${name}@${domain}`, name, roles: [role], organizationId: org, organizationName: "Performance lab", synthetic: true, grants: grantsOf(role) },
    };
  }
  const [customer] = await admin<{ id: string }[]>`insert into customers (organization_id, display_name) values (${org}, 'Lab customer') returning id`;
  const [contact] = await admin<{ id: string }[]>`insert into contacts (organization_id, customer_id, name) values (${org}, ${customer.id}, 'Lab contact') returning id`;
  const [pipeline] = await admin<{ id: string }[]>`insert into pipelines (organization_id, key, name) values (${org}, 'lab', 'Lab') returning id`;
  const [stage] = await admin<{ id: string }[]>`insert into pipeline_stages (organization_id, pipeline_id, key, name) values (${org}, ${pipeline.id}, 'new', 'New') returning id`;
  const mid = `${lastMonth}-10T10:00:00Z`;
  const lead = async (number: string, employee: string, status: string, extra: { contact?: boolean; value?: string; next?: string; close?: string } = {}) => {
    const [row] = await admin<{ id: string }[]>`insert into leads (organization_id, business_number, customer_id, contact_id, department_id, assigned_employee_id, pipeline_id, stage_id, title, status, estimated_value, next_follow_up, expected_close, created_at, updated_at)
      values (${org}, ${number}, ${customer.id}, ${extra.contact ? contact.id : null}, ${flowers.id}, ${people[employee].employeeId}, ${pipeline.id}, ${stage.id}, ${number}, ${status}, ${extra.value ?? null}, ${extra.next ?? null}, ${extra.close ?? null}, ${mid}, ${mid}) returning id`;
    return row.id;
  };
  const wonLead = await lead("LD-W1", "seller", "won", { close: "2030-06-01" });
  await lead("LD-L1", "seller", "lost");
  await lead("LD-L2", "seller", "lost");
  await lead("LD-O1", "seller", "open", { contact: true, value: "1000", next: "2030-01-01" });
  await lead("LD-O2", "seller", "open");
  await admin`insert into follow_ups (organization_id, lead_id, employee_id, scheduled_on, completed_at) values
    (${org}, ${wonLead}, ${people.seller.employeeId}, ${`${lastMonth}-05`}, ${`${lastMonth}-05T09:00:00Z`}),
    (${org}, ${wonLead}, ${people.seller.employeeId}, ${`${lastMonth}-06`}, ${`${lastMonth}-09T09:00:00Z`}),
    (${org}, ${wonLead}, ${people.seller.employeeId}, ${`${lastMonth}-07`}, null),
    (${org}, ${wonLead}, ${people.seller.employeeId}, ${`${lastMonth}-08`}, ${`${lastMonth}-08T09:00:00Z`})`;
  await admin.end({ timeout: 5 });
}, 60_000);

afterAll(async () => {
  await appSql.end({ timeout: 5 });
});

describe("client role templates", () => {
  it("lets the owner delegate every client role, and keeps technical and payroll rights out of them", () => {
    const owner = new Set(grantsOf("owner"));
    for (const role of Object.keys(TENANT_GRANTS) as Array<keyof typeof TENANT_GRANTS>) {
      for (const grant of grantsOf(role)) {
        expect(owner.has(grant), `${role} ${grant}`).toBe(true);
        expect(technicalResource(grant.split(":")[0])).toBe(false);
        if (role !== "owner") expect(grant.startsWith("owner.")).toBe(false);
      }
    }
    expect(grantsOf("finance").some((grant) => grant.startsWith("performance.") || grant.startsWith("owner."))).toBe(false);
    expect(grantsOf("sales_manager")).not.toContain("sales.targets:approve");
    expect(grantsOf("sales_manager")).not.toContain("performance.kpis:approve");
  });

  it("sends each role to its own workspace after sign-in", () => {
    expect(landingFor(["owner"])).toBe("/owner");
    expect(landingFor(["finance"])).toBe("/finance");
    expect(landingFor(["sales_manager"])).toBe("/sales");
    expect(landingFor(["sales"])).toBe("/crm/my-work");
    expect(landingFor(["operations_manager"])).toBe("/operations");
    expect(landingFor(["operations_member"])).toBe("/operations");
    expect(landingFor(["scortech_technical"])).toBe("/studio/equations");
    expect(landingFor([])).toBe("/");
  });
});

describe("KPI policy workflow and scorecards", () => {
  let executiveSet = "";

  it("loads the discussion-draft sets as drafts with no targets", async () => {
    expect(await listKpiSets(people.finance.session)).toBeNull();
    const loaded = await loadDraftKpiSets(people.leader.session);
    expect(loaded).toEqual({ ok: true, created: 3 });
    expect(await loadDraftKpiSets(people.leader.session)).toEqual({ ok: true, created: 0 });
    const sets = (await listKpiSets(people.owner.session))!;
    expect(sets.map((set) => set.status)).toEqual(["draft", "draft", "draft"]);
    expect(sets.every((set) => Number(set.totalWeight) === 100)).toBe(true);
    executiveSet = sets.find((set) => set.code === "sales_executive")!.id;
    const detail = await getKpiSet(people.owner.session, executiveSet);
    expect(detail!.items.every((item) => item.targetValue === null)).toBe(true);
  });

  it("measures real CRM records and refuses to score items without data or an approved target", async () => {
    const before = await employeeScorecard(people.leader.session, { employeeId: people.seller.employeeId, period: lastMonth });
    const follow = before!.card!.items.find((item) => item.key === "follow_up")!;
    expect(follow.measurement?.value).toBe("50.00");
    expect(follow.measurement?.numerator).toBe("2");
    expect(follow.measurement?.denominator).toBe("4");
    expect(follow.state).toBe("no_target");
    expect(before!.card!.items.find((item) => item.key === "conversion")!.measurement?.value).toBe("33.33");
    expect(before!.card!.items.find((item) => item.key === "crm_accuracy")!.measurement?.value).toBe("50.00");
    expect(before!.card!.items.find((item) => item.key === "sales_quality")!.state).toBe("manual");
    expect(before!.card!.items.find((item) => item.key === "individual_target")!.state).toBe("no_data");
    expect(before!.card!.score).toBeNull();
    expect(before!.card!.official).toBe(false);

    const detail = await getKpiSet(people.leader.session, executiveSet);
    const id = (key: string) => detail!.items.find((item) => item.key === key)!.id;
    expect((await updateKpiItem(people.leader.session, { setId: executiveSet, itemId: id("follow_up"), targetValue: "80" })).ok).toBe(true);
    expect((await updateKpiItem(people.leader.session, { setId: executiveSet, itemId: id("conversion"), targetValue: "25" })).ok).toBe(true);
    const after = await employeeScorecard(people.leader.session, { employeeId: people.seller.employeeId, period: lastMonth });
    expect(after!.card!.measuredWeight).toBe("20.0000");
    expect(after!.card!.score).toBe("81.25");
    expect(after!.card!.official).toBe(false);

    const quiet = await employeeScorecard(people.leader.session, { employeeId: people.quiet.employeeId, period: lastMonth });
    expect(quiet!.card!.score).toBeNull();
  });

  it("separates drafting, approval and activation", async () => {
    const leader = people.leader.session;
    const owner = people.owner.session;
    expect((await recordScorecardSnapshot(leader, { employeeId: people.seller.employeeId, period: lastMonth })).ok).toBe(false);
    const draft = (await getKpiSet(owner, executiveSet))!.set;
    expect((await transitionKpiSet(leader, { id: executiveSet, to: "in_review", expectedVersion: draft.recordVersion })).ok).toBe(true);
    const review = (await getKpiSet(owner, executiveSet))!.set;
    expect((await transitionKpiSet(leader, { id: executiveSet, to: "approved", expectedVersion: review.recordVersion })).ok).toBe(false);
    expect((await updateKpiItem(leader, { setId: executiveSet, itemId: (await getKpiSet(owner, executiveSet))!.items[0].id, weight: "40" })).ok).toBe(false);
    expect((await transitionKpiSet(owner, { id: executiveSet, to: "approved", expectedVersion: review.recordVersion })).ok).toBe(true);
    const approved = (await getKpiSet(owner, executiveSet))!.set;
    expect(approved.status).toBe("approved");
    expect((await transitionKpiSet(owner, { id: executiveSet, to: "active", expectedVersion: approved.recordVersion })).ok).toBe(true);
    const detail = (await getKpiSet(owner, executiveSet))!;
    expect(detail.set.status).toBe("active");
    expect(detail.events.map((event) => event.toStatus)).toEqual(["active", "approved", "in_review", "draft"]);
  });

  it("blocks self-approval of a version the approver submitted", async () => {
    const owner = people.owner.session;
    const next = await newKpiVersion(owner, executiveSet);
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    const v2 = (await getKpiSet(owner, next.id))!;
    expect(v2.set.version).toBe(2);
    expect(v2.items.find((item) => item.key === "follow_up")!.targetValue).toBe("80.0000");
    expect((await transitionKpiSet(owner, { id: next.id, to: "in_review", expectedVersion: v2.set.recordVersion })).ok).toBe(true);
    const inReview = (await getKpiSet(owner, next.id))!.set;
    const self = await transitionKpiSet(owner, { id: next.id, to: "approved", expectedVersion: inReview.recordVersion });
    expect(self.ok).toBe(false);
    expect(self.ok ? "" : self.error).toMatch(/submitted/);
    expect((await transitionKpiSet(owner, { id: next.id, to: "draft", note: "Needs review by a second person", expectedVersion: inReview.recordVersion })).ok).toBe(true);
  });

  it("scopes scorecards to self, department or organization and records reviewed history", async () => {
    const own = await teamScorecards(people.seller.session, { period: lastMonth });
    expect(own!.rows.map((row) => row.employee.name)).toEqual(["seller"]);
    const department = await teamScorecards(people.leader.session, { period: lastMonth });
    expect(department!.rows.map((row) => row.employee.name).sort()).toEqual(["finance", "leader", "quiet", "seller"]);
    const all = await teamScorecards(people.owner.session, { period: lastMonth });
    expect(all!.rows.map((row) => row.employee.name)).not.toContain("owner");
    expect(all!.rows.length).toBe(7);
    expect(await employeeScorecard(people.seller.session, { employeeId: people.quiet.employeeId, period: lastMonth })).toMatchObject({ employee: null });
    expect(await teamScorecards(people.finance.session, { period: lastMonth })).toBeNull();

    const seller = all!.rows.find((row) => row.employee.name === "seller")!;
    expect(seller.official).toBe(true);
    expect(seller.score).toBe("81.25");
    expect((await recordScorecardSnapshot(people.seller.session, { employeeId: people.seller.employeeId, period: lastMonth })).ok).toBe(false);
    const recorded = await recordScorecardSnapshot(people.leader.session, { employeeId: people.seller.employeeId, period: lastMonth });
    expect(recorded.ok).toBe(true);
    if (!recorded.ok) return;
    expect((await reviewScorecardSnapshot(people.leader.session, { id: recorded.id, note: "ok" })).ok).toBe(false);
    expect((await reviewScorecardSnapshot(people.owner.session, { id: recorded.id, note: "Reviewed with the team leader" })).ok).toBe(true);
    const history = await employeeScorecard(people.seller.session, { period: lastMonth });
    expect(history!.snapshots[0]).toMatchObject({ status: "reviewed", score: "81.2500", setVersion: 1 });
  });
});

describe("operations controls", () => {
  it("applies the incident KPI cap only after manager verification", async () => {
    const member = people.opsmember.session;
    const created = await recordIncident(member, { incidentDate: `${lastMonth}-12`, leadRef: "LD-W1", incidentType: "Readiness / Handover", severity: "Major", preventable: "yes", substantiated: "yes", responsibleEmployeeId: people.opsmember.employeeId });
    expect(created).toMatchObject({ ok: true, number: "INC-0001" });
    if (!created.ok) return;
    const [mine] = (await listIncidents(member))!;
    expect(mine).toMatchObject({ kpiCap: "70", countsAsException: false, kpiMonth: `${lastMonth}-01` });
    expect((await verifyIncident(member, { id: created.id, expectedVersion: 1, verified: true })).ok).toBe(false);
    expect((await verifyIncident(people.opslead.session, { id: created.id, expectedVersion: 1, verified: true })).ok).toBe(true);
    const [verified] = (await listIncidents(people.opslead.session))!;
    expect(verified.countsAsException).toBe(true);
    expect(await listIncidents(people.seller.session)).toBeNull();
  });

  it("blocks a date change that conflicts with a won event and confirms a clear one", async () => {
    const member = people.opsmember.session;
    const lead = people.opslead.session;
    expect((await requestDateChange(member, { leadRef: "EV-9", requestedDate: "2030-06-01", clientEvidence: "" })).ok).toBe(false);
    const blocked = await requestDateChange(member, { leadRef: "EV-9", requestedDate: "2030-06-01", clientEvidence: "WhatsApp message 3 May" });
    const clear = await requestDateChange(member, { leadRef: "EV-10", requestedDate: "2030-06-02", clientEvidence: "Email from client" });
    expect(blocked.ok && clear.ok).toBe(true);
    if (!blocked.ok || !clear.ok) return;
    const listed = (await listDateChanges(lead))!;
    expect(listed.find((row) => row.id === blocked.id)).toMatchObject({ availability: "CONFLICT — DO NOT CONFIRM", status: "BLOCKED — DATE CONFLICT" });
    expect(listed.find((row) => row.id === clear.id)).toMatchObject({ availability: "AVAILABLE", status: "ACTION REQUIRED — REVIEW DATE CHANGE" });
    expect((await decideDateChange(lead, { id: blocked.id, expectedVersion: 1, approved: true, calendarUpdated: true, finalDate: "2030-06-01" })).ok).toBe(false);
    expect((await decideDateChange(member, { id: clear.id, expectedVersion: 1, approved: true, calendarUpdated: true, finalDate: "2030-06-02" })).ok).toBe(false);
    expect((await decideDateChange(lead, { id: clear.id, expectedVersion: 1, approved: true, calendarUpdated: true, finalDate: "2030-06-02" })).ok).toBe(true);
    const confirmed = (await listDateChanges(lead))!.find((row) => row.id === clear.id);
    expect(confirmed!.status).toBe("CONFIRMED");
    const again = await requestDateChange(member, { leadRef: "EV-11", requestedDate: "2030-06-02", clientEvidence: "Call note" });
    if (!again.ok) throw new Error(again.error);
    expect((await listDateChanges(lead))!.find((row) => row.id === again.id)!.status).toBe("BLOCKED — DATE CONFLICT");
  });
});

describe("targets and saved table views", () => {
  it("limits target employees to the setter's scope and requires the approve grant", async () => {
    const leader = people.leader.session;
    const choices = (await targetChoices(leader))!.map((row) => row.name).sort();
    expect(choices).toEqual(["finance", "leader", "quiet", "seller"]);
    expect(await targetChoices(people.seller.session)).toBeNull();
    expect((await saveTarget(leader, { scope: "employee", periodLabel: lastMonth, targetType: "Sales", targetValue: "100" })).ok).toBe(false);
    expect((await saveTarget(leader, { scope: "employee", employeeId: people.eventseller.employeeId, periodLabel: lastMonth, targetType: "Sales", targetValue: "100" })).ok).toBe(false);
    const saved = await saveTarget(leader, { scope: "employee", employeeId: people.quiet.employeeId, periodLabel: "2031-01", targetType: "Sales", targetValue: "100" });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect((await approveTarget(leader, { id: saved.id, expectedVersion: 1 })).ok).toBe(false);
    expect((await approveTarget(people.owner.session, { id: saved.id, expectedVersion: 1 })).ok).toBe(true);
  });

  it("keeps saved table views personal and drops malformed state", async () => {
    const seller = people.seller.session;
    expect((await saveTableView(seller, { viewKey: "crm.leads", name: "Open only", state: JSON.stringify({ sorting: [{ id: "title", desc: true }], pageSize: 50 }) })).ok).toBe(true);
    expect((await saveTableView(seller, { viewKey: "crm.leads", name: "Broken", state: "{not json" })).ok).toBe(true);
    expect((await saveTableView(seller, { viewKey: "Bad Key!", name: "x", state: "{}" })).ok).toBe(false);
    const mine = await listTableViews(seller, "crm.leads");
    expect(mine.map((view) => view.name)).toEqual(["Broken", "Open only"]);
    expect(mine.find((view) => view.name === "Broken")!.state).toEqual({});
    expect(mine.find((view) => view.name === "Open only")!.state).toMatchObject({ pageSize: 50 });
    expect(await listTableViews(people.quiet.session, "crm.leads")).toEqual([]);
    await deleteTableView(people.quiet.session, { viewKey: "crm.leads", id: mine[0].id });
    expect(await listTableViews(seller, "crm.leads")).toHaveLength(2);
    await deleteTableView(seller, { viewKey: "crm.leads", id: mine[0].id });
    expect(await listTableViews(seller, "crm.leads")).toHaveLength(1);
  });
});

describe("KPI measurement defects (gap closure phase 1)", () => {
  const p2 = period(-2);
  const p1 = period(-1);
  const ctx = (period: string) => ({ employeeIds: [people.eventseller.employeeId], departments: [], period, today: "2099-01-01" });
  const run = (key: string, period: string) => withTenant(people.eventseller.session, () => measure(key, ctx(period)));
  let leadId = "";

  beforeAll(async () => {
    const admin = postgres(databaseUrl, { max: 1 });
    await admin`select set_config('app.current_org', ${org}, false)`;
    const [customer] = await admin<{ id: string }[]>`select id from customers where organization_id = ${org} limit 1`;
    const [pipeline] = await admin<{ id: string }[]>`select id from pipelines where organization_id = ${org} limit 1`;
    const [open] = await admin<{ id: string }[]>`select id from pipeline_stages where pipeline_id = ${pipeline.id} and key = 'new'`;
    const [won] = await admin<{ id: string }[]>`insert into pipeline_stages (organization_id, pipeline_id, key, name, kind) values (${org}, ${pipeline.id}, 'won', 'Won', 'won') returning id`;
    const [lead] = await admin<{ id: string }[]>`insert into leads (organization_id, business_number, customer_id, assigned_employee_id, pipeline_id, stage_id, title, status, created_at, updated_at)
      values (${org}, 'LD-GAP-1', ${customer.id}, ${people.eventseller.employeeId}, ${pipeline.id}, ${won.id}, 'Gap lead', 'won', ${`${p2}-02T10:00:00Z`}, ${`${p1}-03T10:00:00Z`}) returning id`;
    leadId = lead.id;
    await admin`insert into lead_stage_events (organization_id, lead_id, from_stage_id, to_stage_id, created_at) values (${org}, ${lead.id}, ${open.id}, ${won.id}, ${`${p2}-15T10:00:00Z`})`;
    await admin`insert into sales_targets (organization_id, scope, employee_id, period_label, target_type, target_value, status) values (${org}, 'employee', ${people.eventseller.employeeId}, ${p2}, 'Sales', 1000, 'approved')`;
    await admin`insert into sales_invoices (organization_id, department, invoice_number, source_sheet, amount, crm_lead_id, review_state) values (${org}, 'Events', 'INV-GAP-1', 'test', 500, ${lead.id}, 'approved')`;
    await admin`insert into follow_ups (organization_id, lead_id, employee_id, scheduled_on, completed_at) values
      (${org}, ${lead.id}, ${people.eventseller.employeeId}, ${`${p2}-10`}, ${`${p2}-09T09:00:00Z`}),
      (${org}, ${lead.id}, ${people.eventseller.employeeId}, ${`${p2}-10`}, ${`${p2}-10T09:00:00Z`}),
      (${org}, ${lead.id}, ${people.eventseller.employeeId}, ${`${p2}-20`}, ${`${p2}-20T22:30:00Z`})`;
    await admin`update organizations set reporting_timezone = 'Africa/Cairo' where id = ${org}`;
    await admin.end({ timeout: 5 });
  });

  it("reports no data, not 0%, when approved invoices have no reporting period", async () => {
    const result = await run("individual_target", p2);
    expect(result.value).toBeNull();
    expect(result.note).toContain("reporting period");
  });

  it("counts one due pair per lead and due date, and judges on-time in the organization timezone", async () => {
    const result = await run("followup_compliance", p2);
    expect(result.denominator).toBe("2");
    expect(result.numerator).toBe("1");
    expect(result.value).toBe("50.00");
  });

  it("keeps a won lead in the month it was won after a later edit", async () => {
    expect(leadId).not.toBe("");
    const won = await run("conversion_rate", p2);
    expect(won.denominator).toBe("1");
    expect(won.value).toBe("100.00");
    expect((await run("conversion_rate", p1)).value).toBeNull();
  });
});

describe("assignment needs the assign grant (gap closure phase 1)", () => {
  let pipelineId = "";
  beforeAll(async () => {
    const admin = postgres(databaseUrl, { max: 1 });
    [{ id: pipelineId }] = await admin<{ id: string }[]>`select id from pipelines where organization_id = ${org} and key = 'lab'`;
    await admin.end({ timeout: 5 });
  });
  it("refuses a sales member assigning a lead or task to a colleague", async () => {
    const seller = people.seller.session;
    const toColleague = await createLead(seller, { title: "Assign probe 1", pipelineId, newCustomerName: `Assign probe ${stamp} 1`, assignedEmployeeId: people.quiet.employeeId });
    expect(toColleague).toMatchObject({ ok: false, error: "Forbidden" });
    const own = await createLead(seller, { title: "Assign probe 2", pipelineId, newCustomerName: `Assign probe ${stamp} 2`, assignedEmployeeId: people.seller.employeeId });
    expect(own.ok).toBe(true);
    const unassigned = await createLead(seller, { title: "Assign probe 3", pipelineId, newCustomerName: `Assign probe ${stamp} 3` });
    expect(unassigned.ok).toBe(true);
    const id = (own as { id: string }).id;
    const moved = await updateLead(seller, id, { title: "Assign probe 2", assignedEmployeeId: people.quiet.employeeId, expectedVersion: 1 });
    expect(moved).toMatchObject({ ok: false, error: "Forbidden" });
    const task = await createTask(seller, { title: "Assign probe task", leadId: id, assignedEmployeeId: people.quiet.employeeId });
    expect(task).toMatchObject({ ok: false, error: "Forbidden" });
    expect((await createTask(seller, { title: "Own task", leadId: id, assignedEmployeeId: people.seller.employeeId })).ok).toBe(true);
  });

  it("lets a sales manager assign a lead to a team member", async () => {
    const result = await createLead(people.leader.session, { title: "Assign probe 4", pipelineId, newCustomerName: `Assign probe ${stamp} 4`, assignedEmployeeId: people.seller.employeeId });
    expect(result.ok).toBe(true);
  });
});

describe("record scope on documents and customer lookup (gap closure phase 1)", () => {
  let leadId = "";
  let customerId = "";
  beforeAll(async () => {
    const admin = postgres(databaseUrl, { max: 1 });
    await admin`select set_config('app.current_org', ${org}, false)`;
    [{ id: leadId, customer_id: customerId }] = await admin<{ id: string; customer_id: string }[]>`select id, customer_id from leads where organization_id = ${org} and business_number = 'LD-W1'`;
    await admin`insert into document_references (organization_id, customer_id, lead_id, source_label, document_type, external_id) values (${org}, ${customerId}, ${leadId}, 'Ossos', 'quotation', 'Q-SCOPE-1')`;
    await admin.end({ timeout: 5 });
  });

  it("hides another seller's lead and customer documents", async () => {
    expect(await documentsForLead(people.quiet.session, leadId)).toHaveLength(0);
    expect(await documentsForCustomer(people.quiet.session, customerId)).toHaveLength(0);
    expect(await documentsForLead(people.owner.session, leadId)).toHaveLength(1);
  });

  it("does not reveal a customer outside the caller's scope by name", async () => {
    expect(await matchCustomerReference(people.quiet.session, { displayName: "Lab customer" })).toMatchObject({ ok: true, state: "none", customerId: null });
    expect(await matchCustomerReference(people.owner.session, { displayName: "Lab customer" })).toMatchObject({ ok: true, state: "name" });
  });
});

describe("sales overview (gap closure phase 1)", () => {
  it("counts only open, unarchived leads in the open-leads-by-assignee chart", async () => {
    const overview = await salesOverview(people.leader.session);
    expect(overview!.team.find((row) => row.employeeId === people.seller.employeeId)?.leads).toBe(2);
  });
});
