import { redirect } from "next/navigation";
import { createTicketAction } from "@/app/comm-actions";
import { IdempotencyField } from "@/components/idempotency-field";
import { RecordSearch } from "@/components/record-search";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { ticketCatalog } from "@/server/crm/tickets";

export default async function NewTicketPage({ searchParams }: { searchParams: Promise<{ error?: string; customer?: string; conversation?: string; lead?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasGrant(session, "crm.tickets", "write")) redirect("/denied");
  const params = await searchParams;
  const catalog = await ticketCatalog(session);
  if (!catalog) redirect("/denied");
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Tickets</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">New ticket</h1>
      <p className="mt-3 text-sm leading-6 text-ink/75">A ticket can exist without a conversation or a lead. Creating one does not change a lead stage.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      <form action={createTicketAction} className="mt-6 grid gap-3">
        <IdempotencyField />
        <input type="hidden" name="conversationId" value={params.conversation ?? ""} />
        <input type="hidden" name="leadId" value={params.lead ?? ""} />
        {params.customer ? <input type="hidden" name="customerId" value={params.customer} /> : <RecordSearch kind="customer" name="customerId" label="Customer" />}
        <label className="grid gap-1 text-sm">Subject<input name="subject" required className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Description<textarea name="description" className="min-h-24 rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Category
          <select name="categoryId" className="rounded border border-line bg-white px-3 py-2"><option value="">None</option>{catalog.categories.filter((category) => category.enabled).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Priority
          <select name="priority" defaultValue="normal" className="rounded border border-line bg-white px-3 py-2">{catalog.priorities.filter((priority) => priority.enabled).map((priority) => <option key={priority.key} value={priority.key}>{priority.name}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Due<input type="date" name="dueOn" className="rounded border border-line bg-white px-3 py-2" /></label>
        <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Create ticket</button>
      </form>
    </main>
  );
}
