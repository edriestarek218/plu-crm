import { redirect } from "next/navigation";
import { createSendAction, queueSendAction, saveAudienceAction, saveTemplateAction, setTemplateStatusAction, setWhatsAppCampaignSwitchAction } from "@/app/outreach-actions";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { emailReady } from "@/server/crm/email";
import { whatsappConfigured } from "@/server/crm/whatsapp";
import { audienceChoices, getWhatsAppCampaignSwitch, listAudiences, listSends, listTemplates, TEMPLATE_CATEGORIES } from "@/server/marketing/outreach";

const CHANNEL_LABELS: Record<string, string> = { whatsapp: "WhatsApp", email: "Email" };
const blank = (value: number | null) => (value === null ? "—" : String(value));

export default async function OutreachPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const [templates, audiences, sends, whatsappSwitch, choices] = await Promise.all([
    listTemplates(session), listAudiences(session), listSends(session), getWhatsAppCampaignSwitch(session), audienceChoices(session),
  ]);
  if (!templates) redirect("/denied");
  const params = await searchParams;
  const canWriteTemplates = hasGrant(session, "marketing.templates", "write");
  const canApprove = hasGrant(session, "marketing.templates", "approve");
  const canWriteAudiences = hasGrant(session, "marketing.audiences", "write");
  const canSend = hasGrant(session, "marketing.sends", "write");
  const approved = templates.filter((template) => template.status === "approved");
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Marketing</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Outreach</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        Send an approved template to a saved audience by WhatsApp or email. Audiences only reach customers who consented to marketing on that channel and are not archived or merged. Each customer gets at most one message per send.
      </p>
      {params.error ? <p className="notice mt-4" data-tone="error">{params.error}</p> : null}
      {params.saved ? <p className="notice mt-4" data-tone="ok">Saved.</p> : null}

      <section className="panel mt-5">
        <h2 className="text-lg text-leaf">Channels</h2>
        <p className="mt-2 text-sm text-ink/75">
          WhatsApp: {whatsappConfigured() ? "configured" : "not configured (WHATSAPP_ENABLED and credentials)"}; campaigns {whatsappSwitch ? "allowed by the owner" : "off until the owner allows them"}.
          {" "}Email: {emailReady() ? "configured" : "off (EMAIL_ENABLED, SMTP_URL and EMAIL_FROM)"}.
        </p>
        {hasGrant(session, "marketing.settings", "admin") ? (
          <form action={setWhatsAppCampaignSwitchAction} className="mt-3">
            <input type="hidden" name="enabled" value={whatsappSwitch ? "no" : "yes"} />
            <SubmitButton label={whatsappSwitch ? "Turn WhatsApp campaigns off" : "Allow WhatsApp campaigns"} className="btn" />
          </form>
        ) : null}
      </section>

      <section className="panel mt-4">
        <h2 className="text-lg text-leaf">Campaign sends</h2>
        <table className="mt-3 w-full text-sm">
          <thead><tr className="text-left text-ink/60"><th>Send</th><th>Channel</th><th>Template</th><th>Audience</th><th>Status</th><th>Reach / recipients</th><th>Sent</th><th>Delivered</th><th>Read</th><th>Failed</th><th>Skipped</th><th /></tr></thead>
          <tbody>
            {(sends ?? []).map(({ send, templateName, audienceName, reach, delivery }) => (
              <tr key={send.id} className="border-t border-line">
                <td>{send.name}</td><td>{CHANNEL_LABELS[send.channel]}</td><td>{templateName}</td><td>{audienceName}</td>
                <td>{send.status}{send.error ? <span className="block text-xs text-red-800">{send.error}</span> : null}</td>
                <td>{send.status === "draft" ? `${reach ?? 0} would receive it` : send.recipientCount ?? "—"}</td>
                <td>{delivery.sent}</td><td>{blank(delivery.delivered)}</td><td>{blank(delivery.read)}</td><td>{delivery.failed}</td><td>{delivery.skipped}</td>
                <td>
                  {canSend && send.status === "draft" ? (
                    <form action={queueSendAction}>
                      <input type="hidden" name="id" value={send.id} />
                      <input type="hidden" name="expectedVersion" value={send.recordVersion} />
                      <SubmitButton label={`Send to ${reach ?? 0}`} className="btn" />
                    </form>
                  ) : null}
                </td>
              </tr>
            ))}
            {sends?.length ? null : <tr><td colSpan={12} className="py-2 text-ink/60">No sends yet.</td></tr>}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-ink/55">Email has no delivery or read receipts, so those columns stay blank for email.</p>
        {canSend ? (
          <form action={createSendAction} className="form-grid mt-4">
            <label>Name<input name="name" required /></label>
            <label>Approved template
              <select name="templateId" required defaultValue=""><option value="">Choose…</option>{approved.map((template) => <option key={template.id} value={template.id}>{CHANNEL_LABELS[template.channel]} · {template.name} ({template.language})</option>)}</select>
            </label>
            <label>Audience
              <select name="audienceId" required defaultValue=""><option value="">Choose…</option>{(audiences ?? []).map(({ audience }) => <option key={audience.id} value={audience.id}>{audience.name}</option>)}</select>
            </label>
            <div><SubmitButton label="Create draft send" className="btn" /></div>
          </form>
        ) : null}
      </section>

      <section className="panel mt-4">
        <h2 className="text-lg text-leaf">Audiences</h2>
        <ul className="mt-2 grid gap-1 text-sm">
          {(audiences ?? []).map(({ audience, whatsapp, email }) => (
            <li key={audience.id}>{audience.name} <span className="text-ink/60">· WhatsApp {whatsapp} · Email {email}</span></li>
          ))}
          {audiences?.length ? null : <li className="text-ink/60">No audiences yet.</li>}
        </ul>
        {canWriteAudiences ? (
          <form action={saveAudienceAction} className="form-grid mt-4">
            <label>Name<input name="name" required /></label>
            <label>Kind<select name="kind" defaultValue=""><option value="">Any</option><option value="individual">Individual</option><option value="business">Business</option></select></label>
            <label>Status<select name="status" defaultValue=""><option value="">Any</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
            <label>Department<select name="department" defaultValue=""><option value="">Any</option>{choices.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label>Group<select name="group" defaultValue=""><option value="">Any</option>{choices.groups.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label>Search<input name="q" placeholder="Name, email or phone contains" /></label>
            <div><SubmitButton label="Save audience" className="btn" /></div>
          </form>
        ) : null}
      </section>

      <section className="panel mt-4">
        <h2 className="text-lg text-leaf">Message templates</h2>
        <ul className="mt-2 grid gap-3 text-sm">
          {templates.map((template) => (
            <li key={template.id} className="rounded-lg border border-line bg-porcelain px-4 py-3">
              <p><strong>{template.name}</strong> <span className="text-ink/60">· {CHANNEL_LABELS[template.channel]} · {template.language} · {template.category} · {template.status}{template.statusNote ? ` (${template.statusNote})` : ""}</span></p>
              {template.subject ? <p className="mt-1">Subject: {template.subject}</p> : null}
              <p className="mt-1 whitespace-pre-wrap text-ink/75">{template.body}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(canWriteTemplates ? ["draft", "submitted"] : []).concat(canApprove ? ["approved", "rejected"] : []).filter((status) => status !== template.status).map((status) => (
                  <form key={status} action={setTemplateStatusAction} className="flex gap-2">
                    <input type="hidden" name="id" value={template.id} />
                    <input type="hidden" name="status" value={status} />
                    <input type="hidden" name="expectedVersion" value={template.recordVersion} />
                    {status === "rejected" ? <input name="note" placeholder="Reason" required className="rounded border border-line px-2" /> : null}
                    <SubmitButton label={`Mark ${status}`} className="btn" />
                  </form>
                ))}
              </div>
              {canWriteTemplates ? (
                <details className="mt-2">
                  <summary className="cursor-pointer text-leaf">Edit (returns it to draft)</summary>
                  <form action={saveTemplateAction} className="form-grid mt-2">
                    <input type="hidden" name="id" value={template.id} />
                    <input type="hidden" name="expectedVersion" value={template.recordVersion} />
                    <input type="hidden" name="channel" value={template.channel} />
                    <label>Name<input name="name" required defaultValue={template.name} /></label>
                    <label>Language<input name="language" required defaultValue={template.language} /></label>
                    <label>Category<select name="category" defaultValue={template.category}>{TEMPLATE_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
                    <label>Subject (email)<input name="subject" defaultValue={template.subject} /></label>
                    <label>Body<textarea name="body" required defaultValue={template.body} /></label>
                    <div><SubmitButton label="Save template" className="btn" /></div>
                  </form>
                </details>
              ) : null}
            </li>
          ))}
          {templates.length ? null : <li className="text-ink/60">No templates yet.</li>}
        </ul>
        {canWriteTemplates ? (
          <form action={saveTemplateAction} className="form-grid mt-4">
            <label>Channel<select name="channel" defaultValue="whatsapp"><option value="whatsapp">WhatsApp</option><option value="email">Email</option></select></label>
            <label>Name<input name="name" required placeholder="spring_offer" /></label>
            <label>Language<input name="language" required defaultValue="en" /></label>
            <label>Category<select name="category" defaultValue="marketing">{TEMPLATE_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
            <label>Subject (email)<input name="subject" /></label>
            <label>Body<textarea name="body" required /></label>
            <div><SubmitButton label="Add template" className="btn" /></div>
          </form>
        ) : null}
      </section>
    </main>
  );
}
