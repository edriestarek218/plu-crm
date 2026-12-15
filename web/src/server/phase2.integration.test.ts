import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql as appSql } from "@/server/db";
import { archiveAddress, listAddresses, saveAddress } from "@/server/crm/addresses";
import { listGroups, saveGroup, setCustomerGroups } from "@/server/crm/groups";
import { createCustomer, getCustomer, listCustomers } from "@/server/crm/customers";
import { customerCommerce } from "@/server/crm/customer-commerce";
import { archiveStage, savePipeline, saveStage } from "@/server/crm/pipelines";
import { effectiveProbability, getLead, markLeadQualified, updateLead, weightedValue } from "@/server/crm/leads";
import { recordExternalOrder } from "@/server/sales/operations";
import { duplicateCandidates, mergeCustomers } from "@/server/crm/customer-merge";
import { createLab, type Lab } from "@/test/lab";

let lab: Lab;
let mine = "";
let theirs = "";

beforeAll(async () => {
  lab = await createLab("phase2");
  await appSql`select set_config('app.current_org', ${lab.org}, false)`;
  mine = await lab.customer("Seller customer", "seller");
  theirs = await lab.customer("Events customer", "eventseller");
});

afterAll(async () => {
  await lab?.close();
});

describe("migration 0024", () => {
  it("seeds the default customer groups and hides another organization's groups", async () => {
    const [elsewhere] = await lab.admin<{ id: string }[]>`insert into organizations (key, name) values (${`phase2-other-${Date.now()}`}, 'Other') returning id`;
    await lab.admin`insert into customer_groups (organization_id, key, name) values (${elsewhere.id}, 'secret-group', 'Secret')`;
    const groups = await listGroups(lab.people.seller.session);
    expect(groups.map((group) => group.key).sort()).toEqual(["retail", "staff", "vip", "wholesale"]);
  });
});

describe("customer addresses (O14, O31)", () => {
  it("keeps one default address and refuses a customer outside the caller's scope", async () => {
    const seller = lab.people.seller.session;
    const first = await saveAddress(seller, { customerId: mine, line1: "12 Nile St", city: "Cairo", governorate: "Cairo", isDefault: true });
    expect(first.ok).toBe(true);
    const second = await saveAddress(seller, { customerId: mine, line1: "4 Sea Rd", city: "Alexandria", governorate: "Alexandria", isDefault: true });
    expect(second.ok).toBe(true);
    const rows = await listAddresses(seller, mine);
    expect(rows).toHaveLength(2);
    expect(rows.filter((row) => row.isDefault).map((row) => row.line1)).toEqual(["4 Sea Rd"]);

    expect(await saveAddress(seller, { customerId: theirs, line1: "Nowhere" })).toMatchObject({ ok: false, error: "Forbidden" });
    expect(await listAddresses(seller, theirs)).toEqual([]);
    expect(await saveAddress(seller, { customerId: mine, line1: "  " })).toMatchObject({ ok: false });

    if (!second.ok) throw new Error("unreachable");
    expect((await archiveAddress(lab.people.eventseller.session, second.id)).ok).toBe(false);
    expect((await archiveAddress(seller, second.id)).ok).toBe(true);
    expect(await listAddresses(seller, mine)).toHaveLength(1);
  });
});

describe("customer groups (O27)", () => {
  it("lets a manager define groups, a seller tag own customers, and filters the list by group", async () => {
    expect((await saveGroup(lab.people.seller.session, { key: "corporate", name: "Corporate" })).ok).toBe(false);
    const created = await saveGroup(lab.people.owner.session, { key: "corporate", name: "Corporate" });
    expect(created.ok).toBe(true);
    const groups = await listGroups(lab.people.seller.session);
    const vip = groups.find((group) => group.key === "vip")!;
    expect((await setCustomerGroups(lab.people.seller.session, mine, [vip.id])).ok).toBe(true);
    expect((await setCustomerGroups(lab.people.seller.session, theirs, [vip.id])).ok).toBe(false);

    const listed = await listCustomers(lab.people.owner.session, { group: vip.id });
    expect(listed?.rows.map((row) => row.id)).toEqual([mine]);
    const profile = await getCustomer(lab.people.seller.session, mine);
    expect(profile?.groups.map((group) => group.key)).toEqual(["vip"]);
  });
});

