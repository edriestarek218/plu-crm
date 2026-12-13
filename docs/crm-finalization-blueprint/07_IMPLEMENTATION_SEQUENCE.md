# 07 — Implementation Sequence

Topic-by-topic plan for the 23 topics in the request (§2). For each: order, dependencies, components to reuse, required changes, new components, database changes, tests, completion criteria. Tags per `01` §1. Nothing here is implemented; this is the sequence to follow after approval.

## 1. Milestones

| Milestone | Topics | Gate |
| --- | --- | --- |
| **M1 — Shell, design system, interaction components** (first after approval) | 1, 2, 3 (core), 23 (baseline) | All existing functionality preserved; screenshot diff of all 73 role/route captures in `screenshots/` shows restyled but functionally identical pages; existing unit tests pass; integration tests run against a DB |
| **M2 — Shared records and permissions** | 4, 5, 6, 9, 21 | Leads/customers/tickets on shared table system; department field sets; role templates; import/export unified |
| **M3 — WhatsApp extraction phase** | 7, 8 | `05` §6 acceptance; `EXTRACTION_ONLY_MODE` enforced |
| **M4 — Department modules** | 10, 11, 12, 13, 14 | Flowers/Events field sets, operations entities, marketing & partner modules |
| **M5 — Finance, performance, owner** | 15, 16, 17, 18, 19, 20 | Only items whose business decisions (Q-01, Q-16/C10, Q-17, Q-20, Q-21) are answered; others stay PendingState |
| **M6 — Configuration studio & hardening** | 22, 23 | E2E suite complete, security review |

Business decisions required before certain topics (from `07_UNRESOLVED_BUSINESS_QUESTIONS.md`): Q-01 commission policy (17), Q-03 cross-department selling and id prefixes (6/10/11), Q-05 Aya self-approval (12), Q-06/Q-07 KPI weights & targets (16), Q-09 backend-staff accounts (4/13), Q-12 active roster (11), Q-15 Flowers target sums (16), Q-16/C10 cycle driver (15/16/17/19/20), Q-17 approval semantics (15), Q-20/Q-21 safeguard & lock (19), Q-23 partner trigger (14).

## 2. Topics

### Topic 1 — Application shell & global navigation (M1)
- **Order:** 1. **Depends on:** none.
- **Reuse:** `shell.tsx` behaviours (rail expand/pin, drawer, RTL, skip link), `setSidebarAction`, `setDirectionAction`, `logoutAction`, `LiveRefresh`, `brand_settings`.
- **Changes:** `server/navigation.ts` (`NAV_GROUPS`, `visibleNavigation`, breadcrumb); `layout.tsx` consumes it (grant mapping unchanged); workspace switcher (cookie `plu_workspace`); notification popover (`listNotifications`, unread count); profile popover; global search action fanning out to existing list functions; toast region.
- **New components:** `Shell/*`, `WorkspaceSwitcher`, `NotificationCenter`, `GlobalSearch`, `Breadcrumbs`.
- **DB:** none.
- **Tests:** unit `visibleNavigation` for the 12 seeded roles equals today's link set (snapshot test derived from current `layout.tsx` output); E2E: every role's landing and every nav link returns 200 (reuse `capture-report.json` list).
- **Done when:** no `hasGrant` branches remain in `layout.tsx`; breadcrumb shows group › page; search returns records; bell shows count.

### Topic 2 — Shared design system (M1)
- **Order:** 2 (parallel with 1). **Depends on:** none.
- **Reuse:** tokens in `globals.css`, `PLU_DESIGN_SYSTEM.md`, `PLU_PREMIUM_SAAS_DESIGN_SYSTEM.md`, `.metric*`, `.pill`, `.form-drawer`, `SubmitButton`, `IdempotencyField`, `DirtyWatcher`.
- **Changes:** semantic token layer with aliases (03 §2); `PageHeader`, `SegmentedControl`, `Drawer`, `RecordLayout`, `Timeline`, `MetricCard/Grid`, `StatusPill` tone map, `EmptyState`, `PendingState`, `Avatar`; message catalogue + `t()`; migrate every page header to `PageHeader` (no behaviour change); replace `finance-nav`, `sales-nav`, `operations-nav` with `PageHeader.tabs`.
- **DB:** none.
- **Tests:** visual regression on the 88 screenshots; axe checks on list/record/dashboard templates; RTL snapshot for leads, inbox, payroll, invoices.
- **Done when:** all pages use `PageHeader`; one token layer; Arabic renders on the four reference pages.

