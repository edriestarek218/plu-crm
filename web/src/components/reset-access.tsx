"use client";

import { useState } from "react";
import { resetAccessAction } from "@/app/admin-actions";

export function ResetAccess({ userId }: { userId: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  return (
    <div>
      <button className="underline" type="button" onClick={async () => {
        const result = await resetAccessAction(userId);
        if (!result.ok) setError(result.error);
        else setPassword(result.temporaryPassword);
      }}>Reset access</button>
      {error ? <p className="text-red-800">{error}</p> : null}
      {password ? <p>Temporary password, shown once: <span className="font-medium">{password}</span> <button type="button" className="underline" onClick={() => navigator.clipboard.writeText(password)}>Copy</button></p> : null}
    </div>
  );
}
