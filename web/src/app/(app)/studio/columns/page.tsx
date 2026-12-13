import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { changeColumnTypeAction, createColumnAction, createDatasetAction, moveColumnAction, updateColumnAction } from "@/app/actions";
import { FIELD_VALUE_TYPES, ROLE_CODES, fieldTypeLabel } from "@/lib/field-types";
import { RESERVED_FIELD_KEYS } from "@/lib/import-headers";
import { presentOperationalColumns, type CatalogField } from "@/lib/invoice-columns";
import { displayFieldText } from "@/lib/field-display";
import { formatDecimal } from "@/lib/format";
import { getSession, canManageStudio, canSeeFinance } from "@/server/auth";
import { columnConfiguration, fieldUsage } from "@/server/columns";
import { currentDb, withTenant } from "@/server/tenant";
import { fieldValues } from "@/server/db/schema";
import { listInvoices } from "@/server/invoices";

const LEDGER_VALUE: Record<string, string> = {
  department: "department",
  invoiceNumber: "invoiceNumber",
  leadId: "leadId",
  orderDate: "orderDate",
  subtotal: "subtotal",
  totalDiscount: "totalDiscount",
  deliveryCustomerCharge: "deliveryCustomerCharge",
  amount: "amount",
  materialPackagingCost: "materialPackagingCost",
  osossProvisionalNetProfit: "osossProvisionalNetProfit",
  osossCustomerId: "osossCustomerId",
  actualDeliveryExpense: "actualDeliveryExpense",
  otherDirectExpenses: "otherDirectExpenses",
  duplicateCount: "duplicateCount",
  calculatedGp: "calculatedGp",
  exceptionStatus: "exceptionStatus",
};

