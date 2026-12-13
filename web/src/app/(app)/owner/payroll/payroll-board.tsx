"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateOwnerPayrollAction } from "@/app/owner-actions";

export type PayrollRow = {
  id: string;
  periodMonth: string;
  department: string;
  employeeName: string;
  roleLabel: string;
  salaryPayable: string | null;
  approvedAdditions: string | null;
  approvedDeductions: string | null;
  salesVariablePay: string | null;
  backendBonus: string | null;
  finalPayroll: string | null;
  monthLocked: string;
  incentiveVerified: string;
  ownerApproval: string;
  payrollStatus: string;
  transferDate: string | null;
  transferReference: string;
  notes: string;
  recordVersion: number;
};

type MonthStat = { month: string; total: number; withSalary: number; ready: number };

function money(value: string | null) {
  if (value === null || value === "") return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  return n.toLocaleString("en-EG", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function statusTone(status: string) {
  if (status.includes("TRANSFER RECORDED")) return "bg-leaf/15 text-leaf";
  if (status.includes("APPROVED")) return "bg-amber-100 text-amber-900";
  if (status.includes("MISSING") || status.includes("NOT")) return "bg-rose-50 text-rose-800";
  return "bg-porcelain text-ink/70";
}

export function PayrollBoard({
  months,
  selectedMonth,
  rows,
  department,
  status,
  q,
}: {
  months: MonthStat[];
  selectedMonth: string;
  rows: PayrollRow[];
  department?: string;
  status?: string;
  q?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<PayrollRow | null>(null);
  const departments = useMemo(
    () => [...new Set(rows.map((row) => row.department))].sort((a, b) => a.localeCompare(b)),
    [rows],
  );

  function go(next: Record<string, string | undefined>) {
    const params = new URLSearchParams();
    const merged = {
      month: selectedMonth,
      department: department ?? "",
      status: status ?? "",
      q: q ?? "",
      ...next,
    };
    for (const [key, value] of Object.entries(merged)) {
      if (value) params.set(key, value);
    }
    startTransition(() => router.push(`/owner/payroll?${params.toString()}`));
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        {months.map((item) => {
          const active = item.month === selectedMonth;
          const label = item.month.slice(0, 7);
          return (
            <button
              key={item.month}
              type="button"
              disabled={pending}
              onClick={() => go({ month: item.month })}
              className={`rounded-lg px-3 py-2 text-start text-sm ${active ? "bg-leaf text-white" : "border border-line bg-white text-ink"}`}
            >
              <span className="block font-medium">{label}</span>
              <span className={`block text-[11px] ${active ? "text-white/80" : "text-ink/55"}`}>
                {item.withSalary}/{item.total} salary · {item.ready} ready
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-porcelain/70 p-3">
        <input
          defaultValue={q ?? ""}
          placeholder="Employee"
          className="rounded-md border border-line bg-white px-3 py-2 text-sm"
          onKeyDown={(event) => {
            if (event.key === "Enter") go({ q: (event.target as HTMLInputElement).value.trim() });
          }}
        />
        <select
          value={department ?? ""}
          className="rounded-md border border-line bg-white px-3 py-2 text-sm"
          onChange={(event) => go({ department: event.target.value })}
          aria-label="Department"
        >
          <option value="">All departments</option>
          {departments.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select
          value={status ?? ""}
          className="rounded-md border border-line bg-white px-3 py-2 text-sm"
          onChange={(event) => go({ status: event.target.value })}
          aria-label="Status"
        >
          <option value="">Any status</option>
          {[
            "SALARY PAYABLE MISSING",
            "MONTH NOT LOCKED",
            "INCENTIVE NOT VERIFIED",
            "APPROVED - NOT TRANSFERRED",
            "TRANSFER REFERENCE MISSING",
            "TRANSFER RECORDED",
          ].map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <Link href="/owner/month-end" className="rounded-md border border-line bg-white px-3 py-2 text-sm">
          Month-end
        </Link>
        {pending ? <span className="text-xs text-ink/50">Updating…</span> : null}
      </div>

      <div className="overflow-auto rounded-xl border border-line bg-white">
        <table className="min-w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-start text-ink/60">
              <th className="px-3 py-2 font-medium">Employee</th>
              <th className="px-3 py-2 font-medium">Department</th>
              <th className="px-3 py-2 font-medium">Salary</th>
              <th className="px-3 py-2 font-medium">Final pay</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-ink/60">
                  No payroll rows for this filter. Pick another month or clear filters.
                </td>
              </tr>
            ) : null}
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-line/70 hover:bg-porcelain/50">
                <td className="px-3 py-2">
                  <p className="font-medium">{row.employeeName}</p>
                  <p className="text-xs text-ink/55">{row.roleLabel}</p>
                </td>
                <td className="px-3 py-2">{row.department}</td>
                <td className="px-3 py-2" dir="ltr">
                  {money(row.salaryPayable)}
                </td>
                <td className="px-3 py-2" dir="ltr">
                  {money(row.finalPayroll)}
                </td>
                <td className="px-3 py-2">
                  <span className={`inline-block rounded-md px-2 py-1 text-xs ${statusTone(row.payrollStatus)}`}>
                    {row.payrollStatus || "—"}
                  </span>
                </td>
                <td className="px-3 py-2 text-end">
                  <button type="button" className="rounded-md bg-leaf px-3 py-1.5 text-xs text-white" onClick={() => setEditing(row)}>
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-ink/40" role="dialog" aria-modal="true" aria-label="Edit payroll">
          <button type="button" className="flex-1" aria-label="Close" onClick={() => setEditing(null)} />
          <div className="h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-ink/50">{editing.periodMonth.slice(0, 7)}</p>
                <h2 className="text-xl text-leaf">{editing.employeeName}</h2>
                <p className="text-sm text-ink/65">
                  {editing.department} · {editing.roleLabel}
                </p>
              </div>
              <button type="button" className="rounded-md border border-line px-2 py-1 text-sm" onClick={() => setEditing(null)}>
                Close
              </button>
            </div>
            <form action={updateOwnerPayrollAction} className="grid gap-3 text-sm">
              <input type="hidden" name="id" value={editing.id} />
              <input type="hidden" name="expectedVersion" value={editing.recordVersion} />
              {(
                [
                  ["salaryPayable", "Salary payable", editing.salaryPayable],
                  ["approvedAdditions", "Additions", editing.approvedAdditions],
                  ["approvedDeductions", "Deductions", editing.approvedDeductions],
                  ["salesVariablePay", "Sales variable", editing.salesVariablePay],
                  ["backendBonus", "Backend bonus", editing.backendBonus],
                  ["monthLocked", "Month locked (Yes/No)", editing.monthLocked],
                  ["incentiveVerified", "Incentive verified (Yes/No)", editing.incentiveVerified],
                  ["transferDate", "Transfer date", editing.transferDate],
                  ["transferReference", "Transfer reference", editing.transferReference],
                  ["notes", "Notes", editing.notes],
                ] as const
              ).map(([name, label, value]) => (
                <label key={name} className="grid gap-1">
                  {label}
                  <input name={name} defaultValue={value ?? ""} className="rounded-md border border-line px-3 py-2" />
                </label>
              ))}
              <p className="text-xs text-ink/55">
                Final pay and status recalculate from live EQ-PAY rules when you save. Owner approval becomes Yes when salary is entered.
              </p>
              <button type="submit" className="rounded-md bg-leaf px-4 py-2.5 text-white">
                Save payroll row
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
