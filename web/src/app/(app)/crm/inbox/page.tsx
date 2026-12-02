import Link from "next/link";
import { redirect } from "next/navigation";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listChannels, listInbox } from "@/server/crm/inbox";

const VIEWS = ["all", "mine", "unassigned", "unread", "open", "pending", "resolved", "archived"] as const;

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; channel?: string; priority?: string; page?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const page = Number(params.page ?? "1");
  const [listed, channels] = await Promise.all([
    listInbox(session, { view: params.view, q: params.q, channel: params.channel, priority: params.priority, page }),
    listChannels(session),
  ]);
  if (!listed) redirect("/denied");
  return (
    <main className="mx-auto max-w-5xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Customer service</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Unified inbox</h1>
        <p className="text-sm text-ink/60">{listed.total} conversations</p>
      </div>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">This inbox records communication that staff entered. It does not send messages to WhatsApp, email, or any other provider. Disconnected channels stay disconnected.</p>
      <form className="mt-6 grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-2 lg:grid-cols-4" action="/crm/inbox">
        <label className="grid gap-1 text-sm">Search<input name="q" defaultValue={params.q ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">View
          <select name="view" defaultValue={params.view ?? "all"} className="rounded border border-line bg-white px-3 py-2">{VIEWS.map((view) => <option key={view} value={view}>{view}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Channel
          <select name="channel" defaultValue={params.channel ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">Any</option>{channels.map((channel) => <option key={channel.id} value={channel.id}>{channel.name}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Priority
          <select name="priority" defaultValue={params.priority ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">Any</option><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select>
        </label>
        <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Apply</button>
      </form>
      <div className="mt-4 flex flex-wrap gap-4 text-sm">
        {hasGrant(session, "crm.conversations", "write") ? <Link className="text-leaf underline decoration-gold underline-offset-4" href="/crm/inbox/new">Record a conversation</Link> : null}
        {hasGrant(session, "crm.channels", "read") ? <Link className="text-leaf underline decoration-gold underline-offset-4" href="/crm/channels">Channels</Link> : null}
      </div>
      <ul className="mt-6 grid gap-2">
        {listed.rows.map(({ conversation, customerName, channelName, connectionState, unread, preview }) => (
          <li key={conversation.id}>
            <Link className="block rounded-lg border border-line bg-porcelain px-4 py-3" href={`/crm/inbox/${conversation.id}`}>
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-leaf">{conversation.subject || conversation.businessNumber}</span>
                {unread ? <span className="rounded-full bg-leaf px-2 py-0.5 text-xs text-white">{unread} unread</span> : null}
              </span>
              <span className="mt-1 block text-xs text-ink/55">{conversation.businessNumber} · {channelName} · {connectionState === "local" ? "Recorded locally" : "Disconnected"} · {conversation.status} · {conversation.priority}</span>
              <span className="mt-1 block text-sm text-ink/75">{customerName || "Unresolved participant"}{preview ? ` — ${preview}` : ""}</span>
            </Link>
          </li>
        ))}
      </ul>
      {listed.rows.length === 0 ? <p className="mt-6 text-sm text-ink/60">No conversations match this view. The count is the stored total.</p> : null}
      <p className="mt-4 text-sm text-ink/60">Page {listed.page} of {listed.pageCount}</p>
    </main>
  );
}
