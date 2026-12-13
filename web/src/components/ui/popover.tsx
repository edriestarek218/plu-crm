"use client";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type PopoverProps = {
  /** Renders the trigger. Spread `props` onto a button. */
  trigger: (props: { "aria-expanded": boolean; "aria-controls": string; "aria-haspopup": "dialog" | "menu"; onClick: () => void; ref: React.Ref<HTMLButtonElement> }) => React.ReactNode;
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
  label: string;
  align?: "start" | "end";
  role?: "dialog" | "menu";
  className?: string;
};

/**
 * Anchored panel rendered in a portal, so scroll containers such as table bodies never clip it.
 * Closes on Escape or an outside click and returns focus to its trigger.
 */
export function Popover({ trigger, children, label, align = "start", role = "dialog", className }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<React.CSSProperties>({ visibility: "hidden" });
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(id)}"]`)?.focus();
  }, [id]);

  const place = useCallback(() => {
    const anchor = button.current?.getBoundingClientRect();
    if (!anchor) return;
    const rtl = document.documentElement.dir === "rtl";
    const toEnd = (align === "end") !== rtl;
    const top = anchor.bottom + 6;
    const width = panel.current?.offsetWidth ?? 0;
    const room = window.innerWidth - width - 8;
    const style: React.CSSProperties = { top, maxHeight: Math.max(160, window.innerHeight - top - 12) };
    // Keep the whole panel inside the viewport; an off-screen panel would scroll the page and move its own anchor.
    if (toEnd) style.right = Math.min(Math.max(8, window.innerWidth - anchor.right), Math.max(8, room));
    else style.left = Math.min(Math.max(8, anchor.left), Math.max(8, room));
    setPosition(style);
  }, [align]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const first = panel.current?.querySelector<HTMLElement>("[autofocus],input:not([type=hidden]),select,button,a[href]");
    first?.focus();
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, close, place]);

  return (
    <>
      {trigger({ "aria-expanded": open, "aria-controls": id, "aria-haspopup": role, onClick: () => setOpen((value) => !value), ref: button })}
      {open ? createPortal(
        <div ref={panel} id={id} role={role} aria-label={label} className={["popover", className].filter(Boolean).join(" ")} style={position} onClick={(event) => event.stopPropagation()}>
          {typeof children === "function" ? children(close) : children}
        </div>,
        document.body,
      ) : null}
    </>
  );
}
