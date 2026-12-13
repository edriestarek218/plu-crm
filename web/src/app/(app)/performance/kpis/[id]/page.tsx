import Decimal from "decimal.js";
import Link from "next/link";
import { redirect } from "next/navigation";
import { newKpiVersionAction, transitionKpiAction, updateKpiItemAction } from "@/app/performance-actions";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { ROLE_LABELS } from "@/server/permissions";
import { getKpiSet } from "@/server/performance/kpis";
import { METRICS } from "@/server/performance/metrics";

const NEXT: Record<string, Array<{ to: string; label: string; grant: "write" | "approve"; needsNote?: boolean; variant?: string }>> = {
  draft: [{ to: "in_review", label: "Submit for review", grant: "write" }],
  in_review: [
    { to: "approved", label: "Approve", grant: "approve" },
    { to: "draft", label: "Return to draft", grant: "approve", needsNote: true, variant: "danger" },
  ],
  approved: [
    { to: "active", label: "Activate", grant: "approve" },
    { to: "retired", label: "Retire", grant: "approve", variant: "danger" },
  ],
  active: [{ to: "retired", label: "Retire", grant: "approve", variant: "danger" }],
  retired: [],
};

export default async function KpiSetPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const result = await getKpiSet(session, id);
  if (!result) redirect("/denied");
  const query = await searchParams;
  const { set, items, events, versions } = result;
  const total = items.reduce((sum, item) => sum.plus(item.weight), new Decimal(0));
  const editable = set.status === "draft" && hasGrant(session, "performance.kpis", "write");
  const actions = (NEXT[set.status] ?? []).filter((action) => hasGrant(session, "performance.kpis", action.grant));
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50"><Link className="underline" href="/performance/kpis">KPI policies</Link></p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">{set.name}</h1>
        <span className="pill" data-status={set.status}>{set.status.replace("_", " ")}</span>
      </div>
      <p className="mt-1 text-sm text-ink/65">{ROLE_LABELS[set.roleCode] ?? set.roleCode} · version {set.version} · {set.sourceRef}</p>
      {set.notes ? <p className="mt-2 max-w-3xl text-sm text-ink/70">{set.notes}</p> : null}
      {set.status !== "active" ? <p className="notice mt-4">This version is not active. Scores calculated with it are previews only and are never used for pay.</p> : null}
      {query.error ? <p className="notice mt-4" data-tone="error">{query.error}</p> : null}
      {query.saved ? <p className="notice mt-4" data-tone="ok">Saved.</p> : null}

      <div className="mt-5 flex flex-wrap items-end gap-3">
        {actions.map((action) => (
          <form key={action.to} action={transitionKpiAction} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="id" value={set.id} />
            <input type="hidden" name="to" value={action.to} />
            <input type="hidden" name="expectedVersion" value={set.recordVersion} />
            <input name="note" required={action.needsNote} placeholder={action.needsNote ? "Reason (required)" : "Note (optional)"} aria-label={`${action.label} note`} className="rounded border border-line px-2 py-1.5 text-sm" />
            <SubmitButton label={action.label} className="btn" disabled={action.to === "in_review" && !total.eq(100)} />
          </form>
        ))}
        {hasGrant(session, "performance.kpis", "write") && set.status !== "draft" && set.status !== "in_review" ? (
          <form action={newKpiVersionAction}>
            <input type="hidden" name="id" value={set.id} />
            <SubmitButton label="Create new draft version" className="btn" />
          </form>
        ) : null}
      </div>
      {set.status === "draft" && !total.eq(100) ? <p className="mt-2 text-xs text-red-800">Weights total {total.toFixed(2)}%. They must total 100% before submitting.</p> : null}

      <section className="mt-6 overflow-x-auto">
        <table className="directory-table">
          <thead><tr><th>KPI</th><th>Weight %</th><th>CRM measurement</th><th>Target</th>{editable ? <th /> : null}</tr></thead>
          <tbody>
            {items.map((item) => editable ? (
              <tr key={item.id}>
                <td colSpan={5}>
                  <form action={updateKpiItemAction} className="grid items-end gap-2 sm:grid-cols-[2fr_90px_2fr_120px_auto]">
                    <input type="hidden" name="setId" value={set.id} />
                    <input type="hidden" name="itemId" value={item.id} />
                    <input name="label" defaultValue={item.label} aria-label="KPI label" className="rounded border border-line px-2 py-1.5 text-sm" />
                    <input name="weight" defaultValue={Number(item.weight)} inputMode="decimal" aria-label={`${item.label} weight`} className="rounded border border-line px-2 py-1.5 text-sm" />
                    <select name="metricKey" defaultValue={item.metricKey ?? ""} aria-label={`${item.label} measurement`} className="rounded border border-line bg-white px-2 py-1.5 text-sm">
                      <option value="">Manual / not in CRM</option>
                      {Object.entries(METRICS).map(([key, metric]) => <option key={key} value={key}>{metric.label}</option>)}
                    </select>
                    <input name="targetValue" defaultValue={item.targetValue ? Number(item.targetValue) : ""} placeholder="No target" inputMode="decimal" aria-label={`${item.label} target`} className="rounded border border-line px-2 py-1.5 text-sm" />
                    <SubmitButton label="Save" className="btn" />
                  </form>
                </td>
              </tr>
            ) : (
              <tr key={item.id}>
                <td>{item.label}</td>
                <td>{Number(item.weight).toFixed(0)}%</td>
                <td>{item.metricKey ? <span title={METRICS[item.metricKey]?.description}>{METRICS[item.metricKey]?.label ?? item.metricKey}</span> : <span className="text-ink/55">Manual / not in CRM</span>}</td>
                <td>{item.targetValue ? Number(item.targetValue).toLocaleString("en-US") : <span className="text-ink/55">Not set</span>}</td>
              </tr>
            ))}
            <tr><td><strong>Total</strong></td><td><strong>{total.toFixed(0)}%</strong></td><td colSpan={editable ? 3 : 2} /></tr>
          </tbody>
        </table>
      </section>

      <div className="panel-grid mt-8">
        <section className="panel">
          <h2 className="text-lg text-leaf">Versions</h2>
          <ul className="mt-2 grid gap-1 text-sm">
            {versions.map((version) => (
              <li key={version.id}>{version.id === set.id ? <strong>v{version.version}</strong> : <Link className="underline" href={`/performance/kpis/${version.id}`}>v{version.version}</Link>} <span className="pill" data-status={version.status}>{version.status.replace("_", " ")}</span></li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <h2 className="text-lg text-leaf">Workflow history</h2>
          <ul className="mt-2 grid gap-2 text-sm">
            {events.map((event) => (
              <li key={event.id}>
                <span className="text-ink/55">{event.createdAt.toISOString().slice(0, 16).replace("T", " ")}</span> · {event.fromStatus ? `${event.fromStatus.replace("_", " ")} → ` : ""}{event.toStatus.replace("_", " ")}
                {event.note ? <small className="block text-ink/60">{event.note}</small> : null}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
