import Link from "next/link";
import { redirect } from "next/navigation";
import { IdempotencyField } from "@/components/idempotency-field";
import { SalesNav } from "@/components/sales-nav";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import {
  listWhatsAppOrderRequests,
  WHATSAPP_ORDER_CUSTOMER_KINDS,
  WHATSAPP_ORDER_DEPARTMENTS,
  WHATSAPP_ORDER_STATUSES,
} from "@/server/crm/whatsapp-orders";
import { listExternalOrders, salesOverview } from "@/server/sales/operations";
import { recordOrderAction } from "@/app/sales-actions";
import { reviewWhatsAppRequestAction } from "./request-actions";

const kindLabels = { business: "B2B", individual: "Individual", unknown: "Unknown" };
const statusLabels = { requested: "Draft · Needs review", reviewed: "Reviewed", closed: "Closed without confirmation" };
const PAGE_SIZE = 25;
const fieldClass = "rounded border border-line bg-white px-3 py-2";
type Params = Promise<Record<string, string | string[] | undefined>>;

export default async function OrdersPage({ searchParams }: { searchParams: Params }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const department = typeof params.department === "string" ? params.department : undefined;
  const customerKind = WHATSAPP_ORDER_CUSTOMER_KINDS.find((kind) => kind === params.requestKind);
  const requestDepartment = [...WHATSAPP_ORDER_DEPARTMENTS, "unknown" as const].find((item) => item === params.requestDepartment);
  const status = WHATSAPP_ORDER_STATUSES.find((item) => item === params.requestStatus);
  const requestedPage = typeof params.requestPage === "string" ? Number(params.requestPage) : 1;
  const page = Number.isSafeInteger(requestedPage) && Number.isSafeInteger(requestedPage * PAGE_SIZE) ? Math.max(1, requestedPage) : 1;
  const [overview, rows, requests] = await Promise.all([
    salesOverview(session),
    listExternalOrders(session, { department }),
    listWhatsAppOrderRequests(session, { customerKind, department: requestDepartment, status, limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE }),
  ]);
  if (!overview || !rows) redirect("/denied");
  const canWrite = hasGrant(session, "sales.orders", "write");
  function requestPageHref(nextPage: number) {
    const query = new URLSearchParams();
    if (department) query.set("department", department);
    if (customerKind) query.set("requestKind", customerKind);
    if (requestDepartment) query.set("requestDepartment", requestDepartment);
    if (status) query.set("requestStatus", status);
    query.set("requestPage", String(nextPage));
    return `/sales/orders?${query}#whatsapp-requests`;
  }
  return (
    <main className="mx-auto max-w-5xl">
      <SalesNav current="/sales/orders" departments={overview.departments} />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Orders</h1>
      {requests ? (
        <nav aria-label="Order sections" className="mt-4 flex flex-wrap gap-4 text-sm text-leaf">
          <a className="underline" href="#whatsapp-requests">WhatsApp requests</a>
          <a className="underline" href="#external-order-references">External order references</a>
        </nav>
      ) : null}
      {requests ? (
        <section id="whatsapp-requests" className="my-8" aria-labelledby="whatsapp-requests-title">
          <h2 id="whatsapp-requests-title" className="text-2xl font-semibold text-leaf">WhatsApp order requests</h2>
          <p className="mt-2 text-sm text-ink/75">These are customer requests. Reviewing one records your classification and product reference; it does not confirm an order or reserve inventory.</p>
          {typeof params.requestError === "string" ? <p role="alert" className="mt-4 rounded border border-line bg-porcelain px-3 py-2 text-sm">{params.requestError}</p> : null}
          {params.requestSaved ? <p role="status" className="mt-4 text-sm text-leaf">Request review saved.</p> : null}
          <form action="/sales/orders#whatsapp-requests" className="my-4 flex flex-wrap items-end gap-3">
            {department ? <input type="hidden" name="department" value={department} /> : null}
            <label className="grid gap-1 text-sm">Customer type
              <select name="requestKind" defaultValue={customerKind ?? ""} className={fieldClass}>
                <option value="">All customer types</option>
                {WHATSAPP_ORDER_CUSTOMER_KINDS.map((kind) => <option key={kind} value={kind}>{kindLabels[kind]}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm">Request department
              <select name="requestDepartment" defaultValue={requestDepartment ?? ""} className={fieldClass}>
                <option value="">All departments</option>
                {WHATSAPP_ORDER_DEPARTMENTS.map((item) => <option key={item}>{item}</option>)}
                <option value="unknown">Unclassified</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm">Request status
              <select name="requestStatus" defaultValue={status ?? ""} className={fieldClass}>
                <option value="">All statuses</option>
                {WHATSAPP_ORDER_STATUSES.map((item) => <option key={item} value={item}>{statusLabels[item]}</option>)}
              </select>
            </label>
            <button type="submit" className="rounded border border-line px-3 py-2 text-sm">Apply filters</button>
          </form>
          {!requests.length ? <p className="py-3 text-sm text-ink/60">No WhatsApp requests in this view.</p> : null}
          <ul className="grid gap-3">
            {requests.slice(0, PAGE_SIZE).map((request) => (
              <li key={request.id} className="rounded-lg border border-line bg-porcelain p-4 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="break-words font-semibold">{request.requestedProduct ?? "Product not specified"}</h3>
                  <span className="text-ink/75">{statusLabels[request.status]}</span>
                </div>
                <p className="mt-1 text-ink/75">
                  {request.canOpenSource
                    ? <Link className="text-leaf underline" href={`/crm/inbox/${request.conversationId}`}>{request.conversationNumber}</Link>
                    : <span>{request.conversationNumber}</span>}
                  {" · "}{kindLabels[request.customerKind]}{" · "}{request.department ?? "Unclassified"}
                  {request.status === "requested" ? " · Classification not yet reviewed" : null}
                </p>
                {request.summary ? <p className="mt-2 whitespace-pre-wrap break-words">{request.summary}</p> : null}
                <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
                  {request.quantity ? <div><dt className="inline font-medium">Quantity: </dt><dd className="inline break-words">{request.quantity}</dd></div> : null}
                  {request.deliveryDate ? <div><dt className="inline font-medium">Delivery: </dt><dd className="inline break-words">{request.deliveryDate}</dd></div> : null}
                  {request.city ? <div><dt className="inline font-medium">City: </dt><dd className="inline break-words">{request.city}</dd></div> : null}
                  {request.budget || request.budgetCurrency ? <div><dt className="inline font-medium">Budget: </dt><dd className="inline break-words">{[request.budget, request.budgetCurrency].filter(Boolean).join(" ")}</dd></div> : null}
                  {request.requirements ? <div className="sm:col-span-2"><dt className="inline font-medium">Requirements: </dt><dd className="inline whitespace-pre-wrap break-words">{request.requirements}</dd></div> : null}
                  {request.reviewedProductReference ? <div className="sm:col-span-2"><dt className="inline font-medium">Reviewed product reference: </dt><dd className="inline break-words">{request.reviewedProductReference}</dd></div> : null}
                </dl>
                {canWrite && request.status === "requested" ? (
                  <details className="mt-3 border-t border-line pt-3">
                    <summary className="w-fit cursor-pointer font-medium text-leaf">Review request</summary>
                    <form action={reviewWhatsAppRequestAction} className="mt-3 grid gap-3 sm:grid-cols-2">
                      <input type="hidden" name="id" value={request.id} />
                      <input type="hidden" name="expectedVersion" value={request.recordVersion} />
                      <input type="hidden" name="decision" value="reviewed" />
                      <label className="grid gap-1">Confirm department
                        <select name="department" defaultValue="" required className={fieldClass}>
                          <option value="" disabled>Choose department</option>
                          {WHATSAPP_ORDER_DEPARTMENTS.map((item) => <option key={item}>{item}</option>)}
                        </select>
                      </label>
                      {request.linkedCustomerKind ? (
                        <p className="self-end py-2">Customer type from linked CRM record: {kindLabels[request.linkedCustomerKind]}</p>
                      ) : (
                        <label className="grid gap-1">Confirm customer type
                          <select name="customerKind" defaultValue="" required className={fieldClass}>
                            <option value="" disabled>Choose customer type</option>
                            {WHATSAPP_ORDER_CUSTOMER_KINDS.map((kind) => <option key={kind} value={kind}>{kindLabels[kind]}</option>)}
                          </select>
                        </label>
                      )}
                      <label className="grid gap-1 sm:col-span-2">Product reference
                        <input name="productReference" required maxLength={500} className={fieldClass} placeholder="Enter a verified name or known reference" />
                      </label>
                      <SubmitButton label="Confirm review and close" />
                    </form>
                    <form action={reviewWhatsAppRequestAction} className="mt-2">
                      <input type="hidden" name="id" value={request.id} />
                      <input type="hidden" name="expectedVersion" value={request.recordVersion} />
                      <input type="hidden" name="decision" value="closed" />
                      <SubmitButton label="Close without confirmation" className="rounded border border-line px-3 py-2 text-sm disabled:opacity-60" />
                    </form>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
          {page > 1 || requests.length > PAGE_SIZE ? (
            <nav aria-label="WhatsApp request pages" className="mt-4 flex flex-wrap gap-4 text-sm text-leaf">
              {page > 1 ? <Link className="underline" href={requestPageHref(page - 1)}>Previous page</Link> : null}
              {requests.length > PAGE_SIZE ? <Link className="underline" href={requestPageHref(page + 1)}>Next page</Link> : null}
            </nav>
          ) : null}
        </section>
      ) : null}
      <h2 id="external-order-references" className="mt-6 text-2xl font-semibold text-leaf">Order references</h2>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">A reference records what an external system says. Status stays requested until that source explicitly confirms the order. PLU does not reserve inventory.</p>
      {typeof params.error === "string" ? <p className="mt-4 rounded border border-line bg-porcelain px-3 py-2 text-sm">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
      {canWrite ? (
        <form action={recordOrderAction} className="mt-6 grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-2">
          <IdempotencyField />
          <label className="grid gap-1 text-sm">Source application<input name="sourceSystem" required className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">External order ID<input name="externalOrderId" required className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Department<input name="department" list="sales-departments" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Customer ID<input name="customerId" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Lead ID<input name="leadId" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Order date<input name="orderDate" type="date" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Authorized value<input name="authorizedValue" inputMode="decimal" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Execution status<input name="executionStatus" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Invoice reference<input name="invoiceReference" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Source version<input name="sourceVersion" className="rounded border border-line px-3 py-2" /></label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="authoritative" value="1" /> This response is authoritative</label>
          <label className="grid gap-1 text-sm">Status
            <select name="orderStatus" defaultValue="requested" className="rounded border border-line bg-white px-3 py-2">
              <option value="requested">Requested</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="confirmed">Confirmed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          <div className="sm:col-span-2"><SubmitButton label="Save reference" /></div>
          <datalist id="sales-departments">{overview.departments.map((department) => <option key={department.id} value={department.name} />)}</datalist>
        </form>
      ) : null}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead><tr className="border-b border-line text-ink/60"><th className="py-2">Source</th><th>Order</th><th>Department</th><th>Status</th><th>Authoritative</th><th>Invoice reference</th></tr></thead>
          <tbody>
            {rows.length === 0 ? <tr><td className="py-6 text-ink/60" colSpan={6}>No order references in this view.</td></tr> : rows.map((row) => (
              <tr key={row.id} className="border-b border-line/70">
                <td className="py-2">{row.sourceSystem}</td>
                <td>{row.externalOrderId}</td>
                <td>{row.department}</td>
                <td>{row.orderStatus}</td>
                <td>{row.authoritative ? "Yes" : "No"}</td>
                <td>{row.invoiceReference}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
