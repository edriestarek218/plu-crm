import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql as appSql } from "@/server/db";
import { calendarItems, toIcs } from "@/server/crm/calendar";
import { saveStageAutomation } from "@/server/crm/automation";
import { createLead, getLead, moveLeadStage, updateLead } from "@/server/crm/leads";
import { saveRoutingRule } from "@/server/crm/routing";
import { taskReport } from "@/server/crm/task-report";
import { addChecklistItem, createTask, getTask, setTaskStatus, toggleChecklistItem, updateTask } from "@/server/crm/work";
import { decideRequest, listRequests, submitRequest, withdrawRequest } from "@/server/requests";
import { createLab, type Lab } from "@/test/lab";

let lab: Lab;
let customer = "";

beforeAll(async () => {
  lab = await createLab("phase3");
  await appSql`select set_config('app.current_org', ${lab.org}, false)`;
  customer = await lab.customer("Work customer", "seller");
});

afterAll(async () => {
  await lab?.close();
});

const version = async (table: "tasks" | "leads" | "internal_requests", id: string) =>
  (await lab.admin<{ v: number }[]>`select record_version as v from ${lab.admin(table)} where id = ${id}`)[0].v;

async function notificationsFor(person: string, recordId: string) {
  return lab.admin<{ kind: string; body: string }[]>`select kind, body from notifications where user_id = ${lab.people[person].userId} and record_id = ${recordId}`;
}

describe("migration 0025", () => {
  it("seeds the default notification rules for a new organization", async () => {
    const rules = await lab.admin<{ event: string; recipient: string }[]>`select event, recipient from notification_rules where organization_id = ${lab.org} order by event`;
    expect(rules.map((rule) => `${rule.event}:${rule.recipient}`)).toEqual(["commission.query_answered:requester", "commission.query_raised:department_managers", "lead.assigned:assignee", "lead.stage_changed:assignee", "request.decided:requester", "request.submitted:reviewer", "task.assigned:assignee"]);
  });
});

describe("task status, edit and standalone tasks (B58)", () => {
  it("creates a personal task, moves it through statuses and reopens it", async () => {
    const seller = lab.people.seller.session;
    const created = await createTask(seller, { title: "Prepare samples", assignedEmployeeId: lab.people.seller.employeeId });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error("unreachable");
    const id = created.id;
    expect((await setTaskStatus(seller, id, "in_progress", await version("tasks", id))).ok).toBe(true);
    expect((await setTaskStatus(seller, id, "done", await version("tasks", id))).ok).toBe(true);
    expect((await setTaskStatus(seller, id, "in_progress", await version("tasks", id))).ok).toBe(false);
    expect((await setTaskStatus(seller, id, "open", await version("tasks", id))).ok).toBe(true);
    const [row] = await lab.admin<{ status: string; completed_at: Date | null; started_at: Date | null }[]>`select status, completed_at, started_at from tasks where id = ${id}`;
    expect(row.status).toBe("open");
    expect(row.completed_at).toBeNull();
    expect(row.started_at).not.toBeNull();
    expect((await setTaskStatus(lab.people.eventseller.session, id, "done", await version("tasks", id))).ok).toBe(false);
  });

  it("refuses reassigning to a colleague without the assign grant and notifies the new assignee", async () => {
    const created = await createTask(lab.people.leader.session, { title: "Call the florist", customerId: customer, assignedEmployeeId: lab.people.seller.employeeId });
    if (!created.ok) throw new Error(created.error);
    expect(await notificationsFor("seller", created.id)).toEqual([{ kind: "task.assigned", body: "A task was assigned to you." }]);
    const base = { title: "Call the florist", expectedVersion: await version("tasks", created.id) };
    expect((await updateTask(lab.people.seller.session, created.id, { ...base, assignedEmployeeId: lab.people.quiet.employeeId })).ok).toBe(false);
    expect((await updateTask(lab.people.leader.session, created.id, { ...base, assignedEmployeeId: lab.people.quiet.employeeId })).ok).toBe(true);
    expect(await notificationsFor("quiet", created.id)).toHaveLength(1);
  });
});

