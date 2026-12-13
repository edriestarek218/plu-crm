"use client";

import Link from "next/link";

export default function WorkspaceError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-xl py-16">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Something went wrong</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">This page could not be loaded</h1>
      <p className="mt-3 text-sm leading-6 text-ink/75">The record is unchanged. Try the page again, or go back to the dashboard.</p>
      <div className="mt-6 flex gap-3">
        <button className="rounded-full bg-leaf px-4 py-2 text-sm text-white" type="button" onClick={reset}>Try again</button>
        <Link className="rounded-full border border-leaf px-4 py-2 text-sm text-leaf" href="/">Dashboard</Link>
      </div>
    </main>
  );
}
