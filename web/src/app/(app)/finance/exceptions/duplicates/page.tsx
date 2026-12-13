import Link from "next/link";
import { redirect } from "next/navigation";
import { noteDuplicateGroupAction, reopenDuplicateGroupAction, resolveDuplicateGroupAction } from "@/app/finance-actions";
import { FinanceNav } from "@/components/finance-nav";
import { SubmitButton } from "@/components/submit-button";
import { formatDecimal } from "@/lib/format";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { financialTotals, listDuplicateGroups, visibleComparedFields, type GroupView } from "@/server/finance/duplicates";

const STATUS_LABEL: Record<string, string> = {
  unresolved: "Unresolved · blocked from approval",
  reopened: "Reopened · blocked from approval",
  resolved: "Resolved · valid copy awaits separate approval",
};

const DISPOSITION_LABEL: Record<string, string> = {
  active: "Imported copy",
  valid: "Valid record",
  superseded: "Superseded (outdated copy)",
  void: "Void (invalid copy)",
};

export default async function DuplicateResolutionPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string; status?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const status = params.status === "resolved" || params.status === "all" ? params.status : "open";
  const groups = await listDuplicateGroups(session, { status: status === "all" ? undefined : status });
  if (!groups) redirect("/denied");
  const totals = await financialTotals(session);
  const fields = visibleComparedFields(session);
  const canResolve = hasGrant(session, "finance.duplicates", "resolve");
  const canNote = canResolve || hasGrant(session, "finance.exceptions", "assign");

  return (
    <main className="mx-auto max-w-6xl">
      <FinanceNav current="/finance/exceptions/duplicates" />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Review queue · Duplicate resolution</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        Every imported source row is kept with its sheet, row, batch and fingerprint. Copies that share a department and invoice number form a group.
        Finance marks exactly one copy as the valid record and each other copy as superseded or void, with a reason and supporting evidence.
        Until a group is resolved, none of its copies can be approved. Void and superseded copies never enter eligible or verified totals, KPIs, commissions or payroll.
        Resolving a group is not approval: the valid copy still needs explicit finance approval afterwards.
      </p>

      {totals ? (
        <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Financial totals">
          <Tile label="Raw imported" value={totals.imported.invoices} amount={totals.imported.amount} hint="Every source row, including duplicate copies" />
          <Tile label="Excluded copies" value={totals.excluded.invoices} amount={totals.excluded.amount} hint="Void or superseded in duplicate resolution" tone="muted" />
          <Tile label="Blocked" value={totals.blocked.invoices} amount={totals.blocked.amount} hint="In an unresolved duplicate group" tone="warn" />
          <Tile label="Eligible" value={totals.eligible.invoices} amount={totals.eligible.amount} hint="May be reviewed and approved" />
          <Tile label="Verified" value={totals.verified.invoices} amount={totals.verified.amount} hint="Explicit finance approval recorded" tone="good" />
        </section>
      ) : null}
      {totals ? (
        <p className="mt-2 text-xs text-ink/55">
          Raw imported totals are kept separate from eligible and verified totals and are never merged.
          {totals.eligible.gp !== null ? ` Eligible calculated GP ${formatDecimal(totals.eligible.gp)} · verified GP ${formatDecimal(totals.verified.gp)}.` : ""}
          {totals.byDepartment.map((row) => ` ${row.department}: ${row.imported} imported / ${row.eligible} eligible / ${row.verified} verified.`).join("")}
        </p>
      ) : null}

      <nav className="mt-6 flex flex-wrap gap-2 text-xs" aria-label="Duplicate group filter">
        {[
          ["open", "Unresolved and reopened"],
          ["resolved", "Resolved"],
          ["all", "All groups"],
        ].map(([value, label]) => (
          <Link key={value} href={`/finance/exceptions/duplicates?status=${value}`} className={`rounded-md px-2.5 py-1 ${status === value ? "bg-white text-leaf shadow-sm" : "text-ink/70"}`}>
            {label}
          </Link>
        ))}
      </nav>

      {params.error ? <p className="mt-4 rounded-md bg-white px-3 py-2 text-sm text-danger" role="alert">{params.error}</p> : null}
      {params.saved === "resolved" ? <p className="mt-4 text-sm text-leaf">Resolution recorded. Any earlier approval on these copies was superseded; approve the valid copy separately from its invoice page.</p> : null}
      {params.saved === "note" ? <p className="mt-4 text-sm text-leaf">Note recorded. The group stays unresolved and blocked.</p> : null}
      {params.saved === "reopened" ? <p className="mt-4 text-sm text-leaf">Group reopened. Every copy is active again and blocked from approval.</p> : null}

      {groups.length === 0 ? (
        <p className="mt-6 rounded-lg border border-dashed border-line bg-porcelain px-4 py-6 text-sm">No duplicate groups match this filter.</p>
      ) : null}

      <div className="mt-6 grid gap-6">
        {groups.map((view) => (
          <GroupCard key={view.group.id} view={view} fields={fields} canResolve={canResolve} canNote={canNote} />
        ))}
      </div>
    </main>
  );
}

