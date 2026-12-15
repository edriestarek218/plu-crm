import Link from "next/link";
import { redirect } from "next/navigation";
import { decideRequestAction, withdrawRequestAction } from "@/app/work-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { getRequest } from "@/server/requests";

export default async function RequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const query = await searchParams;
  const row = await getRequest(session, id);
  if (!row) redirect("/denied");
  const { request } = row;
  const isRequester = request.requesterUserId === session.userId;
  const canDecide = !isRequester && request.status === "submitted" && hasGrant(session, "requests", "review");
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50"><Link className="underline" href="/requests">Requests</Link> · {request.type} · {request.status}</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">{request.title}</h1>
      <p className="mt-2 text-sm text-ink/70">Reviewer {row.reviewerName ?? ""}{request.startsOn ? ` · ${request.startsOn} to ${request.endsOn}` : ""} · submitted {request.createdAt.toISOString().slice(0, 10)}</p>
      {query.error ? <p className="mt-4 text-sm text-red-800">{query.error}</p> : null}
      {query.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
      {request.body ? <p className="mt-4 whitespace-pre-wrap text-sm">{request.body}</p> : null}
      {request.decidedAt ? <p className="mt-4 rounded border border-line bg-porcelain px-3 py-2 text-sm">{request.status === "approved" ? "Approved" : "Rejected"} on {request.decidedAt.toISOString().slice(0, 10)}{request.decisionNote ? `: ${request.decisionNote}` : ""}</p> : null}
      {canDecide ? (
        <form action={decideRequestAction} className="mt-6 grid gap-3">
          <input type="hidden" name="id" value={request.id} />
          <input type="hidden" name="expectedVersion" value={request.recordVersion} />
          <label className="grid gap-1 text-sm">Note (required to reject)<textarea name="note" className="min-h-20 rounded border border-line bg-white px-3 py-2" /></label>
          <div className="flex gap-2">
            <button className="rounded bg-leaf px-4 py-2 text-sm text-white" type="submit" name="decision" value="approved">Approve</button>
            <button className="rounded border border-red-800 px-4 py-2 text-sm text-red-800" type="submit" name="decision" value="rejected">Reject</button>
          </div>
        </form>
      ) : null}
      {isRequester && request.status === "submitted" ? (
        <form action={withdrawRequestAction} className="mt-6"><input type="hidden" name="id" value={request.id} /><button className="text-sm text-red-800 underline" type="submit">Withdraw request</button></form>
      ) : null}
    </main>
  );
}
