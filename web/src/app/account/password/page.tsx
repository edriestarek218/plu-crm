import { redirect } from "next/navigation";
import { changePasswordAction } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { getSession } from "@/server/auth";

export default async function PasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Account</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Replace your password</h1>
      <p className="mt-3 text-sm leading-6 text-ink/75">This temporary password can be used once. Choose a new password of at least 12 characters. Other sessions for this account are signed out.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">Enter the same password twice, with at least 12 characters.</p> : null}
      <form action={changePasswordAction} className="mt-6 grid gap-3">
        <label className="grid gap-1 text-sm">New password<input name="password" type="password" required minLength={12} className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Confirm<input name="confirm" type="password" required minLength={12} className="rounded border border-line bg-white px-3 py-2" /></label>
        <SubmitButton label="Save password" pendingLabel="Saving" />
      </form>
    </main>
  );
}
