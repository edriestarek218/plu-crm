import { redirect } from "next/navigation";
import { markNotificationReadAction } from "@/app/comm-actions";
import { getSession } from "@/server/auth";
import { listNotifications } from "@/server/crm/inbox";
import { hasGrant } from "@/server/access";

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
            <p>{row.body}</p>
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
