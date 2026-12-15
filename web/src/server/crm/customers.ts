import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import {
  contacts,
  customerActivities,
  customerExternalRefs,
  customerGroupMembers,
  customerGroups,
  customers,
  datasets,
  departments,
  employees,
  fields,
  fieldValues,
} from "../db/schema";
import { canReadField, saveConfigurableValue } from "../columns";
import { CONFLICT, finishIdempotency, noteChange, reserveIdempotency } from "../ops/changes";
import { withDeadlockRetry } from "../ops/retry";
import { currentDb, withTenant } from "../tenant";
import { normalizeEmail, normalizePhone, splitTags } from "./identity";

const PAGE_SIZE = 25;
const DEFAULT_PAGE_SIZE = PAGE_SIZE;
export const MAX_PAGE_SIZE = 2000;

export type CustomerInput = {
  kind?: string;
  displayName: string;
  status?: string;
  email?: string;
  phone?: string;
  preferredLanguage?: string;
  assignedEmployeeId?: string;
  departmentId?: string;
  acquisitionSource?: string;
  tags?: string;
  emailPreference?: boolean;
  phonePreference?: boolean;
  /** Marketing consent per channel. Absent means no consent. */
  whatsappMarketing?: boolean;
  emailMarketing?: boolean;
  sms?: boolean;
  /** ISO 4217 code, or blank. */
  preferredCurrency?: string;
  expectedVersion?: number;
  idempotencyKey?: string;
};

export function canReadCustomers(session: Session) {
  return Boolean(session.organizationId) && hasGrant(session, "crm.customers", "read");
}

export function seesAllCustomers(session: Session) {
  return hasGrant(session, "crm.customers", "tenant");
}

function cleanKind(value: string | undefined) {
  return value === "business" ? "business" : "individual";
}

function cleanStatus(value: string | undefined) {
  return value === "inactive" ? "inactive" : "active";
}

async function actorEmployee(session: Session) {
  const [employee] = await currentDb().select().from(employees).where(eq(employees.userId, session.userId)).limit(1);
  return employee ?? null;
}

export async function customerVisibility(session: Session) {
  return scope(session);
}

async function scope(session: Session) {
  if (seesAllCustomers(session)) return undefined;
  const employee = await actorEmployee(session);
  if (!employee) return sql`false`;
  if (hasGrant(session, "crm.customers", "team") && employee.teamId && !hasGrant(session, "crm.customers", "department") && !hasGrant(session, "crm.customers", "write")) {
    return sql`${customers.assignedEmployeeId} = ${employee.id} or ${customers.assignedEmployeeId} in (select id from employees where team_id = ${employee.teamId} and organization_id = app_current_org())`;
  }
  const departmentWide = hasGrant(session, "crm.customers", "department") || hasGrant(session, "crm.customers", "write");
  if (departmentWide && employee.departmentId) {
    return or(eq(customers.assignedEmployeeId, employee.id), eq(customers.departmentId, employee.departmentId));
  }
  return eq(customers.assignedEmployeeId, employee.id);
}

async function recordActivity(session: Session, customerId: string, eventType: string, body = "", contactId?: string) {
  await currentDb().insert(customerActivities).values({
    customerId,
    contactId,
    kind: "system",
    eventType,
    body,
    actorId: session.userId,
  });
}

const CURRENCY_ERROR = "Enter the currency as a three-letter code, for example EGP.";
function validCurrency(value: string | undefined) {
  return !value?.trim() || /^[A-Za-z]{3}$/.test(value.trim());
}

function storedCustomer(input: CustomerInput) {
  const email = input.email?.trim() || null;
  const phone = input.phone?.trim() || null;
  return {
    kind: cleanKind(input.kind),
    displayName: input.displayName.trim(),
    status: cleanStatus(input.status),
    email,
    emailNormalized: email ? normalizeEmail(email) : null,
    phone,
    phoneNormalized: phone ? normalizePhone(phone) : null,
    preferredLanguage: input.preferredLanguage?.trim() ?? "",
    assignedEmployeeId: input.assignedEmployeeId || null,
    departmentId: input.departmentId || null,
    acquisitionSource: input.acquisitionSource?.trim() ?? "",
    tags: splitTags(input.tags),
    communicationPreferences: {
      email: Boolean(input.emailPreference),
      phone: Boolean(input.phonePreference),
      whatsapp_marketing: Boolean(input.whatsappMarketing),
      email_marketing: Boolean(input.emailMarketing),
      sms: Boolean(input.sms),
    },
    preferredCurrency: input.preferredCurrency?.trim().toUpperCase() ?? "",
    updatedAt: new Date(),
  };
}

