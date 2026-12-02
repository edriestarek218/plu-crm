import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { saveTimezoneAction } from "@/app/comm-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { organizations } from "@/server/db/schema";
import { currentDb, withTenant } from "@/server/tenant";

export default async function OrganizationSettingsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasGrant(session, "organization.settings", "read") || !session.organizationId) redirect("/denied");
  const params = await searchParams;
  const zone = await withTenant(session, async () => {
    const [row] = await currentDb().select({ reportingTimezone: organizations.reportingTimezone }).from(organizations).where(eq(organizations.id, session.organizationId!)).limit(1);
    return row?.reportingTimezone ?? "UTC";
  });
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Organization</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Reporting timezone</h1>
      <p className="mt-3 text-sm leading-6 text-ink/75">Timestamps stay in UTC in the database. Task deadlines, follow-ups, and ticket due dates are reported in this IANA timezone. The default is UTC until an owner chooses another zone.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Timezone saved.</p> : null}
      <p className="mt-4 text-sm">Current timezone: {zone}</p>
      {hasGrant(session, "organization.settings", "write") ? (
        <form action={saveTimezoneAction} className="mt-4 grid gap-3">
          <label className="grid gap-1 text-sm">IANA timezone<input name="timezone" defaultValue={zone} required className="rounded border border-line bg-white px-3 py-2" placeholder="Africa/Cairo" /></label>
          <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Save timezone</button>
        </form>
      ) : null}
    </main>
  );
}
