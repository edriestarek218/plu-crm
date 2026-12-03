import { redirect } from "next/navigation";
import { enqueueJobAction } from "@/app/admin-actions";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listJobs } from "@/server/jobs/queue";

export default async function OperationsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const jobs = await listJobs(session);
  if (!jobs) redirect("/denied");
  const params = await searchParams;
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Administration</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Operations</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">Heavy work stays in this queue. The worker claims one job at a time, renews a 60 second lease while the job is running, and records a fence token. A second worker can claim the job only after that heartbeat stops. The original worker cannot commit once the fence has moved. Progress is shown when the job reports it. Customer, lead, and ticket saves stay on the page that started them.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Queued.</p> : null}
      <ul className="mt-6 grid gap-3">
        {jobs.map((job) => (
          <li key={job.id} className="rounded-lg border border-line bg-porcelain px-4 py-3 text-sm">
            <p className="font-medium">{job.jobType}</p>
            <p className="text-ink/70">{job.status}{job.progress === null || job.progress === undefined ? "" : ` · ${job.progress}%`} · attempts {job.attempts}</p>
            <p className="text-ink/60">Started {job.startedAt ? job.startedAt.toISOString() : "not started"} · Finished {job.finishedAt ? job.finishedAt.toISOString() : "still open"}</p>
            {job.error ? <p className="text-red-800">{job.error}</p> : null}
          </li>
        ))}
        {jobs.length === 0 ? <li className="text-sm text-ink/60">No jobs are queued.</li> : null}
      </ul>
      {hasGrant(session, "formula", "publish") ? (
        <form action={enqueueJobAction} className="mt-8 grid gap-3">
          <input type="hidden" name="jobType" value="finance.recalculate" />
          <SubmitButton label="Queue invoice recalculation" pendingLabel="Queuing" />
        </form>
      ) : null}
    </main>
  );
}
