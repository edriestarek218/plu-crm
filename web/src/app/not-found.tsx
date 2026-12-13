import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6">
      <p className="font-[family-name:var(--font-display)] text-4xl text-leaf">PLU</p>
      <h1 className="mt-4 text-2xl font-medium">That page is not in this workspace</h1>
      <p className="mt-3 text-sm leading-6">The address does not match a page. Check the link, or return to the dashboard.</p>
      <Link className="mt-6 w-fit rounded-md bg-leaf px-3 py-1.5 text-sm text-white" href="/">Dashboard</Link>
    </main>
  );
}
