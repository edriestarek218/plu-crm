# PLU navigation and role experience

| Workspace | Existing destinations |
| --- | --- |
| Dashboard | Home, activity by period, current workload and finance snapshots |
| Customers | Customer profiles and contacts |
| Sales | Leads, pipeline, tasks, follow-ups, order references, evidence, handover and targets |
| Service | Conversations and tickets |
| Finance | Ledger, exceptions, missing invoices, reconciliation, signoff, chocolate, financial reports and Data Exchange |
| Reports | Activity analytics |
| Employees | Accounts, roles, temporary credentials, session revocation and organizational placement |
| Settings | Organization, channels and authorized background operations |
| Studio | Technical columns, equations and coverage |

The top bar provides workspace search, notifications, direction and language switching, and the account menu. Search uses the authorized link list already delivered with the shell. The rail supports pointer expansion, keyboard focus and a persistent pin preference. Mobile navigation uses a modal drawer. Customer records retain their existing related-record tabs.

The tenant Owner manages business access. The session loader filters legacy technical grants from business accounts. Technical actions and Studio pages check the technical role and grants on the server. The tenant employee directory excludes the technical role from assignment and protects technical accounts from credential resets by client administrators. Platform administration retains its separate scope.

Migration 0013 registers scortech_technical and its Studio grants for existing tenants. ScorTech must provision a dedicated identity with that role and membership in the approved organization. No account is assigned by the migration. For new tenants, provision the four technical grants explicitly when enabling managed customization. Technical sessions receive only the Studio, formula and calculation-configuration grants from their technical role. Impact previews return counts. Raw invoice results stay out of the equation detail screen.

The page inventory and existing phase documents informed grouping. Sales and finance records remain distinct. The redesign retains existing routes, including contacts and pipeline, for direct links and users whose permissions cover only one of the related views.
