import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { DATASET_CONTRACTS } from "@/server/exchange/contracts";
import { canExchange } from "@/server/exchange/service";

export default async function ExchangePage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canExchange(session, "import") && !canExchange(session, "export")) redirect("/denied");
  const later = DATASET_CONTRACTS.filter((contract) => !contract.enabled);
  return (
    <main className="mx-auto max-w-5xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Data exchange</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Import and export</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">
        Bring in an XLSX or CSV file through a saved mapping profile, check every row, and confirm before anything is stored. Sales invoices, customers, and contacts can be imported.
      </p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <Link href="/exchange/import" className="rounded-lg border border-line bg-porcelain px-5 py-5">
          <h2 className="font-medium">Import center</h2>
          <p className="mt-2 text-sm leading-6 text-ink/70">Upload a file, validate it, and confirm the accepted rows.</p>
        </Link>
        <Link href="/exchange/export" className="rounded-lg border border-line bg-porcelain px-5 py-5">
          <h2 className="font-medium">Export center</h2>
          <p className="mt-2 text-sm leading-6 text-ink/70">Download the invoices your role is allowed to read.</p>
        </Link>
        <Link href="/exchange/profiles" className="rounded-lg border border-line bg-porcelain px-5 py-5">
          <h2 className="font-medium">Mapping profiles</h2>
          <p className="mt-2 text-sm leading-6 text-ink/70">Keep a source column layout without copying it into the invoice record.</p>
        </Link>
        <Link href="/exchange/history" className="rounded-lg border border-line bg-porcelain px-5 py-5">
          <h2 className="font-medium">Import history</h2>
          <p className="mt-2 text-sm leading-6 text-ink/70">Review who imported or exported, and the result. Source rows are not kept after confirmation.</p>
        </Link>
      </div>
      <p className="mt-6 text-sm">
        <a className="text-leaf underline decoration-gold underline-offset-4" href="/exchange/template">Download the empty sales invoice template</a>
      </p>
      <section className="mt-8">
        <h2 className="text-sm font-medium uppercase tracking-[0.12em] text-ink/55">Registered for a later phase</h2>
        <ul className="mt-3 grid gap-2 text-sm text-ink/70 sm:grid-cols-2">
          {later.map((contract) => <li key={contract.key}>{contract.label}</li>)}
        </ul>
      </section>
    </main>
  );
}
