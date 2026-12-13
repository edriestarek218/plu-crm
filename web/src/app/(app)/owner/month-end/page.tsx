import Link from "next/link";
import { redirect } from "next/navigation";
import { canSeeOwnerMonthEnd, getSession } from "@/server/auth";
import { listOwnerMonthEnd, OWNER_MONTH_END_LIMIT, ownerPayrollOverview } from "@/server/payroll/service";
import { listTableViews } from "@/server/table-views";
import { DataTable } from "@/components/data-table";
import { LineChart } from "@/components/charts";
import { PageHeader } from "@/components/page-header";

function num(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export default async function OwnerMonthEndPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; department?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canSeeOwnerMonthEnd(session)) redirect("/denied");
  const params = await searchParams;
  // month/department URL parameters still narrow the dataset for existing links; the table filters replace the old form.
  const [rows, overview, views] = await Promise.all([
    listOwnerMonthEnd(session, { month: params.month, department: params.department }),
    ownerPayrollOverview(session).catch(() => null),
    listTableViews(session, "owner.month-end"),
  ]);
  const months = [...new Set(rows.map((row) => String(row.periodMonth).slice(0, 7)))].sort();
  const total = (month: string, key: "targetEgp" | "verifiedRevenueEgp") =>
    rows.filter((row) => String(row.periodMonth).startsWith(month)).reduce((sum, row) => sum + (num(row[key]) ?? 0), 0);
  const narrowed = Boolean(params.month || params.department);

  return (
    <main className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Owner only"
        title="Month-end"
        description="Department monthly targets, verified revenue and variable-pay totals imported from the Owner Month-End sheet. These are historical source values, not recalculated invoice GP."
        meta={<>
          <Link href="/owner/payroll">Back to payroll</Link>
          {overview ? <span>{overview.monthEndRows} rows stored</span> : null}
          {narrowed ? <Link href="/owner/month-end">Show all months and departments</Link> : null}
        </>}
      />
      {months.length > 1 ? (
        <section className="panel mb-5">
          <LineChart
            title="Target vs verified revenue, all departments (imported values)"
            labels={months}
            series={[
              { label: "Target", values: months.map((month) => total(month, "targetEgp")) },
              { label: "Verified revenue", values: months.map((month) => total(month, "verifiedRevenueEgp")) },
            ]}
          />
        </section>
      ) : null}
      <DataTable
        viewKey="owner.month-end"
        views={views}
        drawerTitle="Month-end row"
        emptyMessage="No month-end rows stored."
        selectable
        exportConfig={{ mode: "client", filename: "owner-month-end" }}
        notice={rows.length >= OWNER_MONTH_END_LIMIT ? <p className="notice" data-tone="warn">Only the latest {OWNER_MONTH_END_LIMIT} rows are loaded, so filters and exports cover those rows only.</p> : null}
        columns={[
          { key: "month", label: "Month", filter: "select", width: 120 },
          { key: "department", label: "Department", filter: "select", width: 150 },
          { key: "target", label: "Target", kind: "money", filter: "number", width: 140 },
          { key: "revenue", label: "Verified revenue", kind: "money", filter: "number", width: 160 },
          { key: "achievement", label: "Achievement", kind: "percent", filter: "number", width: 130 },
          { key: "gp", label: "Commissionable GP", kind: "money", width: 170 },
          { key: "variable", label: "Variable pay", kind: "money", width: 140 },
          { key: "control", label: "Control status", filter: "select", width: 200 },
          { key: "source", label: "Value source", hidden: true, width: 150 },
        ]}
        rows={rows.map((row) => ({
          id: row.id,
          cells: {
            month: String(row.periodMonth).slice(0, 7),
            department: row.department,
            target: num(row.targetEgp),
            revenue: num(row.verifiedRevenueEgp),
            achievement: num(row.achievementPct) === null ? null : Math.round(Number(row.achievementPct) * 10000) / 100,
            gp: num(row.commissionableGpEgp),
            variable: num(row.totalVariablePayEgp),
            control: row.controlStatus || null,
            source: "Imported (Owner Month-End)",
          },
        }))}
      />
    </main>
  );
}
