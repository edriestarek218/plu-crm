import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as inboundEmail } from "@/app/api/email/inbound/route";
import type { Session } from "@/server/access";
import { sql as appSql } from "@/server/db";
import { EMAIL_DISABLED, sendEmailReply } from "@/server/crm/email";
import { receiveWhatsAppWebhook } from "@/server/crm/whatsapp";
import { claimNextJob } from "@/server/jobs/queue";
import { executeClaimedJob } from "@/server/jobs/run";
import { createSend, listAudiences, listSends, listTemplates, queueSend, runCampaignSend, saveAudience, saveTemplate, setTemplateStatus, setWhatsAppCampaignSwitch } from "@/server/marketing/outreach";
import { TENANT_GRANTS } from "@/server/permissions";
import { createLab, type Lab } from "@/test/lab";

// Nothing real is ever sent: SMTP is mocked here and WhatsApp's Graph API is a stubbed fetch.
const mail = vi.hoisted(() => ({ sendMail: vi.fn<(message: Record<string, unknown>) => Promise<{ messageId: string }>>(async () => ({ messageId: `<m${Math.random().toString(36).slice(2)}@test>` })) }));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail: mail.sendMail }) } }));
let wamid = 0;
const graph = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ messages: [{ id: `wamid.${++wamid}` }] }), { status: 200 }));

let lab: Lab;
let other: Lab;
let marketer: Session;
let orgKey = "";
const customerIds: Record<string, string> = {};

const version = async (table: "message_templates" | "campaign_sends", id: string) =>
  (await lab.admin<{ v: number }[]>`select record_version as v from ${lab.admin(table)} where id = ${id}`)[0].v;

function whatsappEnv(enabled: boolean) {
  vi.stubEnv("WHATSAPP_ENABLED", enabled ? "true" : "false");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "test-token");
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "p4-number");
  vi.stubEnv("META_APP_SECRET", "p4-secret");
  vi.stubEnv("WEBHOOK_VERIFY_TOKEN", "p4-verify");
}

function emailEnv(enabled: boolean) {
  vi.stubEnv("EMAIL_ENABLED", enabled ? "true" : "false");
  vi.stubEnv("SMTP_URL", "smtp://mailer.test:2525");
  vi.stubEnv("EMAIL_FROM", "crm@plu.test");
  vi.stubEnv("EMAIL_INBOUND_SECRET", "p4-inbound-secret");
  vi.stubEnv("EMAIL_ORGANIZATION_KEY", orgKey);
}

async function approvedTemplate(channel: "whatsapp" | "email", name: string) {
  const saved = await saveTemplate(marketer, { channel, name, language: "en", category: "marketing", subject: channel === "email" ? "Spring offer" : "", body: "Fresh flowers this week." });
  if (!saved.ok) throw new Error(saved.error);
  const approved = await setTemplateStatus(lab.people.owner.session, saved.id, "approved", "", await version("message_templates", saved.id));
  if (!approved.ok) throw new Error(approved.error);
  return saved.id;
}

beforeAll(async () => {
  lab = await createLab("phase4");
  other = await createLab("phase4other");
  await appSql`select set_config('app.current_org', ${lab.org}, false)`;
  orgKey = (await lab.admin<{ key: string }[]>`select key from organizations where id = ${lab.org}`)[0].key;
  // A marketing person: the seller's account holding the marketing role's grants.
  marketer = { ...lab.people.seller.session, roles: ["marketing"], grants: TENANT_GRANTS.marketing.map(([resource, action]) => `${resource}:${action}`) };
  await lab.admin`insert into channels (organization_id, key, name, channel_type) values (${lab.org}, 'whatsapp', 'WhatsApp', 'whatsapp')`;
  const people: Array<[string, { phone?: string; email?: string }, Record<string, boolean>]> = [
    ["P4 Alpha", { phone: "+201000000001", email: "alpha@p4.test" }, { whatsapp_marketing: true, email_marketing: true }],
    ["P4 Local", { phone: "01000000002" }, { whatsapp_marketing: true }],
    ["P4 Silent", { phone: "+201000000003", email: "silent@p4.test" }, {}],
    ["P4 Archived", { phone: "+201000000004", email: "archived@p4.test" }, { whatsapp_marketing: true, email_marketing: true }],
    ["P4 Merged", { phone: "+201000000005", email: "merged@p4.test" }, { whatsapp_marketing: true, email_marketing: true }],
    ["P4 Mailonly", { email: "mailonly@p4.test" }, { email_marketing: true }],
  ];
  for (const [name, contact, consent] of people) {
    customerIds[name] = await lab.customer(name, "seller", contact);
    await lab.admin`update customers set communication_preferences = ${JSON.stringify(consent)}::jsonb where id = ${customerIds[name]}`;
  }
  await lab.admin`update customers set archived_at = now() where id = ${customerIds["P4 Archived"]}`;
  await lab.admin`update customers set merged_into_id = ${customerIds["P4 Alpha"]} where id = ${customerIds["P4 Merged"]}`;
  vi.stubGlobal("fetch", graph);
}, 180_000);

