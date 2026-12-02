"use client";

import { useState } from "react";

type Hit = { id: string; label: string };

export function RecordSearch({ kind, name, label }: { kind: "customer" | "lead"; name: string; label: string }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [selected, setSelected] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "empty" | "ready">("idle");
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);

  async function load(nextPage: number) {
    const term = query.trim();
    if (!term) {
      setHits([]);
      setState("idle");
      return;
    }
    setState("loading");
    const response = await fetch(`/crm/search?kind=${kind}&q=${encodeURIComponent(term)}&page=${nextPage}`);
    if (!response.ok) {
      setHits([]);
      setState("empty");
      return;
    }
    const body = await response.json() as { rows: Hit[]; pageCount: number };
    setHits(body.rows);
    setPage(nextPage);
    setPageCount(body.pageCount);
    setState(body.rows.length ? "ready" : "empty");
  }

  return (
    <div className="grid gap-2 text-sm">
      <label className="grid gap-1">{label}
        <input value={query} onChange={(event) => setQuery(event.target.value)} className="rounded border border-line bg-white px-3 py-2" placeholder="Name, identifier, or contact" />
      </label>
      <input type="hidden" name={name} value={selected} />
      <div className="flex gap-2">
        <button className="rounded border border-line px-3 py-1" type="button" onClick={() => void load(1)}>Search</button>
        {selected ? <span className="text-leaf">Selected</span> : null}
      </div>
      {state === "loading" ? <p>Searching authorized records.</p> : null}
      {state === "empty" ? <p>No authorized records match.</p> : null}
      {state === "ready" ? (
        <ul className="grid gap-1">
          {hits.map((hit) => (
            <li key={hit.id}>
              <button className={`w-full rounded border px-3 py-2 text-start ${selected === hit.id ? "border-leaf bg-leaf text-white" : "border-line bg-white"}`} type="button" onClick={() => setSelected(hit.id)}>{hit.label}</button>
            </li>
          ))}
        </ul>
      ) : null}
      {pageCount > 1 ? (
        <div className="flex gap-2">
          <button className="underline" type="button" disabled={page <= 1} onClick={() => void load(page - 1)}>Previous</button>
          <button className="underline" type="button" disabled={page >= pageCount} onClick={() => void load(page + 1)}>Next</button>
        </div>
      ) : null}
    </div>
  );
}
