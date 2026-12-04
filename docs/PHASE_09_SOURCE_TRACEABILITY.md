# Phase 09 source traceability

Date: 2026-12-04. Workbooks were read and not modified. No customer names, invoice numbers, or seller rows from those files are copied here.

## Current workbooks inspected

- Flowers sales operations, LIVE workbook. Archive, duplicate, and test-copy workbooks in the same folder were not used as the current source.
- Events sales operations, NEW workbook. The pre-cutover archive was not used as the current source.

Archived bilingual manuals remain superseded. External spreadsheets referenced by import formulas were not in the local data folder. Their formulas stay unrecovered.

## Flowers sheets and where they went

| Source sheet | Implementation |
| --- | --- |
| Sales Lead Entry, Lead Tracker | Existing leads, customers, owners, status, follow-up date, lost reason, and notes. Invoice or order number is a reference on the lead or on an external order, not a stage change. Net revenue and actual gross profit stay finance inputs. |
| Follow-up Log, Sales Follow-up | Existing follow-ups. Spreadsheet AUTO columns were not republished as equations. |
| Contact-style history | Existing follow-ups and activity. |
| Order Accuracy Log | Evidence types for responsibility, handover, review link, and client requirement. Cost impact and refund amounts stay out of the sales form. Score columns stay unpublished. |
| KPI Evidence, Follow-up KPI, Order Accuracy KPI, Attendance and Handover KPI | Not implemented as scores. Evidence can be stored. Weights and rates are not approved equations. |
| Finance and Approval Input | Remains the Phase 07 finance workspace. No second approval engine. |
| Import and private seller feeds | Not imported. Formulas that call another spreadsheet stay unrecovered. Per-person tabs are distribution, not datasets. |

## Events sheets and where they went

| Source sheet | Implementation |
| --- | --- |
| Effective Central Leads | Same lead record, filtered by the Events department when that department exists. Phone is not a match key. Order value is not recognized revenue. Invoice number is a reference. |
| Event Handover and Closure | `operational_handovers` plus evidence notes. Payment confirmed is not a payment engine. |
| Event Date Change Control | Not a calendar engine. A date-change request can be recorded as evidence. Person-specific approval labels are not roles. |
| Operational Incident Log | Evidence with a review outcome. Automatic KPI caps stay unpublished. |
| Extended KPI and private feeds | Unpublished scores. Private feeds were not imported. |

## Coverage that remains blocked

Marketing and manager-control imports, seller-private workbooks, and the missing external spreadsheet named in the earlier finance decision D16. Those files were not available. Nothing was invented to replace them.
