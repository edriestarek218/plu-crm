# Duplicate Resolution — proposed live migration and re-import (for explicit approval)

Status: **PROPOSAL — nothing below has been run against the live `plu` database.** Everything was rehearsed on
`plu_rehearsal`, a restore of the live backup `backups/plu-20261208-020121.dump`, and on the isolated `plu_test` /
`plu_e2e` databases. Live still has 442 invoices and migrations up to `0021`.

## 1. What is being proposed

| Step | Change to live | Reversible | Needs approval |
|---|---|---|---|
| A | Apply migration `web/drizzle/0022_duplicate_resolution.sql` | Yes (section 5) | Yes |
| B | Re-import the Finance workbook with `migrate:live-workbooks:commit` (fingerprint matching) → inserts exactly 2 Flowers rows | Yes (section 5) | Yes |
| C | Run `npx tsx src/scripts/recalc-after-import.ts` → recalculates EQ-FIN-DUP-001 / GP / status for the 4 affected rows, creates the 2 duplicate groups and their exceptions | Yes (part of B rollback) | Yes (same approval as B) |
| D | Finance decides each group in **Finance → Review queue → Duplicate resolution** with reason and evidence | Reopen keeps history | Finance decision, not an engineering step |

Step A is additive only: eight new nullable/defaulted columns on `sales_invoices`, two new RLS-forced tables, one grant
(`finance.duplicates:resolve` for `owner` and `finance`). No business record is modified, deleted, truncated or
reseeded. Step B is insert-only. No equation is changed; EQ-FIN-DUP-001 stays published as-is.

**Deployment note.** The application code now expects the `0022` columns. Running the current code against live
*before* step A will fail on every page that reads `sales_invoices`. Deploy code and migration together, or apply
step A first.

## 2. Exact rows step B inserts (dry run on the rehearsal copy)

From `DUPLICATE_REIMPORT_DRY_RUN.md` (regenerated 2026-12-08 against `plu_rehearsal` after `0022`):

| Sheet | Row | Invoice | Lead ID | Order date | Amount | Materials | Why it is a new copy |
|---|---:|---|---|---|---:|---:|---|
| Ossos Flowers Import — LIVE | 426 | #INV-26-2292 | FL-RAD-00125 | 2026-10-31 | 4,588.00 | 1,750.63 | The number appears twice in the workbook; the stored copy (row 14) already matched the other row |
| Ossos Flowers Import — LIVE | 428 | #INV-26-2261 | FL-MAI-00063 | 2026-10-31 | 3,260.00 | 940.55 | Same; stored copy is row 34 |

Every other eligible row (425 Flowers, 17 Events, 169 chocolate, 325 payroll, 26 month-end) matches an existing record
by fingerprint and is skipped. Totals after B: 444 invoices, amount 2,097,364.05 (= workbook 1,273,356.05 + 824,008.00).

## 3. What Finance sees after step C (observed on the rehearsal copy)

| Invoice | Row | Lead ID | Amount | Calculated GP | EQ-FIN-DUP-001 | Disposition | Review state |
|---|---:|---|---:|---:|---:|---|---|
| #INV-26-2292 | 14 | *(blank)* | 3,388.00 | 2,701.18 | 2 | active | awaiting_finance_review |
| #INV-26-2292 | 426 | FL-RAD-00125 | 4,588.00 | 2,375.37 | 2 | active | awaiting_finance_review |
| #INV-26-2261 | 34 | FL-MAI-00063 | 3,260.00 | 2,118.60 | 2 | active | awaiting_finance_review |
| #INV-26-2261 | 428 | FL-MAI-00063 | 3,260.00 | 2,319.45 | 2 | active | awaiting_finance_review |

- `invoice_duplicate_groups`: two rows, both `unresolved`, member count 2, effective count 2.
- `finance_exceptions`: `duplicate_invoice` open on all four copies (29 `missing_lead_id` and 9 `negative_gross_profit`
  unchanged). No row is approved; none of the four can be approved until Finance resolves its group.
- Verified totals stay 0 (nothing on live has ever been explicitly approved — see section 6).

Both groups are left **pending Finance confirmation**. The workflow does not pre-select a copy and the page says so;
the later order date on rows 426/428 is not a reason by itself.

## 4. Backup before anything

```powershell
cd C:\Users\Abdallah\Downloads\flower
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
docker exec plu-postgres pg_dump -U plu -Fc plu > "backups\plu-$stamp.dump"   # or: docker exec … pg_dump … -f /tmp/x.dump; docker cp
docker exec plu-postgres psql -U plu -d plu -tAc "select count(*), coalesce(sum(amount),0) from sales_invoices; select max(id) from drizzle.__drizzle_migrations"
# expected before: 442 | 1265508.0500+824008 = 2089516.0500 ; 22
```

