import Link from "next/link";
import { redirect } from "next/navigation";
import { SubmitButton } from "@/components/submit-button";
import {
  answerChecklistAction,
  completeChecklistAction,
  decideApprovalAction,
  requestApprovalAction,
  reviewHandoverFormAction,
  startChecklistAction,
  submitHandoverFormAction,
} from "@/app/jd-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { getHandover } from "@/server/operations/jd";
import { HandoverForm, PAYMENT_LABELS } from "../handover-form";

const input = "rounded border border-line bg-white px-3 py-2";
const ANSWERS = [["pass", "Pass"], ["fail", "Fail"], ["na", "N/A"]] as const;

export default async function HandoverDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const query = await searchParams;
  const detail = await getHandover(session, id);
  if (!detail) redirect("/denied");
  const { handover: row } = detail;
  const sales = hasGrant(session, "sales.evidence", "write");
  const ops = hasGrant(session, "operations.workspace", "write");
  const editable = sales && (row.formState === "draft" || row.formState === "returned");
  const here = `/sales/handover/${row.id}`;
  const facts: Array<[string, string]> = [
    ["Customer", detail.customerName ?? (row.customerId ? "Outside your view" : "—")],
    ["Service", row.service || "—"],
    ["Specification", row.specification || "—"],
    ["Quantity", row.quantity ?? "—"],
    ["Date and time", row.scheduledAt ? row.scheduledAt.toLocaleString("en-GB") : "—"],
    ["Location", row.location || "—"],
    ["Approved price", row.approvedPrice ? `EGP ${row.approvedPrice}` : "—"],
    ["Approved discount", row.approvedDiscount ? `EGP ${row.approvedDiscount}` : "None"],
    ["Payment", PAYMENT_LABELS[row.paymentStatus] ?? "—"],
    ["Special requirements", row.specialRequirements || "None"],
    ["Linked", row.leadId ? "Lead" : row.externalOrderRefId ? "Order reference" : "—"],
  ];
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50"><Link className="underline" href="/sales/handover">Handover</Link> · {row.formState ?? row.handoverStatus}</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">{row.orderNumber || "Handover"}</h1>
      {query.error ? <p className="notice mt-4" data-tone="error" role="alert">{query.error}</p> : null}
      {query.saved ? <p className="notice mt-4" data-tone="ok">Saved.</p> : null}
      {row.formState === "returned" && row.returnGaps.length ? (
        <section className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4" role="status">
          <h2 className="text-sm font-medium text-amber-900">Returned to Sales: fix these gaps</h2>
          <ul className="mt-2 list-disc pl-5 text-sm text-amber-900">{row.returnGaps.map((gap) => <li key={gap}>{gap}</li>)}</ul>
        </section>
      ) : null}

      {editable ? (
        <section className="mt-6 grid gap-3">
          <HandoverForm row={row} departments={detail.departments} />
          {detail.missing.length ? <p className="text-sm text-ink/70">Before submitting, add: {detail.missing.join(", ")}.</p> : null}
          <form action={submitHandoverFormAction}>
            <input type="hidden" name="id" value={row.id} /><input type="hidden" name="expectedVersion" value={row.recordVersion} />
            <SubmitButton label={row.formState === "returned" ? "Resubmit to Operations" : "Submit to Operations"} />
          </form>
        </section>
      ) : (
        <dl className="mt-6 grid gap-x-6 gap-y-2 rounded-lg border border-line bg-porcelain p-4 text-sm sm:grid-cols-2">
          {facts.map(([label, value]) => <div key={label}><dt className="text-ink/55">{label}</dt><dd>{value}</dd></div>)}
        </dl>
      )}

      {ops && row.formState === "submitted" && row.submittedBy !== session.userId ? (
        <section className="mt-6 grid gap-3 sm:grid-cols-2">
          <form action={reviewHandoverFormAction} className="rounded-lg border border-line bg-porcelain p-4">
            <input type="hidden" name="id" value={row.id} /><input type="hidden" name="expectedVersion" value={row.recordVersion} /><input type="hidden" name="decision" value="accept" />
            <p className="mb-3 text-sm">Complete, feasible and within capacity.</p>
            <SubmitButton label="Accept handover" />
          </form>
          <form action={reviewHandoverFormAction} className="grid gap-2 rounded-lg border border-line bg-porcelain p-4">
            <input type="hidden" name="id" value={row.id} /><input type="hidden" name="expectedVersion" value={row.recordVersion} /><input type="hidden" name="decision" value="return" />
            <label className="grid gap-1 text-sm">Gaps for Sales (one per line)<textarea name="gaps" required className={`${input} min-h-20`} /></label>
            <SubmitButton label="Return to Sales" className="w-fit rounded border border-leaf px-4 py-2 text-sm text-leaf" />
          </form>
        </section>
      ) : null}

      {row.formState === "accepted" ? (
        <>
          <section className="mt-8">
            <h2 className="text-lg text-leaf">Technical approval</h2>
            <p className="text-sm text-ink/70">Final approval per department by its technical lead or appointed alternate. Never automatic.</p>
            <ul className="mt-2 grid gap-2 text-sm">
              {detail.approvals.map(({ approval, department }) => (
                <li key={approval.id} className="rounded-lg border border-line bg-porcelain px-4 py-3">
                  <span className="pill">{approval.status}</span> {department}{approval.note ? ` · ${approval.note}` : ""}{approval.decidedAs === "alternate" ? " · by alternate" : ""}
                  {approval.status === "pending" ? (
                    <form action={decideApprovalAction} className="mt-2 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="id" value={approval.id} /><input type="hidden" name="expectedVersion" value={approval.recordVersion} /><input type="hidden" name="returnTo" value={here} />
                      <label className="grid gap-1">Note (needed to reject)<input name="note" className={input} /></label>
                      <select name="decision" className={input} aria-label="Decision"><option value="approved">Approve</option><option value="rejected">Reject</option></select>
                      <SubmitButton label="Record decision" />
                    </form>
                  ) : null}
                </li>
              ))}
              {detail.approvals.length === 0 ? <li className="text-ink/60">No approval requested yet.</li> : null}
            </ul>
            {ops ? (
              <form action={requestApprovalAction} className="mt-3 flex flex-wrap items-end gap-2 text-sm">
                <input type="hidden" name="handoverId" value={row.id} />
                <label className="grid gap-1">Department<select name="departmentId" className={input}>{detail.departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</select></label>
                <SubmitButton label="Request approval" />
              </form>
            ) : null}
          </section>

          <section className="mt-8">
            <h2 className="text-lg text-leaf">Quality checklists</h2>
            {detail.runs.map((run) => (
              <div key={run.id} className="mt-3 rounded-lg border border-line bg-porcelain p-4 text-sm">
                <p className="text-leaf">{run.kind === "flowers" ? "Flowers" : "Events"} · {run.status}{run.result ? ` · ${run.result}` : ""}</p>
                <ul className="mt-2 grid gap-2">
                  {run.items.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center gap-2">
                      <span className="min-w-64">{item.label}{item.required ? " *" : ""}</span>
                      {run.status === "open" && ops ? (
                        <form action={answerChecklistAction} className="flex gap-1">
                          <input type="hidden" name="handoverId" value={row.id} /><input type="hidden" name="itemId" value={item.id} />
                          {ANSWERS.map(([value, label]) => (
                            <button key={value} name="answer" value={value} type="submit" className={`rounded border px-2 py-1 ${item.answer === value ? "border-leaf bg-leaf text-white" : "border-line bg-white"}`}>{label}</button>
                          ))}
                        </form>
                      ) : <span className="pill">{item.answer ?? "unanswered"}</span>}
                    </li>
                  ))}
                </ul>
                {run.status === "open" && ops ? (
                  <form action={completeChecklistAction} className="mt-3">
                    <input type="hidden" name="handoverId" value={row.id} /><input type="hidden" name="runId" value={run.id} />
                    <SubmitButton label="Complete checklist" />
                  </form>
                ) : null}
              </div>
            ))}
            {ops ? (
              <form action={startChecklistAction} className="mt-3 flex flex-wrap items-end gap-2 text-sm">
                <input type="hidden" name="handoverId" value={row.id} />
                <label className="grid gap-1">Checklist<select name="kind" className={input}><option value="flowers">Flowers</option><option value="events">Events</option></select></label>
                <SubmitButton label="Start checklist" />
              </form>
            ) : null}
            <p className="mt-2 text-xs text-ink/55">* required. A checklist cannot be completed until every required item is answered.</p>
          </section>

          <section className="mt-8">
            <h2 className="text-lg text-leaf">Materials, waste and extra costs</h2>
            <ul className="mt-2 grid gap-1 text-sm">
              {detail.materials.map((entry) => <li key={entry.id}>{entry.occurredOn} · {entry.entryType} · {entry.item} {entry.quantity ?? ""} {entry.unit} · {entry.cost == null ? "cost not recorded" : `EGP ${entry.cost}`} · {entry.status}</li>)}
              {detail.materials.length === 0 ? <li className="text-ink/60">Nothing recorded for this order. <Link className="underline" href="/operations/materials">Record an entry</Link>.</li> : null}
            </ul>
          </section>
        </>
      ) : null}
    </main>
  );
}
