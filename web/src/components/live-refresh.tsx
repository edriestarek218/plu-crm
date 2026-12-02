"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function LiveRefresh() {
  const router = useRouter();
  useEffect(() => {
    let source: EventSource | null = null;
    const open = () => {
      if (document.hidden || source) return;
      source = new EventSource("/api/events");
      source.onmessage = () => {
        const dirty = document.querySelector("form[data-dirty='true']");
        if (!dirty) router.refresh();
      };
    };
    const close = () => {
      source?.close();
      source = null;
    };
    open();
    document.addEventListener("visibilitychange", () => (document.hidden ? close() : open()));
    return () => close();
  }, [router]);
  return null;
}