Verify the dump restores (`pg_restore -l`) before continuing.

## 5. Execution and rollback

```powershell
cd C:\Users\Abdallah\Downloads\flower\plu\web
# A — migration (DATABASE_URL defaults to live plu)
npx drizzle-kit migrate
# B — insert-only re-import (reads both LIVE workbooks; writes docs/LIVE_WORKBOOK_MIGRATION_REPORT.md)
npm run migrate:live-workbooks -- --dry-run      # confirm the two rows in "Invoice rows that would be inserted"
npm run migrate:live-workbooks:commit
# C — recalculate and sync exceptions / duplicate groups
npx tsx src/scripts/recalc-after-import.ts
# verify
docker exec plu-postgres psql -U plu -d plu -c "select count(*), sum(amount) from sales_invoices; select department, invoice_number, status, member_count, effective_count from invoice_duplicate_groups"
# expected: 444 | 2097364.0500 ; two unresolved groups
```

Rollback options, in order of preference:

1. **Targeted (keeps everything else):** delete only the two inserted rows and their derived data, then recalc.
   ```sql
   begin;
   delete from invoice_duplicate_events where group_id in (select id from invoice_duplicate_groups where invoice_number in ('#INV-26-2292','#INV-26-2261'));
   delete from invoice_duplicate_groups where invoice_number in ('#INV-26-2292','#INV-26-2261');
   delete from finance_exceptions where invoice_id in (select id from sales_invoices where source_system='ososs-live-xlsx' and source_row in (426,428) and department='Flowers');
   delete from current_calculations where invoice_id in (select id from sales_invoices where source_system='ososs-live-xlsx' and source_row in (426,428) and department='Flowers');
   delete from sales_invoices where source_system='ososs-live-xlsx' and source_row in (426,428) and department='Flowers';
   commit;
   ```
   then `npx tsx src/scripts/recalc-after-import.ts` (restores duplicate count 1 on rows 14 and 34).
2. **Schema rollback:** `0022` is additive, so the columns and tables can stay with no behavioural effect once the rows
   above are removed (groups are only created for numbers with >1 copy). If a full schema revert is required:
   `drop table invoice_duplicate_events, invoice_duplicate_groups; alter table sales_invoices drop column disposition, …;
   delete from permission_grants where resource='finance.duplicates'; delete from drizzle.__drizzle_migrations where id = (select max(id) …)` — only together with reverting the application code.
3. **Full restore:** `pg_restore --clean --if-exists -U plu -d plu <dump>` from section 4 (last resort; also reverts any
   business activity recorded after the backup).

## 6. The 442 "awaiting finance review" invoices

Checked read-only in the Finance workbook. The sheet **Finance Signoff — LIVE** is a Google `IMPORTRANGE`/`FILTER`
spill that lists exceptions only: 51 rows, all Flowers — 33 MISSING OSOSS INVOICE, 6 LEAD ID MISMATCH, 6 SALES / OSSOS
REVENUE MISMATCH, 4 MISSING OSOSS LEAD ID, 2 DUPLICATE OSOSS INVOICE. Its two human columns, **Finance Reviewed?** and
**Finance Resolution / Notes**, are empty on all 51 rows. No sheet in either LIVE workbook carries a per-invoice
approval flag (Owner Month-End holds department aggregates). START HERE — Finance rule 7 keeps J:L as controlled
auto/review fields and places approval with Finance as an explicit act.

Conclusion: the 442 `awaiting_finance_review` rows are the client's real recorded state. There was no historical
approval information to migrate and none was dropped. What the spill does carry — the exception *flags* — PLU
recomputes itself (duplicate, missing lead, incomplete costs, negative GP from the equations; lead/revenue mismatch and
missing Ossos invoice from reconciliation, which depends on the Sales lead entries being imported — RTM FN-6).

## 7. Verification evidence (isolated databases)

- `npx vitest run` — 37 files, 204 tests passed, including `finance/duplicates.integration.test.ts` (8 tests).
- `npx playwright test e2e/duplicates.spec.ts` — passed on `plu_e2e` (finance resolves a group with reason and evidence;
  sales is denied). Screenshots: `docs/screenshots/finance-duplicate-group.png`, `finance-duplicate-resolved.png`.
- Rehearsal on `plu_rehearsal` (restore of the live backup + `0021` + `0022`): dry run lists exactly the two rows;
  commit inserted them; a second commit inserted nothing (idempotent); post-state as in section 3.
- Live `plu`: 442 invoices, migrations max id 22 — unchanged throughout.

`plu_rehearsal` is left in place (pre-import state, migrated) for inspection; drop it with
`docker exec plu-postgres psql -U plu -d postgres -c "DROP DATABASE plu_rehearsal"` when no longer needed.
