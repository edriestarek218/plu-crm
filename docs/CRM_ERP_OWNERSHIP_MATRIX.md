# CRM and ERP ownership matrix

Date: 2026-12-04. Overlaps are recorded here. They are not silently dropped and they are not built twice.

| Concern | Authoritative owner | PLU today | ERP later | Conflict rule |
| --- | --- | --- | --- | --- |
| Customer relationship | PLU | Customers, contacts, external refs | Reads the shared customer business id | Do not auto-merge ambiguous names |
| Lead and follow-up | PLU | Leads, tasks, follow-ups, stage history | May store the lead id on an order | An order does not change the stage |
| Official order execution | ERP | External reference only, status `requested` until an authoritative response | Confirms the order and inventory | PLU does not mark confirmed by itself |
| Official invoice and payment | ERP | Invoice reference text and the Phase 07 finance ledger for imported operational invoices | Issues the invoice and records payment | A reference is not a Won lead and not a payment |
| Product, price, stock, procurement | ERP | Not stored | Catalog and stock | No PLU table was added |
| Direct costs and gross profit | Finance controls in PLU for imported invoices | Published EQ-FIN-GP-001 | May send authoritative actual costs later | Sales cannot read cost or gross profit columns |
| Operational evidence and handover | PLU | Evidence and handover rows | May read completion | No stock movement |
| Sales target values | PLU, when a person enters them | Versioned rows | Not an ERP ledger | Achievement unpublished while D10 is open |
| Payroll and commissions | Not assigned | Not implemented | Not implemented | No grant exists |
| Accounting period close | Not assigned | `period_assignment` stays pending approval | ERP developer must agree | No day-25 rule |

Shared identity, events, and the proposed API are in `docs/integration/`.
