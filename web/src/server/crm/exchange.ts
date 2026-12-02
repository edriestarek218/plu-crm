import { and, eq, isNull, ne, sql } from "drizzle-orm";
import type { Session } from "../access";
import { saveConfigurableValue } from "../columns";
import { contacts, conversations, customerActivities, customerExternalRefs, customers, datasets, fields, leads, messages, tickets } from "../db/schema";
import { createConversation, recordMessage } from "./inbox";
import { createLead } from "./leads";
import { createTicket } from "./tickets";
import { createTask, recordFollowUp } from "./work";
import type { SourceCell } from "../exchange/parse";
import { convertCell } from "../exchange/service";
import { currentDb } from "../tenant";
import { normalizeEmail, normalizePhone, splitTags } from "./identity";

type Mapping = { sourceHeader: string; fieldKey: string; required: boolean };
type Profile = { datasetKey: string; headerRow: number; identityFields: string[]; defaults: Record<string, string>; importMode: string };
export type PreparedCrm = { sourceRow: number; values: Record<string, string | null>; action: string; reason: string; matchId: string | null; matchCount: number };

const CUSTOMER_SYSTEM = new Set(["display_name", "kind", "status", "email", "phone", "preferred_language", "acquisition_source", "tags", "external_source", "external_id", "id"]);
const CONTACT_SYSTEM = new Set(["customer_id", "name", "job_title", "email", "phone", "is_primary", "id"]);

export async function prepareCrmRows(profile: Profile, mappings: Mapping[], table: SourceCell[][]): Promise<PreparedCrm[]> {
  if (table.length === 0) return [];
  const headers = table[0].map((cell) => cell.text ?? "");
  const fieldRows = await fieldsFor(profile.datasetKey);
  const prepared: PreparedCrm[] = [];
  const seen = new Map<string, number>();
  for (let index = 1; index < table.length; index += 1) {
    const source = table[index];
    if (source.every((cell) => cell.text === null)) continue;
    const values: Record<string, string | null> = { ...profile.defaults };
    const problems: string[] = [];
    for (const mapping of mappings) {
      const column = headers.indexOf(mapping.sourceHeader);
      const field = fieldRows.find((item) => item.key === mapping.fieldKey) ?? virtualField(mapping.fieldKey);
      if (!field) {
        problems.push(`${mapping.fieldKey} cannot be imported.`);
        continue;
      }
      const converted = convertCell(field, column >= 0 ? source[column] : undefined);
      if (converted.error) problems.push(`${mapping.sourceHeader}: ${converted.error}`);
      if (mapping.required && (converted.value === null || converted.value === "")) problems.push(`${mapping.sourceHeader} is required.`);
      if (converted.value !== undefined) values[mapping.fieldKey] = converted.value;
    }
    const creatingByBlankId = profile.identityFields.length === 1 && profile.identityFields[0] === "id" && !values.id && profile.importMode !== "update";
    for (const key of profile.identityFields) if (!values[key] && !creatingByBlankId) problems.push(`${key} is required to identify the record.`);
    const identity = profile.identityFields.map((key) => values[key] ?? "").join("\u0000");
    seen.set(identity, (seen.get(identity) ?? 0) + 1);
    const matches = problems.length ? [] : await matchRecords(profile, values);
    let action = "create";
    if (matches.length > 1) action = "ambiguous";
    else if (matches.length === 1 && profile.importMode === "create") action = "reject";
    else if (matches.length === 0 && profile.importMode === "update") action = "reject";
    else if (matches.length === 1) action = sameRecord(profile.datasetKey, matches[0], values) ? "unchanged" : "update";
    if ((seen.get(identity) ?? 0) > 1) action = "duplicate";
    if (!problems.length && action === "create") {
      const warning = await duplicateWarning(profile.datasetKey, values);
      if (warning) {
        action = "review";
        problems.push(warning);
      }
    }
    if (problems.length && action !== "review") action = "reject";
    let reason = problems[0] ?? "";
    if (!reason && action === "duplicate") reason = "This identity appears more than once in the file.";
    if (!reason && action === "ambiguous") reason = "More than one stored record matches this identity.";
    if (!reason && action === "reject" && matches.length === 1) reason = "Create-only import found an existing record.";
    if (!reason && action === "reject" && matches.length === 0) reason = "Update-only import found no record.";
    prepared.push({ sourceRow: index + profile.headerRow, values, action, reason, matchId: matches.length === 1 ? matches[0].id : null, matchCount: matches.length });
  }
  return prepared;
}

