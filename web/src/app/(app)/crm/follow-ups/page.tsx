import Link from "next/link";
import { redirect } from "next/navigation";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listFollowUps } from "@/server/crm/work";

export default async function FollowUpsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const listed = await listFollowUps(session, { view: params.view ?? "queue" });
  if (!listed) redirect("/denied");
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Follow-ups</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Follow-ups</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">Each contact attempt is a new row. Recording the next attempt does not replace the previous note.</p>
      {hasGrant(session, "crm.followups", "export") ? <p className="mt-3 text-sm"><a className="text-leaf underline decoration-gold underline-offset-4" href="/crm/follow-ups/export">Export CSV</a></p> : null}
      <nav className="mt-4 flex gap-4 text-sm">
        <a href="/crm/follow-ups?view=queue">Queue</a>
        <a href="/crm/follow-ups?view=history">History</a>
      </nav>
      <ol className="mt-6 grid gap-3">
        {listed.rows.map(({ followUp, customerName, leadTitle, businessNumber }) => (
          <li key={followUp.id} className="rounded-lg border border-line bg-porcelain p-4 text-sm">
            <p>{followUp.scheduledOn} · {followUp.method || "No method"}</p>
            <p className="mt-1">{followUp.body}</p>
            <p className="mt-1 text-ink/60">{customerName} {businessNumber ? <Link className="underline" href={`/crm/leads/${followUp.leadId}`}>{businessNumber} {leadTitle}</Link> : null}</p>
          </li>
        ))}
        {listed.rows.length === 0 ? <li className="text-sm text-ink/60">No follow-ups in this view.</li> : null}
      </ol>
      <p className="mt-4 text-sm text-ink/60">{listed.total} records. Page {listed.page} of {listed.pageCount}.</p>
    </main>
  );
}