describe("subtasks and checklists (B62)", () => {
  it("keeps the parent open while a subtask is open and lets the assignee tick checklist items", async () => {
    const seller = lab.people.seller.session;
    const parent = await createTask(seller, { title: "Wedding setup", customerId: customer, assignedEmployeeId: lab.people.seller.employeeId });
    if (!parent.ok) throw new Error(parent.error);
    const child = await createTask(seller, { title: "Order ribbons", parentTaskId: parent.id, assignedEmployeeId: lab.people.seller.employeeId });
    if (!child.ok) throw new Error(child.error);
    expect((await createTask(seller, { title: "Too deep", parentTaskId: child.id })).ok).toBe(false);
    expect((await setTaskStatus(seller, parent.id, "done", await version("tasks", parent.id)))).toMatchObject({ ok: false });
    expect((await setTaskStatus(seller, child.id, "done", await version("tasks", child.id))).ok).toBe(true);
    expect((await setTaskStatus(seller, parent.id, "done", await version("tasks", parent.id))).ok).toBe(true);

    const item = await addChecklistItem(seller, parent.id, "Confirm venue access");
    if (!item.ok) throw new Error(item.error);
    expect((await toggleChecklistItem(lab.people.eventseller.session, item.id)).ok).toBe(false);
    expect((await toggleChecklistItem(seller, item.id)).ok).toBe(true);
    const detail = await getTask(seller, parent.id);
    expect(detail?.subtasks.map((task) => task.title)).toEqual(["Order ribbons"]);
    expect(detail?.checklist[0].doneAt).not.toBeNull();
    expect(detail?.task.customerId).toBe(customer);
  });
});

describe("task report (B65)", () => {
  it("counts on-time completion in the organization timezone and leaves the rate blank when nothing was due", async () => {
    await lab.admin`update organizations set reporting_timezone = 'Africa/Cairo' where id = ${lab.org}`;
    const person = lab.people.opsmember;
    const insert = (title: string, due: string, completed: string | null) => lab.admin`
      insert into tasks (organization_id, title, customer_id, assigned_employee_id, due_on, status, completed_at, created_at)
      values (${lab.org}, ${title}, ${customer}, ${person.employeeId}, ${due}, ${completed ? "done" : "open"}, ${completed}, '2031-03-01T08:00:00Z')`;
    await insert("On time", "2031-03-10", "2031-03-10T20:00:00Z");
    await insert("Late after Cairo midnight", "2031-03-11", "2031-03-11T22:30:00Z");
    await insert("Early", "2031-03-12", "2031-03-11T09:00:00Z");
    const report = await taskReport(lab.people.owner.session, "2031-03-01", "2031-04-01");
    const row = report?.find((item) => item.employeeId === person.employeeId);
    expect(row).toMatchObject({ due: 3, onTime: 2, late: 1, onTimeRate: "66.67" });
    const empty = await taskReport(lab.people.owner.session, "2031-06-01", "2031-07-01");
    expect(empty?.find((item) => item.employeeId === person.employeeId)).toBeUndefined();
    expect(await taskReport(lab.people.owner.session, "2031-04-01", "2031-03-01")).toBeNull();
  });
});

describe("notifications on lead assignment (O83, B38)", () => {
  it("notifies a colleague who is given a lead, not someone assigning to themselves, and honours a disabled rule", async () => {
    const leader = lab.people.leader.session;
    const given = await createLead(leader, { title: "Gala flowers", customerId: customer, pipelineId: lab.pipeline, assignedEmployeeId: lab.people.seller.employeeId });
    if (!given.ok) throw new Error(given.error);
    expect(await notificationsFor("seller", given.id)).toEqual([{ kind: "lead.assigned", body: `Lead ${given.businessNumber} was assigned to you.` }]);
    const own = await createLead(lab.people.seller.session, { title: "Own lead", customerId: customer, pipelineId: lab.pipeline, assignedEmployeeId: lab.people.seller.employeeId });
    if (!own.ok) throw new Error(own.error);
    expect(await notificationsFor("seller", own.id)).toEqual([]);
    await lab.admin`update notification_rules set active = false where organization_id = ${lab.org} and event = 'lead.assigned'`;
    const silent = await createLead(leader, { title: "Silent", customerId: customer, pipelineId: lab.pipeline, assignedEmployeeId: lab.people.quiet.employeeId });
    if (!silent.ok) throw new Error(silent.error);
    expect(await notificationsFor("quiet", silent.id)).toEqual([]);
    await lab.admin`update notification_rules set active = true where organization_id = ${lab.org} and event = 'lead.assigned'`;
  });
});

