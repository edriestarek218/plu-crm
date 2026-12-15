import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql as appSql } from "@/server/db";
import { approveTarget, listHandovers, saveTarget } from "@/server/sales/operations";
import { myCommissionPreview, teamCommissionPreview } from "@/server/compensation/preview";
import { answerCommissionQuery, closeCommissionQuery, listCommissionQueries, raiseCommissionQuery, withdrawCommissionQuery } from "@/server/compensation/queries";
import { submitDailyUpdate, teamDailyUpdates } from "@/server/daily-updates";
import {
  answerChecklistItem,
  completeChecklistRun,
  decideTechnicalApproval,
  getHandover,
  materialLog,
  recordMaterial,
  requestTechnicalApproval,
  reviewHandoverForm,
  saveChecklistItem,
  saveCompetency,
  saveHandoverForm,
  setApprovalAlternate,
  setOwnCompetencyStatus,
  signOffCompetency,
  startChecklistRun,
  submitHandoverForm,
  trainingPlans,
  verifyMaterial,
} from "@/server/operations/jd";
import { createLab, type Lab } from "@/test/lab";

let lab: Lab;
let customer = "";
let lead = "";

beforeAll(async () => {
  lab = await createLab("phase6");
  await appSql`select set_config('app.current_org', ${lab.org}, false)`;
  customer = await lab.customer("Handover customer", "seller");
  lead = await lab.lead(customer, "seller");
}, 60_000); // a fresh database runs every migration first

afterAll(async () => {
  await lab?.close();
});

type Versioned = "operational_handovers" | "technical_approvals" | "material_log_entries" | "training_competencies" | "commission_queries" | "sales_targets";
const version = async (table: Versioned, id: string) =>
  (await lab.admin<{ v: number }[]>`select record_version as v from ${lab.admin(table)} where id = ${id}`)[0].v;
const ok = <T extends { ok: boolean }>(result: T) => {
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
};

const fullForm = () => ({
  department: "Flowers", leadId: lead, customerId: customer, orderNumber: "ORD-1", service: "Bouquet", specification: "White roses, 40 stems",
  quantity: "1", scheduledAt: "2026-12-20T10:00:00Z", location: "Customer address", approvedPrice: "2500", approvedDiscount: "", paymentStatus: "deposit_paid", specialRequirements: "",
});

async function acceptedHandover() {
  const seller = lab.people.seller.session;
  const { id } = ok(await saveHandoverForm(seller, fullForm()));
  ok(await submitHandoverForm(seller, id, await version("operational_handovers", id)));
  ok(await reviewHandoverForm(lab.people.opsmember.session, id, "accept", [], await version("operational_handovers", id)));
  return id;
}

describe("migration 0028", () => {
  it("seeds checklist templates and commission query rules for a new organization", async () => {
    const templates = await lab.admin<{ kind: string; n: number }[]>`select t.kind, count(i.*)::int as n from quality_checklist_templates t join quality_checklist_template_items i on i.template_id = t.id where t.organization_id = ${lab.org} group by t.kind order by t.kind`;
    expect(templates).toEqual([{ kind: "events", n: 7 }, { kind: "flowers", n: 6 }]);
    const rules = await lab.admin<{ event: string }[]>`select event from notification_rules where organization_id = ${lab.org} and event like 'commission.%' order by event`;
    expect(rules.map((rule) => rule.event)).toEqual(["commission.query_answered", "commission.query_raised"]);
  });

  it("forces row-level security on every new table", async () => {
    const tables = ["technical_approval_alternates", "technical_approvals", "quality_checklist_templates", "quality_checklist_template_items", "quality_checklist_runs", "quality_checklist_run_items", "material_log_entries", "training_competencies", "daily_updates", "commission_queries"];
    const rows = await lab.admin<{ relname: string }[]>`select relname from pg_class c join pg_policies p on p.tablename = c.relname and p.policyname = 'tenant_isolation' where relname in ${lab.admin(tables)} and relrowsecurity and relforcerowsecurity`;
    expect(rows.map((row) => row.relname).sort()).toEqual([...tables].sort());
  });
});

