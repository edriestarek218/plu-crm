# Data dictionary — sales operations

| Column | Table | Meaning |
| --- | --- | --- |
| source_system | external_order_refs | Application that owns the order. Not a PLU module name. |
| external_order_id | external_order_refs | Identity in that application. Unique with source_system inside the organization. |
| order_status | external_order_refs | `requested` until an authoritative response sets `acknowledged`, `confirmed`, or `cancelled`. |
| authoritative | external_order_refs | True only when the caller states the response came from the owning system. |
| authorized_value | external_order_refs | Stored number from the source. Not recognized revenue. |
| invoice_reference | external_order_refs | Text reference. It does not approve an invoice and does not win a lead. |
| evidence_type | operational_evidence | One of sales_responsibility, handover, google_review_link, client_requirement, follow_up, manager_review. |
| review_outcome | operational_evidence | Free text recorded by a manager or owner. Not a score. |
| handover_status | operational_handovers | `pending` or `complete`. Complete sets completed_at. |
| scope | sales_targets | `employee` or `department`. |
| version | sales_targets | Increments when a new value is saved. Approved rows are not rewritten. |
| status | sales_targets | `draft` or `approved`. |
| dedup_key | integration_outbox | Organization-scoped replay key. A repeat insert returns the existing row. |
| payload | integration_outbox | Source, external id, status, and authoritative flag. No costs, gross profit, or payroll. |