export default async function ColumnsPage({
  searchParams,
}: {
  searchParams: Promise<{ dataset?: string; field?: string; q?: string; error?: string; saved?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canManageStudio(session)) redirect("/denied");
  const params = await searchParams;
  const arabic = (await cookies()).get("plu_dir")?.value === "rtl";
  const config = await columnConfiguration(session, params.dataset || "sales_invoice");
  if (!config.ok) redirect("/denied");
  const dataset = "dataset" in config ? config.dataset : undefined;
  const fieldRows = config.fields ?? [];
  const query = (params.q ?? "").trim().toLowerCase();
  const visible = fieldRows.filter((field) => {
    const haystack = `${field.label} ${field.labelAr} ${field.key}`.toLowerCase();
    return !query || haystack.includes(query);
  });
  const selected = fieldRows.find((field) => field.id === params.field) ?? visible[0] ?? null;
  const usage = selected ? await withTenant(session, () => fieldUsage(selected.key)) : null;
  const grants = config.permissions.filter((item) => item.fieldId === selected?.id);
  const ledger = dataset?.key === "sales_invoice" && canSeeFinance(session) ? await listInvoices(session, { page: 1 }) : null;
  const previewRows = (ledger?.rows ?? []).slice(0, 5);
  const catalog: CatalogField[] = fieldRows.map((field) => ({
    ...field,
    options: field.options ?? [],
    permissions: config.permissions
      .filter((item) => item.fieldId === field.id)
      .map((item) => ({ roleCode: item.roleCode, canRead: item.canRead, canWrite: item.canWrite })),
  }));
  const previewFields = presentOperationalColumns(catalog, session.roles, { arabic });
  const valueFields = previewFields.filter((column) => column.storage === "value");
  const extraValues = valueFields.length && previewRows.length
    ? await withTenant(session, () =>
        currentDb()
          .select()
          .from(fieldValues)
          .where(
            and(
              inArray(fieldValues.fieldId, valueFields.map((field) => field.id)),
              inArray(fieldValues.recordId, previewRows.map((row) => row.invoice.id)),
            ),
          ),
      )
    : [];
  const revisions = (config.revisions ?? [])
    .filter((item) => item.fieldId === selected?.id)
    .slice(-8)
    .reverse();

  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Configuration</p>
      <h1 className="mt-1 font-[family-name:var(--font-display)] text-4xl text-leaf">Column manager</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        One catalog configures every dataset. Labels can change in English or Arabic. The internal key stays, so a published equation keeps reading the same field. Archiving hides a column from the grid and leaves its stored values in place.
      </p>
      {params.error ? <p className="mt-4 rounded-md border border-danger/30 bg-porcelain px-3 py-2 text-sm text-danger">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Configuration saved.</p> : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <section className="grid content-start gap-4">
          <form className="grid gap-2 rounded-lg border border-line bg-porcelain p-3 text-sm" action="/studio/columns" autoComplete="off">
            <label className="grid gap-1">
              Dataset
              <select name="dataset" defaultValue={dataset?.key ?? ""} className="rounded-md border border-line bg-white px-2 py-2">
                {config.datasets.map((item) => (
                  <option key={item.id} value={item.key}>
                    {arabic && item.nameAr ? item.nameAr : item.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="w-fit rounded-md bg-leaf px-3 py-2 text-porcelain" type="submit">
              Open dataset
            </button>
          </form>
          <form className="grid gap-2 text-sm" action="/studio/columns">
            <input type="hidden" name="dataset" value={dataset?.key ?? ""} />
            <label className="grid gap-1">
              Search columns
              <input name="q" defaultValue={params.q ?? ""} className="rounded-md border border-line bg-white px-2 py-2" />
            </label>
            <button className="w-fit rounded-md border border-line bg-porcelain px-3 py-2" type="submit">
              Search
            </button>
          </form>
          <ul className="grid gap-1">
            {visible.map((field) => (
              <li key={field.id}>
                <Link
                  href={`/studio/columns?dataset=${dataset?.key ?? ""}&field=${field.id}`}
                  className={`block rounded-md px-3 py-2 text-sm ${selected?.id === field.id ? "bg-leaf text-porcelain" : "bg-porcelain text-ink"}`}
                  data-field-key={field.key}
                >
                  <span className="block font-medium">{arabic && field.labelAr ? field.labelAr : field.label}</span>
                  <span className={`text-xs ${selected?.id === field.id ? "text-gold" : "text-ink/60"}`}>
                    {fieldTypeLabel(field.dataType)} · {field.sourceKind}
                    {field.protected ? " · protected" : ""}
                    {field.hidden ? " · hidden" : ""}
                    {field.archived ? " · archived" : ""}
                  </span>
                </Link>
              </li>
            ))}
            {visible.length === 0 ? <li className="rounded-md bg-porcelain px-3 py-4 text-sm text-ink/70">No columns match this search.</li> : null}
          </ul>
        </section>

        <div className="grid gap-6">
          {selected && dataset ? (
            <section className="rounded-lg border border-line bg-porcelain p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-medium">{arabic && selected.labelAr ? selected.labelAr : selected.label}</h2>
                  <p className="text-xs text-ink/60">Key {selected.key}. This key is not renamed.</p>
                </div>
                <form key={`move-${selected.id}`} action={moveColumnAction} className="flex gap-2">
                  <input type="hidden" name="datasetKey" value={dataset.key} />
                  <input type="hidden" name="fieldId" value={selected.id} />
                  <button className="rounded-md border border-line px-3 py-1.5 text-sm" name="direction" value="up" type="submit">
                    Move earlier
                  </button>
                  <button className="rounded-md border border-line px-3 py-1.5 text-sm" name="direction" value="down" type="submit">
                    Move later
                  </button>
                </form>
              </div>
              <form key={selected.id} action={updateColumnAction} className="mt-4 grid gap-3 text-sm md:grid-cols-2" autoComplete="off">
                <input type="hidden" name="datasetKey" value={dataset.key} />
                <input type="hidden" name="fieldId" value={selected.id} />
                <label className="grid gap-1">
                  English label
                  <input name="label" defaultValue={selected.label} className="rounded-md border border-line bg-white px-2 py-2" />
                </label>
                <label className="grid gap-1">
                  Arabic label
                  <input name="labelAr" dir="rtl" defaultValue={selected.labelAr} className="rounded-md border border-line bg-white px-2 py-2" />
                </label>
                <label className="grid gap-1 md:col-span-2">
                  Description
                  <textarea name="description" defaultValue={selected.description} rows={2} className="rounded-md border border-line bg-white px-2 py-2" />
                </label>
                <label className="grid gap-1">
                  Display order
                  <input name="sortOrder" type="number" defaultValue={selected.sortOrder} className="rounded-md border border-line bg-white px-2 py-2" />
                </label>
                <label className="grid gap-1">
                  Default value
                  <input name="defaultText" defaultValue={selected.defaultText ?? ""} className="rounded-md border border-line bg-white px-2 py-2" />
                </label>
                <label className="grid gap-1 md:col-span-2">
                  Options, separated by commas
                  <input name="options" defaultValue={(selected.options ?? []).join(", ")} className="rounded-md border border-line bg-white px-2 py-2" />
                </label>
                <label className="grid gap-1">
                  Minimum
                  <input name="min" defaultValue={selected.validation?.min ?? ""} className="rounded-md border border-line bg-white px-2 py-2" />
                </label>
                <label className="grid gap-1">
                  Maximum
                  <input name="max" defaultValue={selected.validation?.max ?? ""} className="rounded-md border border-line bg-white px-2 py-2" />
                </label>
                <label className="grid gap-1">
                  Maximum length
                  <input name="maxLength" type="number" defaultValue={selected.validation?.maxLength ?? ""} className="rounded-md border border-line bg-white px-2 py-2" />
                </label>
                <label className="grid gap-1">
                  Validation pattern
                  <input name="pattern" defaultValue={selected.validation?.pattern ?? ""} className="rounded-md border border-line bg-white px-2 py-2" />
                </label>
                <label className="grid gap-1 md:col-span-2">
                  Referenced dataset key
                  <input name="referenceDatasetKey" defaultValue={selected.referenceDatasetKey ?? ""} className="rounded-md border border-line bg-white px-2 py-2" />
                </label>
                {RESERVED_FIELD_KEYS.has(selected.key) ? null : (
                  <label className="grid gap-1 md:col-span-2">
                    Spreadsheet header
                    <input
                      name="importHeader"
                      defaultValue={usage?.mappings.find((item) => item.sourceWorkbook === "explicit")?.sourceHeader ?? ""}
                      className="rounded-md border border-line bg-white px-2 py-2"
                    />
                    <span className="text-xs text-ink/60">Optional. A blank header leaves this column out of the workbook import. Original invoice headers stay as they are.</span>
                  </label>
                )}
                <div className="flex flex-wrap gap-4 md:col-span-2">
                  {selected.protected ? <input type="hidden" name="required" value="on" /> : null}
                  <label className="flex items-center gap-2">
                    <input name="required" type="checkbox" defaultChecked={selected.required} disabled={selected.protected} />
                    Required
                  </label>
                  <label className="flex items-center gap-2">
                    <input name="hidden" type="checkbox" defaultChecked={selected.hidden} disabled={selected.protected} />
                    Hidden
                  </label>
                  <label className="flex items-center gap-2">
                    <input name="archived" type="checkbox" defaultChecked={selected.archived} disabled={selected.protected} />
                    Archived
                  </label>
                  <label className="flex items-center gap-2">
                    <input name="readOnly" type="checkbox" defaultChecked={selected.readOnly} />
                    Read only
                  </label>
                </div>
                <fieldset className="grid gap-2 md:col-span-2">
                  <legend className="text-xs uppercase tracking-[0.12em] text-ink/55">Field access</legend>
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-sm">
                      <thead>
                        <tr className="text-xs text-ink/55">
                          <th className="py-1 text-start font-medium">Role</th>
                          <th className="py-1 text-start font-medium">Read</th>
                          <th className="py-1 text-start font-medium">Write</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ROLE_CODES.map((role) => {
                          const grant = grants.find((item) => item.roleCode === role);
                          const legacy = grants.length === 0;
                          const read = role === "owner" || grant?.canRead || (legacy && role === "finance");
                          const write = grant?.canWrite || (legacy && selected.sourceKind === "manual" && (role === "owner" || role === "finance"));
                          return (
                            <tr key={role}>
                              <td className="py-1">{role}</td>
                              <td>
                                <input name={`read_${role}`} type="checkbox" defaultChecked={Boolean(read)} />
                              </td>
                              <td>
                                <input name={`write_${role}`} type="checkbox" defaultChecked={Boolean(write)} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </fieldset>
                <button className="w-fit rounded-md bg-leaf px-3 py-2 text-porcelain" type="submit">
                  Save column
                </button>
              </form>
              <form key={`type-${selected.id}`} action={changeColumnTypeAction} className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4 text-sm">
                <input type="hidden" name="datasetKey" value={dataset.key} />
                <input type="hidden" name="fieldId" value={selected.id} />
                <label className="grid gap-1">
                  Change type
                  <select name="dataType" defaultValue={selected.dataType} className="rounded-md border border-line bg-white px-2 py-2">
                    {FIELD_VALUE_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {fieldTypeLabel(type)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2">
                  <input name="approvedMigration" type="checkbox" />
                  Approved safe migration
                </label>
                <button className="rounded-md border border-line px-3 py-2" type="submit">
                  Apply type
                </button>
              </form>
            </section>
          ) : (
            <p className="rounded-lg border border-line bg-porcelain px-4 py-6 text-sm">This dataset has no columns yet.</p>
          )}

          {selected && usage ? (
            <section className="rounded-lg border border-line bg-porcelain p-4 text-sm">
              <h2 className="font-medium">Dependencies</h2>
              <DependencyList title="Published and draft inputs" rows={usage.inputs.map((item) => `${item.formulaKey} (${item.formulaStatus}, ${item.versionStatus})`)} empty="No equation reads this key." />
              <DependencyList title="Calculated outputs" rows={usage.outputs.map((item) => `${item.formulaKey} (${item.formulaStatus})`)} empty="This key is not an equation output." />
              <DependencyList title="Import profiles" rows={usage.mappings.map((item) => `${item.sourceHeader} · column ${item.sourceColumn}`)} empty="No import profile maps this key." />
            </section>
          ) : null}

          <section className="rounded-lg border border-line bg-porcelain p-4">
            <h2 className="font-medium">Add a column</h2>
            <form action={createColumnAction} className="mt-3 grid gap-3 text-sm md:grid-cols-2" autoComplete="off">
              <input type="hidden" name="datasetKey" value={dataset?.key ?? "sales_invoice"} />
              <label className="grid gap-1">
                Key
                <input name="key" required className="rounded-md border border-line bg-white px-2 py-2" />
              </label>
              <label className="grid gap-1">
                English label
                <input name="label" required className="rounded-md border border-line bg-white px-2 py-2" />
              </label>
              <label className="grid gap-1">
                Arabic label
                <input name="labelAr" dir="rtl" className="rounded-md border border-line bg-white px-2 py-2" />
              </label>
              <label className="grid gap-1">
                Type
                <select name="dataType" className="rounded-md border border-line bg-white px-2 py-2">
                  {FIELD_VALUE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {fieldTypeLabel(type)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1">
                Kind
                <select name="sourceKind" className="rounded-md border border-line bg-white px-2 py-2">
                  <option value="manual">Manual</option>
                  <option value="imported">Imported</option>
                  <option value="reference">Reference</option>
                </select>
              </label>
              <label className="grid gap-1 md:col-span-2">
                Description
                <input name="description" className="rounded-md border border-line bg-white px-2 py-2" />
              </label>
              <label className="grid gap-1 md:col-span-2">
                Options, separated by commas
                <input name="options" className="rounded-md border border-line bg-white px-2 py-2" />
              </label>
              <label className="grid gap-1 md:col-span-2">
                Spreadsheet header
                <input name="importHeader" className="rounded-md border border-line bg-white px-2 py-2" />
              </label>
              <label className="flex items-center gap-2">
                <input name="required" type="checkbox" />
                Required
              </label>
              <input type="hidden" name="read_owner" value="on" />
              <input type="hidden" name="write_owner" value="on" />
              <button className="w-fit rounded-md bg-leaf px-3 py-2 text-porcelain md:col-span-2" type="submit">
                Add column
              </button>
            </form>
          </section>

          <section className="rounded-lg border border-line bg-porcelain p-4">
            <h2 className="font-medium">Define a dataset</h2>
            <p className="mt-1 text-sm text-ink/70">Customers, contacts, leads, tasks, and follow-ups already have operational pages. A new dataset key stays in configuration until a page is registered for it.</p>
            <form action={createDatasetAction} className="mt-3 grid gap-3 text-sm md:grid-cols-3">
              <label className="grid gap-1">
                Key
                <input name="key" required className="rounded-md border border-line bg-white px-2 py-2" />
              </label>
              <label className="grid gap-1">
                English name
                <input name="name" required className="rounded-md border border-line bg-white px-2 py-2" />
              </label>
              <label className="grid gap-1">
                Arabic name
                <input name="nameAr" dir="rtl" className="rounded-md border border-line bg-white px-2 py-2" />
              </label>
              <button className="w-fit rounded-md border border-line px-3 py-2 md:col-span-3" type="submit">
                Save dataset
              </button>
            </form>
          </section>
        </div>
      </div>

      <section className="mt-6 rounded-lg border border-line bg-porcelain p-4">
        <h2 className="font-medium">Operational grid preview</h2>
        {dataset?.key !== "sales_invoice" ? (
          <p className="mt-2 text-sm text-ink/70">{["customer", "contact", "lead", "task", "follow_up"].includes(dataset?.key ?? "") ? "This dataset is edited on its CRM page. The invoice grid is the only preview stored here." : "This dataset is configuration only. It has no operational page and no rows are invented for it."}</p>
        ) : previewRows.length === 0 ? (
          <p className="mt-3 rounded-md border border-dashed border-line px-4 py-8 text-sm text-ink/70">No invoice rows are stored for this organization. The count is zero.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[40rem] text-start text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-ink/55">
                  {previewFields.map((column) => (
                    <th key={column.fieldKey} className="px-2 py-2 text-start font-medium">
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row) => (
                  <tr key={row.invoice.id} className="border-b border-line/70">
                    {previewFields.map((column) => {
                      if (column.storage === "value") {
                        const stored = extraValues.find((item) => item.fieldId === column.id && item.recordId === row.invoice.id);
                        return <td key={column.fieldKey} className="px-2 py-2">{stored ? displayStored(stored, column.dataType) : ""}</td>;
                      }
                      return (
                        <td key={column.fieldKey} className="px-2 py-2">
                          {ledgerCell(row, column.key)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-6 rounded-lg border border-line bg-porcelain p-4">
        <h2 className="font-medium">Configuration history</h2>
        {revisions.length === 0 ? (
          <p className="mt-2 text-sm text-ink/70">No configuration changes are recorded for this column yet.</p>
        ) : (
          <ul className="mt-3 grid gap-2 text-sm">
            {revisions.map((revision) => (
              <li key={revision.id} className="border-b border-line/70 pb-2">
                <span className="font-medium">{revision.action}</span>
                <span className="text-ink/60"> · {revision.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function DependencyList({ title, rows, empty }: { title: string; rows: string[]; empty: string }) {
  return (
    <div className="mt-3">
      <h3 className="text-xs uppercase tracking-[0.12em] text-ink/55">{title}</h3>
      {rows.length === 0 ? <p className="mt-1 text-ink/70">{empty}</p> : <ul className="mt-1 list-disc ps-5">{rows.map((row) => <li key={row}>{row}</li>)}</ul>}
    </div>
  );
}

function ledgerCell(row: Awaited<ReturnType<typeof listInvoices>>["rows"][number], key: string) {
  if (key === "duplicateCount") return formatDecimal(row.duplicateCount);
  if (key === "calculatedGp") return formatDecimal(row.calculatedGp);
  if (key === "exceptionStatus") return row.exceptionStatus ?? "";
  const invoiceKey = LEDGER_VALUE[key] as keyof typeof row.invoice;
  const value = row.invoice[invoiceKey];
  if (value === null || value === undefined) return "";
  if (typeof value === "string" && /^-?\d+\.\d+$/.test(value)) return formatDecimal(value);
  return String(value);
}

function displayStored(row: typeof fieldValues.$inferSelect, dataType: string) {
  const raw =
    row.valueText ??
    row.valueLongText ??
    (row.valueInteger !== null ? String(row.valueInteger) : null) ??
    row.valueDecimal ??
    (row.valueBoolean === null ? null : row.valueBoolean ? "true" : "false") ??
    row.valueDate ??
    (row.valueTimestamp ? row.valueTimestamp.toISOString() : null) ??
    (row.valueOptions ? row.valueOptions.join(",") : null);
  return displayFieldText(dataType, raw);
}