describe("handover form (JD §4.4)", () => {
  it("refuses submitting with gaps, returns to Sales with listed gaps, and accepts on resubmit", async () => {
    const seller = lab.people.seller.session;
    const ops = lab.people.opsmember.session;
    const { id } = ok(await saveHandoverForm(seller, { leadId: lead, orderNumber: "ORD-2" }));
    const early = await submitHandoverForm(seller, id, await version("operational_handovers", id));
    expect(early.ok).toBe(false);
    expect(early.ok ? "" : early.error).toMatch(/customer, .*service.*approved price.*payment status/);
    // Operations does not see a Sales draft.
    expect((await listHandovers(ops))?.some((row) => row.id === id)).toBe(false);
    ok(await saveHandoverForm(seller, { ...fullForm(), id, expectedVersion: await version("operational_handovers", id) }));
    ok(await submitHandoverForm(seller, id, await version("operational_handovers", id)));
    expect((await listHandovers(ops))?.some((row) => row.id === id)).toBe(true);
    expect((await reviewHandoverForm(ops, id, "return", ["  "], await version("operational_handovers", id))).ok).toBe(false);
    expect((await reviewHandoverForm(seller, id, "accept", [], await version("operational_handovers", id))).ok).toBe(false);
    ok(await reviewHandoverForm(ops, id, "return", ["Venue access time", "Ribbon colour"], await version("operational_handovers", id)));
    expect((await reviewHandoverForm(ops, id, "accept", [], await version("operational_handovers", id))).ok).toBe(false);
    ok(await submitHandoverForm(seller, id, await version("operational_handovers", id)));
    ok(await reviewHandoverForm(ops, id, "accept", [], await version("operational_handovers", id)));
    const [row] = await lab.admin<{ form_state: string; handover_status: string; return_count: number; return_gaps: string[] }[]>`select form_state, handover_status, return_count, return_gaps from operational_handovers where id = ${id}`;
    expect(row).toEqual({ form_state: "accepted", handover_status: "complete", return_count: 1, return_gaps: [] });
    expect((await saveHandoverForm(seller, { ...fullForm(), id, expectedVersion: await version("operational_handovers", id) })).ok).toBe(false);
  });

  it("never lets the submitter review their own handover", async () => {
    const owner = lab.people.owner.session;
    const { id } = ok(await saveHandoverForm(owner, fullForm()));
    ok(await submitHandoverForm(owner, id, await version("operational_handovers", id)));
    const own = await reviewHandoverForm(owner, id, "accept", [], await version("operational_handovers", id));
    expect(own.ok ? "" : own.error).toMatch(/you submitted/);
  });
});

describe("technical approval (JD §4.2, §4.5)", () => {
  it("lets only a department grant holder or the alternate decide, never the requester, with a note on reject", async () => {
    const handover = await acceptedHandover();
    const { opsmember, opslead, owner } = lab.people;
    const events = ok(await requestTechnicalApproval(opsmember.session, handover, lab.departments.events));
    expect((await requestTechnicalApproval(opsmember.session, handover, lab.departments.events)).ok).toBe(false);
    expect((await decideTechnicalApproval(opsmember.session, events.id, "approved", "", await version("technical_approvals", events.id))).ok).toBe(false);
    expect((await decideTechnicalApproval(opslead.session, events.id, "rejected", " ", await version("technical_approvals", events.id))).ok).toBe(false);
    ok(await decideTechnicalApproval(opslead.session, events.id, "approved", "", await version("technical_approvals", events.id)));

    // Flowers has no grant holder in the lab: opslead (Events) cannot approve until appointed.
    const flowers = ok(await requestTechnicalApproval(opslead.session, handover, lab.departments.flowers));
    expect((await decideTechnicalApproval(opslead.session, flowers.id, "approved", "", await version("technical_approvals", flowers.id))).ok).toBe(false);
    expect((await setApprovalAlternate(opsmember.session, lab.departments.flowers, opslead.employeeId)).ok).toBe(false);
    ok(await setApprovalAlternate(owner.session, lab.departments.flowers, opslead.employeeId));
    const self = await decideTechnicalApproval(opslead.session, flowers.id, "approved", "", await version("technical_approvals", flowers.id));
    expect(self.ok ? "" : self.error).toMatch(/asked approval for/);
    ok(await setApprovalAlternate(owner.session, lab.departments.flowers, opsmember.employeeId));
    ok(await decideTechnicalApproval(opsmember.session, flowers.id, "approved", "", await version("technical_approvals", flowers.id)));
    const decided = await lab.admin<{ decided_as: string }[]>`select decided_as from technical_approvals where handover_id = ${handover} order by decided_as`;
    expect(decided.map((row) => row.decided_as)).toEqual(["alternate", "grant"]);
  });
});