describe("consent and preferred currency (O28)", () => {
  it("stores marketing consent per channel and validates the currency code", async () => {
    const seller = lab.people.seller.session;
    const bad = await createCustomer(seller, { displayName: "Bad currency", preferredCurrency: "pounds" });
    expect(bad.ok).toBe(false);
    const created = await createCustomer(seller, { displayName: "Consenting customer", preferredCurrency: "egp", whatsappMarketing: true, sms: false });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error("unreachable");
    const profile = await getCustomer(lab.people.owner.session, created.id);
    expect(profile?.customer.preferredCurrency).toBe("EGP");
    expect(profile?.customer.communicationPreferences).toMatchObject({ whatsapp_marketing: true, email_marketing: false, sms: false });
  });
});

async function invoice(customerId: string, number: string, extra: { review?: string; disposition?: string } = {}) {
  await lab.admin`insert into sales_invoices (organization_id, department, invoice_number, source_sheet, customer_id, amount, review_state, disposition)
    values (${lab.org}, 'Flowers', ${number}, 'test', ${customerId}, '100', ${extra.review ?? "approved"}, ${extra.disposition ?? "valid"})`;
}

describe("orders and invoices on the customer profile (O30, B15)", () => {
  it("shows order references to sales and approved, effective invoices only to finance readers", async () => {
    const customer = await lab.customer("Commerce customer", "seller");
    const merged = await lab.customer("Merged source", "seller");
    await lab.admin`update customers set merged_into_id = ${customer}, archived_at = now() where id = ${merged}`;
    await invoice(customer, "INV-P2-1");
    await invoice(customer, "INV-P2-2", { review: "awaiting_finance_review" });
    await invoice(customer, "INV-P2-3", { disposition: "void" });
    await invoice(merged, "INV-P2-4");
    expect((await recordExternalOrder(lab.people.seller.session, { sourceSystem: "erp", externalOrderId: "P2-ORD-1", customerId: customer })).ok).toBe(true);

    const forSeller = await customerCommerce(lab.people.seller.session, customer);
    expect(forSeller?.orders?.map((row) => row.externalOrderId)).toEqual(["P2-ORD-1"]);
    expect(forSeller?.invoices).toBeNull();
    const forOwner = await customerCommerce(lab.people.owner.session, customer);
    expect(forOwner?.invoices?.map((row) => row.invoiceNumber).sort()).toEqual(["INV-P2-1", "INV-P2-4"]);
    expect(await customerCommerce(lab.people.eventseller.session, customer)).toBeNull();
  });
});

describe("order payment and delivery visibility (O11-O14)", () => {
  it("stores payment and delivery only from the authoritative source and never lets the form downgrade it", async () => {
    const customer = await lab.customer("Paying customer", "seller");
    const fields = { paymentStatus: "partial", amountPaid: "250", paymentDueOn: "2030-01-10", deliveryStatus: "out_for_delivery" };
    await recordExternalOrder(lab.people.seller.session, { sourceSystem: "erp", externalOrderId: "P2-PAY-1", customerId: customer, ...fields });
    const [plain] = await lab.admin<{ payment_status: string; amount_paid: string | null }[]>`select payment_status, amount_paid from external_order_refs where external_order_id = 'P2-PAY-1'`;
    expect(plain).toEqual({ payment_status: "", amount_paid: null });

    const confirmed = await recordExternalOrder(lab.people.owner.session, { sourceSystem: "erp", externalOrderId: "P2-PAY-1", orderStatus: "confirmed", authoritative: true, ...fields });
    expect(confirmed.ok).toBe(true);
    const [stored] = await lab.admin<{ payment_status: string; amount_paid: string; delivery_status: string; order_status: string }[]>`select payment_status, amount_paid, delivery_status, order_status from external_order_refs where external_order_id = 'P2-PAY-1'`;
    expect(stored).toMatchObject({ payment_status: "partial", delivery_status: "out_for_delivery", order_status: "confirmed" });
    expect(Number(stored.amount_paid)).toBe(250);

    const downgrade = await recordExternalOrder(lab.people.seller.session, { sourceSystem: "erp", externalOrderId: "P2-PAY-1", customerId: customer });
    expect(downgrade.ok).toBe(false);
    const [after] = await lab.admin<{ order_status: string; authoritative: boolean }[]>`select order_status, authoritative from external_order_refs where external_order_id = 'P2-PAY-1'`;
    expect(after).toEqual({ order_status: "confirmed", authoritative: true });
  });
});

