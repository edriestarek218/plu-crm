"use client";

import { useSyncExternalStore } from "react";

// Server snapshots depend only on the stored timestamp (UTC), so hydration is deterministic.
// The client snapshot then switches to the viewer's local time zone.

function formatAbsolute(iso: string, timeZone: string | undefined) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone }).format(date);
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone }).format(date);
  return timeZone || !sameDay(date, new Date()) ? `${day}, ${time}` : time;
}

const never = () => () => {};

export function LocalTime({ iso }: { iso: string }) {
  const text = useSyncExternalStore(never, () => formatAbsolute(iso, undefined), () => `${formatAbsolute(iso, "UTC")} UTC`);
  return <time dateTime={iso} title={new Date(iso).toISOString()}>{text}</time>;
}

function relative(iso: string, now: number) {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const minutes = Math.floor((now - then) / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(then));
}

function everyMinute(callback: () => void) {
  const timer = setInterval(callback, 30000);
  return () => clearInterval(timer);
}

export function RelativeTime({ iso }: { iso: string }) {
  const text = useSyncExternalStore(everyMinute, () => relative(iso, Date.now()), () => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso)));
  return <time dateTime={iso} title={new Date(iso).toISOString()}>{text}</time>;
}