export async function customerChoices(session: Session) {
  if (!canReadCustomers(session)) return { employees: [], departments: [] };
  return withTenant(session, async () => {
    const [people, teams] = await Promise.all([
      currentDb().select().from(employees).orderBy(asc(employees.displayName)),
      currentDb().select().from(departments).orderBy(asc(departments.name)),
    ]);
    return { employees: people, departments: teams };
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CustomerListQuery = {
  q?: string;
  kind?: string;
  status?: string;
  assigned?: string;
  department?: string;
  archived?: string;
  page?: number;
  pageSize?: number;
  kinds?: string[];
  statuses?: string[];
  assignedIds?: string[];
  departments?: string[];
  name?: string;
  email?: string;
  phone?: string;
  updatedFrom?: string;
  updatedTo?: string;
  /** Restrict to these records (selected-row export). An empty list matches nothing. */
  ids?: string[];
  /** Customer group id. */
  group?: string;
  sort?: { id: string; desc: boolean } | null;
};

export const CUSTOMER_SORTS = ["name", "kind", "status", "email", "phone", "updated"] as const;

function customerOrder(sort: CustomerListQuery["sort"]) {
  const column = {
    name: customers.displayName,
    kind: customers.kind,
    status: customers.status,
    email: customers.email,
    phone: customers.phone,
    updated: customers.updatedAt,
  }[sort?.id ?? "name"] ?? customers.displayName;
  const direction = sort?.desc ? desc : asc;
  return [sort?.desc ? sql`${column} desc nulls last` : sql`${column} asc nulls last`, direction(customers.id)];
}

export async function listCustomers(
  session: Session,
  query: CustomerListQuery,
) {
  if (!canReadCustomers(session)) return null;
  const PAGE_SIZE = Math.min(Math.max(query.pageSize ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
  return withTenant(session, async () => {
    const page = Math.max(1, query.page ?? 1);
    const visible = await scope(session);
    const filters = [query.archived === "yes" ? sql`${customers.archivedAt} is not null` : isNull(customers.archivedAt), ...customerFilters(query)];
    if (visible) filters.push(visible);
    const where = and(...filters);
    const [count] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(customers).where(where);
    const rows = await currentDb()
      .select()
      .from(customers)
      .where(where)
      .orderBy(...customerOrder(query.sort))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE);
    const [dataset] = await currentDb().select().from(datasets).where(eq(datasets.key, "customer")).limit(1);
    const columns: { id: string; label: string }[] = [];
    const values: Record<string, Record<string, string>> = {};
    if (dataset) {
      const catalog = (await currentDb()
        .select()
        .from(fields)
        .where(and(eq(fields.datasetId, dataset.id), eq(fields.archived, false), eq(fields.hidden, false)))
        .orderBy(asc(fields.sortOrder)))
        .filter((field) => !SYSTEM_KEYS.has(field.key) && field.sourceKind !== "calculated");
      for (const field of catalog) {
        if (await canReadField(session, field.id)) columns.push({ id: field.id, label: field.label });
      }
      if (columns.length && rows.length) {
        const stored = await currentDb().select().from(fieldValues).where(and(
          inArray(fieldValues.fieldId, columns.map((column) => column.id)),
          inArray(fieldValues.recordId, rows.map((row) => row.id)),
        ));
        for (const item of stored) {
          values[item.recordId] ??= {};
          values[item.recordId][item.fieldId] = item.valueText ?? item.valueDecimal ?? "";
        }
      }
    }
    return { rows, columns, values, page, pageSize: PAGE_SIZE, total: count?.n ?? 0, pageCount: Math.max(1, Math.ceil((count?.n ?? 0) / PAGE_SIZE)) };
  });
}

/** The list filters of `query`, without scope or archive state. Shared with marketing audiences. */
export function customerFilters(query: CustomerListQuery) {
  const filters: SQL[] = [];
  const kinds = [query.kind, ...(query.kinds ?? [])].filter((value): value is string => value === "individual" || value === "business");
  if (kinds.length) filters.push(inArray(customers.kind, kinds));
  const statuses = [query.status, ...(query.statuses ?? [])].filter((value): value is string => value === "active" || value === "inactive");
  if (statuses.length) filters.push(inArray(customers.status, statuses));
  const assigned = [query.assigned, ...(query.assignedIds ?? [])].filter((value): value is string => Boolean(value && UUID.test(value)));
  if (assigned.length) filters.push(inArray(customers.assignedEmployeeId, assigned));
  const departmentIds = [query.department, ...(query.departments ?? [])].filter((value): value is string => Boolean(value && UUID.test(value)));
  if (departmentIds.length) filters.push(inArray(customers.departmentId, departmentIds));
  if (query.group && UUID.test(query.group)) filters.push(sql`${customers.id} in (select customer_id from customer_group_members where group_id = ${query.group})`);
  if (query.name?.trim()) filters.push(ilike(customers.displayName, `%${query.name.trim()}%`));
  if (query.email?.trim()) filters.push(ilike(customers.email, `%${query.email.trim()}%`));
  if (query.phone?.trim()) filters.push(ilike(customers.phone, `%${query.phone.trim()}%`));
  if (query.updatedFrom) filters.push(sql`${customers.updatedAt} >= ${query.updatedFrom}::date`);
  if (query.updatedTo) filters.push(sql`${customers.updatedAt} < ${query.updatedTo}::date + 1`);
  if (query.ids) filters.push(query.ids.length ? inArray(customers.id, query.ids.filter((id) => UUID.test(id))) : sql`false`);
  const term = query.q?.trim();
  if (term) {
    const pattern = `%${term}%`;
    filters.push(or(
      ilike(customers.displayName, pattern),
      ilike(customers.email, pattern),
      ilike(customers.phone, pattern),
      sql`${customers.id}::text ilike ${pattern}`,
      sql`exists (select 1 from contacts where contacts.customer_id = ${customers.id} and contacts.archived_at is null and (contacts.name ilike ${pattern} or contacts.email ilike ${pattern} or contacts.phone ilike ${pattern}))`,
    )!);
  }
  return filters;
}

export async function customerMetrics(session: Session) {
  if (!canReadCustomers(session)) return null;
  return withTenant(session, async () => {
    const visible = await scope(session);
    const where = and(isNull(customers.archivedAt), visible);
    const [row] = await currentDb()
      .select({
        customers: sql<number>`count(*)::int`,
        individuals: sql<number>`count(*) filter (where ${customers.kind} = 'individual')::int`,
        businesses: sql<number>`count(*) filter (where ${customers.kind} = 'business')::int`,
      })
      .from(customers)
      .where(where);
    const contactWhere = and(isNull(contacts.archivedAt), isNull(customers.archivedAt), visible);
    const [contactRow] = await currentDb()
      .select({ contacts: sql<number>`count(*)::int` })
      .from(contacts)
      .innerJoin(customers, eq(customers.id, contacts.customerId))
      .where(contactWhere);
    return {
      customers: row?.customers ?? 0,
      individuals: row?.individuals ?? 0,
      businesses: row?.businesses ?? 0,
      contacts: contactRow?.contacts ?? 0,
    };
  });
}

export async function getCustomer(session: Session, id: string) {
  if (!canReadCustomers(session)) return null;
  return withTenant(session, async () => {
    const visible = await scope(session);
    const [customer] = await currentDb().select().from(customers).where(and(eq(customers.id, id), visible)).limit(1);
    if (!customer) return null;
    const [related, notes, activity, refs, custom, groups] = await Promise.all([
      currentDb().select().from(contacts).where(eq(contacts.customerId, id)).orderBy(desc(contacts.isPrimary), asc(contacts.name)),
      hasGrant(session, "crm.notes", "read")
        ? currentDb().select().from(customerActivities).where(and(eq(customerActivities.customerId, id), eq(customerActivities.kind, "note"))).orderBy(desc(customerActivities.createdAt))
        : Promise.resolve([]),
      hasGrant(session, "crm.activity", "read")
        ? currentDb().select().from(customerActivities).where(and(eq(customerActivities.customerId, id), eq(customerActivities.kind, "system"))).orderBy(desc(customerActivities.createdAt))
        : Promise.resolve([]),
      currentDb().select().from(customerExternalRefs).where(eq(customerExternalRefs.customerId, id)).orderBy(asc(customerExternalRefs.sourceLabel)),
      customFields(session, "customer", id),
      currentDb().select({ id: customerGroups.id, key: customerGroups.key, name: customerGroups.name }).from(customerGroupMembers)
        .innerJoin(customerGroups, eq(customerGroups.id, customerGroupMembers.groupId))
        .where(eq(customerGroupMembers.customerId, id)).orderBy(asc(customerGroups.name)),
    ]);
    const contactCustom = [];
    for (const contact of related) contactCustom.push({ id: contact.id, fields: await customFields(session, "contact", contact.id) });
    return { customer, contacts: related, notes, activity, refs, custom, contactCustom, groups };
  });
}

const SYSTEM_KEYS = new Set(["display_name", "kind", "status", "email", "phone", "preferred_language", "acquisition_source", "tags", "customer_id", "name", "job_title", "is_primary", "business_number", "title", "imported_lead_id", "source", "priority", "estimated_value", "due_on", "lead_id", "scheduled_on", "method", "outcome", "body"]);

export async function customFields(session: Session, datasetKey: string, recordId: string) {
  const [dataset] = await currentDb().select().from(datasets).where(eq(datasets.key, datasetKey)).limit(1);
  if (!dataset) return [];
  const catalog = (await currentDb().select().from(fields).where(and(eq(fields.datasetId, dataset.id), eq(fields.archived, false)))).filter((field) => !SYSTEM_KEYS.has(field.key) && field.sourceKind !== "calculated");
  const readable = [];
  for (const field of catalog) if (await canReadField(session, field.id)) readable.push(field);
  const stored = readable.length ? await currentDb().select().from(fieldValues).where(eq(fieldValues.recordId, recordId)) : [];
  return readable.map((field) => {
    const row = stored.find((item) => item.fieldId === field.id);
    return { field, value: String(row?.valueText ?? row?.valueDecimal ?? ""), version: row?.recordVersion ?? 0 };
  });
}

export async function createCustomer(session: Session, input: CustomerInput) {
  if (!session.organizationId || !hasGrant(session, "crm.customers", "write")) return { ok: false as const, error: "Forbidden" };
  const displayName = input.displayName.trim();
  if (!displayName) return { ok: false as const, error: "Enter the customer name." };
  if (!validCurrency(input.preferredCurrency)) return { ok: false as const, error: CURRENCY_ERROR };
  return withTenant(session, async () => {
    const hash = `${displayName}|${input.email ?? ""}|${input.phone ?? ""}`;
    const reserved = await reserveIdempotency(session, "customer.create", input.idempotencyKey, hash);
    if (!reserved.fresh) {
      if (reserved.conflict || !reserved.recordId) return { ok: false as const, conflict: true, error: "This customer request was already submitted with different details." };
      return { ok: true as const, id: reserved.recordId };
    }
    const [created] = await currentDb().insert(customers).values({ ...storedCustomer({ ...input, displayName }), createdBy: session.userId }).returning();
    await finishIdempotency(session, "customer.create", input.idempotencyKey, created.id);
    await noteChange("customer", created.id, "created", 1);
    await recordActivity(session, created.id, "customer.created", displayName);
    return { ok: true as const, id: created.id };
  });
}

export async function updateCustomer(session: Session, id: string, input: CustomerInput) {
  if (!hasGrant(session, "crm.customers", "write")) return { ok: false as const, error: "Forbidden" };
  if (!input.displayName.trim()) return { ok: false as const, error: "Enter the customer name." };
  if (!validCurrency(input.preferredCurrency)) return { ok: false as const, error: CURRENCY_ERROR };
  return withDeadlockRetry(() => withTenant(session, async () => {
    const visible = await scope(session);
    const [existing] = await currentDb().select().from(customers).where(and(eq(customers.id, id), visible)).limit(1);
    if (!existing) return { ok: false as const, error: "Forbidden" };
    if (input.expectedVersion === undefined || input.expectedVersion !== existing.recordVersion) {
      return { ok: false as const, conflict: true, error: CONFLICT };
    }
    const [updated] = await currentDb().update(customers).set({ ...storedCustomer(input), recordVersion: sql`${customers.recordVersion} + 1` }).where(and(eq(customers.id, id), eq(customers.recordVersion, input.expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await noteChange("customer", id, "updated", updated.recordVersion);
    if (existing.assignedEmployeeId !== (input.assignedEmployeeId || null)) await recordActivity(session, id, "customer.assigned");
    await recordActivity(session, id, "customer.updated");
    return { ok: true as const };
  }));
}

export async function archiveCustomer(session: Session, id: string) {
  if (!hasGrant(session, "crm.customers", "archive")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const visible = await scope(session);
    const [existing] = await currentDb().update(customers).set({ archivedAt: new Date(), updatedAt: new Date() }).where(and(eq(customers.id, id), visible, isNull(customers.archivedAt))).returning();
    if (!existing) return { ok: false as const, error: "Forbidden" };
    await recordActivity(session, id, "customer.archived");
    return { ok: true as const };
  });
}

export async function addNote(session: Session, customerId: string, body: string) {
  if (!hasGrant(session, "crm.notes", "write")) return { ok: false as const, error: "Forbidden" };
  const text = body.trim();
  if (!text) return { ok: false as const, error: "Write the note before saving it." };
  return withTenant(session, async () => {
    const visible = await scope(session);
    const [customer] = await currentDb().select({ id: customers.id }).from(customers).where(and(eq(customers.id, customerId), visible)).limit(1);
    if (!customer) return { ok: false as const, error: "Forbidden" };
    await currentDb().insert(customerActivities).values({ customerId, kind: "note", eventType: "note", body: text, actorId: session.userId });
    return { ok: true as const };
  });
}

export async function addExternalRef(session: Session, customerId: string, sourceLabel: string, externalId: string) {
  if (!hasGrant(session, "crm.customers", "write")) return { ok: false as const, error: "Forbidden" };
  const source = sourceLabel.trim();
  const external = externalId.trim();
  if (!source || !external) return { ok: false as const, error: "Enter the source name and the external identifier." };
  return withTenant(session, async () => {
    const visible = await scope(session);
    const [customer] = await currentDb().select({ id: customers.id }).from(customers).where(and(eq(customers.id, customerId), visible)).limit(1);
    if (!customer) return { ok: false as const, error: "Forbidden" };
    const clash = await currentDb()
      .select()
      .from(customerExternalRefs)
      .where(and(eq(customerExternalRefs.sourceLabel, source), eq(customerExternalRefs.entityType, "customer"), eq(customerExternalRefs.externalId, external)));
    if (clash.length && clash[0].customerId !== customerId) return { ok: false as const, error: "That external identifier already belongs to another customer." };
    if (!clash.length) {
      await currentDb().insert(customerExternalRefs).values({ customerId, sourceLabel: source, externalId: external, entityType: "customer", provenance: "Entered in the customer profile." });
      await recordActivity(session, customerId, "customer.reference", source);
    }
    return { ok: true as const };
  });
}

export async function listContacts(session: Session, query: { q?: string; page?: number }) {
  if (!session.organizationId || !hasGrant(session, "crm.contacts", "read") || !canReadCustomers(session)) return null;
  return withTenant(session, async () => {
    const page = Math.max(1, query.page ?? 1);
    const visible = await scope(session);
    const filters = [isNull(contacts.archivedAt), isNull(customers.archivedAt)];
    if (visible) filters.push(visible);
    const term = query.q?.trim();
    if (term) filters.push(or(ilike(contacts.name, `%${term}%`), ilike(contacts.email, `%${term}%`), ilike(customers.displayName, `%${term}%`))!);
    const where = and(...filters);
    const [count] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(contacts).innerJoin(customers, eq(customers.id, contacts.customerId)).where(where);
    const rows = await currentDb()
      .select({ contact: contacts, customer: customers })
      .from(contacts)
      .innerJoin(customers, eq(customers.id, contacts.customerId))
      .where(where)
      .orderBy(asc(contacts.name))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE);
    return { rows, page, pageSize: PAGE_SIZE, total: count?.n ?? 0, pageCount: Math.max(1, Math.ceil((count?.n ?? 0) / PAGE_SIZE)) };
  });
}

export async function saveContact(
  session: Session,
  input: { id?: string; customerId: string; name: string; jobTitle?: string; email?: string; phone?: string; isPrimary?: boolean; expectedVersion?: number },
) {
  if (!hasGrant(session, "crm.contacts", "write")) return { ok: false as const, error: "Forbidden" };
  const name = input.name.trim();
  if (!name) return { ok: false as const, error: "Enter the contact name." };
  return withTenant(session, async () => {
    const visible = await scope(session);
    const [customer] = await currentDb().select().from(customers).where(and(eq(customers.id, input.customerId), visible)).limit(1);
    if (!customer) return { ok: false as const, error: "Choose a customer you can access." };
    const email = input.email?.trim() || null;
    const phone = input.phone?.trim() || null;
    const values = {
      customerId: customer.id,
      name,
      jobTitle: input.jobTitle?.trim() ?? "",
      email,
      emailNormalized: email ? normalizeEmail(email) : null,
      phone,
      phoneNormalized: phone ? normalizePhone(phone) : null,
      isPrimary: Boolean(input.isPrimary),
      updatedAt: new Date(),
    };
    if (input.id && (input.expectedVersion === undefined || !Number.isInteger(input.expectedVersion))) {
      return { ok: false as const, conflict: true, error: "Reload this contact before saving. The record version is missing." };
    }
    const [saved] = input.id
      ? await currentDb().update(contacts).set({ ...values, recordVersion: sql`${contacts.recordVersion} + 1` }).where(and(eq(contacts.id, input.id), eq(contacts.customerId, customer.id), eq(contacts.recordVersion, input.expectedVersion!))).returning()
      : await currentDb().insert(contacts).values({ ...values, createdBy: session.userId }).returning();
    if (input.id && !saved) return { ok: false as const, conflict: true, error: "Someone else saved this contact. Reload it, keep your notes, and apply the change again." };
    if (!saved) return { ok: false as const, error: "The contact was not found." };
    if (saved.isPrimary) {
      await currentDb().update(contacts).set({ isPrimary: false }).where(and(eq(contacts.customerId, customer.id), sql`${contacts.id} <> ${saved.id}`));
    }
    await recordActivity(session, customer.id, input.id ? "contact.updated" : "contact.created", name, saved.id);
    return { ok: true as const, id: saved.id };
  });
}

export async function archiveContact(session: Session, id: string) {
  if (!hasGrant(session, "crm.contacts", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const visible = await scope(session);
    const [row] = await currentDb()
      .select({ contact: contacts })
      .from(contacts)
      .innerJoin(customers, eq(customers.id, contacts.customerId))
      .where(and(eq(contacts.id, id), visible))
      .limit(1);
    if (!row) return { ok: false as const, error: "Forbidden" };
    await currentDb().update(contacts).set({ archivedAt: new Date(), updatedAt: new Date() }).where(eq(contacts.id, id));
    await recordActivity(session, row.contact.customerId, "contact.archived", row.contact.name, id);
    return { ok: true as const };
  });
}

export async function saveCustomerCustom(session: Session, customerId: string, fieldId: string, value: string, expectedVersion?: number) {
  if (!hasGrant(session, "crm.customers", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const visible = await scope(session);
    const [customer] = await currentDb().select({ id: customers.id }).from(customers).where(and(eq(customers.id, customerId), visible)).limit(1);
    if (!customer) return { ok: false as const, error: "Forbidden" };
    return saveConfigurableValue(session, fieldId, customerId, value, { skipRecalc: true, expectedVersion });
  });
}

export async function saveContactCustom(session: Session, contactId: string, fieldId: string, value: string, expectedVersion?: number) {
  if (!hasGrant(session, "crm.contacts", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [contact] = await currentDb().select().from(contacts).where(eq(contacts.id, contactId)).limit(1);
    if (!contact) return { ok: false as const, error: "Forbidden" };
    const visible = await scope(session);
    const [customer] = await currentDb().select({ id: customers.id }).from(customers).where(and(eq(customers.id, contact.customerId), visible)).limit(1);
    if (!customer) return { ok: false as const, error: "Forbidden" };
    return saveConfigurableValue(session, fieldId, contactId, value, { skipRecalc: true, expectedVersion });
  });
}
