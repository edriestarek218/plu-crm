import Decimal from "decimal.js";
import Link from "next/link";
import { redirect } from "next/navigation";
import { moveLeadStageAction } from "@/app/crm-actions";
import { PipelineBoard } from "@/components/pipeline-board";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { leadChoices, listPipelines, pipelineBoard } from "@/server/crm/leads";

function parseTake(raw?: string) {
  const take: Record<string, number> = {};
  for (const part of (raw ?? "").split(",")) {
    const [id, count] = part.split(":");
    const size = Number(count);
    if (id && Number.isFinite(size) && size > 0) take[id] = size;
  }
  return take;
}

export default async function PipelinePage({ searchParams }: { searchParams: Promise<{ pipeline?: string; q?: string; assigned?: string; department?: string; from?: string; to?: string; take?: string; moved?: string; error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const [pipelines, choices] = await Promise.all([listPipelines(session), leadChoices(session)]);
  if (!pipelines.length && !session.organizationId) redirect("/denied");
  const pipelineId = params.pipeline || pipelines[0]?.id || "";
  const take = parseTake(params.take);
  const board = pipelineId ? await pipelineBoard(session, pipelineId, { q: params.q, assigned: params.assigned, department: params.department, from: params.from, to: params.to, take }) : null;
  if (!board) redirect("/denied");
  const openStages = new Set(board.stages.filter((stage) => stage.kind === "open").map((stage) => stage.id));
  const open = board.counts.filter((row) => openStages.has(row.stageId ?? ""));
  const value = open.reduce((sum, row) => sum.plus(row.value || 0), new Decimal(0));
  const weightedRows = open.filter((row) => row.weighted != null);
  const weighted = weightedRows.length ? weightedRows.reduce((sum, row) => sum.plus(row.weighted!), new Decimal(0)).toFixed(2) : null;
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Pipeline</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">{board.pipeline.name}</h1>
        {hasGrant(session, "crm.leads", "read") ? (
          <nav className="view-toggle" aria-label="Leads layout">
            <Link href={`/crm/leads?pipeline=${encodeURIComponent(pipelineId)}`}>Table</Link>
            <Link href={`/crm/pipeline?pipeline=${encodeURIComponent(pipelineId)}`} aria-current="page">Board</Link>
          </nav>
        ) : null}
      </div>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">These stage names are the configurable CRM default. They are not a verified client policy. The total is an estimate, not verified revenue.</p>
      {params.moved ? <p className="mt-4 text-sm text-leaf">Stage saved.</p> : null}
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      <form className="mt-6 flex flex-wrap items-end gap-3" action="/crm/pipeline">
        <label className="grid gap-1 text-sm">Pipeline
          <select name="pipeline" defaultValue={pipelineId} className="rounded border border-line bg-white px-3 py-2">{pipelines.map((pipeline) => <option key={pipeline.id} value={pipeline.id}>{pipeline.name}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Search<input name="q" defaultValue={params.q ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Assigned
          <select name="assigned" defaultValue={params.assigned ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">Anyone</option>{choices.employees.map((person) => <option key={person.id} value={person.id}>{person.displayName}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Department
          <select name="department" defaultValue={params.department ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">Any</option>{choices.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Expected from<input type="date" name="from" defaultValue={params.from ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Expected to<input type="date" name="to" defaultValue={params.to ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
        <button className="rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Apply</button>
      </form>
      <p className="mt-4 text-sm text-ink/70">{board.counts.reduce((sum, row) => sum + Number(row.n || 0), 0)} matching leads. {board.rows.length} shown. Estimated open value {value.toFixed(2)}. Weighted by probability {weighted ?? "not set (no stage or lead probabilities)"}.{hasGrant(session, "crm.pipeline", "admin") ? <> <Link className="text-leaf underline decoration-gold underline-offset-4" href={`/crm/pipeline/settings?pipeline=${encodeURIComponent(pipelineId)}`}>Pipeline settings</Link></> : null}</p>
      <p className="mt-2 flex flex-wrap gap-3 text-sm">{board.stages.map((stage) => {
        const total = Number(board.counts.find((row) => row.stageId === stage.id)?.n ?? 0);
        const shown = board.rows.filter((row) => row.lead.stageId === stage.id).length;
        if (shown >= total) return null;
        const next = { ...take, [stage.id]: shown + 25 };
        const query = new URLSearchParams({ pipeline: pipelineId, q: params.q ?? "", assigned: params.assigned ?? "", department: params.department ?? "", from: params.from ?? "", to: params.to ?? "", take: Object.entries(next).map(([id, count]) => `${id}:${count}`).join(",") });
        return <Link key={stage.id} className="text-leaf underline decoration-gold underline-offset-4" href={`/crm/pipeline?${query}`}>Load more {stage.name}</Link>;
      })}</p>
      <p className="mt-1 text-sm text-ink/60">{board.stages.map((stage) => `${stage.name} ${board.counts.find((row) => row.stageId === stage.id)?.n ?? 0}`).join(" · ")}</p>
      <PipelineBoard
        action={moveLeadStageAction}
        stages={board.stages.map((stage) => ({ id: stage.id, name: stage.name, kind: stage.kind }))}
        cards={board.rows.map(({ lead, customerName }) => ({ id: lead.id, stageId: lead.stageId, title: lead.title, businessNumber: lead.businessNumber, customerName, estimatedValue: lead.estimatedValue, recordVersion: lead.recordVersion }))}
      />
    </main>
  );
}
