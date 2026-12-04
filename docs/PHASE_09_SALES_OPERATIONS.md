# Phase 09 — Sales operations and ERP integration readiness

Date: 2026-12-04. Checkpoint continues from `253006d`. This document records what was implemented. It does not close business acceptance or production acceptance.

## What PLU now does

Sales operations is a workspace over the existing customers, leads, tasks, and follow-ups. Departments come from the `departments` table and filter the lead list. Flowers and Events are not separate lead systems and not one page per spreadsheet tab.

External order references are stored in `external_order_refs`. A new reference is `requested`. A status other than `requested` is stored only when the caller marks the response authoritative. The record does not reserve inventory and does not move a lead to Won. Identity is source application plus external order id. A second customer is not attached once a customer is already linked.

Customer matching uses one exact `customer_external_refs` row. A display name that matches more than one customer is ambiguous and is not merged. A single name match is linked only when the caller sends that customer id back as confirmation.

Operational evidence stores a type, a note, a timestamp, and an optional review outcome. It does not calculate an accuracy score. Handover stores pending or complete plus an evidence note. It does not move stock or confirm a payment.

Sales targets are stored drafts. Approving a draft keeps that row. A later value is a new version. Achievement is not calculated. Reporting-period assignment is still `pending_approval` (D10).

Committed order-reference changes write `integration_outbox` with a deduplication key. Replaying the same key returns the existing event. Payloads do not include costs, gross profit, or payroll.

`POST /api/integration/v1/orders` and `GET /api/integration/v1/customers` are cookie-authenticated application routes. They are not a public ERP connector. Proposed product, price, stock, payment, and cost routes are described in `docs/integration/openapi.yaml` and are not implemented.

## What stayed unchanged

Published equations EQ-FIN-DUP-001, EQ-FIN-GP-001, and EQ-FIN-STATUS-001. The gross profit assertion remains 5783.0920. Chocolate quantity and net sales are still stored and not multiplied. D10–D20 stay open. No WhatsApp, Groq, live ERP, payroll, inventory, or official invoicing was connected.

## Acceptance boundary

Implementation of the sales workspace, the order-reference model, the outbox, and the handover package can be reviewed from this checkpoint. Business acceptance still needs the open decisions in `docs/integration/OPEN_DECISIONS.md`. Production acceptance still needs the latency targets in the load report. A miss stays a miss.
