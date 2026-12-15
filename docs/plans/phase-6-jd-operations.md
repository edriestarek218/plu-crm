# Phase 6: JD operations and commission data, implementation plan

**Goal:** Close the Phase 6 rows of [`TECH_PLAN_GAP_CLOSURE.md`](../../TECH_PLAN_GAP_CLOSURE.md) §5: the JD §4.4 handover form, §4.2/§4.5 technical approval, quality checklists and training plan, the §4.3 material and waste log (E65 data), the §6 daily status update, §3.2–3.4 target commission and leader split (E92–E94, draft only) and the §3.5 commission query process.

**Architecture:** One migration, `0028_jd_operations.sql`. The existing `operational_handovers` table gains the structured form, so the existing quick handover, its KPI (`handover_completion`) and its tests keep working. New services sit in `server/operations/jd.ts` (handover form, approval, checklists, materials, training), `server/daily-updates.ts` and `server/compensation/queries.ts`. Pure commission maths is in `server/equations/commission.ts` and reuses the existing draft tiers in `server/crm/commission.ts`.

**Spec:** `TECH_PLAN_GAP_CLOSURE.md` §5, Phase 6, and the JD document §3, §4, §6, §7. The Global Constraints apply. Q-01 is open, so every commission number is a gated draft.

## Decisions taken here (reversible)

- **Handover form.** A structured handover has `form_state` `draft → submitted → accepted`, or `submitted → returned` (with a list of gaps) `→ submitted`. Legacy quick records have no `form_state`. Accepting sets the legacy `handover_status` to `complete`, so the existing KPI counts it. `return_count` records rework (JD "complete at first handover"). Submitting needs every JD field except discount and special requirements, and a lead or an order reference. Sales (`sales.evidence:write`) edits and submits; Operations (`operations.workspace:write`) accepts or returns; nobody reviews their own submission.
- **Technical approval.** One pending approval per handover and department, requested by Operations on an accepted handover. An approver is an employee in that department whose role holds `operations.technical_approval:approve`, or the department's alternate appointed by a holder of `operations.workspace:admin`. The requester and the handover's submitter can never approve. Reject needs a note. Nothing is approved automatically.
- **Quality checklists.** Two templates per organization (`flowers`, `events`), seeded by a trigger, with generic items from JD §4.2–4.5, editable by `operations.workspace:admin`. A run copies the template items, so later edits do not change past runs. Each item is pass, fail or N/A. A run with an unanswered required item cannot be completed. Result: `passed` if no item failed, else `failed`.
- **Material log.** Types `consumption`, `waste`, `damage`, `extra_cost`. Cost is optional (blank is kept blank, never 0) and counted as "cost missing". The date defaults to today in the org's `reporting_timezone`. A manager (`operations.workspace:admin`) verifies or rejects with a note, never their own entry. E65 uses verified waste cost only; supply purchases are ERP data, so the ratio is blank until a denominator exists.
- **Training plan.** Per employee: competency, level (`beginner`, `developing`, `competent`, `expert`), target date, status (`planned`, `in_progress`, `ready_for_review`, `signed_off`). Managers create and edit; the employee may move their own item to `in_progress` or `ready_for_review`; only a manager other than the employee signs off.
- **Daily update.** One per employee per org-timezone day (re-submitting the same day edits it). `daily_updates:review` shows the reviewer's department; `daily_updates:tenant` shows every department. "Missing" means employees with an active user and no update that day.
- **Target commission.** `sales_targets.target_commission` (nullable) is entered with an employee target. E92 multiplier reuses `DRAFT_COMMISSION_TIERS`; E93 = target commission × multiplier; E94 = 50% personal draft + 50% team draft. The leader split applies to an employee whose role holds `sales.targets:write`; team achievement = approved sales of employees in the department ÷ the approved department target. Shown on `/me/commission` and `/sales/commission`, labelled "Draft — needs owner approval (Q-01). Not payable." Never written to payroll. `draftEstimatedCommission` now returns `null` for a missing or non-positive target.
- **Commission queries.** `open → answered → resolved | rejected`, and `withdrawn` by the employee while open or answered. Reviewers hold `commission.disputes:review` (owner, finance, sales_manager); `commission.disputes:tenant` (owner, finance) sees every query, others their department. A reviewer cannot answer their own query. Notifications use new events `commission.query_raised` (department managers) and `commission.query_answered` (requester).

## Migration `0028_jd_operations.sql`

- `operational_handovers`: form columns, `form_state`, `return_gaps`, `return_count`, submit and review stamps; unique `(id, organization_id)`.
- `sales_targets.target_commission numeric(18,4)`.
- New tables: `technical_approval_alternates`, `technical_approvals`, `quality_checklist_templates`, `quality_checklist_template_items`, `quality_checklist_runs`, `quality_checklist_run_items`, `material_log_entries`, `training_competencies`, `daily_updates`, `commission_queries`. Each gets ENABLE + FORCE RLS, `tenant_isolation` and GRANT to `plu_app`.
- `notification_rules` event CHECK widened with the two commission events; a separate trigger seeds their rules and the checklist templates for new organizations; existing organizations are backfilled.
- Grants as in `permissions.ts`.

## Tasks

| # | Task | Test (`phase6.integration.test.ts` unless noted) |
|---|---|---|
| 1 | Migration, schema, grants, nav | seeded templates and rules; RLS |
| 2 | E92–E94 pure functions | `equations/commission.test.ts`: 95% → 80%; 5,000 × 80% = 4,000; 4,000 / 6,000 → 5,000; blank → blank |
| 3 | Handover form and return loop | submit needs fields; return needs gaps; submitter cannot accept |
| 4 | Technical approval | requester refused; non-holder refused; alternate allowed; reject needs a note |
| 5 | Quality checklists | cannot complete with a required item unanswered |
| 6 | Material log and E65 | own entry cannot be verified; blank cost stays blank; ratio blank |
| 7 | Training plan | employee cannot sign off |
| 8 | Daily update | one per day; missing list |
| 9 | Target commission and draft view | E93/E94 from stored data; payable stays blank |
| 10 | Commission queries | own only; self-answer refused; withdraw |
| 11 | UI and verification | tsc, eslint |

## Review Focus

1. **An approver who requested the approval** must be refused, even when they hold the grant.
2. **A checklist with one required item unanswered** must not complete.
3. **A waste entry with no cost** must not count as 0 in the waste total.
4. **A daily update submitted at 00:30 Cairo time** belongs to the Cairo day, not the UTC day.
5. **No draft commission amount** reaches payroll or a payable line.
