"use client";

import { useState } from "react";

export function IdempotencyField() {
  const [key] = useState(() => crypto.randomUUID());
  return <input suppressHydrationWarning type="hidden" name="idempotencyKey" value={key} />;
}
