import Link from "next/link";
import { redirect } from "next/navigation";
import { archiveStageAction, moveStageAction, savePipelineAction, saveStageAction } from "@/app/pipeline-actions";
import { getSession } from "@/server/auth";
import { pipelineSettings } from "@/server/crm/pipelines";

const input = "rounded border border-line bg-white px-3 py-2";

export default async function PipelineSettingsPage({ searchParams }: { searchParams: Promise<{ pipeline?: string; error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const settings = await pipelineSettings(session, params.pipeline);
  if (!settings) redirect("/denied");
  const { selected, stages } = settings;
  const order = stages.map((row) => row.stage.id).join(",");
  return (
    <main className="mx-auto max-w-5xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Pipeline settings</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">{selected?.name ?? "Pipelines"}</h1>
      <p className="mt-3 max-w-2xl text-sm text-ink/75">Stage probability is the default chance of winning for leads in that stage. A lead can override it. The weighted value is the estimated value times the probability.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
      <nav className="mt-6 flex flex-wrap gap-2 text-sm" aria-label="Pipelines">
        {settings.pipelines.map((pipeline) => (
          <Link key={pipeline.id} href={`/crm/pipeline/settings?pipeline=${pipeline.id}`} className={`rounded-full border px-3 py-1 ${pipeline.id === selected?.id ? "border-leaf bg-leaf text-white" : "border-line bg-porcelain"}`}>{pipeline.name}</Link>
        ))}
      </nav>
      {selected ? (
        <section className="mt-6 grid gap-3">
          <h2 className="text-lg text-leaf">Stages</h2>
          {stages.map(({ stage, leads }, index) => (
            <div key={stage.id} className="grid gap-2 rounded-lg border border-line bg-porcelain p-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <form action={saveStageAction} className="grid gap-2 sm:grid-cols-5 sm:items-end">
                <input type="hidden" name="id" value={stage.id} />
                <input type="hidden" name="pipelineId" value={selected.id} />
                <label className="grid gap-1 text-sm">Name<input name="name" defaultValue={stage.name} required className={input} /></label>
                <label className="grid gap-1 text-sm">Key<input name="key" defaultValue={stage.key} required className={input} /></label>
                <label className="grid gap-1 text-sm">Kind
                  <select name="kind" defaultValue={stage.kind} className={input}><option value="open">Open</option><option value="won">Won</option><option value="lost">Lost</option></select>
                </label>
                <label className="grid gap-1 text-sm">Probability %<input name="probability" inputMode="decimal" defaultValue={stage.probability ?? ""} className={input} /></label>
                <button className="w-fit rounded bg-leaf px-3 py-2 text-sm text-white" type="submit">Save</button>
              </form>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-ink/60">{leads} lead{leads === 1 ? "" : "s"}</span>
                {(["up", "down"] as const).map((direction) => (
                  <form key={direction} action={moveStageAction}>
                    <input type="hidden" name="pipelineId" value={selected.id} />
                    <input type="hidden" name="id" value={stage.id} />
                    <input type="hidden" name="order" value={order} />
                    <input type="hidden" name="direction" value={direction} />
                    <button type="submit" className="rounded border border-line px-2 py-1" disabled={direction === "up" ? index === 0 : index === stages.length - 1} aria-label={`Move ${stage.name} ${direction}`}>{direction === "up" ? "↑" : "↓"}</button>
                  </form>
                ))}
                <form action={archiveStageAction}>
                  <input type="hidden" name="pipelineId" value={selected.id} />
                  <input type="hidden" name="id" value={stage.id} />
                  <button type="submit" className="text-red-800 underline">Archive</button>
                </form>
              </div>
            </div>
          ))}
          <form action={saveStageAction} className="grid gap-2 rounded-lg border border-dashed border-line p-3 sm:grid-cols-5 sm:items-end">
            <input type="hidden" name="pipelineId" value={selected.id} />
            <label className="grid gap-1 text-sm">Name<input name="name" required className={input} /></label>
            <label className="grid gap-1 text-sm">Key<input name="key" required className={input} /></label>
            <label className="grid gap-1 text-sm">Kind
              <select name="kind" defaultValue="open" className={input}><option value="open">Open</option><option value="won">Won</option><option value="lost">Lost</option></select>
            </label>
            <label className="grid gap-1 text-sm">Probability %<input name="probability" inputMode="decimal" className={input} /></label>
            <button className="w-fit rounded bg-leaf px-3 py-2 text-sm text-white" type="submit">Add stage</button>
          </form>
        </section>
      ) : null}
      <section className="mt-8 grid gap-3">
        <h2 className="text-lg text-leaf">{selected ? "Edit pipeline or add another" : "Add a pipeline"}</h2>
        {[selected, null].map((pipeline) => (
          <form key={pipeline?.id ?? "new"} action={savePipelineAction} className="grid gap-2 rounded-lg border border-line bg-porcelain p-3 sm:grid-cols-5 sm:items-end">
            {pipeline ? <input type="hidden" name="id" value={pipeline.id} /> : null}
            <label className="grid gap-1 text-sm">Name<input name="name" required defaultValue={pipeline?.name ?? ""} className={input} /></label>
            <label className="grid gap-1 text-sm">Arabic name<input name="nameAr" dir="rtl" defaultValue={pipeline?.nameAr ?? ""} className={input} /></label>
            <label className="grid gap-1 text-sm">Key<input name="key" required defaultValue={pipeline?.key ?? ""} className={input} /></label>
            <label className="grid gap-1 text-sm">Department
              <select name="departmentId" defaultValue={pipeline?.departmentId ?? ""} className={input}><option value="">All</option>{settings.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select>
            </label>
            <button className="w-fit rounded bg-leaf px-3 py-2 text-sm text-white" type="submit">{pipeline ? "Save pipeline" : "Create pipeline"}</button>
          </form>
        ))}
      </section>
    </main>
  );
}