function virtualField(key: string) {
  if (["id", "external_source", "external_id", "customer_id", "lead_id", "business_number", "imported_lead_id"].includes(key)) return { key, dataType: "text", required: false, options: [] as string[], validation: {} };
  return null;
}

async function fieldsFor(datasetKey: string) {
  const [dataset] = await currentDb().select().from(datasets).where(eq(datasets.key, datasetKey)).limit(1);
  if (!dataset) return [];
  return currentDb().select().from(fields).where(and(eq(fields.datasetId, dataset.id), eq(fields.archived, false)));
}

async function matchRecords(profile: Profile, values: Record<string, string | null>) {
  if (profile.datasetKey === "contact") return matchContacts(profile.identityFields, values);
  if (profile.datasetKey === "lead") return matchLeads(profile.identityFields, values);
  if (profile.datasetKey === "customer") return matchCustomers(profile.identityFields, values);
  if (profile.datasetKey === "ticket") {
    if (values.id) return currentDb().select().from(tickets).where(eq(tickets.id, values.id));
    if (values.ticket_number) return currentDb().select().from(tickets).where(eq(tickets.ticketNumber, values.ticket_number));
  }
  if (profile.datasetKey === "message" && values.external_ref) return currentDb().select().from(messages).where(eq(messages.externalRef, values.external_ref));
  if (profile.datasetKey === "conversation") {
    if (values.id) return currentDb().select().from(conversations).where(eq(conversations.id, values.id));
    if (values.business_number) return currentDb().select().from(conversations).where(eq(conversations.businessNumber, values.business_number));
  }
  return [];
}

async function matchCustomers(identity: string[], values: Record<string, string | null>) {
  if (identity.includes("external_id")) {
    const refs = await currentDb()
      .select({ id: customerExternalRefs.customerId })
      .from(customerExternalRefs)
      .where(and(eq(customerExternalRefs.sourceLabel, values.external_source ?? ""), eq(customerExternalRefs.entityType, "customer"), eq(customerExternalRefs.externalId, values.external_id ?? "")));
    if (!refs.length) return [];
    const ids = [...new Set(refs.map((ref) => ref.id))];
    const rows = [];
    for (const id of ids) {
      const [customer] = await currentDb().select().from(customers).where(eq(customers.id, id)).limit(1);
      if (customer) rows.push(customer);
    }
    return rows;
  }
  if (!values.id) return [];
  return currentDb().select().from(customers).where(eq(customers.id, values.id));
}

async function matchContacts(identity: string[], values: Record<string, string | null>) {
  if (identity.includes("id")) return values.id ? currentDb().select().from(contacts).where(eq(contacts.id, values.id)) : [];
  if (!values.customer_id) return [];
  const [customer] = await currentDb().select({ id: customers.id }).from(customers).where(eq(customers.id, values.customer_id)).limit(1);
  if (!customer) return [];
  if (identity.includes("email")) {
    return currentDb().select().from(contacts).where(and(eq(contacts.customerId, values.customer_id), eq(contacts.emailNormalized, normalizeEmail(values.email)), isNull(contacts.archivedAt)));
  }
  return currentDb().select().from(contacts).where(and(eq(contacts.customerId, values.customer_id), eq(contacts.phoneNormalized, normalizePhone(values.phone)), isNull(contacts.archivedAt)));
}

function sameRecord(datasetKey: string, current: Record<string, unknown>, values: Record<string, string | null>) {
  const pairs = datasetKey === "customer"
    ? [["display_name", "displayName"], ["email", "email"], ["phone", "phone"], ["kind", "kind"], ["status", "status"]]
    : [["name", "name"], ["email", "email"], ["phone", "phone"], ["job_title", "jobTitle"]];
  return pairs.every(([key, column]) => !(key in values) || (values[key] !== null && String(current[column] ?? "") === values[key]));
}