### Topic 3 — Reusable data tables & contextual controls (M1 core, M2 adoption)
- **Order:** 3. **Depends on:** 2.
- **Reuse:** `data-table.tsx` (TanStack), `table-views.ts`, `saved_views`, `crm/views.ts` logic (merge), existing `list*` functions, `exchange` writers.
- **Changes (M1):** `TableQuery` type + URL serialisation; server-mode source; header filter icons + typed popovers; chips; toolbar; selection + bulk bar; row menu; keyboard model; mobile cards; skeleton/empty/error states; detail drawer with lazy record. Adopt on the four current DataTable pages without changing rows returned.
- **Changes (M2):** adopt on all plain-table pages (04 §7); `invoice-grid` → DT with Studio-driven `ColumnSpec`; `payroll-board` → DT.
- **New components:** `FilterPopover/*`, `FilterChips`, `BulkBar`, `RowMenu`, `InlineEditor`, `TableSkeleton`.
- **DB:** none required (saved views reuse `saved_views.filters` JSON); OPTIONAL `saved_views.shared_role`.
- **Tests:** `04` §8.
- **Done when:** no page has two search boxes (X-01); every filter round-trips through URL and server; keyboard model passes.

### Topic 4 — Employees, accounts, roles & permissions (M2)
- **Order:** 4. **Depends on:** 3.
- **Reuse:** `admin/directory.ts` (all functions), `permissions.ts` `TENANT_GRANTS`, `access.ts` three enforcement layers, `studio-access.test.ts`, `access-admin.integration.test.ts`.
- **Changes:** members DT + member drawer (tabs); role editor as grouped matrix; H6 role templates (`operations_manager` merged with Flowers approval, `partner_coordinator`, `marketing_member`, `production_manager`, `warehouse`) as seeded roles (not code enums where avoidable — reuse `createCustomRole` path); H4 sensitive field groups: `field_permissions` table exists — define groups `lead.finance_values`, `lead.seller_notes`, `customer.contact_details`; D5/H7 department-scoped approval: `permission_grants` gains optional `departmentId` or grant actions `…:approve_department`; employee attributes H5 (active from/to, ownership control) on `employees`.
- **DB:** `permission_grants.department_id` (nullable) or new action suffix; `employees.active_from/active_to`; seed role templates.
- **Tests:** escalation blocked (exists); department-scoped approve rejects other department (new integration); audit rows for every change.
- **Done when:** Mohamed-type role approves Flowers only; Malak-type role sees Partner Control without extra leads access; access history populated.

### Topic 5 — Customers & contacts (M2)
- **Order:** 5. **Depends on:** 3.
- **Reuse:** `crm/customers.ts`, `customer-form.tsx`, `identity.ts normalizePhone/Email`, `customer_external_refs`, `field_values`.
- **Changes:** DT adoption; duplicate warning (A13) via normalised phone/email lookup in `createCustomer/saveContact` returning candidates; record layout with relation tabs; legacy tag (A12) via import; website-order flag (Q-22, APPROVAL).
- **DB:** none (indexes on `phone_normalized`, `email_normalized` if absent).
- **Tests:** duplicate detection unit; visibility integration (own/department/all).
- **Done when:** creating a duplicate phone prompts; customer page shows all seven relations.

### Topic 6 — Leads & sales pipelines (M2 → M4)
- **Order:** 6. **Depends on:** 3, 5; Q-03 for prefixes.
- **Reuse:** `crm/leads.ts` (`leadScope`, `nextBusinessNumber`, `lead_counters`), `pipeline-board.tsx`, `lead_stage_events`, `change_events`, `crm/work.ts recordFollowUp`.
- **Changes:** department field sets (A4/A5/A6/A8) as typed columns (not `field_values`) — JSON `attributes` column vs real columns: choose real columns for filterable/reportable fields (channel, order type, invoice number, order date, event date, location) and boolean flags; prefixed ids (A1/A3/A2) with per-(department, owner) counters and legacy `importedLeadId`; derived status (A7) as a service computed on read + stored snapshot for filtering; status colours (A14); B1 outcome enum + evidence on `follow_ups`; B3 manager queue view; A13 duplicate warning (client+date); A10 field-level edit rights for assigned central leads; C8 verified panel.
- **DB:** `leads` new columns (entry_channel, source_note, campaign_id, order_type, invoice_number, order_date, event_date, event_location, external_internal, execution_owner_id, self_generated, origin_evidence_ref, flags ×4, derived_status, assistance_evidence_ref, review_evidence_ref); `lead_counters` keyed by (org, department, owner_prefix); `follow_ups.outcome`, `follow_ups.evidence_ref`; seed Events pipeline stages (A9).
- **Tests:** counter uniqueness under concurrency; derived status table-driven tests from `02` §11.1 vocabulary; A10 field mask; A11 scope integration.
- **Done when:** Flowers and Events leads carry the client field sets; ids match agreed prefixes; sellers/managers/owner scopes verified.

