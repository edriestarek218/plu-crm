"use client";

import { useActionState, useState } from "react";
import { createMemberAction, generatePasswordAction } from "@/app/admin-actions";
import { DirtyWatcher } from "@/components/dirty-watcher";
import { SubmitButton } from "@/components/submit-button";

export function AccountCreate({ roles }: { roles: { id: string; code: string; label?:string }[] }) {
  const [state, action] = useActionState(createMemberAction, null);
  const [password, setPassword] = useState("");
  return (
    <form action={action} className="mt-8 grid gap-3 sm:grid-cols-2">
      <DirtyWatcher/>
      <p className="sm:col-span-2 text-sm text-ink/70">Leave the password blank to generate one on the server. It is shown once on this page and is not stored or written to the log. The person must replace it at the next sign-in. It expires in 24 hours.</p>
      {state?.error ? <p role="alert" className="sm:col-span-2 text-sm text-red-800">{state.error}</p> : null}
      {state?.temporaryPassword ? (
        <p className="sm:col-span-2 rounded border border-line bg-white px-3 py-2 text-sm">Temporary password: <span className="font-medium">{state.temporaryPassword}</span> <button type="button" className="underline" onClick={() => navigator.clipboard.writeText(state.temporaryPassword ?? "")}>Copy</button></p>
      ) : null}
      <label className="grid gap-1 text-sm">Name<input name="name" required className="rounded border border-line bg-white px-3 py-2" /></label>
      <label className="grid gap-1 text-sm">Email<input name="email" type="email" required className="rounded border border-line bg-white px-3 py-2" /></label>
      <label className="grid gap-1 text-sm">Temporary password, optional
        <input name="password" type="text" autoComplete="off" value={password} onChange={(event) => setPassword(event.target.value)} className="rounded border border-line bg-white px-3 py-2" />
      </label>
      <div className="flex items-end">
        <button type="button" className="rounded border border-line px-3 py-2 text-sm" onClick={async () => setPassword(await generatePasswordAction())}>Generate password</button>
      </div>
      <label className="grid gap-1 text-sm">Role
        <select name="roleCode" className="rounded border border-line bg-white px-3 py-2">{roles.map((role) => <option key={role.id} value={role.code}>{role.label || role.code}</option>)}</select>
      </label>
      <SubmitButton label="Create account" pendingLabel="Creating" />
    </form>
  );
}