describe("pipeline and stage editor (B8)", () => {
  it("lets a manager add stages with a probability and refuses archiving a stage that still has leads", async () => {
    expect((await savePipeline(lab.people.seller.session, { key: "events-p2", name: "Events" })).ok).toBe(false);
    const pipeline = await savePipeline(lab.people.leader.session, { key: "events-p2", name: "Events", departmentId: lab.departments.events });
    expect(pipeline.ok).toBe(true);
    if (!pipeline.ok) throw new Error("unreachable");
    expect((await saveStage(lab.people.leader.session, { pipelineId: pipeline.id, key: "draft", name: "Draft", kind: "open", probability: "120" })).ok).toBe(false);
    const stage = await saveStage(lab.people.leader.session, { pipelineId: pipeline.id, key: "draft", name: "Draft", kind: "open", probability: "10" });
    expect(stage.ok).toBe(true);
    const won = await saveStage(lab.people.leader.session, { pipelineId: pipeline.id, key: "won", name: "Won", kind: "won", probability: "100" });
    if (!stage.ok || !won.ok) throw new Error("unreachable");
    expect((await archiveStage(lab.people.leader.session, stage.id)).ok).toBe(false);

    const customer = await lab.customer("Stage customer", "seller");
    const lead = await lab.lead(customer, "seller", { stage: "proposal" });
    const result = await archiveStage(lab.people.leader.session, lab.stages.proposal);
    expect(result).toMatchObject({ ok: false });
    await lab.admin`update leads set archived_at = now() where id = ${lead}`;
    expect((await archiveStage(lab.people.leader.session, lab.stages.proposal)).ok).toBe(true);
  });
});

describe("probability and weighted value (E107)", () => {
  it("uses the lead's probability, else the stage default, and stays blank without a value", () => {
    expect(effectiveProbability({ probability: null }, { probability: "40.00" })).toBe("40.00");
    expect(effectiveProbability({ probability: "0.00" }, { probability: "40.00" })).toBe("0.00");
    expect(effectiveProbability({ probability: null }, { probability: null })).toBeNull();
    expect(weightedValue("1000", "40.00")).toBe("400.00");
    expect(weightedValue("1000", "0.00")).toBe("0.00");
    expect(weightedValue(null, "40")).toBeNull();
    expect(weightedValue("1000", null)).toBeNull();
    expect(weightedValue("333.3333", "33.33")).toBe("111.10");
  });
});

describe("qualified mark (E67 capture)", () => {
  it("records who qualified the lead and when, once, and only within scope", async () => {
    const customer = await lab.customer("Qualify customer", "seller");
    const lead = await lab.lead(customer, "seller");
    expect((await markLeadQualified(lab.people.eventseller.session, lead)).ok).toBe(false);
    expect((await markLeadQualified(lab.people.seller.session, lead)).ok).toBe(true);
    const first = await getLead(lab.people.seller.session, lead);
    expect(first?.lead.qualifiedBy).toBe(lab.people.seller.userId);
    expect((await markLeadQualified(lab.people.leader.session, lead)).ok).toBe(true);
    const again = await getLead(lab.people.seller.session, lead);
    expect(again?.lead.qualifiedBy).toBe(lab.people.seller.userId);
    expect(again?.lead.qualifiedAt?.getTime()).toBe(first?.lead.qualifiedAt?.getTime());
  });
});

