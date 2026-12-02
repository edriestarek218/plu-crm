import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { canExchange, listExchangeProfiles } from "@/server/exchange/service";

export default async function ExportPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canExchange(session, "export")) redirect("/denied");
  const profiles = await listExchangeProfiles(session);
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Data exchange</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Export center</h1>
      <p className="mt-3 text-sm leading-6 text-ink/75">CSV writes a percentage as points with a percent sign, for example 12.5%. Excel writes the fraction 0.125 with a percentage format. Identifiers stay text. A cell that would look like a formula is prefixed so a spreadsheet does not run it.</p>
      <form action="/exchange/export/file" method="get" className="mt-6 grid gap-3 rounded-lg border border-line bg-porcelain p-5">
        <label className="grid gap-1 text-sm">Format
          <select name="format" className="rounded border border-line bg-white px-3 py-2"><option value="csv">CSV</option><option value="xlsx">XLSX</option></select>
        </label>
        <label className="grid gap-1 text-sm">Department
          <select name="department" className="rounded border border-line bg-white px-3 py-2"><option value="">All</option><option>Flowers</option><option>Events</option></select>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">From<input name="from" type="date" className="rounded border border-line bg-white px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">To<input name="to" type="date" className="rounded border border-line bg-white px-3 py-2" /></label>
        </div>
        <label className="grid gap-1 text-sm">Header profile
          <select name="profileId" className="rounded border border-line bg-white px-3 py-2">
            <option value="">PLU labels</option>
            {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
          </select>
        </label>
        <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Download</button>
      </form>
    </main>
  );
}
