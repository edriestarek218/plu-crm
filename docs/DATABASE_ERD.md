# Database ERD

The diagram is the schema that is actually migrated. Payroll and month-end closing tables are still absent on purpose. Phase 07 adds chocolate lines, expected invoices, reconciliation cases, finance exceptions, and finance approvals. An approval row does not have a foreign key to the invoice, so the snapshot remains if the invoice is later removed.

```mermaid
erDiagram
  users ||--o{ user_roles : has
  roles ||--o{ user_roles : grants
  users ||--o{ import_batches : stages
  users ||--o{ audit_events : writes
  datasets ||--o{ fields : defines
  datasets ||--o{ formulas : owns
  datasets ||--o{ page_configs : renders
  formulas ||--o{ formula_versions : versions
  formulas ||--o{ formula_test_cases : tests
  formula_versions ||--o{ formula_dependencies : reads
  formula_versions ||--o{ formula_test_results : records
  formula_test_cases ||--o{ formula_test_results : expects
  import_batches ||--o{ import_batch_rows : contains
  import_batches ||--o{ sales_invoices : last_import
  sales_invoices ||--o{ current_calculations : latest
  sales_invoices ||--o{ calculation_snapshots : history
  sales_invoices ||--o{ finance_exceptions : raises
  sales_invoices ||--o{ chocolate_sales_lines : may_link
  expected_invoices ||--o{ reconciliation_cases : compared
  sales_invoices ||--o{ reconciliation_cases : matched
  finance_exceptions ||--o{ finance_exception_events : history
  sales_invoices ||--o{ finance_approvals : reviewed
  formula_versions ||--o{ current_calculations : produced
  formula_versions ||--o{ calculation_snapshots : produced
```

`formulas.published_version_id` points at one `formula_versions` row. That pointer is application-enforced. The three live invoice expressions are reached only through it.

Cross-department review is a query over `sales_invoices`, not a separate table. It does not write `exception_status`.

Phase 09 adds `external_order_refs`, `operational_evidence`, `operational_handovers`, `sales_targets`, and `integration_outbox`. They belong to the organization. An order may point at a customer and a lead. It does not own inventory. The diagram for those tables is in `docs/integration/DATABASE_ERD.md`.