beforeEach(() => {
  vi.unstubAllEnvs();
  whatsappEnv(true);
  emailEnv(true);
  graph.mockClear();
  mail.sendMail.mockClear();
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await lab?.close();
  await other?.close();
});

describe("message templates (O75)", () => {
  it("lets marketing draft and submit, keeps approval with the owner, and resets approval on edit", async () => {
    const saved = await saveTemplate(marketer, { channel: "whatsapp", name: "autumn_offer", language: "en", category: "marketing", body: "Autumn bouquets." });
    if (!saved.ok) throw new Error(saved.error);
    expect((await saveTemplate(marketer, { channel: "whatsapp", name: "Autumn Offer", language: "en", category: "marketing", body: "x" })).ok).toBe(false);
    expect((await setTemplateStatus(marketer, saved.id, "submitted", "", await version("message_templates", saved.id))).ok).toBe(true);
    expect(await setTemplateStatus(marketer, saved.id, "approved", "", await version("message_templates", saved.id))).toEqual({ ok: false, error: "Forbidden" });
    expect((await setTemplateStatus(lab.people.owner.session, saved.id, "approved", "", await version("message_templates", saved.id))).ok).toBe(true);
    expect((await saveTemplate(marketer, { id: saved.id, channel: "whatsapp", name: "autumn_offer", language: "en", category: "marketing", body: "Changed.", expectedVersion: await version("message_templates", saved.id) })).ok).toBe(true);
    const [row] = await lab.admin<{ status: string }[]>`select status from message_templates where id = ${saved.id}`;
    expect(row.status).toBe("draft");
    expect((await listTemplates(other.people.owner.session))?.some((template) => template.id === saved.id)).toBe(false);
    expect(await listTemplates(lab.people.finance.session)).toBeNull();
  });
});

describe("audiences (O72)", () => {
  it("counts only live, consenting, reachable customers per channel", async () => {
    const saved = await saveAudience(marketer, { name: "P4 everyone", filters: { q: "P4 " } });
    if (!saved.ok) throw new Error(saved.error);
    const row = (await listAudiences(marketer))?.find((item) => item.audience.id === saved.id);
    // WhatsApp: Alpha only (Local has no international number). Email: Alpha and Mailonly.
    expect(row).toMatchObject({ whatsapp: 1, email: 2 });
    expect((await saveAudience(lab.people.seller.session, { name: "No grant", filters: {} })).ok).toBe(false);
  });
});

describe("WhatsApp campaign sends (B28) and delivery analytics (O74)", () => {
  it("is refused until the owner switch and WHATSAPP_ENABLED are both on, and refuses unapproved templates", async () => {
    const audience = (await listAudiences(marketer))!.find((item) => item.audience.name === "P4 everyone")!.audience.id;
    const draft = await saveTemplate(marketer, { channel: "whatsapp", name: "draft_only", language: "en", category: "marketing", body: "Not approved." });
    if (!draft.ok) throw new Error(draft.error);
    const unapproved = await createSend(marketer, { name: "Draft template", templateId: draft.id, audienceId: audience });
    if (!unapproved.ok) throw new Error(unapproved.error);
    expect(await queueSend(marketer, unapproved.id, await version("campaign_sends", unapproved.id))).toMatchObject({ ok: false, error: "Only an approved template can be sent." });

    const send = await createSend(marketer, { name: "Spring WhatsApp", templateId: await approvedTemplate("whatsapp", "spring_offer"), audienceId: audience });
    if (!send.ok) throw new Error(send.error);
    expect((await queueSend(marketer, send.id, await version("campaign_sends", send.id))).ok).toBe(false);
    expect(await setWhatsAppCampaignSwitch(marketer, true)).toEqual({ ok: false, error: "Forbidden" });
    expect((await setWhatsAppCampaignSwitch(lab.people.owner.session, true)).ok).toBe(true);
    whatsappEnv(false);
    expect((await queueSend(marketer, send.id, await version("campaign_sends", send.id))).ok).toBe(false);
    whatsappEnv(true);
    expect(await queueSend(marketer, send.id, await version("campaign_sends", send.id))).toEqual({ ok: true, recipients: 1 });

    const job = await claimNextJob(lab.org);
    expect(job?.job_type).toBe("campaign.send");
    await executeClaimedJob(job!);
    expect(graph).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(graph.mock.calls[0][1]?.body))).toMatchObject({ to: "201000000001", type: "template", template: { name: "spring_offer", language: { code: "en" } } });
    await runCampaignSend(lab.org, send.id);
    expect(graph).toHaveBeenCalledTimes(1);

    vi.stubEnv("WHATSAPP_RECEIVE_ENABLED", "true");
    vi.stubEnv("WHATSAPP_ORGANIZATION_KEY", orgKey);
    const [recipient] = await lab.admin<{ external_ref: string }[]>`select external_ref from campaign_recipients where send_id = ${send.id}`;
    for (const status of ["delivered", "read"]) {
      await receiveWhatsAppWebhook({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "p4-number" }, statuses: [{ id: recipient.external_ref, status }] } }] }] });
    }
    const row = (await listSends(marketer))?.find((item) => item.send.id === send.id);
    expect(row?.send.status).toBe("completed");
    expect(row?.delivery).toEqual({ queued: 0, sent: 1, delivered: 1, read: 1, failed: 0, skipped: 0 });
  });

  it("never re-sends a recipient a crashed worker left in sending", async () => {
    const audience = (await listAudiences(marketer))!.find((item) => item.audience.name === "P4 everyone")!.audience.id;
    const send = await createSend(marketer, { name: "Crash", templateId: await approvedTemplate("whatsapp", "crash_offer"), audienceId: audience });
    if (!send.ok) throw new Error(send.error);
    expect((await queueSend(marketer, send.id, await version("campaign_sends", send.id))).ok).toBe(true);
    await lab.admin`update campaign_recipients set status = 'sending' where send_id = ${send.id}`;
    await runCampaignSend(lab.org, send.id);
    expect(graph).not.toHaveBeenCalled();
    const [row] = await lab.admin<{ status: string; error: string }[]>`select status, error from campaign_recipients where send_id = ${send.id}`;
    expect(row.status).toBe("failed");
    expect(row.error).toContain("not retried");
    await lab.admin`update jobs set status = 'cancelled' where organization_id = ${lab.org} and status = 'queued'`;
  });
});