### Topic 7 — WhatsApp & communications (M3)
- **Order:** 7. **Depends on:** 1, 3; M1 bug fixes X-03/X-04 shipped earlier.
- **Reuse:** `whatsapp.ts` webhook/persistence/send, `inbox.ts` ownership, `InboxWorkspace`, `message-composer.tsx`, `conversation-directory.tsx`, `notifications`.
- **Changes:** three-pane spec (05 §5) — directory filters/chips/extraction chip, thread day grouping + attachments + provenance, context tabs; media retrieval to storage; `/crm/channels` flag display; `EXTRACTION_ONLY_MODE` guards; remove AI handling options.
- **DB:** `message_attachments` additions; `communication_identities.trust_state` (optional).
- **Tests:** ownership tests (exist) + guard tests (05 §6 items 2, 6, 8).
- **Done when:** inbox matches 05 §5; no AI mode reachable; previews correct.

### Topic 8 — AI extraction & human-assisted workflows (M3)
- **Order:** 8. **Depends on:** 7, 6 (lead fields), 9 (tickets).
- **Reuse:** `whatsapp-tickets.ts` (fingerprint, applyExtraction, provenance), `jobs/queue.ts`, `ticket_extraction_jobs`, `ticket_field_provenance`.
- **Changes:** schemas (05 §3.3), intent classifier, rules adapter refactor, snapshot service, suggested actions, review/confirm/edit/re-run actions, notifications, customer match without auto-create, provider adapter interface (Groq behind flags, separate approval).
- **DB:** `extraction_snapshots`; `ticket_extraction_jobs.snapshot_id/schema_key`; `jobs` kind.
- **Tests:** schema validation; Arabic fixtures (05 §6 item 5); idempotency; write-boundary test (item 3); confirmed-field protection (item 4).
- **Done when:** 05 §6 all pass; human can create lead/ticket/customer from a snapshot in ≤ 3 clicks.

### Topic 9 — Tickets & service desk (M2)
- **Order:** 9 (before 8). **Depends on:** 3.
- **Reuse:** `crm/tickets.ts`, `ticket-board.tsx`, `ticket_categories/statuses/priorities`, events, notes.
- **Changes:** DT adoption; category in form; extracted-request card with per-field confirm; fix empty custom-fields rendering; SLA due default (OPTIONAL).
- **DB:** none.
- **Tests:** confirm-field unit; scope integration.
- **Done when:** ticket page shows confirm controls; list uses DT.

### Topic 10 — Flowers Sales (M4)
- **Order:** 10. **Depends on:** 6; Q-03, Q-15, Q-07.
- **Reuse:** topic 6 fields; `sales/operations.ts` orders/evidence/targets; `scoring.ts`.
- **Changes:** Flowers column set & forms; manager dashboard (06 §10.3); invoice-number normalisation to `#INV-26-####` (Q-24 for others); order ↔ invoice link (C8); D9 order-accuracy log (MISSING; entity `order_accuracy_errors` with preventable/attributable/verified flags → scoring band); D6–D8 task roster/standards/feed (MISSING; APPROVAL on scope — large).
- **DB:** `order_accuracy_errors`; (if approved) `task_rosters`, `task_standards`, `generated_tasks`.
- **Tests:** status derivation; accuracy banding unit.
- **Done when:** Flowers seller/manager pages per 06 §5.

### Topic 11 — Events Sales (M4)
- **Order:** 11. **Depends on:** 6; Q-12, Q-05.
- **Changes:** central intake form (A8), round-robin service (A2) over active Events sellers (`employees.active_*` from topic 4), field-level update rights (A10), Events stages seed (A9), closure fields (D11) on `operational_handovers`, legacy import (A12), Events dashboard (06 §10.4).
- **DB:** `leads` Events columns (topic 6), `operational_handovers` closure fields, `lead_assignment_log` (or reuse `lead_stage_events` kind=assignment).
- **Tests:** round-robin determinism & skip inactive; A13 uniqueness; A10 mask.
- **Done when:** Events intake creates `EV-CENT-#####`, routes, seller sees it after routing only.