describe("quality checklists (JD §4.5)", () => {
  it("cannot complete with a required item unanswered; a failed item fails the run", async () => {
    const handover = await acceptedHandover();
    const ops = lab.people.opsmember.session;
    const { id: runId } = ok(await startChecklistRun(ops, handover, "flowers"));
    expect((await completeChecklistRun(ops, runId)).ok).toBe(false);
    const items = await lab.admin<{ id: string; required: boolean }[]>`select id, required from quality_checklist_run_items where run_id = ${runId} order by sort_order`;
    const required = items.filter((item) => item.required);
    expect(required.length).toBeGreaterThan(0);
    expect((await answerChecklistItem(ops, required[0].id, "maybe")).ok).toBe(false);
    for (const [index, item] of required.entries()) ok(await answerChecklistItem(ops, item.id, index === 0 ? "fail" : index === 1 ? "na" : "pass"));
    const done = ok(await completeChecklistRun(ops, runId));
    expect(done.result).toBe("failed");
    expect((await answerChecklistItem(ops, required[0].id, "pass")).ok).toBe(false);
    const detail = await getHandover(ops, handover);
    expect(detail?.runs[0].status).toBe("completed");
  });

  it("lets only managers edit templates", async () => {
    const [template] = await lab.admin<{ id: string }[]>`select id from quality_checklist_templates where organization_id = ${lab.org} and kind = 'events'`;
    expect((await saveChecklistItem(lab.people.opsmember.session, { templateId: template.id, label: "Lighting checked", required: true, active: true })).ok).toBe(false);
    ok(await saveChecklistItem(lab.people.opslead.session, { templateId: template.id, label: "Lighting checked", required: true, active: true, sortOrder: 8 }));
  });
});

describe("material, waste and extra-cost log (JD §4.3, E65)", () => {
  it("keeps a blank cost blank, refuses self-verification and leaves the E65 ratio blank", async () => {
    const { opsmember, opslead } = lab.people;
    const flowers = lab.departments.flowers;
    expect((await recordMaterial(opsmember.session, { entryType: "waste", item: "Roses", quantity: "10", cost: "100", departmentId: flowers })).ok).toBe(false);
    const priced = ok(await recordMaterial(opsmember.session, { entryType: "waste", item: "Roses", quantity: "10", cost: "100.50", departmentId: flowers, reason: "Wilted", occurredOn: "2026-11-10" }));
    const unpriced = ok(await recordMaterial(opsmember.session, { entryType: "waste", item: "Lilies", quantity: "3", departmentId: flowers, reason: "Broken stems", occurredOn: "2026-11-11" }));
    const own = ok(await recordMaterial(opslead.session, { entryType: "extra_cost", item: "Courier", cost: "50", departmentId: flowers, reason: "Second trip", occurredOn: "2026-11-12" }));
    expect((await verifyMaterial(opsmember.session, priced.id, "verified", "", await version("material_log_entries", priced.id))).ok).toBe(false);
    expect((await verifyMaterial(opslead.session, own.id, "verified", "", await version("material_log_entries", own.id))).ok).toBe(false);
    expect((await verifyMaterial(opslead.session, unpriced.id, "rejected", "", await version("material_log_entries", unpriced.id))).ok).toBe(false);
    ok(await verifyMaterial(opslead.session, priced.id, "verified", "", await version("material_log_entries", priced.id)));
    ok(await verifyMaterial(opslead.session, unpriced.id, "verified", "", await version("material_log_entries", unpriced.id)));
    const log = await materialLog(opsmember.session, "2026-11");
    const total = log?.totals.find((row) => row.departmentId === flowers);
    expect(Number(total?.verifiedWaste)).toBe(100.5);
    expect(total?.wasteMissingCost).toBe(1);
    expect(total?.pending).toBe(1);
    expect(total?.wasteRatio).toBeNull();
    expect(log?.entries.find((row) => row.entry.id === unpriced.id)?.entry.cost).toBeNull();
  });

  it("dates an entry with no date on today's org-timezone day", async () => {
    const { id } = ok(await recordMaterial(lab.people.opsmember.session, { entryType: "consumption", item: "Ribbon", quantity: "2", departmentId: lab.departments.events }));
    const [row] = await lab.admin<{ ok: boolean }[]>`select occurred_on = (now() at time zone (select reporting_timezone from organizations where id = ${lab.org}))::date as ok from material_log_entries where id = ${id}`;
    expect(row.ok).toBe(true);
  });
});

