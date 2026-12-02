"use client";

export function PipelineBoard({
  action,
  stages,
  cards,
}: {
  action: (formData: FormData) => Promise<void>;
  stages: { id: string; name: string; kind: string }[];
  cards: { id: string; stageId: string; title: string; businessNumber: string; customerName: string; estimatedValue: string | null; recordVersion: number }[];
}) {
  function move(id: string, stageId: string, version: number, reason = "") {
    const data = new FormData();
    data.set("id", id);
    data.set("stageId", stageId);
    data.set("expectedVersion", String(version));
    data.set("reason", reason);
    data.set("return", "/crm/pipeline");
    return action(data);
  }
  return (
    <div className="mt-6 grid gap-3 lg:grid-cols-5">
      {stages.map((stage) => (
        <section
          key={stage.id}
          className="rounded-lg border border-line bg-porcelain p-3"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const id = event.dataTransfer.getData("text/plain");
            const version = Number(event.dataTransfer.getData("text/version") || "0");
            if (!id) return;
            const reason = stage.kind === "lost" ? window.prompt("Reason this lead was lost") ?? "" : "";
            if (stage.kind === "lost" && !reason.trim()) return;
            void move(id, stage.id, version, reason);
          }}
        >
          <h2 className="text-sm font-medium">{stage.name}</h2>
          <p className="text-xs text-ink/50">{cards.filter((card) => card.stageId === stage.id).length}</p>
          <div className="mt-3 grid gap-2">
            {cards.filter((card) => card.stageId === stage.id).map((card) => (
              <article key={card.id} draggable onDragStart={(event) => { event.dataTransfer.setData("text/plain", card.id); event.dataTransfer.setData("text/version", String(card.recordVersion)); }} className="rounded border border-line bg-white p-3 text-sm">
                <p className="text-xs text-ink/50">{card.businessNumber}</p>
                <p className="font-medium">{card.title}</p>
                <p className="text-ink/70">{card.customerName}</p>
                {card.estimatedValue ? <p className="text-xs text-ink/60">Estimate {card.estimatedValue}</p> : null}
                <label className="mt-2 grid gap-1 text-xs">Move without dragging
                  <select className="rounded border border-line bg-white px-2 py-1" defaultValue={card.stageId} onChange={(event) => {
                    const next = stages.find((item) => item.id === event.target.value);
                    const reason = next?.kind === "lost" ? window.prompt("Reason this lead was lost") ?? "" : "";
                    if (next?.kind === "lost" && !reason.trim()) return;
                    void move(card.id, event.target.value, card.recordVersion, reason);
                  }}>
                    {stages.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
