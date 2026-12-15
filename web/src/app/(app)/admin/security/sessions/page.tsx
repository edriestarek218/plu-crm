import Link from "next/link";
import { redirect } from "next/navigation";
import { revokeSessionAction } from "@/app/admin-security-actions";
import { hasGrant } from "@/server/access";
import { liveSessions } from "@/server/admin/security";
import { getSession } from "@/server/auth";

const when = (date: Date) => date.toISOString().slice(0, 16).replace("T", " ");

export default async function SessionsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const rows = await liveSessions(session);
  if (!rows) redirect("/denied");
  const params = await searchParams;
  const canRevoke = hasGrant(session, "organization.security", "write");
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Security</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Sessions</h1>
      <p className="mt-3 text-sm text-ink/75">Signed-in sessions of this organization&apos;s members (UTC). Revoking one signs that browser out on its next request. See also <Link className="text-leaf underline" href="/admin/security/access-history">Access history</Link>.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Session revoked.</p> : null}
      <table className="mt-6 w-full text-sm">
        <thead><tr className="text-left text-ink/60"><th>Person</th><th>Signed in</th><th>Last seen</th><th>IP</th><th>Browser</th><th /></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t border-line">
              <td className="py-2">{row.userName}{row.id === session.sessionId ? " (this session)" : ""}</td>
              <td>{when(row.createdAt)}</td>
              <td>{when(row.lastSeenAt)}</td>
              <td>{row.ip || "—"}</td>
              <td className="max-w-64 truncate" title={row.userAgent}>{row.userAgent || "—"}</td>
              <td>{canRevoke ? <form action={revokeSessionAction}><input type="hidden" name="id" value={row.id} /><button className="text-red-800 underline" type="submit">Revoke</button></form> : null}</td>
            </tr>
          ))}
          {rows.length === 0 ? <tr><td colSpan={6} className="py-2 text-ink/60">No active sessions.</td></tr> : null}
        </tbody>
      </table>
    </main>
  );
}
