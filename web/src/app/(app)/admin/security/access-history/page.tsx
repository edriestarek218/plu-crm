import Link from "next/link";
import { redirect } from "next/navigation";
import { accessHistory } from "@/server/admin/security";
import { getSession } from "@/server/auth";

const LABELS: Record<string, string> = {
  "auth.login.succeeded": "Signed in",
  "auth.login.failed": "Sign-in failed",
  "auth.logout": "Signed out",
  "auth.session.revoked": "Session revoked",
};

export default async function AccessHistoryPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const rows = await accessHistory(session);
  if (!rows) redirect("/denied");
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Security</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Access history</h1>
      <p className="mt-3 text-sm text-ink/75">The latest 200 sign-in events in this organization (UTC). Attempts with an unknown email are kept at platform level only. Active sessions are on <Link className="text-leaf underline" href="/admin/security/sessions">Sessions</Link>.</p>
      <table className="mt-6 w-full text-sm">
        <thead><tr className="text-left text-ink/60"><th>When</th><th>Event</th><th>Person</th><th>Reason</th><th>IP</th><th>Browser</th></tr></thead>
        <tbody>
          {rows.map((row) => {
            const after = (row.after ?? {}) as { reason?: string; ip?: string; userAgent?: string };
            return (
              <tr key={row.id} className="border-t border-line">
                <td className="py-2">{row.createdAt.toISOString().slice(0, 19).replace("T", " ")}</td>
                <td>{LABELS[row.action] ?? row.action}</td>
                <td>{row.userName ?? "—"}</td>
                <td>{after.reason?.replace(/_/g, " ") ?? ""}</td>
                <td>{after.ip || "—"}</td>
                <td className="max-w-64 truncate" title={after.userAgent}>{after.userAgent || "—"}</td>
              </tr>
            );
          })}
          {rows.length === 0 ? <tr><td colSpan={6} className="py-2 text-ink/60">No sign-in events yet.</td></tr> : null}
        </tbody>
      </table>
    </main>
  );
}
