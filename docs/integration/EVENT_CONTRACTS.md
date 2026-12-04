# Event contracts

Version: 0.9. Events are rows in `integration_outbox`, written in the same transaction as the order change.

## Implemented

| Event | When |
| --- | --- |
| order.created | First save of a source and external order id |
| order.updated | A later save that does not change status |
| order.status_changed | A later save that changes status, including an authoritative confirmation |

Each row has event type, source application `plu`, entity type `external_order`, entity id, entity version, correlation id, deduplication key, and a payload with source system, external order id, status, and the authoritative flag. The deduplication key is `source:externalId:version`. Inserting it again returns the existing row.

## Proposed and not emitted

customer.created, customer.updated, order.confirmed as a separate ERP-originated event, invoice.issued, invoice.updated, payment.recorded, costs.finalized, financial.review.completed.

Those names are reserved for a later contract. Financial review remains a Phase 07 record and is not copied into the outbox, so cost and gross profit are not broadcast.

## Rules

Retry is the same deduplication key. Replay does not create a second row. A circular sync is avoided because PLU does not call an ERP and does not consume its own outbox back into orders. Subscribers must filter by grant. The browser change stream hides `external_order` unless the session can read orders or sales operations. Confidential finance fields are not in the payload.