async function duplicateWarning(datasetKey: string, values: Record<string, string | null>) {
  if (datasetKey !== "customer") {
    if ((datasetKey === "lead" || datasetKey === "task" || datasetKey === "follow_up") && !values.customer_id && !values.lead_id) {
      return "The row needs a customer or a lead identifier.";
    }
    if (values.customer_id) {
      const [customer] = await currentDb().select({ id: customers.id }).from(customers).where(eq(customers.id, values.customer_id)).limit(1);
      if (!customer) return "The customer identifier does not match a customer.";
    }
    if (values.lead_id) {
      const [lead] = await currentDb().select({ id: leads.id }).from(leads).where(eq(leads.id, values.lead_id)).limit(1);
      if (!lead) return "The lead identifier does not match a lead.";
    }
    return "";
  }
  const email = values.email ? normalizeEmail(values.email) : "";
  if (email) {
    const rows = await currentDb().select({ id: customers.id }).from(customers).where(and(eq(customers.emailNormalized, email), isNull(customers.archivedAt)));
    if (rows.length) return "This email matches an existing customer. The row was not merged.";
  }
  const phone = values.phone ? normalizePhone(values.phone) : "";
  if (phone) {
    const rows = await currentDb().select({ id: customers.id }).from(customers).where(and(eq(customers.phoneNormalized, phone), isNull(customers.archivedAt)));
    if (rows.length) return "This phone number matches an existing customer. The row was not merged.";
  }
  return "";
}

export async function writeCrmRow(session: Session, datasetKey: string, values: Record<string, string | null>, action: string) {
  if (datasetKey === "contact") return writeContact(session, values, action);
  if (datasetKey === "lead") return writeLead(session, values, action);
  if (datasetKey === "task") return writeTask(session, values);
  if (datasetKey === "follow_up") return writeFollowUp(session, values);
  if (datasetKey === "conversation") return writeConversation(session, values);
  if (datasetKey === "ticket") return writeTicket(session, values, action);
  if (datasetKey === "message") return writeMessage(session, values);
  return writeCustomer(session, values, action);
}

async function matchLeads(identity: string[], values: Record<string, string | null>) {
  if (identity.includes("id") && values.id) return currentDb().select().from(leads).where(eq(leads.id, values.id));
  if (identity.includes("business_number") && values.business_number) return currentDb().select().from(leads).where(eq(leads.businessNumber, values.business_number));
  if (identity.includes("imported_lead_id") && values.imported_lead_id) return currentDb().select().from(leads).where(eq(leads.importedLeadId, values.imported_lead_id));
  return [];
}

async function writeLead(session: Session, values: Record<string, string | null>, action: string) {
  if (action === "update") {
    const matches = await matchLeads(["id", "business_number", "imported_lead_id"].filter((key) => values[key]), values);
    const row = matches[0];
    if (!row) throw new Error("The lead was not found.");
    await currentDb().update(leads).set({
      ...(values.title ? { title: values.title } : {}),
      ...(values.source !== undefined ? { source: values.source ?? "" } : {}),
      updatedAt: new Date(),
    }).where(eq(leads.id, row.id));
    return row.id;
  }
  const created = await createLead(session, {
    title: values.title ?? "",
    customerId: values.customer_id ?? "",
    source: values.source ?? "",
    estimatedValue: values.estimated_value ?? "",
    importedLeadId: values.imported_lead_id ?? "",
  });
  if (!created.ok) throw new Error(created.error);
  return created.id;
}

async function writeTask(session: Session, values: Record<string, string | null>) {
  const created = await createTask(session, { title: values.title ?? "", customerId: values.customer_id ?? "", leadId: values.lead_id ?? "", dueOn: values.due_on ?? "" });
  if (!created.ok) throw new Error(created.error);
  return created.id;
}