### Topic 12 — Operations & production evidence (M4)
- **Order:** 12. **Depends on:** 3, 4 (department scoping).
- **Reuse:** `operations/control.ts`, `scoring.ts incidentCap/countsAsException/dateChangeStatus`.
- **Changes:** DT adoption; refund flag (D1); exceptions log (D3) with per-department Arabic categories; monthly confirmations (D4) feeding F3; production evidence (D12) Arabic-first pages (daily distribution, shift checks, monthly exceptions) — evidence capture only, no costing (D13 waste OUT OF SCOPE beyond evidence); operations dashboard.
- **DB:** `operational_incidents.refund` boolean; `operations_exception_log`; `monthly_confirmations`; `production_evidence` (+ categories).
- **Tests:** D5 department guard; confirmation → lock input.
- **Done when:** Mohamed/Aya/Ahmed can record and confirm per department; owner sees confirmations.

### Topic 13 — Marketing (M4)
- **Order:** 13. **Depends on:** 6 (channel/campaign fields), 4 (role template), Q-09, Q-19.
- **Changes:** module pages (06 §7), `leadsForMarketing` projection (G1), attribution verification (G2), campaigns & spend with finance-verified flag (G3), PR (G4), deliverables with approval (G5), digital evidence import profile (G6), dashboard (G7), budget as reference (G8), `Import - Marketing` profile (G9).
- **DB:** `campaigns`, `campaign_spend`, `lead_attributions`, `marketing_deliverables`, `pr_opportunities`; grants `marketing.*`.
- **Tests:** projection never returns finance fields (unit on select list); seller sees own attribution only.
- **Done when:** attribution queue replaces W28 `Attribution Queue`.

### Topic 14 — Partner Control (M4)
- **Order:** 14. **Depends on:** 6 (A5 flag), 4 (templates), Q-23.
- **Changes:** `/partners/orders` three-step checklist with auto closure (C11), `/partners/opportunities` (C12 — reuse `pipelines` with `kind='growth'` + opportunity fields), dashboard.
- **DB:** `partner_orders`; `pipelines.kind`; `leads` or `opportunities` extension for probability/expected/realised.
- **Tests:** closure auto when three steps done; step grants.
- **Done when:** Malak/Amr/Osama roles complete their steps from their own workspaces.

### Topic 15 — Finance (M5; parts in M2)
- **Order:** 15. **Depends on:** 3 (DT), Q-16/C10, Q-17.
- **Reuse:** all `finance/*`, `invoices.ts`, `formula/*`, `calculation_period_locks`.
- **Changes (no approval needed):** DT adoption; EXP/IMP; exception priority & action text (D13/D14 — vocabulary already in files); C5 status list; chocolate publish (C6, Studio); signoff vocabulary display; lead link display (C8).
- **Changes (approval):** `reportingPeriod` assignment service (C10) — when Q-16 answered, implement `assignReportingPeriod(invoice)` + backfill job + Studio lock respect; implicit batch approval (C7, Q-17).
- **DB:** `finance_exceptions.priority`, `.action_text`; `expected_invoices.status` vocabulary; none for C10 (column exists).
- **Tests:** engine tests (exist); period assignment table tests (26→25 boundary, Oct-2026 = 1–25 Oct); exception priority rules.
- **Done when:** finance pages on DT; vocabulary matches `02` §11.1; period assignment live only after Q-16.

