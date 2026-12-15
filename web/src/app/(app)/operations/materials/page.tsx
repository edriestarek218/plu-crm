import { redirect } from "next/navigation";
import { OperationsNav } from "@/components/operations-nav";
import { SubmitButton } from "@/components/submit-button";
import { recordMaterialAction, verifyMaterialAction } from "@/app/jd-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { MATERIAL_TYPES, materialLog } from "@/server/operations/jd";

const input = "rounded border border-line bg-white px-3 py-2";
const TYPE_LABELS: Record<string, string> = { consumption: "Consumption", waste: "Waste", damage: "Damage", extra_cost: "Extra cost" };

function egp(value: string | null) {
  return value == null ? "—" : `EGP ${Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

export default async function MaterialsPage({ searchParams }: { searchParams: Promise<{ month?: string; error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(query.month ?? "") ? query.month! : new Date().toISOString().slice(0, 7);
  const log = await materialLog(session, month);
  if (!log) redirect("/denied");
  const canWrite = hasGrant(session, "operations.workspace", "write");
  const canVerify = hasGrant(session, "operations.workspace", "admin");
  return (
    <main className="mx-auto max-w-5xl">
      <OperationsNav current="/operations/materials" />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Materials, waste and extra costs</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">Record material consumption, waste, damage and additional costs (JD §4.3). A manager verifies each entry. A cost left blank stays blank and is never counted as zero.</p>
      {query.error ? <p className="notice mt-4" data-tone="error" role="alert">{query.error}</p> : null}
      {query.saved ? <p className="notice mt-4" data-tone="ok">Saved.</p> : null}

      <form method="get" className="mt-5 flex items-end gap-3">
        <label className="grid gap-1 text-sm">Month<input type="month" name="month" defaultValue={month} className={input} /></label>
        <button className="rounded-full border border-leaf px-4 py-2 text-sm text-leaf" type="submit">Show</button>
      </form>

      <section className="mt-6 overflow-x-auto">
        <table className="directory-table">
          <thead><tr><th>Department</th><th>Verified waste</th><th>Waste with no cost</th><th>Awaiting verification</th><th>Waste ratio (E65)</th></tr></thead>
          <tbody>
            {log.totals.map((row) => (
              <tr key={row.departmentId}>
                <td>{row.department}</td><td>{egp(row.verifiedWaste)}</td><td>{row.wasteMissingCost}</td><td>{row.pending}</td>
                <td title="Verified waste ÷ supply purchases × 100. Supply purchases come from the ERP, which PLU does not hold.">{row.wasteRatio == null ? "Blank: supply purchases not available" : `${row.wasteRatio}%`}</td>
              </tr>
            ))}
            {log.totals.length === 0 ? <tr><td colSpan={5} className="text-ink/60">Nothing recorded in {month}.</td></tr> : null}
          </tbody>
        </table>
      </section>

      {canWrite ? (
        <form action={recordMaterialAction} className="mt-6 grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-3">
          <h2 className="text-lg text-leaf sm:col-span-3">New entry</h2>
          <label className="grid gap-1 text-sm">Type<select name="entryType" className={input}>{MATERIAL_TYPES.map((type) => <option key={type} value={type}>{TYPE_LABELS[type]}</option>)}</select></label>
          <label className="grid gap-1 text-sm">Department<select name="departmentId" required className={input}><option value="">Choose…</option>{log.departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm">Date <span className="text-xs text-ink/55">(blank = today)</span><input type="date" name="occurredOn" className={input} /></label>
          <label className="grid gap-1 text-sm">Item<input name="item" required className={input} /></label>
          <label className="grid gap-1 text-sm">Quantity<input name="quantity" inputMode="decimal" className={input} /></label>
          <label className="grid gap-1 text-sm">Unit<input name="unit" placeholder="stems, pcs…" className={input} /></label>
          <label className="grid gap-1 text-sm">Cost (EGP, blank if unknown)<input name="cost" inputMode="decimal" className={input} /></label>
          <label className="grid gap-1 text-sm">Handover ID (optional)<input name="handoverId" className={input} /></label>
          <label className="grid gap-1 text-sm sm:col-span-3">Reason (needed for waste, damage and extra cost)<input name="reason" className={input} /></label>
          <div><SubmitButton label="Record" /></div>
        </form>
      ) : null}

      <section className="mt-6 overflow-x-auto">
        <table className="directory-table">
          <thead><tr><th>Date</th><th>Type</th><th>Item</th><th>Qty</th><th>Cost</th><th>Department</th><th>Reason</th><th>Status</th><th /></tr></thead>
          <tbody>
            {log.entries.map(({ entry, department }) => (
              <tr key={entry.id}>
                <td>{entry.occurredOn}</td><td>{TYPE_LABELS[entry.entryType]}</td><td>{entry.item}</td><td>{entry.quantity ?? "—"} {entry.unit}</td><td>{egp(entry.cost)}</td><td>{department}</td><td>{entry.reason}</td>
                <td><span className="pill">{entry.status}</span>{entry.verifyNote ? <span className="block text-xs text-ink/60">{entry.verifyNote}</span> : null}</td>
                <td>
                  {canVerify && entry.status === "pending" && entry.createdBy !== session.userId ? (
                    <form action={verifyMaterialAction} className="flex flex-wrap gap-1">
                      <input type="hidden" name="id" value={entry.id} /><input type="hidden" name="expectedVersion" value={entry.recordVersion} /><input type="hidden" name="month" value={month} />
                      <input name="note" placeholder="Note (to reject)" className={`${input} w-32`} aria-label="Note" />
                      <button name="decision" value="verified" className="rounded bg-leaf px-2 py-1 text-white" type="submit">Verify</button>
                      <button name="decision" value="rejected" className="rounded border border-line px-2 py-1" type="submit">Reject</button>
                    </form>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
