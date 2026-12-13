import { redirect } from "next/navigation";
import { attributeLeadAction, recordSpendAction, saveCampaignAction, verifySpendAction } from "@/app/marketing-actions";
import { BarChart } from "@/components/charts";
import { DataTable } from "@/components/data-table";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { CAMPAIGN_STATUSES, listAttributions, listCampaigns, listSpend } from "@/server/marketing/control";
import { listTableViews } from "@/server/table-views";

const money = new Intl.NumberFormat("en-AE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function MarketingPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const [campaigns, spend, attributions, views] = await Promise.all([
    listCampaigns(session),
    listSpend(session),
    listAttributions(session),
    listTableViews(session, "marketing.campaigns"),
  ]);
  if (!campaigns) redirect("/denied");
  const params = await searchParams;
  const canWrite = hasGrant(session, "marketing.campaigns", "write");
  const canSpend = hasGrant(session, "marketing.spend", "write");
  const canVerify = hasGrant(session, "marketing.spend", "verify");
  const canAttribute = hasGrant(session, "marketing.attribution", "write");
  const verifiedTotal = campaigns.rows.reduce((sum, row) => sum + row.spendVerified, 0);
  const pending = (spend ?? []).filter((row) => !row.spend.financeVerified);
  const attributedTotal = campaigns.rows.reduce((sum, row) => sum + row.attributedLeads, 0);
  const charted = campaigns.rows.filter((row) => row.spendVerified > 0 || Number(row.budget ?? 0) > 0);
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Marketing</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Campaigns and attribution</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        Follows the Marketing Operations workbook: campaigns carry the client&apos;s Campaign ID, actual spend is entered per month with evidence and verified by finance, and each lead gets one verified acquisition source. Cost per lead uses verified spend and verified attributions only; it stays blank until both exist.
      </p>
      {params.error ? <p className="notice mt-4" data-tone="error">{params.error}</p> : null}
      {params.saved ? <p className="notice mt-4" data-tone="ok">Saved.</p> : null}

      <section className="mt-5 grid gap-3 sm:grid-cols-4">
        <article className="panel"><p className="text-xs uppercase tracking-[0.12em] text-ink/50">Campaigns</p><p className="mt-2 text-2xl text-leaf">{campaigns.rows.length}</p></article>
        <article className="panel"><p className="text-xs uppercase tracking-[0.12em] text-ink/50">Verified spend</p><p className="mt-2 text-2xl text-leaf">{money.format(verifiedTotal)}</p></article>
        <article className="panel"><p className="text-xs uppercase tracking-[0.12em] text-ink/50">Awaiting finance</p><p className="mt-2 text-2xl text-leaf">{pending.length}</p><p className="text-xs text-ink/55">Spend entries not yet verified</p></article>
        <article className="panel"><p className="text-xs uppercase tracking-[0.12em] text-ink/50">Attributed leads</p><p className="mt-2 text-2xl text-leaf">{attributedTotal}</p><p className="text-xs text-ink/55">Marketing-verified source</p></article>
      </section>

      {charted.length ? (
        <section className="panel mt-4">
          <BarChart title="Budget against verified spend" labels={charted.map((row) => row.code)} series={[{ label: "Budget", values: charted.map((row) => Number(row.budget ?? 0)) }, { label: "Verified spend", values: charted.map((row) => row.spendVerified) }]} />
        </section>
      ) : null}

      <div className="mt-5 grid gap-3 lg:grid-cols-3">
        {canWrite ? (
          <details className="panel" open={campaigns.rows.length === 0}>
            <summary className="cursor-pointer font-medium text-leaf">Add or update a campaign</summary>
            <form action={saveCampaignAction} className="form-grid mt-4">
              <label>Campaign ID<input name="code" required placeholder="FL-IG-2026-12" /></label>
              <label>Campaign name<input name="name" required /></label>
              <label>Channel<input name="channel" placeholder="Instagram" /></label>
              <label>Paid / organic
                <select name="paid" defaultValue="paid"><option value="paid">Paid</option><option value="organic">Organic</option></select>
              </label>
              <label>Department / offer
                <select name="department" defaultValue=""><option value="">—</option>{campaigns.departments.map((name) => <option key={name} value={name}>{name}</option>)}</select>
              </label>
              <label>Status
                <select name="status" defaultValue="planned">{CAMPAIGN_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select>
              </label>
              <label>Start date<input type="date" name="startDate" /></label>
              <label>End date<input type="date" name="endDate" /></label>
              <label>Budget<input name="budget" inputMode="decimal" /></label>
              <div><SubmitButton label="Save campaign" className="btn" /></div>
            </form>
          </details>
        ) : null}
        {canSpend && campaigns.rows.length ? (
          <details className="panel">
            <summary className="cursor-pointer font-medium text-leaf">Record actual spend</summary>
            <form action={recordSpendAction} className="form-grid mt-4">
              <label>Campaign
                <select name="campaignId" required defaultValue="">{[<option key="" value="" disabled>Choose</option>, ...campaigns.rows.map((row) => <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)]}</select>
              </label>
              <label>Month<input type="month" name="month" required /></label>
              <label>Actual spend<input name="amount" required inputMode="decimal" /></label>
              <label>Evidence<input name="evidence" required placeholder="Platform export or invoice reference" /></label>
              <div><SubmitButton label="Save spend" className="btn" /></div>
            </form>
          </details>
        ) : null}
        {canAttribute ? (
          <details className="panel">
            <summary className="cursor-pointer font-medium text-leaf">Verify a lead&apos;s source</summary>
            <form action={attributeLeadAction} className="form-grid mt-4">
              <label>Lead ID<input name="leadNumber" required /></label>
              <label>Campaign
                <select name="campaignId" defaultValue=""><option value="">No campaign</option>{campaigns.rows.map((row) => <option key={row.id} value={row.id}>{row.code}</option>)}</select>
              </label>
              <label>Verified source<input name="source" required placeholder="Instagram ad" /></label>
              <label>Channel<input name="channel" /></label>
              <label>Paid / organic
                <select name="paid" defaultValue=""><option value="">Not decided</option><option value="paid">Paid</option><option value="organic">Organic</option></select>
              </label>
              <label>Evidence<input name="evidence" required placeholder="UTM, click ID or platform lead" /></label>
              <div><SubmitButton label="Save attribution" className="btn" /></div>
            </form>
          </details>
        ) : null}
      </div>

      <h2 className="mt-8 text-lg font-medium text-leaf">Campaigns</h2>
      <div className="mt-3">
        <DataTable
          viewKey="marketing.campaigns"
          views={views}
          drawerTitle="Campaign summary"
          emptyMessage="No campaigns yet. The workbook's campaign tabs are empty, so nothing was imported."
          columns={[
            { key: "code", label: "Campaign ID", filter: "text", width: 150 },
            { key: "name", label: "Name", filter: "text", width: 200 },
            { key: "channel", label: "Channel", filter: "select", width: 130 },
            { key: "paid", label: "Paid / organic", filter: "select", width: 120 },
            { key: "department", label: "Department", filter: "select", width: 130 },
            { key: "status", label: "Status", kind: "status", filter: "select", width: 110 },
            { key: "budget", label: "Budget", kind: "money", width: 130 },
            { key: "verified", label: "Verified spend", kind: "money", width: 140 },
            { key: "pending", label: "Entries awaiting finance", kind: "number", width: 120, hidden: true },
            { key: "leads", label: "Attributed leads", kind: "number", width: 120 },
            { key: "cpl", label: "Cost per lead", kind: "money", width: 130 },
          ]}
          rows={campaigns.rows.map((row) => ({
            id: row.id,
            cells: {
              code: row.code, name: row.name, channel: row.channel || null, paid: row.paid ? "Paid" : "Organic", department: row.department || null,
              status: row.status, budget: row.budget === null ? null : Number(row.budget), verified: row.spendVerified,
              pending: row.spendPending, leads: row.attributedLeads, cpl: row.costPerLead,
            },
          }))}
        />
      </div>

      {spend ? (
        <>
          <h2 className="mt-8 text-lg font-medium text-leaf">Monthly spend</h2>
          {spend.length === 0 ? <p className="empty-state mt-3">No spend recorded.</p> : (
            <div className="mt-3 overflow-x-auto">
              <table className="directory-table">
                <thead><tr><th>Month</th><th>Campaign</th><th>Actual spend</th><th>Evidence</th><th>Finance verified</th></tr></thead>
                <tbody>
                  {spend.map(({ spend: row, code, name }) => (
                    <tr key={row.id}>
                      <td>{row.month.slice(0, 7)}</td>
                      <td>{code} · {name}</td>
                      <td>{money.format(Number(row.amount))}</td>
                      <td>{row.evidence}</td>
                      <td>
                        {row.financeVerified ? "Yes" : canVerify && row.enteredBy !== session.userId ? (
                          <form action={verifySpendAction}>
                            <input type="hidden" name="id" value={row.id} />
                            <input type="hidden" name="expectedVersion" value={row.recordVersion} />
                            <SubmitButton label="Verify" className="btn" />
                          </form>
                        ) : "Awaiting finance"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}

      <h2 className="mt-8 text-lg font-medium text-leaf">Lead registry</h2>
      {!attributions || attributions.length === 0 ? <p className="empty-state mt-3">No verified attributions yet.</p> : (
        <div className="mt-3 overflow-x-auto">
          <table className="directory-table">
            <thead><tr><th>Lead</th><th>Verified source</th><th>Campaign</th><th>Channel</th><th>Paid / organic</th><th>Evidence</th><th>Verified</th></tr></thead>
            <tbody>
              {attributions.map(({ attribution, lead, title, campaign }) => (
                <tr key={attribution.id}>
                  <td>{lead} · {title}</td>
                  <td>{attribution.source}</td>
                  <td>{campaign ?? "—"}</td>
                  <td>{attribution.channel || "—"}</td>
                  <td>{attribution.paid === null ? "—" : attribution.paid ? "Paid" : "Organic"}</td>
                  <td>{attribution.evidence}</td>
                  <td>{attribution.verifiedAt.toISOString().slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
