# Shared identity contract

Stable internal ids are UUIDs. External systems add their own refs. They do not replace the internal id.

| Entity | Internal id | External ref | Matching rule |
| --- | --- | --- | --- |
| Organization | organizations.id | None in this phase | Tenant is the session organization. A row from another organization is invisible under row-level security |
| Customer | customers.id | customer_external_refs (source label, entity type, external id) | One exact ref links. More than one name match is ambiguous and is not merged. A single name match requires confirmCustomerId |
| Employee | employees.id | Not exchanged | Sales does not receive another employee's confidential record |
| Department | departments.id | Name or key stored on the order reference | Workspaces filter by the department row. The name is not a second customer |
| Lead | leads.id and business_number | imported_lead_id | An order may store lead_id. It does not change stage or status |
| Ticket | tickets.id | Existing conversation links | Unchanged in this phase |
| Product | None | Proposed only | Do not create a product row in PLU |
| Order | external_order_refs.id | source_system + external_order_id | One row per pair. Duplicate imports update that row |
| Invoice | sales_invoices.id | Department plus invoice number inside finance | The order's invoice_reference is text, not that identity |
| Payment | None | Proposed only | Not stored |

The same customer business identifier should be reused on related order references. PLU will not create a customer from a name.