describe("calendar and ICS (O82, B87)", () => {
  it("lists only scoped items and writes a valid all-day ICS without contact details", async () => {
    const seller = lab.people.seller.session;
    await createTask(seller, { title: "Deliver, then call; back", customerId: customer, assignedEmployeeId: lab.people.seller.employeeId, dueOn: "2032-05-04" });
    await createTask(lab.people.owner.session, { title: "Someone else's", customerId: customer, assignedEmployeeId: lab.people.eventseller.employeeId, dueOn: "2032-05-04" });
    const items = await calendarItems(seller, "2032-05-01", "2032-06-01");
    expect(items?.map((item) => item.title)).toEqual(["Deliver, then call; back"]);
    const ics = toIcs(items!, "https://plu.example", new Date("2032-01-01T00:00:00Z"));
    expect(ics).toContain("DTSTART;VALUE=DATE:20320504\r\n");
    expect(ics).toContain("DTEND;VALUE=DATE:20320505\r\n");
    expect(ics).toContain("SUMMARY:Deliver\\, then call\\; back\r\n");
    expect(ics.split("\r\n").every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
    expect(await calendarItems(seller, "2032-06-01", "2032-05-01")).toBeNull();
  });
});

describe("lead routing (B38)", () => {
  it("leaves manual routing alone, rotates round robin and picks the least loaded person", async () => {
    const leader = lab.people.leader.session;
    expect((await saveRoutingRule(lab.people.seller.session, lab.departments.flowers, "round_robin")).ok).toBe(false);
    const unassigned = await createLead(leader, { title: "Manual", customerId: customer, pipelineId: lab.pipeline, departmentId: lab.departments.flowers });
    if (!unassigned.ok) throw new Error(unassigned.error);
    expect((await getLead(leader, unassigned.id))?.lead.assignedEmployeeId).toBeNull();

    expect((await saveRoutingRule(leader, lab.departments.flowers, "round_robin")).ok).toBe(true);
    const picks: (string | null)[] = [];
    for (let index = 0; index < 4; index++) {
      const created = await createLead(leader, { title: `Routed ${index}`, customerId: customer, pipelineId: lab.pipeline, departmentId: lab.departments.flowers });
      if (!created.ok) throw new Error(created.error);
      picks.push((await getLead(leader, created.id))!.lead.assignedEmployeeId);
    }
    expect(new Set(picks.slice(0, 3)).size).toBe(3);
    expect(picks[3]).toBe(picks[0]);

    await saveRoutingRule(leader, lab.departments.flowers, "least_open");
    const loads = await lab.admin<{ id: string; open: number }[]>`select e.id, (select count(*)::int from leads l where l.assigned_employee_id = e.id and l.status = 'open' and l.archived_at is null) as open
      from employees e where e.organization_id = ${lab.org} and e.department_id = ${lab.departments.flowers} and e.id in (${lab.people.seller.employeeId}, ${lab.people.quiet.employeeId}, ${lab.people.leader.employeeId})`;
    const fewest = Math.min(...loads.map((row) => row.open));
    const least = await createLead(leader, { title: "Least", customerId: customer, pipelineId: lab.pipeline, departmentId: lab.departments.flowers });
    if (!least.ok) throw new Error(least.error);
    const chosen = (await getLead(leader, least.id))!.lead.assignedEmployeeId;
    expect(loads.find((row) => row.id === chosen)?.open).toBe(fewest);
    await saveRoutingRule(leader, lab.departments.flowers, "manual");
  });
});

describe("stage automation (B32, B33)", () => {
  it("refuses a move with a blank required field, then creates one task however often the lead re-enters the stage", async () => {
    const leader = lab.people.leader.session;
    expect((await saveStageAutomation(lab.people.seller.session, { stageId: lab.stages.proposal, createTaskTitle: "Send proposal" })).ok).toBe(false);
    expect((await saveStageAutomation(leader, { stageId: lab.stages.proposal, createTaskTitle: "Send proposal", createTaskDueDays: "2", requiredFields: ["estimated_value"], notify: true })).ok).toBe(true);
    const lead = await lab.lead(customer, "seller");
    const blocked = await moveLeadStage(leader, lead, lab.stages.proposal, "", await version("leads", lead));
    expect(blocked).toMatchObject({ ok: false });
    expect((blocked as { error: string }).error).toContain("Estimated value");

    await lab.admin`update leads set estimated_value = 900 where id = ${lead}`;
    expect((await moveLeadStage(leader, lead, lab.stages.proposal, "", await version("leads", lead))).ok).toBe(true);
    expect((await moveLeadStage(leader, lead, lab.stages.new, "", await version("leads", lead))).ok).toBe(true);
    expect((await moveLeadStage(leader, lead, lab.stages.proposal, "", await version("leads", lead))).ok).toBe(true);
    const created = await lab.admin<{ title: string; assigned_employee_id: string; due_on: string }[]>`select title, assigned_employee_id, due_on::text from tasks where lead_id = ${lead} and automation_id is not null`;
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ title: "Send proposal", assigned_employee_id: lab.people.seller.employeeId });
    expect((await notificationsFor("seller", lead)).map((row) => row.kind)).toContain("lead.stage_changed");
  });
});

