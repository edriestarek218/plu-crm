import Link from "next/link";

export default function WorkspaceNotFound() {
  return (
    <main className="mx-auto max-w-xl py-16">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Not found</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">That page is not in this workspace</h1>
      <p className="mt-3 text-sm leading-6 text-ink/75">The address does not match a page you can open. Check the link, or return to the dashboard.</p>
      <Link className="mt-6 inline-block rounded-full bg-leaf px-4 py-2 text-sm text-white" href="/">Dashboard</Link>
    </main>
  );
}
