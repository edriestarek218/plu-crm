"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

const STATUSES = [
  "READY",
  "DUPLICATE INVOICE",
  "MISSING LEAD ID",
  "INCOMPLETE DIRECT COSTS",
  "NEGATIVE GP — REVIEW",
];

type Props = {
  q?: string;
  department?: string;
  status?: string;
  sort?: string;
  dir?: string;
  canImport?: boolean;
  canExport?: boolean;
};

export function InvoiceToolbar({ q = "", department = "", status = "", sort = "invoice_number", dir = "asc", canImport, canExport }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [openColumnsHint, setOpenColumnsHint] = useState(false);

  function push(next: Record<string, string>) {
    const params = new URLSearchParams();
    const merged = { q, department, status, sort, dir, ...next };
    for (const [key, value] of Object.entries(merged)) {
      if (value) params.set(key, value);
    }
    startTransition(() => router.push(`/finance/invoices?${params.toString()}`));
  }

  return (
    <div className="mb-4 grid gap-3 rounded-xl border border-line bg-porcelain/80 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          defaultValue={q}
          placeholder="Search invoice or lead"
          className="min-w-[180px] flex-1 rounded-md border border-line bg-white px-3 py-2 text-sm"
          onKeyDown={(event) => {
            if (event.key === "Enter") push({ q: (event.target as HTMLInputElement).value.trim() });
          }}
          aria-label="Search invoices"
        />
        {(["", "Flowers", "Events"] as const).map((value) => (
          <button
            key={value || "all"}
            type="button"
            disabled={pending}
            onClick={() => push({ department: value })}
            className={`rounded-md px-3 py-2 text-sm ${department === value ? "bg-leaf text-white" : "bg-white text-ink border border-line"}`}
          >
            {value || "All"}
          </button>
        ))}
        <select
          value={status}
          aria-label="Status filter"
          className="rounded-md border border-line bg-white px-3 py-2 text-sm"
          onChange={(event) => push({ status: event.target.value })}
        >
          <option value="">Any status</option>
          {STATUSES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select
          value={`${sort}:${dir}`}
          aria-label="Sort"
          className="rounded-md border border-line bg-white px-3 py-2 text-sm"
          onChange={(event) => {
            const [nextSort, nextDir] = event.target.value.split(":");
            push({ sort: nextSort, dir: nextDir });
          }}
        >
          <option value="invoice_number:asc">Invoice ↑</option>
          <option value="invoice_number:desc">Invoice ↓</option>
          <option value="order_date:desc">Order date ↓</option>
          <option value="order_date:asc">Order date ↑</option>
          <option value="amount:desc">Amount ↓</option>
          <option value="amount:asc">Amount ↑</option>
          <option value="exception_status:asc">Status</option>
          <option value="calculated_gp:desc">GP ↓</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {canExport ? (
          <>
            <a className="rounded-md bg-leaf px-3 py-2 text-sm text-white" href={`/finance/invoices/export?${new URLSearchParams({ q, department, status, sort, dir }).toString()}`}>
              Export CSV
            </a>
            <a className="rounded-md border border-line bg-white px-3 py-2 text-sm" href={`/finance/invoices/excel?${new URLSearchParams({ q, department, status, sort, dir }).toString()}`}>
              Export Excel
            </a>
          </>
        ) : null}
        <button type="button" className="rounded-md border border-line bg-white px-3 py-2 text-sm" onClick={() => setOpenColumnsHint((value) => !value)}>
          Columns
        </button>
        <Link href="/studio/columns" className="rounded-md border border-line bg-white px-3 py-2 text-sm">
          Add column
        </Link>
        {canImport ? (
          <button
            type="button"
            className="rounded-md border border-dashed border-leaf px-3 py-2 text-sm text-leaf"
            onClick={() => {
              const input = document.getElementById("invoice-import-file");
              input?.scrollIntoView({ block: "center" });
              if (input instanceof HTMLInputElement) input.click();
            }}
          >
            Choose workbook
          </button>
        ) : null}
        {pending ? <span className="text-xs text-ink/50">Updating…</span> : null}
      </div>
      {openColumnsHint ? (
        <p className="text-xs text-ink/65">Use “Choose visible columns” above the grid to show or hide fields for this session. “Add column” opens Column Manager for permanent fields.</p>
      ) : null}
    </div>
  );
}
