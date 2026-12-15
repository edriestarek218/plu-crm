import Link from "next/link";
import { redirect } from "next/navigation";
import { markNotificationReadAction } from "@/app/comm-actions";
import { getSession } from "@/server/auth";
import { listNotifications } from "@/server/crm/inbox";
import { hasGrant } from "@/server/access";

// The destination page checks access again, so a link to a record the reader can no longer see shows "denied".
const RECORD_PATHS: Record<string, string> = { lead: "/crm/leads/", task: "/crm/tasks/", request: "/requests/", conversation: "/crm/inbox/", ticket: "/crm/tickets/" };
// Commission queries have no detail page: reviewers work them on the team view, employees on their own commission page.
const KIND_PATHS: Record<string, string> = { "commission.query_raised": "/sales/commission", "commission.query_answered": "/me/commission" };

function linkFor(row: { kind: string; recordType: string; recordId: string }) {
  if (KIND_PATHS[row.kind]) return KIND_PATHS[row.kind];
  return RECORD_PATHS[row.recordType] ? `${RECORD_PATHS[row.recordType]}${row.recordId}` : null;
}

export default async function NotificationsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasGrant(session, "crm.notifications", "read")) redirect("/denied");
  const rows = await listNotifications(session);
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Customer service</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Notifications</h1>
      <p className="mt-3 text-sm leading-6 text-ink/75">These notices stay inside PLU. Nothing is sent by email, SMS, or WhatsApp.</p>
      <ul className="mt-6 grid gap-3">
        {rows.map((row) => (
          <li key={row.id} className="rounded-lg border border-line bg-porcelain px-4 py-3 text-sm">
            <p>{linkFor(row) ? <Link className="text-leaf underline decoration-gold underline-offset-4" href={linkFor(row)!}>{row.body}</Link> : row.body}</p>
            <p className="mt-1 text-xs text-ink/50">{row.kind} · {row.readAt ? "Read" : "Unread"}</p>
            {!row.readAt ? (
              <form action={markNotificationReadAction} className="mt-2"><input type="hidden" name="id" value={row.id} /><button className="underline" type="submit">Mark read</button></form>
            ) : null}
          </li>
        ))}
      </ul>
      {rows.length === 0 ? <p className="mt-6 text-sm text-ink/60">No notifications are stored.</p> : null}
    </main>
  );
}
