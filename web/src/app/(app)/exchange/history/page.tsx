import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { canExchange, listExchangeJobs } from "@/server/exchange/service";

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ committed?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canExchange(session, "import") && !canExchange(session, "export")) redirect("/denied");
  const params = await searchParams;
  const jobs = await listExchangeJobs(session);
  return (
    <main className="mx-auto max-w-5xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Data exchange</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Import history</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">Each entry keeps the file name, a hash instead of the file, the mapping version, and the result. Staged source rows are deleted when the import is confirmed or left behind.</p>
      {params.committed ? <p className="mt-4 text-sm text-leaf-deep">{params.committed === "1" ? "1 record was written." : `${params.committed} records were written.`}</p> : null}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-start text-ink/55">
              <th className="px-2 py-1">When</th><th className="px-2 py-1">Direction</th><th className="px-2 py-1">File</th><th className="px-2 py-1">Source</th><th className="px-2 py-1">Status</th><th className="px-2 py-1">Calculation</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((job) => (
              <tr key={job.id} className="border-t border-line">
                <td className="px-2 py-1">{job.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td>
                <td className="px-2 py-1">{job.direction}</td>
                <td className="px-2 py-1">{job.fileName}</td>
                <td className="px-2 py-1">{job.sourceLabel}</td>
                <td className="px-2 py-1">{job.status}</td>
                <td className="px-2 py-1">{job.calculationStatus}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {jobs.length === 0 ? <p className="mt-4 text-sm text-ink/60">No imports or exports yet.</p> : null}
      </div>
    </main>
  );
}
