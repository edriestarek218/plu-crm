"use client";

import Link from "next/link";

export function TicketBoard({
  action,
  statuses,
  cards,
}: {
  action: (formData: FormData) => Promise<void>;
  statuses: { key: string; name: string; kind: string }[];
  cards: { id: string; status: string; subject: string; ticketNumber: string; customerName: string; priority: string; version: number }[];
}) {
  function move(id: string, status: string, version: number) {
    const target = statuses.find((item) => item.key === status);
    const summary = target?.kind === "resolved" || target?.kind === "closed" ? window.prompt("Resolution summary") ?? "" : "";
    const reason = status === "reopened" ? window.prompt("Reason for reopening") ?? "" : "";
    const data = new FormData();
    data.set("id", id);
    data.set("status", status);
    data.set("summary", summary);
    data.set("reason", reason);
    data.set("version", String(version));
    return action(data);
  }
  return (
    <div className="mt-6 flex gap-3 overflow-x-auto pb-2">
      {statuses.map((status) => (
        <section key={status.key} className="min-w-64 flex-1 rounded-lg border border-line bg-porcelain p-3" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
          event.preventDefault();
          const payload = event.dataTransfer.getData("text/plain");
          const [id, version] = payload.split("|");
          if (id) void move(id, status.key, Number(version));
        }}>
          <h2 className="text-sm font-medium">{status.name}</h2>
          <p className="text-xs text-ink/50">{cards.filter((card) => card.status === status.key).length} shown</p>
          <div className="mt-3 grid gap-2">
            {cards.filter((card) => card.status === status.key).map((card) => (
              <article key={card.id} draggable onDragStart={(event) => event.dataTransfer.setData("text/plain", `${card.id}|${card.version}`)} className="rounded border border-line bg-white p-3 text-sm">
                <p className="text-xs text-ink/50">{card.ticketNumber} · {card.priority}</p>
                <Link className="mt-1 block text-leaf underline decoration-gold underline-offset-4" href={`/crm/tickets/${card.id}`}>{card.subject}</Link>
                <p className="mt-1 text-ink/70">{card.customerName || "Unresolved customer"}</p>
                <label className="mt-2 grid gap-1 text-xs">Move
                  <select className="rounded border border-line bg-white px-2 py-1" defaultValue={card.status} onChange={(event) => void move(card.id, event.target.value, card.version)}>
                    {statuses.map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}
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