describe("internal and HR requests (B36, B78)", () => {
  it("routes a leave request to a chosen reviewer who decides it, and refuses self-review", async () => {
    const seller = lab.people.seller.session;
    expect((await submitRequest(seller, { type: "leave", title: "Annual leave", reviewerEmployeeId: lab.people.leader.employeeId })).ok).toBe(false);
    expect((await submitRequest(seller, { type: "leave", title: "Annual leave", reviewerEmployeeId: lab.people.leader.employeeId, startsOn: "2031-08-10", endsOn: "2031-08-09" })).ok).toBe(false);
    expect((await submitRequest(seller, { type: "general", title: "Laptop", reviewerEmployeeId: lab.people.quiet.employeeId })).ok).toBe(false);
    expect((await submitRequest(lab.people.leader.session, { type: "general", title: "Self", reviewerEmployeeId: lab.people.leader.employeeId })).ok).toBe(false);

    const leave = await submitRequest(seller, { type: "leave", title: "Annual leave", reviewerEmployeeId: lab.people.leader.employeeId, startsOn: "2031-08-10", endsOn: "2031-08-14" });
    if (!leave.ok) throw new Error(leave.error);
    expect(await notificationsFor("leader", leave.id)).toHaveLength(1);
    expect((await decideRequest(lab.people.opslead.session, leave.id, "approved", "", await version("internal_requests", leave.id))).ok).toBe(false);
    expect((await decideRequest(lab.people.leader.session, leave.id, "rejected", "", await version("internal_requests", leave.id))).ok).toBe(false);
    expect((await decideRequest(lab.people.leader.session, leave.id, "approved", "Enjoy", await version("internal_requests", leave.id))).ok).toBe(true);
    expect(await notificationsFor("seller", leave.id)).toEqual([{ kind: "request.decided", body: "Your leave request was approved." }]);
    expect((await withdrawRequest(seller, leave.id)).ok).toBe(false);
    expect((await listRequests(lab.people.leader.session))?.some((row) => row.request.id === leave.id)).toBe(true);
    expect((await listRequests(lab.people.quiet.session))?.some((row) => row.request.id === leave.id)).toBe(false);
  });
});
