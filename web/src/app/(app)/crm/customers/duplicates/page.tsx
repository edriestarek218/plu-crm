import Link from "next/link";
import { redirect } from "next/navigation";
import { mergeCustomersAction } from "@/app/customer-data-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { duplicateCandidates } from "@/server/crm/customer-merge";

const REASONS = { phone: "Same phone", email: "Same email", name: "Same name" } as const;

export default async function CustomerDuplicatesPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasGrant(session, "crm.customers", "tenant")) redirect("/denied");
  const params = await searchParams;
  const pairs = await duplicateCandidates(session);
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Customers</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Possible duplicates</h1>
      <p className="mt-3 text-sm text-ink/75">Open both profiles before merging. Merging moves contacts, leads, tasks, follow-ups, conversations, tickets, orders, addresses and groups to the record you keep, and archives the other. Invoices stay where finance recorded them and still show on the kept profile. A merge cannot be undone here.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      <ul className="mt-6 grid gap-3">
        {pairs.map(({ a, b, reason }) => (
          <li key={`${a.id}-${b.id}`} className="rounded-lg border border-line bg-porcelain p-4 text-sm">
            <p className="text-xs uppercase tracking-wide text-gold">{REASONS[reason]}</p>
            <p className="mt-1">
              <Link className="text-leaf underline" href={`/crm/customers/${a.id}`}>{a.name}</Link> and <Link className="text-leaf underline" href={`/crm/customers/${b.id}`}>{b.name}</Link>
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              {[[a, b], [b, a]].map(([keep, drop]) => (
                <form key={keep.id} action={mergeCustomersAction}>
                  <input type="hidden" name="survivorId" value={keep.id} />
                  <input type="hidden" name="survivorVersion" value={keep.version} />
                  <input type="hidden" name="mergedId" value={drop.id} />
                  <input type="hidden" name="mergedVersion" value={drop.version} />
                  <button className="rounded border border-line bg-white px-3 py-1" type="submit">Keep {keep.name}, merge the other into it</button>
                </form>
              ))}
            </div>
          </li>
        ))}
        {pairs.length === 0 ? <li className="text-sm text-ink/60">No possible duplicates found.</li> : null}
      </ul>
    </main>
  );
}
