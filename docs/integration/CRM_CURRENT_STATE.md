# CRM current state

PLU is a Next.js application with server actions, PostgreSQL row-level security, and a one-shot worker. The signed-in organization is `app.current_org` inside each transaction.

Implemented workspaces: customers, contacts, leads, pipelines, tasks, follow-ups, local conversations and tickets, column manager, equation studio, data exchange, analytics, finance operations, and sales operations.

Sales operations reads the same leads. Department filters use `departments`. Order references, evidence, handovers, and targets are new tables in migration `0012_phase09`.

Not connected: WhatsApp, email delivery, Groq, a live ERP, inventory, procurement, official invoicing, payments, payroll, and accounting close.

The review database named `plu` is kept free of synthetic business rows. Do not seed fixtures into it.
