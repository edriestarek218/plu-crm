"use client";

import { useActionState } from "react";
import { createTokenAction } from "@/app/admin-security-actions";

const input = "rounded border border-line bg-white px-3 py-2";

export function CreateTokenForm({ scopes }: { scopes: readonly string[] }) {
  const [state, action, pending] = useActionState(createTokenAction, null);
  return (
    <form action={action} className="mt-4 grid gap-3 rounded-lg border border-line bg-porcelain p-4">
      <h2 className="text-lg text-leaf">New token</h2>
      <label className="grid gap-1 text-sm">Integration name<input name="name" required maxLength={80} className={input} /></label>
      <fieldset className="grid gap-1 text-sm">
        <legend>Scopes</legend>
        {scopes.map((scope) => <label key={scope} className="flex items-center gap-2"><input type="checkbox" name="scopes" value={scope} />{scope}</label>)}
      </fieldset>
      <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit" disabled={pending}>Create token</button>
      {state && "error" in state ? <p className="text-sm text-red-800" role="alert">{state.error}</p> : null}
      {state && "token" in state ? (
        <div className="grid gap-1 text-sm" role="status">
          <p>Copy this token now. It is shown only once.</p>
          <code className="break-all rounded border border-line bg-white px-3 py-2">{state.token}</code>
        </div>
      ) : null}
    </form>
  );
}
