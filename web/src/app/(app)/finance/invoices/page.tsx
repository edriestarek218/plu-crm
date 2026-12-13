import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { commitImportAction, importAction } from "@/app/actions";
import { FinanceNav } from "@/components/finance-nav";
import { IdempotencyField } from "@/components/idempotency-field";
import { InvoiceToolbar } from "@/components/invoice-toolbar";
import { hasGrant, omitConfidentialFinanceColumns } from "@/server/access";
import { canSeeFinance, getSession } from "@/server/auth";
import { loadOperationalInvoiceColumns } from "@/server/columns";
import { currentDb, withTenant } from "@/server/tenant";
import { importBatchRows, importBatches, pageConfigs } from "@/server/db/schema";
import { crossDepartmentInvoiceReviews, listInvoices } from "@/server/invoices";
import { InvoiceGrid, type GridRow } from "./invoice-grid";

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canSeeFinance(session)) redirect("/denied");
  const params = await searchParams;
  const currentPath = `/finance/invoices${params.department ? `?department=${params.department}` : ""}`;
  const result = await listInvoices(session, {
    q: params.q,
    department: params.department,
    status: params.status,
    sort: params.sort,
    dir: params.dir,
    page: params.page ? Number(params.page) : 1,
  });
  const [pageConfig] = await withTenant(session, () =>
    currentDb().select().from(pageConfigs).where(eq(pageConfigs.pageKey, "finance.sales-invoices")).limit(1),
  );
  const pageTitle = pageConfig?.title ?? "Invoice ledger";
  const arabic = (await cookies()).get("plu_dir")?.value === "rtl";
  const operational = await loadOperationalInvoiceColumns(
    session,
    result.rows.map((row) => row.invoice.id),
    { arabic },
  );
  const presentation = omitConfidentialFinanceColumns(session, operational.columns);
  const reviews = await crossDepartmentInvoiceReviews(session);
  const rows: GridRow[] = result.rows.map((row) => ({
    id: row.invoice.id,
    department: row.invoice.department,
    invoiceNumber: row.invoice.invoiceNumber,
    leadId: row.invoice.leadId,
    orderDate: row.invoice.orderDate,
    subtotal: row.invoice.subtotal,
    totalDiscount: row.invoice.totalDiscount,
    deliveryCustomerCharge: row.invoice.deliveryCustomerCharge,
    amount: row.invoice.amount,
    materialPackagingCost: row.invoice.materialPackagingCost,
    osossProvisionalNetProfit: row.invoice.osossProvisionalNetProfit,
    osossCustomerId: row.invoice.osossCustomerId,
    actualDeliveryExpense: row.invoice.actualDeliveryExpense,
    otherDirectExpenses: row.invoice.otherDirectExpenses,
    duplicateCount: row.duplicateCount,
    calculatedGp: row.calculatedGp,
    exceptionStatus: row.exceptionStatus,
    recordVersion: row.invoice.recordVersion,
    values: operational.values[row.invoice.id] ?? {},
    versions: operational.versions[row.invoice.id] ?? {},
  }));
  const batchId = params.batch;
  const batch = batchId
    ? await withTenant(session, () => currentDb().select().from(importBatches).where(eq(importBatches.id, batchId)).limit(1))
    : [];
  const staged = batchId
    ? await withTenant(session, () => currentDb().select().from(importBatchRows).where(eq(importBatchRows.batchId, batchId)))
    : [];

  return (
    <main>
      <FinanceNav current={currentPath} />
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl text-leaf">{pageTitle}</h1>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-ink/75">
            One shared ledger for Flowers and Events. Rows are horizontal invoices; columns are fields (imported, calculated, or manual). Chocolate product lines are a separate list under the ledger tabs — they are not invoice GP.
          </p>
        </div>
        <p className="text-sm text-ink/60">
          {result.total.toLocaleString("en-US")} invoices · page {result.page}/{result.pageCount}
        </p>
      </div>
      {params.error ? <p className="mb-3 rounded-md bg-white px-3 py-2 text-sm text-danger">{params.error}</p> : null}
      {params.saved ? <p className="mb-3 text-sm text-leaf-deep">Costs saved. Gross profit was recalculated.</p> : null}
      {result.total === 0 ? (
        <p className="mb-3 rounded-md border border-dashed border-line bg-porcelain px-4 py-6 text-sm text-ink/75">
          No invoice rows yet. Upload a Flowers or Events workbook below.
        </p>
      ) : null}
      {reviews.length ? (
        <p className="mb-3 rounded-md border border-line bg-surface px-3 py-2 text-sm">
          Cross-department review: {reviews.map((item) => item.invoiceNumber).join(", ")} appears in more than one department.
        </p>
      ) : null}

      <InvoiceToolbar
        q={params.q}
        department={params.department}
        status={params.status}
        sort={params.sort}
        dir={params.dir}
        canImport={hasGrant(session, "import", "commit")}
        canExport={hasGrant(session, "finance.invoices", "export")}
      />

      <InvoiceGrid rows={rows} presentation={presentation} />
      <div className="mt-3 flex gap-3 text-sm">
        {result.page > 1 ? <Link href={pageHref(params, result.page - 1)}>Previous</Link> : null}
        {result.page < result.pageCount ? <Link href={pageHref(params, result.page + 1)}>Next</Link> : null}
      </div>

      {hasGrant(session, "import", "commit") ? (
        <section className="mt-8 max-w-3xl rounded-xl border border-line bg-surface p-4">
          <h2 className="text-lg font-medium">Upload workbook</h2>
          <p className="mt-1 text-sm leading-6 text-ink/75">
            Choose department, pick an `.xlsx`, preview, then commit. Calculated columns in the file are ignored and recalculated here.
          </p>
          <form id="invoice-import-form" action={importAction} className="mt-4 flex flex-wrap items-end gap-3 text-sm">
            <label className="grid gap-1">
              Department
              <select name="department" className="rounded-md border border-line bg-white px-3 py-2">
                <option>Flowers</option>
                <option>Events</option>
              </select>
            </label>
            <label className="grid gap-1">
              Workbook
              <input id="invoice-import-file" name="file" type="file" accept=".xlsx" required className="text-sm" />
            </label>
            <button className="rounded-md bg-leaf px-3 py-2 text-white" type="submit">
              Preview import
            </button>
          </form>
          {batch[0] ? (
            <div className="mt-4">
              <p className="text-sm">
                {batch[0].fileName} · {batch[0].department} · {batch[0].status}
              </p>
              <ul className="mt-2 max-h-48 overflow-auto text-sm">
                {staged.map((row) => {
                  const payload = row.payload as { invoiceNumber?: string };
                  const errors = row.errors as string[];
                  return (
                    <li key={row.id}>
                      Row {row.sourceRow}: {payload.invoiceNumber || "(blank)"}
                      {row.duplicateInFile ? " · duplicate in file" : ""}
                      {row.existingCount === 1 ? " · will update" : ""}
                      {row.existingCount > 1 ? " · ambiguous match" : ""}
                      {errors.length ? ` · ${errors.join(" ")}` : ""}
                    </li>
                  );
                })}
              </ul>
              {batch[0].status === "staging" ? (
                <form action={commitImportAction} className="mt-3">
                  <IdempotencyField />
                  <input type="hidden" name="batchId" value={batch[0].id} />
                  <button className="rounded-md bg-leaf px-3 py-2 text-sm text-white" type="submit">
                    Commit import
                  </button>
                </form>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}

function pageHref(params: Record<string, string | undefined>, page: number) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value && key !== "page") search.set(key, value);
  }
  search.set("page", String(page));
  return `/finance/invoices?${search.toString()}`;
}
