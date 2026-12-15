import Link from "next/link";
import { redirect } from "next/navigation";
import { submitRequestAction } from "@/app/work-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listRequests, reviewerChoices } from "@/server/requests";

const input = "rounded border border-line bg-white px-3 py-2";
const TYPE_LABELS: Record<string, string> = { general: "General", leave: "Leave", absence: "Absence" };

export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const [rows, reviewers] = await Promise.all([listRequests(session), reviewerChoices(session)]);
  if (!rows) redirect("/denied");
  const params = await searchParams;
  const mine = rows.filter((row) => row.request.requesterUserId === session.userId);
  const toReview = rows.filter((row) => row.request.requesterUserId !== session.userId);
  const list = (items: typeof rows, empty: string) => (
    <ul className="mt-2 grid gap-2 text-sm">
      {items.map(({ request, reviewerName }) => (
        <li key={request.id} className="rounded-lg border border-line bg-porcelain px-4 py-3">
          <Link className="text-leaf underline" href={`/requests/${request.id}`}>{request.title}</Link>
          <span className="text-ink/60"> · {TYPE_LABELS[request.type]} · {request.status}{request.startsOn ? ` · ${request.startsOn} to ${request.endsOn}` : ""} · reviewer {reviewerName ?? ""}</span>
        </li>
      ))}
      {items.length === 0 ? <li className="text-ink/60">{empty}</li> : null}
    </ul>
  );
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Requests</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Internal and HR requests</h1>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {hasGrant(session, "requests", "review") ? <section className="mt-6"><h2 className="text-lg text-leaf">Waiting for your review</h2>{list(toReview.filter((row) => row.request.status === "submitted"), "Nothing to review.")}</section> : null}
      <section className="mt-6"><h2 className="text-lg text-leaf">Your requests</h2>{list(mine, "You have not made a request.")}</section>
      {hasGrant(session, "requests", "write") ? (
        <form action={submitRequestAction} className="mt-8 grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-2">
          <h2 className="text-lg text-leaf sm:col-span-2">New request</h2>
          <label className="grid gap-1 text-sm">Type<select name="type" className={input}>{Object.entries(TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="grid gap-1 text-sm">Reviewer
            <select name="reviewerEmployeeId" required className={input}><option value="">Choose…</option>{reviewers.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select>
          </label>
          <label className="grid gap-1 text-sm sm:col-span-2">Title<input name="title" required className={input} /></label>
          <label className="grid gap-1 text-sm">From (leave and absence)<input type="date" name="startsOn" className={input} /></label>
          <label className="grid gap-1 text-sm">To<input type="date" name="endsOn" className={input} /></label>
          <label className="grid gap-1 text-sm sm:col-span-2">Details<textarea name="body" className={`${input} min-h-24`} /></label>
          <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Submit request</button>
        </form>
      ) : null}
    </main>
  );
}
