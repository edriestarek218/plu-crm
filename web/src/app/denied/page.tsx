import { logoutAction } from "@/app/actions";

export default function DeniedPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6">
      <p className="font-[family-name:var(--font-fraunces)] text-4xl text-leaf">PLU</p>
      <h1 className="mt-4 text-2xl font-medium">This workspace is closed</h1>
      <p className="mt-3 text-sm leading-6">
        Sales invoices include material cost, delivery cost, and gross profit. Your role cannot open them.
      </p>
      <form action={logoutAction} className="mt-6">
        <button className="rounded-md border border-line px-3 py-1.5 text-sm" type="submit">
          Sign out
        </button>
      </form>
    </main>
  );
}