describe("email channel (B23)", () => {
  const post = (body: unknown, secret = "p4-inbound-secret") =>
    inboundEmail(new Request("http://plu.test/api/email/inbound", { method: "POST", headers: { "content-type": "application/json", "x-plu-inbound-secret": secret }, body: JSON.stringify(body) }));

  it("refuses a wrong secret, links mail to the customer by address and stores a repeated messageId once", async () => {
    const message = { from: "Alpha <ALPHA@p4.test>", to: "crm@plu.test", subject: "Order question", text: "Do you deliver on Friday?", messageId: "<q1@p4.test>" };
    expect((await post(message, "wrong")).status).toBe(401);
    vi.stubEnv("EMAIL_INBOUND_SECRET", "");
    expect((await post(message, "")).status).toBe(401);
    emailEnv(true);
    expect(await (await post(message)).json()).toMatchObject({ stored: true });
    expect(await (await post(message)).json()).toMatchObject({ stored: false });
    const rows = await lab.admin<{ customer_id: string; conversation_id: string }[]>`
      select c.customer_id, m.conversation_id from messages m join conversations c on c.id = m.conversation_id where m.external_ref = 'email:<q1@p4.test>'`;
    expect(rows).toHaveLength(1);
    expect(rows[0].customer_id).toBe(customerIds["P4 Alpha"]);

    await lab.admin`update conversations set assigned_employee_id = ${lab.people.seller.employeeId} where id = ${rows[0].conversation_id}`;
    const seller = lab.people.seller.session;
    emailEnv(false);
    expect(await sendEmailReply(seller, { conversationId: rows[0].conversation_id, body: "Yes, we do." })).toEqual({ ok: false, error: EMAIL_DISABLED });
    expect(mail.sendMail).not.toHaveBeenCalled();
    emailEnv(true);
    expect((await sendEmailReply(seller, { conversationId: rows[0].conversation_id, body: "Yes, we do." })).ok).toBe(true);
    expect(mail.sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: "alpha@p4.test", subject: "Re: Order question", inReplyTo: "<q1@p4.test>" }));
  });
});

describe("email campaigns (B29)", () => {
  it("sends once per consenting recipient, skips a customer who withdrew consent, and leaves receipts blank", async () => {
    const audience = (await listAudiences(marketer))!.find((item) => item.audience.name === "P4 everyone")!.audience.id;
    const send = await createSend(marketer, { name: "Spring email", templateId: await approvedTemplate("email", "Spring mail"), audienceId: audience });
    if (!send.ok) throw new Error(send.error);
    emailEnv(false);
    expect(await queueSend(marketer, send.id, await version("campaign_sends", send.id))).toEqual({ ok: false, error: EMAIL_DISABLED });
    emailEnv(true);
    expect(await queueSend(marketer, send.id, await version("campaign_sends", send.id))).toEqual({ ok: true, recipients: 2 });
    await lab.admin`update customers set communication_preferences = '{"email_marketing": false}'::jsonb where id = ${customerIds["P4 Mailonly"]}`;
    await runCampaignSend(lab.org, send.id);
    await runCampaignSend(lab.org, send.id);
    expect(mail.sendMail).toHaveBeenCalledTimes(1);
    expect(mail.sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: "alpha@p4.test", subject: "Spring offer" }));
    const row = (await listSends(marketer))?.find((item) => item.send.id === send.id);
    expect(row?.delivery).toEqual({ queued: 0, sent: 1, delivered: null, read: null, failed: 0, skipped: 1 });
  });
});
