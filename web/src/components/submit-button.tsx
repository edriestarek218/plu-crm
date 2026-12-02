"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({ label, pendingLabel = "Saving" }: { label: string; pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white disabled:opacity-60" type="submit" disabled={pending} aria-busy={pending}>
      {pending ? pendingLabel : label}
    </button>
  );
}
