import { SubmitButton } from "@/components/submit-button";
import { saveHandoverFormAction } from "@/app/jd-actions";
import { PAYMENT_STATUSES } from "@/server/operations/jd";
import type { operationalHandovers } from "@/server/db/schema";

const input = "rounded border border-line bg-white px-3 py-2";
export const PAYMENT_LABELS: Record<string, string> = { unpaid: "Unpaid", deposit_paid: "Deposit paid", paid_in_full: "Paid in full", credit_terms: "Credit terms (B2B)" };

/** The JD §4.4 handover brief. Without a row it creates a draft; with one it edits the draft or returned form. */
export function HandoverForm({ row, departments }: { row?: typeof operationalHandovers.$inferSelect; departments: { id: string; name: string }[] }) {
  // shortcut: date-time is read and shown in the server's local zone; convert with reporting_timezone if the server runs outside Cairo.
  const local = row?.scheduledAt ? new Date(row.scheduledAt.getTime() - row.scheduledAt.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
  return (
    <form action={saveHandoverFormAction} className="grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-2">
      {row ? <><input type="hidden" name="id" value={row.id} /><input type="hidden" name="expectedVersion" value={row.recordVersion} /></> : null}
      <label className="grid gap-1 text-sm">Department
        <select name="department" defaultValue={row?.department ?? ""} className={input}><option value="">Choose…</option>{departments.map((dept) => <option key={dept.id} value={dept.name}>{dept.name}</option>)}</select>
      </label>
      <label className="grid gap-1 text-sm">Order number<input name="orderNumber" defaultValue={row?.orderNumber} className={input} /></label>
      <label className="grid gap-1 text-sm">Lead ID<input name="leadId" defaultValue={row?.leadId ?? ""} className={input} /></label>
      <label className="grid gap-1 text-sm">Order reference ID <span className="text-xs text-ink/55">(or a lead)</span><input name="externalOrderRefId" defaultValue={row?.externalOrderRefId ?? ""} className={input} /></label>
      <label className="grid gap-1 text-sm">Customer ID<input name="customerId" defaultValue={row?.customerId ?? ""} className={input} /></label>
      <label className="grid gap-1 text-sm">Service<input name="service" defaultValue={row?.service} placeholder="Bouquet, event setup…" className={input} /></label>
      <label className="grid gap-1 text-sm sm:col-span-2">Specification / design<textarea name="specification" defaultValue={row?.specification} className={`${input} min-h-20`} /></label>
      <label className="grid gap-1 text-sm">Quantity<input name="quantity" inputMode="decimal" defaultValue={row?.quantity ?? ""} className={input} /></label>
      <label className="grid gap-1 text-sm">Date and time<input type="datetime-local" name="scheduledAt" defaultValue={local} className={input} /></label>
      <label className="grid gap-1 text-sm sm:col-span-2">Location<input name="location" defaultValue={row?.location} className={input} /></label>
      <label className="grid gap-1 text-sm">Approved price (EGP)<input name="approvedPrice" inputMode="decimal" defaultValue={row?.approvedPrice ?? ""} className={input} /></label>
      <label className="grid gap-1 text-sm">Approved discount (EGP, optional)<input name="approvedDiscount" inputMode="decimal" defaultValue={row?.approvedDiscount ?? ""} className={input} /></label>
      <label className="grid gap-1 text-sm">Payment status
        <select name="paymentStatus" defaultValue={row?.paymentStatus ?? ""} className={input}><option value="">Choose…</option>{PAYMENT_STATUSES.map((status) => <option key={status} value={status}>{PAYMENT_LABELS[status]}</option>)}</select>
      </label>
      <label className="grid gap-1 text-sm sm:col-span-2">Special requirements<textarea name="specialRequirements" defaultValue={row?.specialRequirements} className={`${input} min-h-16`} /></label>
      <div className="sm:col-span-2"><SubmitButton label={row ? "Save changes" : "Save draft"} /></div>
    </form>
  );
}