describe("training plan (JD §4.5)", () => {
  it("lets the employee progress but only another manager sign off", async () => {
    const { opsmember, opslead } = lab.people;
    const theirs = ok(await saveCompetency(opslead.session, { employeeId: opsmember.employeeId, competency: "Bridal bouquet construction", level: "developing", targetOn: "2027-02-01", status: "planned" }));
    const mine = ok(await saveCompetency(opslead.session, { employeeId: opslead.employeeId, competency: "Coaching", level: "competent", status: "planned" }));
    expect((await saveCompetency(opsmember.session, { employeeId: opsmember.employeeId, competency: "X", level: "expert", status: "planned" })).ok).toBe(false);
    ok(await setOwnCompetencyStatus(opsmember.session, theirs.id, "ready_for_review"));
    expect((await setOwnCompetencyStatus(opsmember.session, mine.id, "ready_for_review")).ok).toBe(false);
    expect((await signOffCompetency(opsmember.session, theirs.id, await version("training_competencies", theirs.id))).ok).toBe(false);
    expect((await signOffCompetency(opslead.session, mine.id, await version("training_competencies", mine.id))).ok).toBe(false);
    ok(await signOffCompetency(opslead.session, theirs.id, await version("training_competencies", theirs.id)));
    const plans = await trainingPlans(opsmember.session);
    expect(plans?.rows.map((row) => row.competency.status)).toEqual(["signed_off"]);
  });
});

describe("daily status update (JD §6)", () => {
  it("files one update per Cairo day and lists who is missing in the reviewer's department", async () => {
    await lab.admin`update organizations set reporting_timezone = 'Africa/Cairo' where id = ${lab.org}`;
    const at = new Date("2026-12-15T22:30:00Z"); // 00:30 on 16 December in Cairo
    const first = ok(await submitDailyUpdate(lab.people.seller.session, { done: "Called 5 leads", plan: "Quotes" }, at));
    expect(first.workDate).toBe("2026-12-16");
    ok(await submitDailyUpdate(lab.people.seller.session, { done: "Called 6 leads", blockers: "Price list", plan: "Quotes" }, at));
    expect((await submitDailyUpdate(lab.people.seller.session, { done: " ", plan: "" }, at)).ok).toBe(false);
    const rows = await lab.admin<{ done: string }[]>`select done from daily_updates where employee_id = ${lab.people.seller.employeeId}`;
    expect(rows).toEqual([{ done: "Called 6 leads" }]);
    const team = await teamDailyUpdates(lab.people.leader.session, { date: "2026-12-16" });
    expect(team?.updates.map((row) => row.name)).toEqual(["seller"]);
    expect(team?.missing.map((row) => row.name)).toEqual(["finance", "leader", "quiet"]);
    expect(await teamDailyUpdates(lab.people.seller.session)).toBeNull();
    await lab.admin`update organizations set reporting_timezone = 'UTC' where id = ${lab.org}`;
  });
});

