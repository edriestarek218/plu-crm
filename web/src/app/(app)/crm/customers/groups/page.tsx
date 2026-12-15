import { redirect } from "next/navigation";
import { saveGroupAction } from "@/app/customer-data-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listGroups } from "@/server/crm/groups";

const input = "rounded border border-line bg-white px-3 py-2";

export default async function CustomerGroupsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasGrant(session, "crm.customers", "read")) redirect("/denied");
  const params = await searchParams;
  const groups = await listGroups(session);
  const canEdit = hasGrant(session, "crm.customers", "tenant");
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Customers</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Customer groups</h1>
      <p className="mt-3 text-sm text-ink/75">Groups such as retail, wholesale or VIP. Tag customers on their profile and filter the customer list by group.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
      <div className="mt-6 grid gap-2">
        {groups.map((group) => canEdit ? (
          <form key={group.id} action={saveGroupAction} className="grid gap-2 rounded-lg border border-line bg-porcelain p-3 sm:grid-cols-4 sm:items-end">
            <input type="hidden" name="id" value={group.id} />
            <label className="grid gap-1 text-sm">Name<input name="name" defaultValue={group.name} required className={input} /></label>
            <label className="grid gap-1 text-sm">Key<input name="key" defaultValue={group.key} required className={input} /></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="archived" /> Archive</label>
            <button className="w-fit rounded bg-leaf px-3 py-2 text-sm text-white" type="submit">Save</button>
          </form>
        ) : <p key={group.id} className="rounded border border-line bg-porcelain px-3 py-2 text-sm">{group.name}</p>)}
        {groups.length === 0 ? <p className="text-sm text-ink/60">No groups yet.</p> : null}
      </div>
      {canEdit ? (
        <form action={saveGroupAction} className="mt-6 grid gap-2 rounded-lg border border-dashed border-line p-3 sm:grid-cols-3 sm:items-end">
          <label className="grid gap-1 text-sm">Name<input name="name" required className={input} /></label>
          <label className="grid gap-1 text-sm">Key<input name="key" required placeholder="corporate" className={input} /></label>
          <button className="w-fit rounded bg-leaf px-3 py-2 text-sm text-white" type="submit">Add group</button>
        </form>
      ) : null}
    </main>
  );
}
