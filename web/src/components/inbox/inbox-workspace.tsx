"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type DetailsState = { open: boolean; toggle: () => void };
const DetailsContext = createContext<DetailsState | null>(null);

/**
 * Persistent three-pane shell. Panes are server-rendered slots; this island only owns layout state:
 * which narrow-screen pane is visible (driven by the URL via `hasSelection`) and the details overlay.
 */
export function InboxWorkspace({ selectedId, directory, thread, context }: { selectedId: string | null; directory: ReactNode; thread: ReactNode; context: ReactNode }) {
  // Remember which conversation the overlay was opened for so it closes when the selection changes.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = selectedId !== null && openFor === selectedId;
  const state: DetailsState = { open, toggle: () => setOpenFor(open ? null : selectedId) };

  return (
    <DetailsContext.Provider value={state}>
      <div className="inbox-shell" data-selected={selectedId !== null} data-details-open={open}>
        <div className="inbox-pane inbox-dir-pane">{directory}</div>
        <div className="inbox-pane inbox-thread-pane">{thread}</div>
        {open ? <button type="button" className="inbox-scrim" aria-label="Close details" onClick={() => setOpenFor(null)} /> : null}
        <aside
          className="inbox-pane inbox-context-pane"
          aria-label="Customer context"
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpenFor(null);
          }}
        >
          <button type="button" className="inbox-context-close" onClick={() => setOpenFor(null)}>Close details</button>
          {context}
        </aside>
      </div>
    </DetailsContext.Provider>
  );
}

/** Shown below the xl breakpoint where the context pane becomes an overlay. */
export function DetailsToggle() {
  const details = useContext(DetailsContext);
  if (!details) return null;
  return (
    <button type="button" className="inbox-details-toggle" aria-expanded={details.open} onClick={details.toggle}>
      Details
    </button>
  );
}

/** Keeps the newest message in view when a conversation opens or a new message arrives. */
export function ChatScroller({ signal, children }: { signal: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [signal]);
  return <div ref={ref} className="chat-messages" role="log" aria-live="polite" aria-label="Messages">{children}</div>;
}
