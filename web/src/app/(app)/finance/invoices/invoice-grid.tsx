"use client";

import { getCoreRowModel, useReactTable, type VisibilityState } from "@tanstack/react-table";
import Link from "next/link";
import { useMemo, useState } from "react";
import { saveCostsAction } from "@/app/actions";
import { DirtyWatcher } from "@/components/dirty-watcher";
import { SubmitButton } from "@/components/submit-button";
import { displayFieldText } from "@/lib/field-display";
import { formatDecimal } from "@/lib/format";
import { type PresentedColumn } from "@/lib/invoice-columns";

export type GridRow = {
  id: string;
  department: string;
  invoiceNumber: string;
  leadId: string | null;
  orderDate: string | null;
  subtotal: string | null;
  totalDiscount: string | null;
  deliveryCustomerCharge: string | null;
  amount: string | null;
  materialPackagingCost: string | null;
  osossProvisionalNetProfit: string | null;
  osossCustomerId: string | null;
  actualDeliveryExpense: string | null;
  otherDirectExpenses: string | null;
  duplicateCount: string | null;
  calculatedGp: string | null;
  exceptionStatus: string | null;
  recordVersion: number;
  values: Record<string, string>;
  versions: Record<string, number>;
};

const kindClass: Record<PresentedColumn["kind"], string> = {
  imported: "bg-white",
  calculated: "bg-calc",
  manual: "bg-manual",
  reference: "bg-white",
  context: "bg-white",
};

const kindLabel: Record<PresentedColumn["kind"], string> = {
  imported: "Imported",
  calculated: "Calculated",
  manual: "Manual",
  reference: "Reference",
  context: "Context",
};

