# Authentication strategy

Implemented today: a `plu_session` JWT (HS256, subject is the user id, `sid` is `auth_sessions.id`) plus the `plu_org` cookie. Every tenant request checks membership through `app_user_access` and reads grants from the database. The cookie does not carry grants. Login failures are limited in process memory to 8 attempts per email per minute. That limit is not shared across processes.

The integration routes use the same session. There is no bearer token and no service account for an ERP. Adding one requires the ERP developer to agree the issuer, the audience, the scopes, and the rotation. Until then, a caller without a PLU session receives 401.

Scopes that exist for sales operations:

| Scope | Who |
| --- | --- |
| sales.operations:read | Owner, sales, manager, employee |
| sales.orders:read | Owner, finance, sales, manager |
| sales.orders:write | Owner, sales |
| sales.evidence:read | Owner, sales, manager |
| sales.evidence:write | Owner, sales, manager |
| sales.targets:read | Owner, sales, manager |
| sales.targets:write | Owner |
| sales.analytics:read | Owner |

Sales does not receive finance cost, gross profit, payroll, or another employee's confidential file. Platform administration receives none of these grants.

A future assistant must call the same authorized actions. It must not receive a database connection. Tool arguments have to be validated, and a human approval remains required for any action that confirms an order, approves a target, or changes finance. Groq and WhatsApp are not connected.
