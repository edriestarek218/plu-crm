import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { saveBrandingAction } from "@/app/admin-security-actions";
import { saveTimezoneAction } from "@/app/comm-actions";
import { hasGrant } from "@/server/access";
import { getBranding } from "@/server/admin/branding";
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
  const brand = await getBranding(session);
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Organization</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Reporting timezone</h1>
      <p className="mt-3 text-sm leading-6 text-ink/75">Timestamps stay in UTC in the database. Task deadlines, follow-ups, and ticket due dates are reported in this IANA timezone. The default is UTC until an owner chooses another zone.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
      <p className="mt-4 text-sm">Current timezone: {zone}</p>
      {hasGrant(session, "organization.settings", "write") ? (
        <form action={saveTimezoneAction} className="mt-4 grid gap-3">
          <label className="grid gap-1 text-sm">IANA timezone<input name="timezone" defaultValue={zone} required className="rounded border border-line bg-white px-3 py-2" placeholder="Africa/Cairo" /></label>
          <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Save timezone</button>
        </form>
      ) : null}
      <h2 className="mt-10 font-[family-name:var(--font-display)] text-2xl text-leaf">Brand</h2>
      <p className="mt-2 text-sm text-ink/75">The display name, logo and colours shown in the app shell. Colours are hex values; leave one blank for the default.</p>
      {hasGrant(session, "organization.settings", "write") ? (
        <form action={saveBrandingAction} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm sm:col-span-2">Display name<input name="productName" defaultValue={brand?.productName ?? "PLU"} required maxLength={60} className="rounded border border-line bg-white px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Primary colour<input name="primaryColor" defaultValue={brand?.primaryColor ?? ""} pattern="#[0-9a-fA-F]{6}" placeholder="#142c26" className="rounded border border-line bg-white px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Accent colour<input name="accentColor" defaultValue={brand?.accentColor ?? ""} pattern="#[0-9a-fA-F]{6}" placeholder="#c6ac79" className="rounded border border-line bg-white px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Logo (PNG, JPEG or WebP, up to 512 KB)<input type="file" name="logo" accept="image/png,image/jpeg,image/webp" className="rounded border border-line bg-white px-3 py-2" /></label>
          {brand?.logoFile ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="removeLogo" />Remove the current logo</label> : null}
          <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Save brand</button>
        </form>
      ) : <p className="mt-4 text-sm">Display name: {brand?.productName ?? "PLU"}</p>}
    </main>
  );
}
