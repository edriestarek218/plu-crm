"use client";

import { useActionState } from "react";
import type { CustomerInput } from "@/server/crm/customers";
import { DirtyWatcher } from "@/components/dirty-watcher";
import { IdempotencyField } from "@/components/idempotency-field";
import { SubmitButton } from "@/components/submit-button";

type Choice = { id: string; displayName?: string; name?: string };

export function CustomerForm({
  action,
  customer,
  employees,
  departments,
  submitLabel,
}: {
  action: (state: { error?: string } | null | void, formData: FormData) => Promise<{ error?: string } | void | null>;
  customer?: { id: string; kind: string; displayName: string; status: string; email: string | null; phone: string | null; preferredLanguage: string; assignedEmployeeId: string | null; departmentId: string | null; acquisitionSource: string; tags: string[]; communicationPreferences: Record<string, boolean>; preferredCurrency?: string; recordVersion?: number };
  employees: Choice[];
  departments: Choice[];
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2">
      {state?.error ? <p className="sm:col-span-2 rounded border border-red-200 bg-white px-3 py-2 text-sm text-red-800">{state.error} Your typed values are still in this form. Reload the page to see the latest saved record.</p> : null}
      <DirtyWatcher />
      {customer ? <input type="hidden" name="id" value={customer.id} /> : <IdempotencyField />}
      {customer?.recordVersion ? <input type="hidden" name="expectedVersion" value={customer.recordVersion} /> : null}
      <label className="grid gap-1 text-sm sm:col-span-2">Display name<input name="displayName" required defaultValue={customer?.displayName ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
      <label className="grid gap-1 text-sm">Kind
        <select name="kind" defaultValue={customer?.kind ?? "individual"} className="rounded border border-line bg-white px-3 py-2"><option value="individual">Individual</option><option value="business">Business</option></select>
      </label>
      <label className="grid gap-1 text-sm">Status
        <select name="status" defaultValue={customer?.status ?? "active"} className="rounded border border-line bg-white px-3 py-2"><option value="active">Active</option><option value="inactive">Inactive</option></select>
      </label>
      <label className="grid gap-1 text-sm">Email<input name="email" type="email" defaultValue={customer?.email ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
      <label className="grid gap-1 text-sm">Phone<input name="phone" defaultValue={customer?.phone ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
      <label className="grid gap-1 text-sm">Preferred language<input name="preferredLanguage" defaultValue={customer?.preferredLanguage ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
      <label className="grid gap-1 text-sm">Acquisition source<input name="acquisitionSource" defaultValue={customer?.acquisitionSource ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
      <label className="grid gap-1 text-sm">Assigned employee
        <select name="assignedEmployeeId" defaultValue={customer?.assignedEmployeeId ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">Unassigned</option>{employees.map((person) => <option key={person.id} value={person.id}>{person.displayName}</option>)}</select>
      </label>
      <label className="grid gap-1 text-sm">Department
        <select name="departmentId" defaultValue={customer?.departmentId ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">None</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select>
      </label>
      <label className="grid gap-1 text-sm sm:col-span-2">Tags<input name="tags" defaultValue={customer?.tags.join(", ") ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="emailPreference" defaultChecked={customer?.communicationPreferences.email} /> Email is welcome</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="phonePreference" defaultChecked={customer?.communicationPreferences.phone} /> Phone is welcome</label>
      <label className="grid gap-1 text-sm">Preferred currency<input name="preferredCurrency" maxLength={3} placeholder="EGP" defaultValue={customer?.preferredCurrency ?? ""} className="rounded border border-line bg-white px-3 py-2 uppercase" /></label>
      <fieldset className="grid gap-1 text-sm sm:col-span-2">
        <legend className="mb-1">Marketing consent (only these channels may receive campaigns)</legend>
        <label className="flex items-center gap-2"><input type="checkbox" name="whatsappMarketing" defaultChecked={customer?.communicationPreferences.whatsapp_marketing} /> WhatsApp</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="emailMarketing" defaultChecked={customer?.communicationPreferences.email_marketing} /> Email</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="sms" defaultChecked={customer?.communicationPreferences.sms} /> SMS</label>
      </fieldset>
      <SubmitButton label={submitLabel} />
    </form>
  );
}

export type { CustomerInput };
