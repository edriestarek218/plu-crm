import { redirect } from "next/navigation";
import { createLeadAction } from "@/app/crm-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { leadChoices } from "@/server/crm/leads";

export default async function NewLeadPage({ searchParams }: { searchParams: Promise<{ error?: string; customer?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasGrant(session, "crm.leads", "write")) redirect("/denied");
  const params = await searchParams;
  const choices = await leadChoices(session);
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Leads</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">New lead</h1>
      <p className="mt-3 text-sm leading-6 text-ink/75">A title and a customer are enough. A matching email or phone reuses the existing customer. The lead receives its own Lead ID. That ID is not an invoice number.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      <form action={createLeadAction} className="mt-6 grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm sm:col-span-2">Title<input name="title" required className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm sm:col-span-2">Description<textarea name="description" className="min-h-20 rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm sm:col-span-2">Existing customer
          <select name="customerId" defaultValue={params.customer ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">Create from the name below</option>{choices.customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.displayName}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">New customer name<input name="newCustomerName" className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">New customer email<input name="newCustomerEmail" className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">New customer phone<input name="newCustomerPhone" className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Source<input name="source" className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Pipeline
          <select name="pipelineId" className="rounded border border-line bg-white px-3 py-2"><option value="">Default for the department</option>{choices.pipelines.map((pipeline) => <option key={pipeline.id} value={pipeline.id}>{pipeline.name}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Department
          <select name="departmentId" className="rounded border border-line bg-white px-3 py-2"><option value="">None</option>{choices.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Assigned employee
          <select name="assignedEmployeeId" className="rounded border border-line bg-white px-3 py-2"><option value="">Unassigned</option>{choices.employees.map((person) => <option key={person.id} value={person.id}>{person.displayName}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Priority
          <select name="priority" defaultValue="normal" className="rounded border border-line bg-white px-3 py-2"><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select>
        </label>
        <label className="grid gap-1 text-sm">Estimated value<input name="estimatedValue" className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Currency<input name="currency" className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Expected close<input type="date" name="expectedClose" className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Next follow-up<input type="date" name="nextFollowUp" className="rounded border border-line bg-white px-3 py-2" /></label>
        <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Create lead</button>
      </form>
    </main>
  );
}