function Tile({ label, value, amount, hint, tone }: { label: string; value: number; amount: string; hint: string; tone?: "muted" | "warn" | "good" }) {
  const toneClass = tone === "warn" ? "border-amber-300 bg-amber-50" : tone === "good" ? "border-leaf/40 bg-leaf/5" : tone === "muted" ? "border-line bg-white" : "border-line bg-porcelain";
  return (
    <article className={`rounded-lg border p-4 ${toneClass}`}>
      <p className="text-xs uppercase tracking-wide text-ink/55">{label}</p>
      <p className="mt-1 text-2xl text-leaf">{value.toLocaleString("en-US")}</p>
      <p className="text-sm tabular-nums" dir="ltr">{formatDecimal(amount)}</p>
      <p className="mt-1 text-xs text-ink/55">{hint}</p>
    </article>
  );
}

function GroupCard({ view, fields, canResolve, canNote }: { view: GroupView; fields: ReturnType<typeof visibleComparedFields>; canResolve: boolean; canNote: boolean }) {
  const { group, members, differingFields, eligibility, events } = view;
  const differing = new Set(differingFields);
  const open = group.status !== "resolved";
  const label = `${group.department} ${group.invoiceNumber}`;
  return (
    <section id={`group-${group.id}`} className="rounded-lg border border-line bg-porcelain p-4 text-sm" aria-label={`Duplicate group ${label}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium text-leaf">{label}</h2>
          <p className="text-ink/70">
            {group.memberCount} imported copies · {group.effectiveCount} effective · source duplicate count (EQ-FIN-DUP-001) {members[0]?.duplicateCount ?? "—"}
          </p>
          {group.note ? <p className="mt-1 text-ink/80">Note: {group.note}</p> : null}
        </div>
        <span className={`rounded-full px-3 py-1 text-xs ${open ? "bg-amber-100 text-amber-900" : "bg-leaf/10 text-leaf-deep"}`}>{STATUS_LABEL[group.status] ?? group.status}</span>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-xs">
          <caption className="sr-only">Side-by-side comparison of the copies of {label}</caption>
          <thead>
            <tr className="text-start">
              <th scope="col" className="border-b border-line px-2 py-2 text-start font-medium text-ink/60">Field</th>
              {members.map((member, index) => (
                <th key={member.invoice.id} scope="col" className="border-b border-line px-2 py-2 text-start font-medium">
                  Copy {index + 1}
                  <span className="block font-normal text-ink/60">
                    {member.invoice.sourceSheet || "—"} row {member.invoice.sourceRow ?? "—"}
                  </span>
                  <Link href={`/finance/invoices/${member.invoice.id}?from=${encodeURIComponent("/finance/exceptions/duplicates")}`} className="font-normal text-leaf underline">
                    Open invoice
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fields.map((field) => {
              const differs = differing.has(field.key);
              return (
                <tr key={field.key} className={differs ? "bg-amber-50" : ""}>
                  <th scope="row" className="border-b border-line/60 px-2 py-1.5 text-start font-normal text-ink/70">
                    {field.label}
                    {differs ? <span className="ms-2 rounded bg-amber-200 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-amber-900">differs</span> : null}
                  </th>
                  {members.map((member) => {
                    const value = member.values[field.key];
                    const text = value === null || value === undefined ? "—" : field.kind === "money" ? formatDecimal(value) : field.key === "disposition" ? DISPOSITION_LABEL[value] ?? value : value;
                    return (
                      <td key={member.invoice.id} className={`border-b border-line/60 px-2 py-1.5 ${field.kind === "money" ? "tabular-nums" : ""} ${differs ? "font-medium" : ""}`} dir={field.kind === "money" ? "ltr" : undefined}>
                        {text}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            <tr>
              <th scope="row" className="px-2 py-1.5 text-start font-normal text-ink/70">Approval eligibility</th>
              {members.map((member) => {
                const item = eligibility[member.invoice.id];
                return (
                  <td key={member.invoice.id} className={`px-2 py-1.5 ${item?.eligible ? "text-leaf-deep" : "text-amber-900"}`}>
                    {item?.eligible ? "Eligible" : "Blocked"} · {item?.reason}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>

      {open && canResolve ? (
        <form action={resolveDuplicateGroupAction} className="mt-4 grid gap-3 rounded-lg border border-line bg-white p-4">
          <input type="hidden" name="groupId" value={group.id} />
          <input type="hidden" name="expectedVersion" value={group.recordVersion} />
          <p className="font-medium">Record a resolution</p>
          <p className="text-xs text-ink/60">
            Choose exactly one valid record. Mark an older revision of the same order as superseded and an invalid copy as void. Do not decide by date alone: confirm against the Ossos order, payment and customer records and cite that evidence.
          </p>
          <div className="grid gap-2 md:grid-cols-2">
            {members.map((member, index) => (
              <fieldset key={member.invoice.id} className="rounded border border-line p-3">
                <legend className="px-1 text-xs text-ink/60">Copy {index + 1} · row {member.invoice.sourceRow ?? "—"} · amount {formatDecimal(member.invoice.amount)}</legend>
                {(["valid", "superseded", "void"] as const).map((option) => (
                  <label key={option} className="flex items-center gap-2 py-0.5">
                    <input type="radio" name={`decision:${member.invoice.id}`} value={option} required />
                    {DISPOSITION_LABEL[option]}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
          <label className="grid gap-1">
            Resolution reason
            <textarea name="reason" rows={2} required minLength={10} className="rounded border border-line bg-white px-3 py-2" placeholder="Why this copy is the valid record and what the other copies are" />
          </label>
          <label className="grid gap-1">
            Supporting evidence
            <input name="evidence" required className="rounded border border-line bg-white px-3 py-2" placeholder="Ossos order reference, payment proof, customer confirmation, or document link" />
          </label>
          <SubmitButton label="Record resolution" pendingLabel="Recording" />
        </form>
      ) : null}

      {open && canNote ? (
        <form action={noteDuplicateGroupAction} className="mt-3 flex flex-wrap items-end gap-2">
          <input type="hidden" name="groupId" value={group.id} />
          <input type="hidden" name="expectedVersion" value={group.recordVersion} />
          <label className="grid flex-1 gap-1">
            Leave unresolved with a note
            <input name="note" required className="rounded border border-line bg-white px-3 py-2" placeholder="e.g. Awaiting Ossos confirmation of order 2292" />
          </label>
          <SubmitButton label="Save note" pendingLabel="Saving" className="w-fit rounded border border-line bg-white px-4 py-2 text-sm text-ink" />
        </form>
      ) : null}

      {!open && canResolve ? (
        <form action={reopenDuplicateGroupAction} className="mt-3 flex flex-wrap items-end gap-2">
          <input type="hidden" name="groupId" value={group.id} />
          <input type="hidden" name="expectedVersion" value={group.recordVersion} />
          <label className="grid flex-1 gap-1">
            Reopen with a reason
            <input name="reason" required minLength={10} className="rounded border border-line bg-white px-3 py-2" />
          </label>
          <SubmitButton label="Reopen group" pendingLabel="Reopening" className="w-fit rounded border border-line bg-white px-4 py-2 text-sm text-ink" />
        </form>
      ) : null}

      <details className="mt-3">
        <summary className="cursor-pointer text-xs text-ink/70">History ({events.length})</summary>
        <ul className="mt-2 grid gap-1 text-xs">
          {events.map((event) => (
            <li key={event.id} className="rounded border border-line bg-white px-2 py-1">
              {event.createdAt.toISOString()} · {event.action}
              {event.reason ? ` · ${event.reason}` : ""}
              {event.evidence ? ` · evidence: ${event.evidence}` : ""}
            </li>
          ))}
          {events.length === 0 ? <li className="text-ink/60">Detected automatically; no finance decision yet.</li> : null}
        </ul>
      </details>
    </section>
  );
}
