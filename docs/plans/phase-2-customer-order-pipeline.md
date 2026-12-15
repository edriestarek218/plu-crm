# Phase 2: Customer, order and pipeline data, implementation plan

**Goal:** Close the Phase 2 rows of [`TECH_PLAN_GAP_CLOSURE.md`](../../TECH_PLAN_GAP_CLOSURE.md) §5: O9, O13, O14, O27, O28, O30, O31, B8, B9, B15, E67 (data capture), E107.

**Architecture:** One migration, `0024_customer_order_pipeline.sql`. New service files sit beside the existing ones under `web/src/server/crm/`. UI goes on the existing customer profile, the pipeline page and a new `/crm/customers/duplicates` page. It follows the existing patterns: `hasGrant`, then `withTenant`, then `currentDb()`; `recordVersion` for optimistic locking; `noteChange` and `customerActivities` for audit.

**Spec:** `TECH_PLAN_GAP_CLOSURE.md` §5, Phase 2. The Global Constraints there apply to every task.

## Decisions taken here (reversible, no client input needed)

- Consent is stored in the existing `customers.communication_preferences` jsonb under the keys `whatsapp_marketing`, `email_marketing` and `sms`, and defaults to absent, meaning no consent. No new column.
- "Qualified" stays a manual, recorded action (`qualified_at`, `qualified_by`) until the client defines it (Plan §7). Nothing marks a lead qualified automatically.
- A lead's probability is its own `probability` if set, else its stage's `probability`, else blank. The weighted value is `estimated_value × probability / 100` computed with decimal.js, and is blank when either input is blank (E107).
- A merge never touches `sales_invoices`, which belong to finance. The merged customer is archived with `merged_into_id`. The profile's Orders and invoices tab reads the survivor plus every customer merged into it.
- Order payment and delivery fields are visibility only. They are set by the integration (`authoritative`) path, never by the CRM form (consistent with Phase 1, Task 12).

## Migration `0024_customer_order_pipeline.sql`

- `customer_addresses`: id, organization_id, customer_id (FK with org), label, line1, area, city, governorate, is_default, archived_at, timestamps. A partial unique index allows one default address per customer while it is not archived.
- `customer_groups` (id, org, key, name, archived_at), unique on (org, key).
- `customer_group_members` (organization_id, customer_id, group_id), with primary key (customer_id, group_id).
- `customers`: adds `preferred_currency text not null default ''` and `merged_into_id uuid null`.
- `external_order_refs`: adds `payment_status`, `amount_paid numeric(18,4)`, `payment_due_on date`, `delivery_status`, `promised_at timestamptz`, `cancel_reason`, `refund_status`. All nullable or `''`.
- `pipeline_stages.probability numeric(5,2)` and `leads.probability numeric(5,2)`, both null and checked to be 0–100.
- `leads.qualified_at timestamptz` and `leads.qualified_by uuid`.
- RLS: ENABLE + FORCE + the `tenant_isolation` policy on the three new tables, the same as 0021.
- Seeds the groups retail, wholesale, vip and staff in each organization (insert … on conflict do nothing).

## Tasks

| # | Task | Service (web/src/server/…) | Test |
|---|---|---|---|
| 1 | Migration and schema.ts | `db/schema.ts` | `phase2.integration.test.ts`: tables exist, RLS hides another org's rows |
| 2 | Addresses (O14, O31, O9) | `crm/addresses.ts`: `listAddresses`, `saveAddress`, `archiveAddress`. Writing needs `crm.customers:write` plus a customer in scope; saving a default clears the others | out-of-scope customer refused; one default |
| 3 | Groups (O27) | `crm/groups.ts`: `listGroups`, `saveGroup` (needs `crm.customers:tenant`), `setCustomerGroups`. The customer list gains a `group` filter | filter returns members only; seller cannot create a group |
| 4 | Consent and currency (O28) | `storedCustomer` accepts `whatsappMarketing`, `emailMarketing`, `sms` and `preferredCurrency` (3-letter code or blank) | round-trip; invalid currency refused |
| 5 | Orders and invoices on the profile (O30, B15) | `crm/customer-commerce.ts`: `customerCommerce(session, id)` returns order refs (needs `sales.orders:read`) and approved, non-excluded invoices (needs `finance.invoices:read`) for the customer and its merged sources | seller without finance read sees no invoices; void copy hidden |
| 6 | Order payment and delivery visibility (O11–O14) | `recordExternalOrder` accepts the new fields only when `authoritative` | non-authoritative input ignored; authoritative stored |
| 7 | Pipeline and stage editor (B8) | `crm/pipelines.ts`: `savePipeline`, `saveStage`, `reorderStages`, `archiveStage`. Needs `crm.pipeline:admin` (new grant for owner and sales_manager). A stage with open leads cannot be archived | archive refused with open leads; probability out of range refused |
| 8 | Probability and weighted value (E107) | `crm/leads.ts`: `effectiveProbability`, `weightedValue`. Shown on the lead and as a pipeline column total | stage default used; lead override; blank when value missing |
| 9 | Qualified mark (E67 capture) | `markLeadQualified(session, id, expectedVersion)`. Needs `crm.leads:write` and a lead in scope; idempotent | set once; out-of-scope refused |
| 10 | Duplicate review and merge (B9) | `crm/customer-merge.ts`: `duplicateCandidates` (same normalized phone or email, or same name) and `mergeCustomers(session, survivorId, mergedId, expectedVersions)`, which needs `crm.customers:tenant`. It runs in one transaction, re-points customer_id on contacts, conversations, communication_identities, customer_activities, customer_external_refs, document_references, external_order_refs, follow_ups, internal_notes, leads, operational_evidence, tasks, tickets and whatsapp_order_requests, archives the merged customer with `merged_into_id`, and writes an activity on both | all children moved; invoices untouched; stale version refused; seller refused |
| 11 | Verification | — | tsc, eslint, full vitest, next build |

## Review Focus

1. Merging two customers where both have a default address: the survivor keeps its own default, and the merged default becomes non-default. Test in Task 10.
2. A seller opening the profile of a customer outside their scope gets nothing from the addresses, commerce or groups endpoints. Tests in Tasks 2 and 5.
3. A probability of 0 is a value, not blank: the weighted value is 0, not blank. Test in Task 8.
4. Archiving a stage that still has leads is refused, and so is archiving the last open stage of a pipeline. Test in Task 7.
5. A merged customer's invoices still appear on the survivor's profile. Test in Task 5.
