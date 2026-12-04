"use client";

import { useFormStatus } from "react-dom";

const DEFAULT_CLASS = "w-fit rounded bg-leaf px-4 py-2 text-sm text-white disabled:opacity-60";

export function SubmitButton({ label, pendingLabel = "Saving", className, disabled = false }: { label: string; pendingLabel?: string; className?: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className={className ?? DEFAULT_CLASS} type="submit" disabled={pending || disabled} aria-busy={pending}>
      {pending ? pendingLabel : label}
    </button>
  );
}
