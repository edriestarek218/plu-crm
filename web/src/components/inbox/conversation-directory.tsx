"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useRef, useState } from "react";
import { inboxHref, INBOX_VIEWS } from "./format";
import { RelativeTime } from "./inbox-time";

export type DirectoryRow = {
  id: string;
  title: string;
  customerName: string;
  channelName: string;
  connectionState: string;
  connection: string;
  status: string;
  priority: string;
  handlingMode: string;
  assigned: "me" | "other" | "none";
  unread: number;
  preview: string;
  lastActivity: string;
};

type Props = {
  rows: DirectoryRow[];
  selectedId: string | null;
  view: string;
  q: string;
  channel: string;
  priority: string;
  channels: { id: string; name: string }[];
  total: number;
  page: number;
  pageCount: number;
};

export function ConversationDirectory({ rows, selectedId, view, q, channel, priority, channels, total, page, pageCount }: Props) {
  const router = useRouter();
  const [text, setText] = useState(q);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const base = { view, q, channel, priority, c: selectedId ?? undefined };

  function go(next: Partial<typeof base>) {
    startTransition(() => router.replace(inboxHref({ ...base, page: 1, ...next })));
  }

  return (
    <section className="inbox-directory" aria-label="Conversations">
      <div className="inbox-dir-head">
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            clearTimeout(timer.current);
            go({ q: text });
          }}
        >
          <input
            type="search"
            name="q"
            value={text}
            placeholder="Search subject, number, customer"
            aria-label="Search conversations"
            autoComplete="off"
            onChange={(event) => {
              const value = event.target.value;
              setText(value);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => go({ q: value }), 350);
            }}
          />
        </form>
        <nav className="inbox-views" aria-label="Inbox views">
          {INBOX_VIEWS.map((item) => (
            <Link key={item.key} href={inboxHref({ ...base, view: item.key, page: 1 })} aria-current={view === item.key ? "page" : undefined} scroll={false}>{item.label}</Link>
          ))}
        </nav>
        <div className="inbox-filters">
          <select aria-label="Channel" value={channel} onChange={(event) => go({ channel: event.target.value })}>
            <option value="">Any channel</option>
            {channels.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <select aria-label="Priority" value={priority} onChange={(event) => go({ priority: event.target.value })}>
            <option value="">Any priority</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
            <option value="low">Low</option>
          </select>
          <span className="inbox-count">{total} total</span>
        </div>
      </div>

      <ul className="inbox-list">
        {rows.map((row) => {
          const selected = row.id === selectedId;
          const unread = selected ? 0 : row.unread;
          return (
            <li key={row.id}>
              <Link className="inbox-row" data-unread={unread > 0} aria-current={selected ? "true" : undefined} href={inboxHref({ ...base, c: row.id })} scroll={false}>
                <span className="inbox-row-top">
                  <strong>{row.title}</strong>
                  <span className="inbox-row-time"><RelativeTime iso={row.lastActivity} /></span>
                </span>
                <span className="inbox-row-who">{row.customerName || "Unresolved participant"}</span>
                <span className="inbox-row-preview">{row.preview || "No messages yet"}</span>
                <span className="inbox-row-meta">
                  <span>{row.channelName}</span>
                  {row.connectionState !== "connected" && row.connectionState !== "local" ? <span className="tag tag-warn">{row.connection}</span> : null}
                  {row.priority !== "normal" ? <span className={`tag tag-${row.priority}`}>{row.priority}</span> : null}
                  {row.handlingMode === "ai_handling" ? <span className="tag tag-ai">AI</span> : null}
                  {row.assigned === "none" ? <span className="tag">Unassigned</span> : row.assigned === "me" ? <span className="tag tag-me">Mine</span> : null}
                  {unread > 0 ? <span className="inbox-unread" aria-label={`${unread} unread`}>{unread}</span> : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {rows.length === 0 ? <p className="inbox-empty-list">No conversations match this view. The total above is the stored count.</p> : null}

      {pageCount > 1 ? (
        <div className="inbox-pager">
          {page > 1 ? <Link href={inboxHref({ ...base, page: page - 1 })} scroll={false}>Newer</Link> : <span />}
          <span>Page {page} of {pageCount}</span>
          {page < pageCount ? <Link href={inboxHref({ ...base, page: page + 1 })} scroll={false}>Older</Link> : <span />}
        </div>
      ) : null}
    </section>
  );
}
