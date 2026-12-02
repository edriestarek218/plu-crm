"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function LiveRefresh() {
  const router = useRouter();
  useEffect(() => {
    const source = new EventSource("/api/events");
    source.onmessage = () => {
      const dirty = document.querySelector("form[data-dirty='true']");
      if (!dirty) router.refresh();
    };
    return () => source.close();
  }, [router]);
  return null;
}
