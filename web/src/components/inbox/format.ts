// Shared by server and client inbox components. No browser or server-only APIs here.

export const DEFAULT_VIEW = "active";

export const INBOX_VIEWS = [
  { key: "active", label: "Active" },
  { key: "mine", label: "Mine" },
  { key: "unassigned", label: "Unassigned" },
  { key: "waiting", label: "Waiting" },
  { key: "unread", label: "Unread" },
  { key: "resolved", label: "Resolved" },
  { key: "all", label: "All" },
  { key: "open", label: "Open" },
  { key: "pending", label: "Pending" },
  { key: "archived", label: "Archived" },
] as const;

export const HANDLING_MODES = [
  { key: "unassigned", label: "Unassigned" },
  { key: "human_handling", label: "Human handling" },
  { key: "ai_copilot", label: "AI copilot (human sends)" },
  { key: "ai_handling", label: "AI handling" },
] as const;

/** Modes staff can select. AI modes stay readable for historical conversations only. */
export const HUMAN_HANDLING_MODES = HANDLING_MODES.filter((mode) => mode.key === "unassigned" || mode.key === "human_handling");

export function handlingLabel(mode: string) {
  return HANDLING_MODES.find((item) => item.key === mode)?.label ?? mode;
}

export type InboxParams = { view?: string; q?: string; channel?: string; priority?: string; page?: number | string; c?: string; before?: string };

/** Builds a /crm/inbox URL, omitting empty values and the default view. */
export function inboxHref(params: InboxParams) {
  const query = new URLSearchParams();
  if (params.view && params.view !== DEFAULT_VIEW) query.set("view", params.view);
  if (params.q?.trim()) query.set("q", params.q.trim());
  if (params.channel) query.set("channel", params.channel);
  if (params.priority) query.set("priority", params.priority);
  if (params.page && Number(params.page) > 1) query.set("page", String(params.page));
  if (params.c) query.set("c", params.c);
  if (params.before) query.set("before", params.before);
  const text = query.toString();
  return text ? `/crm/inbox?${text}` : "/crm/inbox";
}

/** What was actually done with a message. Never implies delivery that did not happen. */
export function deliveryText(message: { direction: string; recordingState: string; externalDelivery: string }) {
  if (message.direction === "internal") return "Internal note · staff only · not delivered to the customer";
  if (message.externalDelivery) return message.direction === "in" ? "WhatsApp incoming" : `WhatsApp outgoing · ${message.externalDelivery}`;
  if (message.direction === "in") return `Recorded incoming · ${message.recordingState}`;
  if (message.recordingState === "draft") return "Local draft · not sent";
  return `Recorded outgoing · ${message.recordingState} · not delivered`;
}

export function actorLabel(kind: string) {
  switch (kind) {
    case "ai": return "AI";
    case "ai_assisted": return "AI-assisted";
    case "integration": return "Integration";
    case "system": return "System";
    case "customer": return "";
    default: return "";
  }
}
