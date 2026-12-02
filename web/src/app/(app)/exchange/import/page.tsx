import Link from "next/link";
import { redirect } from "next/navigation";
import { cancelImportAction, confirmImportAction, stageImportAction } from "@/app/exchange-actions";
import { getSession } from "@/server/auth";
import { canExchange, exchangeJobDetail, listExchangeProfiles } from "@/server/exchange/service";

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ job?: string; error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canExchange(session, "import")) redirect("/denied");
  const params = await searchParams;
  const profiles = await listExchangeProfiles(session);
  const detail = params.job ? await exchangeJobDetail(session, params.job) : null;
  const summary = detail?.job.summary ?? {};
  return (
    <main className="mx-auto max-w-5xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Data exchange</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Import center</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">Choose a mapping profile, upload the file, and confirm only after the preview has no rejected rows. A blank cell keeps the stored value. (clear) removes it. Zero is a real number. An unused preview expires after 24 hours. Cancel discards it immediately and writes nothing.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      <form action={stageImportAction} className="mt-6 grid max-w-xl gap-3 rounded-lg border border-line bg-porcelain p-5">
        <label className="grid gap-1 text-sm">Dataset
          <select name="dataset" aria-label="Dataset" className="rounded border border-line bg-white px-3 py-2" defaultValue="sales_invoice">
            <option value="sales_invoice">Sales invoices</option>
            <option value="customer">Customers</option>
            <option value="contact">Contacts</option>
            <option value="lead">Leads</option>
            <option value="task">Tasks</option>
            <option value="follow_up">Follow-ups</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">Mapping profile
          <select name="profileId" aria-label="Mapping profile" className="rounded border border-line bg-white px-3 py-2" required>
            <option value="">Choose</option>
            {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name} · {profile.sourceLabel || "Unnamed source"} · version {profile.version}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">File
          <input name="file" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required className="text-sm" />
        </label>
        <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Validate file</button>
        <Link href="/exchange/profiles" className="text-sm text-leaf underline decoration-gold underline-offset-4">Create a mapping profile</Link>
      </form>
      {detail ? (
        <section className="mt-8">
          <h2 className="text-lg text-leaf">Preview</h2>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-4">
            {Object.entries(summary).map(([key, value]) => (
              <div key={key} className="rounded border border-line bg-porcelain px-3 py-2">
                <dt className="text-ink/55">{key}</dt>
                <dd className="text-xl text-leaf">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-start text-ink/55"><th className="px-2 py-1">Row</th><th className="px-2 py-1">Source values</th><th className="px-2 py-1">Result</th><th className="px-2 py-1">Reason</th></tr></thead>
              <tbody>
                {detail.rows.map((row) => (
                  <tr key={row.id} className="border-t border-line">
                    <td className="px-2 py-1">{row.sourceRow}</td>
                    <td className="px-2 py-1">{Object.entries(row.payload ?? {}).map(([key, value]) => `${key}=${value ?? ""}`).join(" · ")}</td>
                    <td className="px-2 py-1">{row.action}</td>
                    <td className="px-2 py-1">{row.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm"><a className="text-leaf underline decoration-gold underline-offset-4" href={`/exchange/jobs/${detail.job.id}/errors`}>Download the validation report</a></p>
          <div className="mt-4 flex flex-wrap gap-3">
            <form action={confirmImportAction}>
              <input type="hidden" name="jobId" value={detail.job.id} />
              <button className="rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Confirm import</button>
            </form>
            <form action={cancelImportAction}>
              <input type="hidden" name="jobId" value={detail.job.id} />
              <button className="rounded border border-line px-4 py-2 text-sm" type="submit">Cancel preview</button>
            </form>
          </div>
        </section>
      ) : null}
    </main>
  );
}
