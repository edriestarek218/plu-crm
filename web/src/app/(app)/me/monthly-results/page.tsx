import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";

export default async function MyMonthlyResultsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">My Workspace</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">My Monthly Results</h1>
      <p className="mt-3 text-sm leading-6 text-ink/75">
        This workspace is ready for approved monthly KPI results. Weighted scoring and period locks stay draft until management approves the source policy document
        (`JDs, KPIs & Commissions Sales & Operation Teams.docx`) and ERP commissionable sales definitions.
      </p>
      <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        No monthly result records are generated automatically. Draft policy only.
      </p>
    </main>
  );
}
