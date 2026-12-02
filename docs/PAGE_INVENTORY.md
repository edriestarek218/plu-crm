# Page inventory

A worksheet is not a page. This is the classification for the two audited workbooks and the deferred areas.

## Finance Operations — first workbook

| Worksheet | Page decision |
|---|---|
| START HERE — Finance | Not a page. Its import and completion rules are business rules |
| Ossos Flowers Import — LIVE | **First page**, shared with Events |
| Ossos Events Import — LIVE | **First page**, shared with Flowers |
| Ososs Chocolate Import — LIVE | Next finance page. Separate grid. Not approved to build now |
| Ososs Orders Import — LIVE | Not a page. A view over the first page, after the first page’s data is trusted |
| Finance Signoff — LIVE | Later page. Blocked by external exceptions and conflicting headers |
| Missing Invoice Control — LIVE | Later report. Blocked by the external ledger and the status/header conflicts |

## Owner Finance & Payroll — second workbook

| Worksheet | Page decision |
|---|---|
| Owner Payroll — LIVE | Later Owner-only page, after D17 and D18 |
| Owner Month-End — LIVE | Later Owner-only page. Depends on external month-end math |
| Import — Payroll Source | Import source, not a page |
| Import — Month-End Source | Import source, not a page |
| Acceptance Test — Backend Payro | Test fixture, not a page |
| Acceptance Test — Full Company | Test fixture, not a page |

## Later workbooks, not yet formula-audited

| Area | Candidate workspace | When |
|---|---|---|
| Flowers Sales Operations, including private seller files | Flower Sales Operations | After finance invoice and signoff pages that those files depend on |
| Events Sales Operations | Event Sales Operations | Same |
| Marketing Operations | Marketing Operations | After the sales workbooks it references are known |
| Manager Controls | Manager Controls | After commission inputs exist |
| Partner Control | Partner Control | After the partner workbook is audited |
| Individual Seller Input — Private | Individual Seller Input Private | After the shared invoice identity exists, so private files do not invent a second invoice key |
| Bilingual manuals | Manuals and Shared Documents | After the operational pages those manuals describe |

Communication tools, WhatsApp, Instagram, Messenger, and AI agents stay out of the sequence until these operational pages are done.

## Implementation order

1. This audit and the invoice-page design. **Stop here for approval.**
2. Application shell, Owner session, database foundation, `sales_invoice` metadata.
3. Column manager and equation studio for the three invoice formulas, with tests and publish.
4. Ossos Sales Invoice Import page, including Excel import, and browser verification.
5. Chocolate line page.
6. Remaining Finance Operations pages, one at a time, only after their blocked decisions are answered.
7. Owner payroll pages, one at a time.
8. The other department workbooks, in the phase order above.