export function InvoiceGrid({ rows, presentation }: { rows: GridRow[]; presentation: PresentedColumn[] }) {
  const [visibility, setVisibility] = useState<VisibilityState>({});
  const columns = useMemo(
    () =>
      presentation.map((column) => ({
        id: column.key,
        accessorKey: column.key,
        header: column.label,
      })),
    [presentation],
  );
  const table = useReactTable({
    data: rows,
    columns,
    state: { columnVisibility: visibility },
    onColumnVisibilityChange: setVisibility,
    getCoreRowModel: getCoreRowModel(),
  });
  const visible = new Set(table.getVisibleLeafColumns().map((column) => column.id));
  const shown = presentation.filter((column) => visible.has(column.key));

  return (
    <div>
      <details className="mb-3 rounded-lg border border-line bg-white p-3 text-sm">
        <summary className="cursor-pointer font-medium">Choose visible columns</summary>
        <p className="mt-1 text-xs text-ink/60">Horizontal = invoice rows. Vertical = fields. Toggle what you need for review; this does not delete data.</p>
        <div className="mt-2 flex flex-wrap gap-3">
          {table.getAllLeafColumns().map((column) => (
            <label key={column.id} className="flex items-center gap-2 rounded-md bg-porcelain px-2 py-1">
              <input type="checkbox" checked={column.getIsVisible()} onChange={column.getToggleVisibilityHandler()} />
              {presentation.find((item) => item.key === column.id)?.label}
            </label>
          ))}
        </div>
      </details>
      <div className="overflow-auto rounded-lg border border-line bg-surface">
        <table className="min-w-[1400px] border-collapse text-sm">
          <thead>
            <tr>
              <th className="sticky start-0 z-10 border-b border-line bg-porcelain px-3 py-2 text-start font-medium">Open</th>
              {shown.map((column) => (
                <th key={column.fieldKey} className={`border-b border-line px-3 py-2 text-start font-medium ${kindClass[column.kind]}`}>
                  <span className="block text-[11px] text-ink/60">{kindLabel[column.kind]}</span>
                  {column.label}
                </th>
              ))}
              <th className="border-b border-line bg-manual px-3 py-2 text-start font-medium">Save</th>
            </tr>
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => {
              const invoice = row.original;
              return (
                <tr key={invoice.id} className="border-b border-line/80">
                  <td className="sticky start-0 z-10 bg-porcelain px-2 py-1">
                    <Link
                      href={`/finance/invoices/${invoice.id}`}
                      className="rounded border border-line bg-white px-2 py-1 text-xs text-leaf hover:border-leaf"
                      title={`Open ${invoice.invoiceNumber}`}
                    >
                      Details
                    </Link>
                  </td>
                  {shown.map((column) => (
                    <td key={column.fieldKey} className={`px-2 py-1 ${kindClass[column.kind]}`}>
                      <Cell column={column} invoice={invoice} />
                    </td>
                  ))}
                  <td className="bg-manual px-2 py-1">
                    <form id={`costs-${invoice.id}`} action={saveCostsAction}>
                      <DirtyWatcher />
                      <input type="hidden" name="invoiceId" value={invoice.id} />
                      <input type="hidden" name="expectedVersion" value={invoice.recordVersion} />
                      {Object.entries(invoice.versions).map(([fieldId, version]) => (
                        <input key={fieldId} type="hidden" name={`version:${fieldId}`} value={version} />
                      ))}
                      {shown.some((column) => column.fieldKey === "actual_delivery_expense" && column.editable) ? null : (
                        <input type="hidden" name="actualDeliveryExpense" value={formatDecimal(invoice.actualDeliveryExpense)} />
                      )}
                      {shown.some((column) => column.fieldKey === "other_direct_expenses" && column.editable) ? null : (
                        <input type="hidden" name="otherDirectExpenses" value={formatDecimal(invoice.otherDirectExpenses)} />
                      )}
                      <SubmitButton label="Save" pendingLabel="Saving" />
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Cell({ column, invoice }: { column: PresentedColumn; invoice: GridRow }) {
  if (column.editable && column.storage === "ledger") {
    return (
      <input
        form={`costs-${invoice.id}`}
        name={ledgerInputName(column.fieldKey)}
        dir="ltr"
        defaultValue={formatDecimal(ledgerRaw(invoice, column.key))}
        aria-label={`${column.label} for ${invoice.invoiceNumber}`}
        className="w-28 rounded border border-leaf/40 bg-white px-2 py-1 text-end"
      />
    );
  }
  if (column.editable && column.storage === "value") {
    return <ValueEditor column={column} invoice={invoice} />;
  }
  const raw = column.storage === "ledger" ? ledgerText(invoice, column) : (invoice.values[column.fieldKey] ?? "");
  const text = column.storage === "value" ? displayFieldText(column.dataType, raw) : raw;
  return (
    <span
      dir={column.numeric ? "ltr" : undefined}
      aria-label={`${column.label} for ${invoice.invoiceNumber}`}
      className={`block px-1 py-1 ${column.numeric ? "text-end" : "text-start"}`}
    >
      {column.fieldKey === "exception_status" ? <StatusText value={invoice.exceptionStatus} /> : text}
    </span>
  );
}

function ValueEditor({ column, invoice }: { column: PresentedColumn; invoice: GridRow }) {
  const name = `value:${column.id}`;
  const raw = invoice.values[column.fieldKey] ?? "";
  const label = `${column.label} for ${invoice.invoiceNumber}`;
  const control = "w-full min-w-28 rounded border border-leaf/40 bg-white px-2 py-1";
  if (column.dataType === "long_text") {
    return <textarea form={`costs-${invoice.id}`} name={name} aria-label={label} defaultValue={raw} rows={2} className={control} />;
  }
  if (column.dataType === "boolean") {
    return (
      <select form={`costs-${invoice.id}`} name={name} aria-label={label} defaultValue={raw} className={control}>
        <option value="">{column.required ? "Choose" : ""}</option>
        <option value="true">Yes</option>
        <option value="false">No</option>
      </select>
    );
  }
  if (column.dataType === "single_select") {
    return (
      <select form={`costs-${invoice.id}`} name={name} aria-label={label} defaultValue={raw} className={control}>
        <option value="">{column.required ? "Choose" : ""}</option>
        {column.options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    );
  }
  if (column.dataType === "multi_select") {
    const selected = new Set(raw.split(",").map((item) => item.trim()).filter(Boolean));
    return (
      <fieldset form={`costs-${invoice.id}`} aria-label={label} className="grid gap-1">
        <input form={`costs-${invoice.id}`} type="hidden" name={name} value="" />
        {column.options.map((option) => (
          <label key={option} className="flex items-center gap-2">
            <input form={`costs-${invoice.id}`} type="checkbox" name={name} value={option} defaultChecked={selected.has(option)} />
            {option}
          </label>
        ))}
      </fieldset>
    );
  }
  if (column.dataType === "date") {
    return <input form={`costs-${invoice.id}`} type="date" name={name} aria-label={label} defaultValue={raw} className={control} />;
  }
  return (
    <input
      form={`costs-${invoice.id}`}
      name={name}
      aria-label={label}
      dir={column.numeric ? "ltr" : undefined}
      defaultValue={raw}
      placeholder={column.defaultText || undefined}
      className={`${control} ${column.numeric ? "text-end" : ""}`}
    />
  );
}

function ledgerInputName(fieldKey: string) {
  return fieldKey === "actual_delivery_expense" ? "actualDeliveryExpense" : "otherDirectExpenses";
}

function ledgerRaw(invoice: GridRow, key: string) {
  const value = invoice[key as keyof GridRow];
  return typeof value === "string" ? value : null;
}

function ledgerText(invoice: GridRow, column: PresentedColumn) {
  if (column.fieldKey === "duplicate_count") return formatDecimal(invoice.duplicateCount);
  if (column.fieldKey === "calculated_gp") return formatDecimal(invoice.calculatedGp);
  if (column.fieldKey === "exception_status") return invoice.exceptionStatus ?? "";
  const raw = ledgerRaw(invoice, column.key);
  return column.numeric ? formatDecimal(raw) : (raw ?? "");
}

function StatusText({ value }: { value: string | null }) {
  const tone =
    value === "READY"
      ? "text-leaf-deep"
      : value === "DUPLICATE INVOICE"
        ? "text-amber"
        : value === "NEGATIVE GP — REVIEW"
          ? "text-danger"
          : "text-ink";
  return <span className={tone}>{value ?? ""}</span>;
}
