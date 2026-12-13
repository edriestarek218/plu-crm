import type { Session } from "./access";
import { listContacts, listCustomers } from "./crm/customers";
import { listInbox } from "./crm/inbox";
import { listLeads } from "./crm/leads";
import { listTickets } from "./crm/tickets";

export type SearchHit = { kind: "customer" | "contact" | "lead" | "ticket" | "conversation"; label: string; detail: string; href: string };

const PER_KIND = 5;

/**
 * Record search across CRM lists. Each source applies its own grant and row scope
 * (tenant, department, team or own), so results never exceed what the list pages show.
 */
export async function globalSearch(session: Session, raw: string): Promise<SearchHit[]> {
  const q = raw.trim().slice(0, 120);
  if (q.length < 2 || !session.organizationId) return [];
  const [customers, contacts, leads, tickets, conversations] = await Promise.allSettled([
    listCustomers(session, { q, page: 1, pageSize: PER_KIND }),
    listContacts(session, { q, page: 1 }),
    listLeads(session, { q, page: 1, pageSize: PER_KIND }),
    listTickets(session, { q, page: 1 }),
    listInbox(session, { q, view: "all", page: 1 }),
  ]);
  const hits: SearchHit[] = [];
  const ok = <T,>(result: PromiseSettledResult<T>) => (result.status === "fulfilled" ? result.value : null);
  for (const row of ok(customers)?.rows.slice(0, PER_KIND) ?? []) {
    hits.push({ kind: "customer", label: row.displayName, detail: [row.email, row.phone].filter(Boolean).join(" · "), href: `/crm/customers/${row.id}` });
  }
  for (const row of ok(contacts)?.rows.slice(0, PER_KIND) ?? []) {
    hits.push({ kind: "contact", label: row.contact.name, detail: row.customer.displayName, href: `/crm/customers/${row.customer.id}` });
  }
  for (const row of ok(leads)?.rows.slice(0, PER_KIND) ?? []) {
    hits.push({ kind: "lead", label: `${row.lead.businessNumber} · ${row.lead.title}`, detail: `${row.customerName} · ${row.stageName}`, href: `/crm/leads/${row.lead.id}` });
  }
  for (const row of ok(tickets)?.rows.slice(0, PER_KIND) ?? []) {
    hits.push({ kind: "ticket", label: `${row.ticket.ticketNumber} · ${row.ticket.subject}`, detail: row.customerName ?? "", href: `/crm/tickets/${row.ticket.id}` });
  }
  for (const row of ok(conversations)?.rows.slice(0, PER_KIND) ?? []) {
    hits.push({ kind: "conversation", label: row.conversation.subject, detail: row.preview, href: `/crm/inbox?c=${row.conversation.id}` });
  }
  return hits;
}