#### Topic 15a — Duplicate Resolution workflow (added to M5 after Decision D-1; no change to the M1–M6 order)
- **Order:** 15a, inside Topic 15. **Depends on:** 15 (exceptions, approvals), EQ-FIN-DUP-001 (unchanged), import path (`import-workbook.ts`, `migrate-live-workbooks.ts`).
- **Reuse:** `finance_exceptions` sync, `finance_approvals` superseding, `auditEvents`, `recordVersion` concurrency, `FinanceNav` Review queue.
- **Changes (no approval needed, isolated DBs only):** `server/finance/duplicates.ts` (groups, side-by-side diff, valid / superseded / void / unresolved with reason + evidence, full event history, effective duplicate count and approval eligibility, raw vs eligible vs verified totals); `server/finance/import-identity.ts` (source fingerprint; matching is never by sheet row alone); `/finance/exceptions/duplicates`; approval gate in `reviewInvoice` uses eligibility; KPIs, commission preview, owner overview and finance counts exclude void and superseded copies.
- **Changes (approval):** applying migration `0022_duplicate_resolution` to the live database; re-importing the two Flowers copies (rows 426 and 428); any decision about which copy of #INV-26-2292 / #INV-26-2261 is valid (Finance, with evidence — never by date alone).
- **DB:** `sales_invoices.disposition` (`active|valid|superseded|void`), `disposition_reason`, `disposition_evidence`, `disposition_by`, `disposition_at`, `superseded_by_invoice_id`, `source_fingerprint`, `source_imported_at`; new `invoice_duplicate_groups`, `invoice_duplicate_events` (RLS forced); grant `finance.duplicates:resolve` for owner and finance.
- **Equation policy:** EQ-FIN-DUP-001 stays published and unchanged (source-level reconciliation). The effective count and eligibility are a separate service calculation, recorded in each approval's `result_snapshot` (`effective_duplicate_count`, `disposition`). Promoting it to a published equation would be a ScorTech Studio publication (not done here).
- **Tests:** `finance/duplicates.integration.test.ts` (8): group + diff + block; validation (reason, evidence, exactly one valid, every copy decided, role); note while unresolved; void → exclude from totals → separate approval → approval snapshot; new copy reopens group and supersedes approval; manual reopen; fingerprint rules; reordered workbook + inserted row; revised invoice vs repeated number vs identical re-import. E2E `duplicates.spec.ts`.
- **Done when:** Finance resolves groups from the Review queue; unresolved copies cannot be approved; void/superseded copies are out of every verified figure; the live migration and re-import preview have been approved and executed with a backup.

### Topic 16 — Targets, KPIs & performance (M5)
- **Order:** 16. **Depends on:** 15 (verified values), 6, 12; Q-06, Q-07, Q-15, E8.
- **Reuse:** `performance/*`, `sales_targets`, `kpi_*`, `scoring.ts`, `draft-sets.ts`.
- **Changes:** cycle labelling (E1); seller "My Target" (E2); ramp fields (E5); department vs individual sum warning (Q-15); metrics E6/E7 (need A5 + C8); live KPI matrix loader (E8) alongside draft; per-item evidence + two-step approval (E9); readiness board (E11); exceptional flag (E12); reward bands (E13).
- **DB:** `sales_targets.cycle_key`, ramp fields; `kpi_items.evidence_ref`, `.exceptional_only`; `kpi_snapshots` review fields.
- **Tests:** scoring (exist) + new metric units; readiness computation.
- **Done when:** scorecards compute from live matrices once activated; drafts never pay.

### Topic 17 — Commissions & incentives (M5, APPROVAL)
- **Order:** 17. **Depends on:** 15 (C10), 16; **Q-01** (draft tiers vs live `Payout Rules`).
- **Reuse:** `crm/commission.ts`, `compensation/preview.ts` (draft-only behaviour is the safety model), `payroll/engine.ts acceptanceBackendMultiplier`.
- **Changes:** policy table with versions and effective dates (`commission_policies`), computed statement per employee per cycle with inputs and provenance, reconciliation report (E14), eligibility flag (E15), Q-10 visibility rule.
- **DB:** `commission_policies`, `commission_statements`.
- **Tests:** both policies table-tested from `02` §11.2 bands; statement never `payable` unless policy active and cycle locked.
- **Done when:** owner selects active policy; statements feed payroll variable pay; employees see what Q-10 allows.

### Topic 18 — Owner workspace (M5)
- **Order:** 18. **Depends on:** 15, 16, 17 partial.
- **Changes:** owner dashboard (06 §10.1), approvals queue, payroll DT, month-end computed columns (F2 after C10), safeguard flag (Q-20).
- **DB:** none beyond topics 15–17, 19.
- **Done when:** owner sees pending approvals in one place; payroll unchanged in result (engine tests).

### Topic 19 — Month-end & payroll (M5)
- **Order:** 19. **Depends on:** 12 (confirmations), 15; Q-21.
- **Reuse:** `payroll/engine.ts`, `payroll/service.ts`, `migrate-live-workbooks.ts`, `periods.ts`.
- **Changes:** closed months lock (F3) → `monthLocked`; correction log (F4); cycle settings (F5) in Settings; transfer reference capture (F6 exists); incentive verified flag source (from topic 16 approvals).
- **DB:** `closed_months`, `correction_log`, `organization_settings.payroll_cycle_day`.
- **Tests:** engine (exist); lock prevents edits to locked cycle; unlock requires reason.
- **Done when:** payroll status chain driven by real lock and KPI verification, not imported flags.

