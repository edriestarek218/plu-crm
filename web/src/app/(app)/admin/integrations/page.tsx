import { redirect } from "next/navigation";
import { retryOutboxAction, revokeTokenAction } from "@/app/admin-security-actions";
import { CreateTokenForm } from "@/components/create-token-form";
import { getSession } from "@/server/auth";
import { outboxStatus } from "@/server/integration/outbox-delivery";
import { INTEGRATION_SCOPES, listTokens } from "@/server/integration/tokens";

const when = (date: Date | null) => (date ? date.toISOString().slice(0, 16).replace("T", " ") : "—");

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const [tokens, outbox] = await Promise.all([listTokens(session), outboxStatus(session)]);
  if (!tokens || !outbox) redirect("/denied");
  const params = await searchParams;
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Settings</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Integrations</h1>
      <p className="mt-3 text-sm text-ink/75">Tokens for <code>/api/integration/v1/*</code>. Send one as <code>Authorization: Bearer &lt;token&gt;</code>. A token acts with its scopes, limited to what its creator can still do. Times are UTC.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
      <table className="mt-6 w-full text-sm">
        <thead><tr className="text-left text-ink/60"><th>Name</th><th>Token</th><th>Scopes</th><th>Created</th><th>Last used</th><th /></tr></thead>
        <tbody>
          {tokens.map((token) => (
            <tr key={token.id} className="border-t border-line">
              <td className="py-2">{token.name}<br /><span className="text-ink/60">by {token.createdBy}</span></td>
              <td><code>{token.prefix}…</code></td>
              <td>{token.scopes.join(", ")}</td>
              <td>{when(token.createdAt)}</td>
              <td>{when(token.lastUsedAt)}</td>
              <td>{token.revokedAt ? `Revoked ${when(token.revokedAt)}` : <form action={revokeTokenAction}><input type="hidden" name="id" value={token.id} /><button className="text-red-800 underline" type="submit">Revoke</button></form>}</td>
            </tr>
          ))}
          {tokens.length === 0 ? <tr><td colSpan={6} className="py-2 text-ink/60">No tokens yet.</td></tr> : null}
        </tbody>
      </table>
      <CreateTokenForm scopes={INTEGRATION_SCOPES} />
      <section className="mt-8">
        <h2 className="text-lg text-leaf">Outbox delivery</h2>
        <p className="mt-1 text-sm text-ink/75">
          {outbox.configured ? "The worker posts outbox events to the configured webhook and retries failures with backoff." : "No webhook is configured (PLU_OUTBOX_WEBHOOK_URL), so events wait in the outbox."}
          {" "}Pending {outbox.counts.pending ?? 0} · delivered {outbox.counts.delivered ?? 0} · failed {outbox.counts.failed ?? 0}.
        </p>
        {outbox.counts.failed ? <form action={retryOutboxAction} className="mt-2"><button className="rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Retry failed events</button></form> : null}
        <ul className="mt-3 grid gap-2 text-sm">
          {outbox.problems.map((row) => <li key={row.id} className="rounded border border-line bg-porcelain px-3 py-2">{row.eventType} · {row.entityType} · {row.status} · {row.attempts} attempts · {row.lastError}{row.status === "pending" ? ` · next ${when(row.nextAttemptAt)}` : ""}</li>)}
        </ul>
      </section>
    </main>
  );
}
