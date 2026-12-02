import { redirect } from "next/navigation";
import { createCustomerAction } from "@/app/crm-actions";
import { CustomerForm } from "@/components/customer-form";
import { getSession } from "@/server/auth";
import { hasGrant } from "@/server/access";
import { customerChoices } from "@/server/crm/customers";

export default async function NewCustomerPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasGrant(session, "crm.customers", "write")) redirect("/denied");
  const params = await searchParams;
  const choices = await customerChoices(session);
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Customers</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">New customer</h1>
      <p className="mt-3 text-sm leading-6 text-ink/75">A name is enough to create the record. Email, phone, and an external identifier can be added later.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      <div className="mt-6">
        <CustomerForm action={createCustomerAction} employees={choices.employees} departments={choices.departments} submitLabel="Create customer" />
      </div>
    </main>
  );
}
