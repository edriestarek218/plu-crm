import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { myClosedDeals } from "@/server/crm/employee-workspace";

export default async function MyClosedDealsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const rows = await myClosedDeals(session);
  if (!rows) redirect("/denied");
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">My Workspace</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">My Closed Deals</h1>
      <p className="mt-3 text-sm text-ink/70">Historical attribution stays with the assigned employee even after later transfers of related customers or conversations.</p>
      {!rows.length ? <p className="empty-state mt-6">No closed deals attributed to you yet.</p> : (
        <ul className="mt-6 grid gap-3">
          {rows.map(({ lead, customerName }) => (
            <li key={lead.id} className="rounded-2xl border border-ink/10 bg-white/70 p-4">
              <Link className="font-medium text-leaf underline decoration-gold underline-offset-4" href={`/crm/leads/${lead.id}`}>{lead.title}</Link>
              <p className="mt-1 text-sm text-ink/65">{lead.businessNumber} · {customerName ?? "Customer"} · {lead.estimatedValue ?? "—"}</p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