async function writeConversation(session: Session, values: Record<string, string | null>) {
  const created = await createConversation(session, { subject: values.subject ?? "", customerId: values.customer_id ?? "", priority: values.priority ?? "" });
  if (!created.ok) throw new Error(created.error);
  return created.id;
}

async function writeTicket(session: Session, values: Record<string, string | null>, action: string) {
  if (action === "update" || values.ticket_number || values.id) {
    const matches = values.id
      ? await currentDb().select().from(tickets).where(eq(tickets.id, values.id))
      : values.ticket_number
        ? await currentDb().select().from(tickets).where(eq(tickets.ticketNumber, values.ticket_number))
        : [];
    const row = matches[0];
    if (row && action !== "create") {
      await currentDb().update(tickets).set({
        ...(values.subject ? { subject: values.subject } : {}),
        ...(values.status ? { status: values.status } : {}),
        ...(values.priority ? { priority: values.priority } : {}),
        updatedAt: new Date(),
      }).where(eq(tickets.id, row.id));
      return row.id;
    }
    if (row) return row.id;
  }
  const created = await createTicket(session, {
    subject: values.subject ?? "",
    description: values.description ?? "",
    customerId: values.customer_id ?? "",
    priority: values.priority ?? "normal",
  });
  if (!created.ok) throw new Error(created.error);
  return created.id;
}

async function writeMessage(session: Session, values: Record<string, string | null>) {
  let conversationId = values.conversation_id ?? "";
  if (!conversationId && values.business_number) {
    const [conversation] = await currentDb().select().from(conversations).where(eq(conversations.businessNumber, values.business_number)).limit(1);
    conversationId = conversation?.id ?? "";
  }
  if (!conversationId) throw new Error("The conversation identifier does not match a conversation.");
  const created = await recordMessage(session, {
    conversationId,
    direction: values.direction === "out" ? "out" : "in",
    body: values.body ?? "",
    externalRef: values.external_ref ?? "",
    provenance: "Historical import. Recorded locally. Not a live message and not delivered.",
  });
  if (!created.ok) throw new Error(created.error);
  return created.id;
}

async function writeFollowUp(session: Session, values: Record<string, string | null>) {
  const created = await recordFollowUp(session, {
    leadId: values.lead_id ?? "",
    customerId: values.customer_id ?? "",
    scheduledOn: values.scheduled_on ?? values.date ?? "",
    method: values.method ?? "",
    outcome: values.outcome ?? "",
    body: values.body ?? values.notes ?? "",
  });
  if (!created.ok) throw new Error(created.error);
  return created.id;
}

async function writeCustomer(session: Session, values: Record<string, string | null>, action: string) {
  const patch = customerPatch(values);
  let id = "";
  if (action === "update" && values.id) {
    await currentDb().update(customers).set(patch).where(eq(customers.id, values.id));
    id = values.id;
  } else if (action === "update" && values.external_source && values.external_id) {
    const [ref] = await currentDb().select().from(customerExternalRefs).where(and(eq(customerExternalRefs.sourceLabel, values.external_source), eq(customerExternalRefs.externalId, values.external_id), eq(customerExternalRefs.entityType, "customer"))).limit(1);
    if (!ref) throw new Error("The external reference was not found.");
    await currentDb().update(customers).set(patch).where(eq(customers.id, ref.customerId));
    id = ref.customerId;
  } else {
    if (!patch.displayName) throw new Error("Display name is required.");
    const [created] = await currentDb().insert(customers).values({ ...patch, displayName: patch.displayName, createdBy: session.userId }).returning();
    id = created.id;
  }
  if (values.external_source && values.external_id) {
    const existing = await currentDb().select().from(customerExternalRefs).where(and(eq(customerExternalRefs.sourceLabel, values.external_source), eq(customerExternalRefs.externalId, values.external_id), eq(customerExternalRefs.entityType, "customer"))).limit(1);
    if (!existing.length) await currentDb().insert(customerExternalRefs).values({ customerId: id, sourceLabel: values.external_source, externalId: values.external_id, entityType: "customer", provenance: "Data exchange" });
    else if (existing[0].customerId !== id) throw new Error("That external identifier already belongs to another customer.");
  }
  await writeCustom(session, "customer", id, values, CUSTOMER_SYSTEM);
  await currentDb().insert(customerActivities).values({ customerId: id, kind: "system", eventType: action === "update" ? "customer.updated" : "customer.imported", actorId: session.userId });
  return id;
}

