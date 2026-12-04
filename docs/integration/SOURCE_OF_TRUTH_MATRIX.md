# Source of truth

| Data | Authoritative source | Writers | Readers | When the source is down | Conflict |
| --- | --- | --- | --- | --- | --- |
| Customer and lead | PLU | CRM users with write grants | CRM and the customer match route | PLU still serves its own records | Version conflict asks the person to reload |
| External order status | The source application once it is authoritative | PLU stores a request. Confirmation requires `authoritative: true` | Sales, manager, finance read | The last stored reference remains. It is not treated as a new confirmation | Same source and external id updates the one row. A different customer is rejected |
| Official price, stock, payment | ERP, not built | None in PLU | None | PLU does not invent a value | No PLU table |
| Imported invoice costs and gross profit | Phase 07 finance ledger and published equations | Finance | Finance and owner | Existing calculations remain | Material edits supersede approval |
| Evidence and handover | PLU | Sales and managers with evidence write | Same scope as the person's leads | The last saved note remains | Evidence review compares record_version |
| Sales target | The person who entered it | Owner | Owner sees all. Others see department targets and their own employee target | The last approved version remains | New version, old approved value kept |
| Integration event | PLU outbox after commit | The order write | Readers with order read | Replay returns the stored event | Deduplication key |

Update frequency is the user's save or the import confirmation. There is no polling of an ERP. Snapshots of approved targets and of finance approvals are kept. Failed confirmation does not delete the request.
