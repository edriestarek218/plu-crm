import { redirect } from "next/navigation";
import { createConversationAction } from "@/app/comm-actions";
import { RecordSearch } from "@/components/record-search";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { leadChoices } from "@/server/crm/leads";

export default async function NewConversationPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasGrant(session, "crm.conversations", "write")) redirect("/denied");
  const params = await searchParams;
  const choices = await leadChoices(session);
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Unified inbox</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Record a conversation</h1>
      <p className="mt-3 text-sm leading-6 text-ink/75">A conversation starts unassigned on the local recorded channel. It does not create a lead or a ticket. Other channels are disconnected and cannot be selected.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      <form action={createConversationAction} className="mt-6 grid gap-3">
        <label className="grid gap-1 text-sm">Subject<input name="subject" required className="rounded border border-line bg-white px-3 py-2" /></label>
        <RecordSearch kind="customer" name="customerId" label="Customer, if already known" />
        <label className="grid gap-1 text-sm">Unresolved participant identifier<input name="participantKey" className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Department
          <select name="departmentId" className="rounded border border-line bg-white px-3 py-2"><option value="">None</option>{choices.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Priority
          <select name="priority" defaultValue="normal" className="rounded border border-line bg-white px-3 py-2"><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select>
        </label>
        <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Create conversation</button>
      </form>
    </main>
  );
}