function customerPatch(values: Record<string, string | null>) {
  return {
    ...(values.display_name !== undefined ? { displayName: values.display_name ?? "" } : {}),
    ...(values.kind !== undefined ? { kind: values.kind === "business" ? "business" : "individual" } : {}),
    ...(values.status !== undefined ? { status: values.status === "inactive" ? "inactive" : "active" } : {}),
    ...(values.email !== undefined ? { email: values.email, emailNormalized: values.email ? normalizeEmail(values.email) : null } : {}),
    ...(values.phone !== undefined ? { phone: values.phone, phoneNormalized: values.phone ? normalizePhone(values.phone) : null } : {}),
    ...(values.preferred_language !== undefined ? { preferredLanguage: values.preferred_language ?? "" } : {}),
    ...(values.acquisition_source !== undefined ? { acquisitionSource: values.acquisition_source ?? "" } : {}),
    ...(values.tags !== undefined ? { tags: splitTags(values.tags) } : {}),
    updatedAt: new Date(),
  };
}

async function writeContact(session: Session, values: Record<string, string | null>, action: string) {
  if (values.customer_id) {
    const [customer] = await currentDb().select({ id: customers.id }).from(customers).where(eq(customers.id, values.customer_id)).limit(1);
    if (!customer) throw new Error("The customer identifier does not match a customer.");
  }
  const patch = {
    ...(values.name !== undefined ? { name: values.name ?? "" } : {}),
    ...(values.job_title !== undefined ? { jobTitle: values.job_title ?? "" } : {}),
    ...(values.email !== undefined ? { email: values.email, emailNormalized: values.email ? normalizeEmail(values.email) : null } : {}),
    ...(values.phone !== undefined ? { phone: values.phone, phoneNormalized: values.phone ? normalizePhone(values.phone) : null } : {}),
    ...(values.is_primary !== undefined ? { isPrimary: values.is_primary === "true" } : {}),
    updatedAt: new Date(),
  };
  let savedId = values.id ?? "";
  if (action === "update" && values.id) await currentDb().update(contacts).set(patch).where(eq(contacts.id, values.id));
  else {
    if (!values.name || !values.customer_id) throw new Error("A contact needs a name and a customer.");
    const [created] = await currentDb().insert(contacts).values({ ...patch, customerId: values.customer_id, name: values.name, createdBy: session.userId }).returning();
    savedId = created.id;
  }
  const [row] = await currentDb().select().from(contacts).where(eq(contacts.id, savedId)).limit(1);
  if (!row) throw new Error("The contact was not found.");
  if (row.isPrimary) await currentDb().update(contacts).set({ isPrimary: false }).where(and(eq(contacts.customerId, row.customerId), ne(contacts.id, row.id)));
  await writeCustom(session, "contact", row.id, values, CONTACT_SYSTEM);
  await currentDb().insert(customerActivities).values({ customerId: row.customerId, contactId: row.id, kind: "system", eventType: "contact.imported", body: row.name, actorId: session.userId });
  return row.id;
}

async function writeCustom(session: Session, datasetKey: string, recordId: string, values: Record<string, string | null>, system: Set<string>) {
  const catalog = await fieldsFor(datasetKey);
  for (const [key, value] of Object.entries(values)) {
    if (system.has(key)) continue;
    const field = catalog.find((item) => item.key === key);
    if (!field || field.sourceKind === "calculated") continue;
    const saved = await saveConfigurableValue(session, field.id, recordId, value ?? "", { viaImport: true, skipRecalc: true });
    if (!saved.ok) throw new Error(saved.error);
  }
}

export async function customerExportRows(sessionOrganization: string) {
  void sessionOrganization;
  return currentDb().select().from(customers).where(isNull(customers.archivedAt)).orderBy(sql`${customers.displayName}`);
}
