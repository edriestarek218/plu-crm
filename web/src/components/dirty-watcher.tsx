"use client";

import { useEffect, useRef } from "react";

export function DirtyWatcher() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const mark = () => form.setAttribute("data-dirty", "true");
    form.addEventListener("input", mark);
    return () => form.removeEventListener("input", mark);
  }, []);
  return <span ref={ref} hidden />;
}
