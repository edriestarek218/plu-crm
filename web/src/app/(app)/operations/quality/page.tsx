import Link from "next/link";
import { redirect } from "next/navigation";
import { OperationsNav } from "@/components/operations-nav";
import { SubmitButton } from "@/components/submit-button";
import { decideApprovalAction, saveChecklistItemAction, setAlternateAction } from "@/app/jd-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { approvalBoard, listChecklistTemplates } from "@/server/operations/jd";

const input = "rounded border border-line bg-white px-3 py-2";

export default async function QualityPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const [board, templates] = await Promise.all([approvalBoard(session), listChecklistTemplates(session)]);
  if (!board || !templates) redirect("/denied");
  const query = await searchParams;
  const admin = hasGrant(session, "operations.workspace", "admin");
  return (
    <main className="mx-auto max-w-5xl">
      <OperationsNav current="/operations/quality" />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Quality and technical approval</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">Each department&apos;s final technical approval comes from people holding the technical approval grant in that department, or an alternate appointed by a manager. Approval is never assumed (JD §4.5).</p>
      {query.error ? <p className="notice mt-4" data-tone="error" role="alert">{query.error}</p> : null}
      {query.saved ? <p className="notice mt-4" data-tone="ok">Saved.</p> : null}

      <section className="mt-6">
        <h2 className="text-lg text-leaf">Waiting for your approval</h2>
        <ul className="mt-2 grid gap-2 text-sm">
          {board.pending.map(({ approval, orderNumber }) => (
            <li key={approval.id} className="rounded-lg border border-line bg-porcelain px-4 py-3">
              <Link className="text-leaf underline" href={`/sales/handover/${approval.handoverId}`}>{orderNumber || "Handover"}</Link>
              <form action={decideApprovalAction} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={approval.id} /><input type="hidden" name="expectedVersion" value={approval.recordVersion} /><input type="hidden" name="returnTo" value="/operations/quality" />
                <label className="grid gap-1">Note (needed to reject)<input name="note" className={input} /></label>
                <select name="decision" className={input} aria-label="Decision"><option value="approved">Approve</option><option value="rejected">Reject</option></select>
                <SubmitButton label="Record decision" />
              </form>
            </li>
          ))}
          {board.pending.length === 0 ? <li className="text-ink/60">Nothing waiting for you.</li> : null}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="text-lg text-leaf">Approvers by department</h2>
        <table className="directory-table mt-2">
          <thead><tr><th>Department</th><th>Technical approvers</th><th>Alternate</th></tr></thead>
          <tbody>
            {board.departments.map((dept) => (
              <tr key={dept.id}>
                <td>{dept.name}</td>
                <td>{dept.holders.join(", ") || "None"}</td>
                <td>
                  {admin ? (
                    <form action={setAlternateAction} className="flex flex-wrap gap-2">
                      <input type="hidden" name="departmentId" value={dept.id} />
                      <select name="employeeId" defaultValue={dept.alternate?.employeeId ?? ""} className={input} aria-label={`Alternate for ${dept.name}`}>
                        <option value="">No alternate</option>
                        {board.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                      </select>
                      <SubmitButton label="Save" />
                    </form>
                  ) : dept.alternate?.name ?? "None"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mt-8 grid gap-6 md:grid-cols-2">
        {templates.map((template) => (
          <div key={template.id} className="rounded-lg border border-line bg-porcelain p-4">
            <h2 className="text-lg text-leaf">{template.name}</h2>
            <ul className="mt-2 grid gap-2 text-sm">
              {template.items.map((item) => admin ? (
                <li key={item.id}>
                  <form action={saveChecklistItemAction} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="templateId" value={template.id} /><input type="hidden" name="id" value={item.id} />
                    <input name="sortOrder" defaultValue={item.sortOrder} className={`${input} w-14`} aria-label="Order" />
                    <input name="label" defaultValue={item.label} className={`${input} min-w-0 flex-1`} aria-label="Item" />
                    <label className="flex items-center gap-1"><input type="checkbox" name="required" defaultChecked={item.required} />Required</label>
                    <label className="flex items-center gap-1"><input type="checkbox" name="active" defaultChecked={item.active} />Active</label>
                    <SubmitButton label="Save" />
                  </form>
                </li>
              ) : item.active ? <li key={item.id}>{item.label}{item.required ? " *" : ""}</li> : null)}
            </ul>
            {admin ? (
              <form action={saveChecklistItemAction} className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <input type="hidden" name="templateId" value={template.id} /><input type="hidden" name="active" value="on" />
                <input name="label" placeholder="New item" className={`${input} flex-1`} aria-label="New item" />
                <input name="sortOrder" placeholder="Order" className={`${input} w-20`} aria-label="Order" />
                <label className="flex items-center gap-1"><input type="checkbox" name="required" defaultChecked />Required</label>
                <SubmitButton label="Add" />
              </form>
            ) : null}
          </div>
        ))}
      </section>
    </main>
  );
}
