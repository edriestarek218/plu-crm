# Database relationships added for sales operations

The full applied schema is `plu/web/drizzle`, journal order `0000_init` through `0012_phase09`. This page shows the sales-operations relationships.

```mermaid
erDiagram
  organizations ||--o{ external_order_refs : owns
  customers ||--o{ external_order_refs : may_link
  leads ||--o{ external_order_refs : may_link
  leads ||--o{ operational_evidence : may_link
  leads ||--o{ operational_handovers : may_link
  external_order_refs ||--o{ operational_evidence : may_link
  external_order_refs ||--o{ operational_handovers : may_link
  employees ||--o{ operational_evidence : may_attribute
  organizations ||--o{ sales_targets : versions
  organizations ||--o{ integration_outbox : emits
  external_order_refs ||--o{ integration_outbox : publishes
```

`finance_approvals` still has no foreign key to invoices, so an approval snapshot survives invoice deletion. Sales tables do not reference payroll. There is no payroll table.

Order identity is unique on organization, source system, and external order id. Target versions are unique on organization, scope, department, period, type, version, and employee, with null employee ids treated as equal. Outbox identity is unique on organization and deduplication key.