describe("customer duplicate review and merge (B9)", () => {
  it("finds duplicates by phone and moves every related record to the survivor in one step", async () => {
    const phone = `20100${Date.now().toString().slice(-7)}`;
    const survivor = await lab.customer("Mona A.", "seller", { phone });
    const duplicate = await lab.customer("Mona Ahmed", "seller", { phone });
    const owner = lab.people.owner.session;
    const candidates = await duplicateCandidates(owner);
    expect(candidates.some((pair) => [pair.a.id, pair.b.id].sort().join() === [survivor, duplicate].sort().join() && pair.reason === "phone")).toBe(true);
    expect(await duplicateCandidates(lab.people.seller.session)).toEqual([]);

    const lead = await lab.lead(duplicate, "seller");
    await lab.admin`insert into contacts (organization_id, customer_id, name) values (${lab.org}, ${duplicate}, 'Second contact')`;
    await lab.admin`insert into tasks (organization_id, customer_id, title) values (${lab.org}, ${duplicate}, 'Call back')`;
    await invoice(duplicate, "INV-P2-MERGE");
    expect((await saveAddress(lab.people.seller.session, { customerId: survivor, line1: "Survivor home", isDefault: true })).ok).toBe(true);
    expect((await saveAddress(lab.people.seller.session, { customerId: duplicate, line1: "Duplicate home", isDefault: true })).ok).toBe(true);
    const vip = (await listGroups(owner)).find((group) => group.key === "vip")!;
    await setCustomerGroups(lab.people.seller.session, survivor, [vip.id]);
    await setCustomerGroups(lab.people.seller.session, duplicate, [vip.id]);

    const versions = async () => Object.fromEntries((await lab.admin<{ id: string; record_version: number }[]>`select id, record_version from customers where id in (${survivor}, ${duplicate})`).map((row) => [row.id, row.record_version]));
    const v = await versions();
    expect((await mergeCustomers(lab.people.seller.session, { survivorId: survivor, mergedId: duplicate, survivorVersion: v[survivor], mergedVersion: v[duplicate] })).ok).toBe(false);
    expect((await mergeCustomers(owner, { survivorId: survivor, mergedId: duplicate, survivorVersion: v[survivor], mergedVersion: v[duplicate] + 1 })).ok).toBe(false);
    expect((await mergeCustomers(owner, { survivorId: survivor, mergedId: survivor, survivorVersion: v[survivor], mergedVersion: v[survivor] })).ok).toBe(false);
    const merged = await mergeCustomers(owner, { survivorId: survivor, mergedId: duplicate, survivorVersion: v[survivor], mergedVersion: v[duplicate] });
    expect(merged.ok).toBe(true);

    const [moved] = await lab.admin<{ leads: number; contacts: number; tasks: number; left: number }[]>`select
      (select count(*)::int from leads where customer_id = ${survivor} and id = ${lead}) as leads,
      (select count(*)::int from contacts where customer_id = ${survivor}) as contacts,
      (select count(*)::int from tasks where customer_id = ${survivor}) as tasks,
      (select count(*)::int from leads where customer_id = ${duplicate}) + (select count(*)::int from contacts where customer_id = ${duplicate}) as left`;
    expect(moved).toEqual({ leads: 1, contacts: 1, tasks: 1, left: 0 });
    const [gone] = await lab.admin<{ merged_into_id: string; archived: boolean }[]>`select merged_into_id, archived_at is not null as archived from customers where id = ${duplicate}`;
    expect(gone).toEqual({ merged_into_id: survivor, archived: true });
    const [inv] = await lab.admin<{ customer_id: string }[]>`select customer_id from sales_invoices where invoice_number = 'INV-P2-MERGE'`;
    expect(inv.customer_id).toBe(duplicate);
    const addresses = await listAddresses(lab.people.seller.session, survivor);
    expect(addresses.filter((row) => row.isDefault).map((row) => row.line1)).toEqual(["Survivor home"]);
    expect(addresses).toHaveLength(2);
    expect((await getCustomer(owner, survivor))?.groups.map((group) => group.key)).toEqual(["vip"]);
    expect((await customerCommerce(owner, survivor))?.invoices?.map((row) => row.invoiceNumber)).toContain("INV-P2-MERGE");
  });
});

describe("lead probability override (E107)", () => {
  it("falls back to the stage default, stores an override, and clears it when blank", async () => {
    await lab.admin`update pipeline_stages set probability = 20 where id = ${lab.stages.new}`;
    const customer = await lab.customer("Probability customer", "seller");
    const id = await lab.lead(customer, "seller", { value: "5000" });
    const seller = lab.people.seller.session;
    const read = () => getLead(seller, id);
    expect(await read()).toMatchObject({ probability: "20.00", weighted: "1000.00" });
    const base = { title: "Probability lead", estimatedValue: "5000", assignedEmployeeId: lab.people.seller.employeeId };
    expect((await updateLead(seller, id, { ...base, probability: "abc", expectedVersion: (await read())!.lead.recordVersion })).ok).toBe(false);
    expect((await updateLead(seller, id, { ...base, probability: "0", expectedVersion: (await read())!.lead.recordVersion })).ok).toBe(true);
    expect(await read()).toMatchObject({ probability: "0.00", weighted: "0.00" });
    expect((await updateLead(seller, id, { ...base, probability: "", expectedVersion: (await read())!.lead.recordVersion })).ok).toBe(true);
    expect(await read()).toMatchObject({ probability: "20.00", weighted: "1000.00" });
  });
});