describe("target commission and draft JD commission (E92–E94)", () => {
  async function approvedTarget(input: Parameters<typeof saveTarget>[1]) {
    const { id } = ok(await saveTarget(lab.people.leader.session, input));
    ok(await approveTarget(lab.people.owner.session, { id, expectedVersion: await version("sales_targets", id) }));
  }
  async function invoice(leadId: string, amount: string) {
    await lab.admin`insert into sales_invoices (organization_id, department, invoice_number, source_sheet, amount, crm_lead_id, review_state, reporting_period)
      values (${lab.org}, 'Flowers', ${`INV-${Math.random().toString(36).slice(2, 8)}`}, 'test', ${amount}, ${leadId}, 'approved', '2026-11')`;
  }

  it("computes the executive and team-leader drafts from stored targets and never a payable amount", async () => {
    expect((await saveTarget(lab.people.leader.session, { scope: "department", department: "Flowers", periodLabel: "2026-11", targetType: "Revenue", targetValue: "1", targetCommission: "100" })).ok).toBe(false);
    expect((await saveTarget(lab.people.leader.session, { scope: "employee", employeeId: lab.people.seller.employeeId, periodLabel: "2026-11", targetType: "Revenue", targetValue: "1", targetCommission: "abc" })).ok).toBe(false);
    await approvedTarget({ scope: "employee", employeeId: lab.people.seller.employeeId, periodLabel: "2026-11", targetType: "Revenue", targetValue: "150000", targetCommission: "5000" });
    await approvedTarget({ scope: "employee", employeeId: lab.people.leader.employeeId, periodLabel: "2026-11", targetType: "Revenue", targetValue: "200000", targetCommission: "10000" });
    await approvedTarget({ scope: "department", department: "Flowers", periodLabel: "2026-11", targetType: "Revenue", targetValue: "360000" });
    await invoice(lead, "142500");
    await invoice(await lab.lead(customer, "leader"), "200000");

    const seller = (await myCommissionPreview(lab.people.seller.session, "2026-11"))?.preview;
    expect(seller?.jd).toEqual({ multiplier: "0.80", draft: "4000.00" });
    expect(seller?.leader).toBeNull();
    expect(seller?.lines.find((line) => line.status === "approved_payable")?.amount).toBeNull();

    const leader = (await myCommissionPreview(lab.people.leader.session, "2026-11"))?.preview;
    expect(leader?.jd).toEqual({ multiplier: "1.00", draft: "10000.00" });
    expect(leader?.leader?.teamAchievement).toBe("0.9514");
    expect(leader?.leader?.teamDraft).toBe("8000.00");
    expect(leader?.leader?.split).toBe("9000.00");

    const quiet = (await myCommissionPreview(lab.people.quiet.session, "2026-11"))?.preview;
    expect(quiet?.jd).toEqual({ multiplier: null, draft: null });

    const team = await teamCommissionPreview(lab.people.leader.session, "2026-11");
    expect(team?.find((row) => row.employee.id === lab.people.seller.employeeId)?.preview.jd.draft).toBe("4000.00");
    expect(await teamCommissionPreview(lab.people.seller.session, "2026-11")).toBeNull();
    const payroll = await lab.admin<{ n: number }[]>`select count(*)::int as n from information_schema.columns where table_name like 'payroll%' and column_name = 'target_commission'`;
    expect(payroll[0].n).toBe(0);
  });
});

describe("commission queries (JD §3.5)", () => {
  it("routes a query through answer and close, scoped to the reviewer and never self-reviewed", async () => {
    const { seller, eventseller, leader, finance } = lab.people;
    const raised = ok(await raiseCommissionQuery(seller.session, { period: "2026-11", line: "estimated_draft", reason: "An invoice is missing" }));
    const [note] = await lab.admin<{ kind: string }[]>`select kind from notifications where user_id = ${leader.userId} and record_id = ${raised.id}`;
    expect(note?.kind).toBe("commission.query_raised");
    expect((await listCommissionQueries(eventseller.session))?.some((row) => row.query.id === raised.id)).toBe(false);
    expect((await answerCommissionQuery(eventseller.session, raised.id, "No", await version("commission_queries", raised.id))).ok).toBe(false);
    expect((await closeCommissionQuery(leader.session, raised.id, "resolved", "", await version("commission_queries", raised.id))).ok).toBe(false);
    ok(await answerCommissionQuery(leader.session, raised.id, "Invoice INV-9 is waiting for finance approval.", await version("commission_queries", raised.id)));
    const [answered] = await lab.admin<{ kind: string }[]>`select kind from notifications where user_id = ${seller.userId} and record_id = ${raised.id}`;
    expect(answered?.kind).toBe("commission.query_answered");
    expect((await closeCommissionQuery(leader.session, raised.id, "rejected", "", await version("commission_queries", raised.id))).ok).toBe(false);
    ok(await closeCommissionQuery(leader.session, raised.id, "resolved", "", await version("commission_queries", raised.id)));

    const own = ok(await raiseCommissionQuery(leader.session, { period: "2026-11", reason: "Team target looks wrong" }));
    const self = await answerCommissionQuery(leader.session, own.id, "Fine", await version("commission_queries", own.id));
    expect(self.ok ? "" : self.error).toMatch(/your own/);
    ok(await answerCommissionQuery(finance.session, own.id, "Checked: target v1 applies.", await version("commission_queries", own.id)));
    ok(await withdrawCommissionQuery(leader.session, own.id));
    expect((await withdrawCommissionQuery(leader.session, own.id)).ok).toBe(false);
    expect((await withdrawCommissionQuery(seller.session, raised.id)).ok).toBe(false);
    expect((await raiseCommissionQuery(seller.session, { period: "2026-11", reason: " " })).ok).toBe(false);
    expect((await raiseCommissionQuery(lab.people.opsmember.session, { period: "2026-11", reason: "x" })).ok).toBe(false);
  });
});