### Topic 20 — Reports & analytics (M5)
- **Order:** 20. **Depends on:** 15, 16, 17.
- **Reuse:** `analytics/*`, `charts.tsx`, `finance/reports`.
- **Changes:** metric registry (definitions, permissions, drill-downs) as code module consumed by all dashboards; cycle periods; commission reconciliation report (E14); marketing dashboard (G7).
- **DB:** none.
- **Tests:** registry snapshot; permission filtering.
- **Done when:** every dashboard number resolves to a registry entry.

### Topic 21 — Data Exchange (M2)
- **Order:** 21 (with 3). **Depends on:** 3.
- **Reuse:** `exchange/*`, `import-workbook.ts`, profiles, history, quarantine, template route.
- **Changes:** `ExportMenu` + unified export endpoint; `ImportWizard` over existing actions; fold finance workbook upload into wizard; legacy export routes as wrappers; export audit rows.
- **DB:** none.
- **Tests:** `04` §8.
- **Done when:** one Export and one Import entry per page; files match table scope/columns/permissions; `phase07` import parity.

### Topic 22 — Protected Configuration Studio (M6)
- **Order:** 22. **Depends on:** 2.
- **Reuse:** everything under `/studio`, `formula-admin.ts`, `columns.ts`.
- **Changes:** restyle with shell/PageHeader/DT only; publish chocolate formulas (C6); keep TECHNICAL_ROLE gate; ensure DT `ColumnSpec` for invoices is generated from `page_configs`.
- **DB:** none.
- **Tests:** `studio-access.test.ts` (exist); route 403 for every business role (E2E).
- **Done when:** studio pages restyled; no business role can reach them.

### Topic 23 — Security, data integrity & E2E verification (M1 baseline → M6)
- **Order:** continuous. **Depends on:** all.
- **Reuse:** RLS policies, `withTenant`, idempotency keys, `audit_events`, rate limiting, Playwright config in `web/`, 21 integration tests, 57 unit tests.
- **Changes:** run integration suite against PostgreSQL in CI; E2E role matrix (12 seeded accounts × nav links × forbidden routes); permission boundary tests for every new grant; export permission tests; webhook signature/idempotency tests; extraction write-boundary test; backup/restore note for `extraction_snapshots` growth.
- **Done when:** `08_ACCEPTANCE_CHECKLIST.md` fully green.

## 3. Database change summary (consolidated)

| Topic | New tables | Altered tables |
| --- | --- | --- |
| 4 | — | `permission_grants.department_id`, `employees.active_from/to`, seed roles |
| 6 | — | `leads` (+~18 columns), `lead_counters` key, `follow_ups.outcome/evidence_ref`, pipeline seed |
| 7 | — | `message_attachments.storage_key/media_id/transcription_state`, `communication_identities.trust_state` |
| 8 | `extraction_snapshots` | `ticket_extraction_jobs.snapshot_id/schema_key` |
| 10 | `order_accuracy_errors`; (approval) task tables | — |
| 11 | — | `operational_handovers` closure fields |
| 12 | `operations_exception_log`, `monthly_confirmations`, `production_evidence` | `operational_incidents.refund` |
| 13 | `campaigns`, `campaign_spend`, `lead_attributions`, `marketing_deliverables`, `pr_opportunities` | grants |
| 14 | `partner_orders` | `pipelines.kind`, opportunity fields |
| 15 | — | `finance_exceptions.priority/action_text` |
| 16 | — | `sales_targets.cycle_key/ramp_*`, `kpi_items.evidence_ref/exceptional_only` |
| 17 | `commission_policies`, `commission_statements` | — |
| 19 | `closed_months`, `correction_log` | organization settings |

All new tables follow the existing pattern: `organizationId: tenantColumn()`, RLS policy in the migration, `recordVersion` where edited by humans, `createdBy`.

## 4. Milestone 1 scope statement (for approval)

M1 delivers topics 1, 2, 3-core and the two bug fixes (X-03 preview, X-04 AI modes). It changes **no** business rule, grant, table or import/export result. Every page keeps its data sources and actions; only the shell, headers, tokens, table toolbar and the four DataTable pages' filter surface change. Verification: the 88 screenshots in `screenshots/` are the "before" set; the "after" set must show identical data for identical roles.
