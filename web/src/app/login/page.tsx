import { loginAction, setDirectionAction } from "../actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  return (
    <main className="grid min-h-screen bg-paper lg:grid-cols-[minmax(0,28rem)_1fr]">
      <section className="flex flex-col justify-between bg-leaf px-8 py-10 text-porcelain">
        <div>
          <p className="font-[family-name:var(--font-display)] text-5xl">PLU</p>
          <p className="mt-3 text-sm tracking-wide text-gold">Powered by Scortech</p>
          <p className="mt-6 max-w-xs text-sm leading-6 text-porcelain/75">
            Working name and mark. This screen does not claim that either has been legally cleared.
          </p>
        </div>
        <p className="text-sm text-porcelain/70">A configurable CRM. The first tenant does not define the product.</p>
      </section>
      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md">
          <div className="mb-6 flex gap-2">
            <form action={setDirectionAction}>
              <input type="hidden" name="return" value="/login" />
              <input type="hidden" name="dir" value="ltr" />
              <button className="rounded-md px-2 py-1 text-sm" type="submit">
                English
              </button>
            </form>
            <form action={setDirectionAction}>
              <input type="hidden" name="return" value="/login" />
              <input type="hidden" name="dir" value="rtl" />
              <button className="rounded-md px-2 py-1 text-sm" type="submit">
                العربية
              </button>
            </form>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Sign in</h1>
          <form action={loginAction} className="mt-8 grid gap-4">
            <label className="grid gap-1 text-sm">
              Email
              <input name="email" type="email" required autoComplete="username" className="rounded-md border border-line bg-porcelain px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm">
              Password
              <input name="password" type="password" required autoComplete="current-password" className="rounded-md border border-line bg-porcelain px-3 py-2" />
            </label>
            {params.error === "rate" ? <p className="text-sm text-danger">Too many sign-in attempts. Wait a minute and try again.</p> : params.error ? <p className="text-sm text-danger">That email and password did not match.</p> : null}
            <button type="submit" className="rounded-md bg-leaf px-4 py-2.5 text-sm text-porcelain">
              Sign in
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
