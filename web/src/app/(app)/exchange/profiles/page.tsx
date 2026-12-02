import { redirect } from "next/navigation";
import { saveProfileAction } from "@/app/exchange-actions";
import { getSession } from "@/server/auth";
import { canExchange, importFieldChoices, listExchangeProfiles } from "@/server/exchange/service";

export default async function ProfilesPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; dataset?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canExchange(session, "import")) redirect("/denied");
  const params = await searchParams;
  const dataset = ["customer", "contact", "lead", "task", "follow_up"].includes(params.dataset ?? "") ? params.dataset! : "sales_invoice";
  const [profiles, choices] = await Promise.all([listExchangeProfiles(session), importFieldChoices(session, dataset)]);
  return (
    <main className="mx-auto max-w-5xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Data exchange</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Mapping profiles</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">A profile remembers source column names. Renaming a column label in PLU does not change the field key this profile uses. Invoice identity is department and invoice number. Other datasets use the identity chosen below.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf-deep">Profile saved.</p> : null}
      <ul className="mt-6 grid gap-2 text-sm">
        {profiles.map((profile) => <li key={profile.id} className="rounded border border-line bg-porcelain px-3 py-2">{profile.name} · {profile.sourceLabel || "Unnamed source"} · {profile.fileFormat} · version {profile.version} · {profile.importMode}</li>)}
        {profiles.length === 0 ? <li className="text-ink/60">No mapping profiles yet.</li> : null}
      </ul>
      <form className="mt-6 flex flex-wrap items-end gap-3 text-sm" action="/exchange/profiles">
        <label className="grid gap-1">Dataset
          <select name="dataset" defaultValue={dataset} className="rounded border border-line bg-white px-3 py-2">
            <option value="sales_invoice">Sales invoices</option>
            <option value="customer">Customers</option>
            <option value="contact">Contacts</option>
            <option value="lead">Leads</option>
            <option value="task">Tasks</option>
            <option value="follow_up">Follow-ups</option>
          </select>
        </label>
        <button className="rounded border border-line px-3 py-2" type="submit">Show fields</button>
      </form>
      <form action={saveProfileAction} className="mt-8 grid max-w-2xl gap-3">
        <input type="hidden" name="datasetKey" value={dataset} />
        {dataset !== "sales_invoice" ? (
          <label className="grid gap-1 text-sm">Identity
            <select name="identity" className="rounded border border-line bg-white px-3 py-2">
              <option value="id">Internal ID</option>
              {dataset === "customer" ? <option value="external_source,external_id">External source and ID</option> : null}
              {dataset === "contact" ? <option value="customer_id,email">Customer and email</option> : null}
              {dataset === "contact" ? <option value="customer_id,phone">Customer and phone</option> : null}
              {dataset === "lead" ? <option value="imported_lead_id">Imported lead ID</option> : null}
              {dataset === "lead" ? <option value="business_number">Lead ID</option> : null}
            </select>
          </label>
        ) : null}
        <label className="grid gap-1 text-sm">Profile name<input name="name" required className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">External source name<input name="sourceLabel" className="rounded border border-line bg-white px-3 py-2" placeholder="The name your file uses" /></label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="grid gap-1 text-sm">Format
            <select name="fileFormat" className="rounded border border-line bg-white px-3 py-2"><option value="xlsx">XLSX</option><option value="csv">CSV</option></select>
          </label>
          <label className="grid gap-1 text-sm">Header row<input name="headerRow" type="number" min={1} defaultValue={1} className="rounded border border-line bg-white px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Worksheet<input name="worksheet" className="rounded border border-line bg-white px-3 py-2" placeholder="First sheet if blank" /></label>
        </div>
        <label className="grid gap-1 text-sm">Default department
          <select name="defaultDepartment" className="rounded border border-line bg-white px-3 py-2"><option value="">No default</option><option>Flowers</option><option>Events</option></select>
        </label>
        <label className="grid gap-1 text-sm">Import mode
          <select name="importMode" className="rounded border border-line bg-white px-3 py-2"><option value="upsert">Create and update</option><option value="create">Create only</option><option value="update">Update only</option></select>
        </label>
        <fieldset className="grid gap-2">
          <legend className="text-sm">Source header for each field</legend>
          {choices.map((field) => (
            <label key={field.key} className="grid gap-1 text-sm sm:grid-cols-[1fr_16rem] sm:items-center">
              <span>{field.label} <span className="text-ink/45">{field.key}</span></span>
              <input name={`header:${field.key}`} aria-label={`Source header for ${field.label}`} className="rounded border border-line bg-white px-3 py-2" />
            </label>
          ))}
        </fieldset>
        <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Save profile</button>
      </form>
    </main>
  );
}
