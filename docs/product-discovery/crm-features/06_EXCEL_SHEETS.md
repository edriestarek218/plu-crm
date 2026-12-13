# 06 — شيتات الإكسل والـ Google Sheets (بالتفصيل)

جزء من [كتالوج الـ features](../PLU_CRM_FULL_FEATURE_CATALOG.md).

**الهدف:** الـ CRM يبقى الـ source of truth. الشيتات بتبقى:
- **Import** للبيانات اللي جاية من برة (Ossos، الشيتات القديمة وقت النقل).
- **Export** للتقارير وللي متعود يشتغل على Excel.

بعد الـ go-live، مفيش حد بيكتب في شيت والـ CRM بيقرا منه. ده بيمنع الأرقام المتضاربة.

---

### X1 — Import من Excel / CSV

- **الموجود:**
  1. رفع الملف (حد أقصى 5 MB، 20,000 صف، 80 عمود).
  2. اختيار profile (mapping محفوظ بين أعمدة الشيت والـ fields).
  3. معاينة: الصفوف السليمة، والغلط مع السبب.
  4. تأكيد: الكل أو مفيش (all-or-nothing).
  5. History بكل import.
- **الإضافة:** قبول جزئي (السليم يدخل والغلط يروح quarantine)، وimport أكبر من 5 MB في الـ background.
- **الحالة:** **[موجود]**.

### X2 — Export لكل قايمة

- **الموجود:** export للعملاء، والـ contacts، والـ leads، والـ follow-ups، والـ tasks، والتيكتات، والفواتير، مع احترام الـ field permissions، وحماية من الـ formula injection (أي خلية بتبدأ بـ `=` بتتأمّن).
- **الحالة:** **[موجود]**.

### X3 — Import Templates

- **الموجود:** ملف Excel فاضي بالأعمدة الصح لكل dataset، بينزل من صفحة الـ import.
- **الحالة:** **[موجود]**.

### X4 — Excel Report Pack لكل Department

- **بيعمل إيه:** زرار واحد يطلّع workbook فيه كذا sheet جاهز، بنفس شكل الشيتات اللي الناس متعودة عليها.
- **الـ Packs المقترحة:**
  - **Sales Flowers:** Leads، Follow-ups، Orders، Add-ons summary، Achievement مقابل الـ target لكل بياع.
  - **Sales Events:** Leads، Pipeline، Events calendar، Payments schedule، Closures.
  - **Finance:** Invoices، Exceptions، Reconciliation، GP لكل department، Payments، Refunds، Expenses.
  - **KPIs:** Scorecards، Evidence، Incidents، Daily tasks.
  - **Owner month-end:** Department results، Commission، Bonus، Payroll (owner بس).
  - **Marketing:** Leads by source، Campaigns، Spend، ROI.
- **القواعد:** الـ sheet مبيظهرش للي معندوش permission عليه (مثلاً الـ sales مياخدوش sheet الـ GP).
- **الحالة:** **[جديد]**.

### X5 — Scheduled Exports

- **بيعمل إيه:** export بيتعمل لوحده (يومي، أسبوعي، شهري) ويتبعت email أو يترفع على Google Drive.
- **مثال:** Finance pack كل يوم 26 الصبح (بداية الـ cycle الجديد) للـ Owner و Amr.
- **الـ Data:** `scheduled_reports` + `scheduled_report_runs`.
- **الحالة:** **[جديد]**.

### X6 — Google Sheets Sync

- **بيعمل إيه:** شيت Google بيتحدث لوحده من الـ CRM (اتجاه واحد بس: من الـ CRM للشيت).
- **إزاي بيشتغل:** ربط حساب Google ← اختيار dataset وview ← اختيار الشيت والتاب ← تحديث كل ساعة أو كل يوم. الشيت بيتكتب عليه "read only — المصدر PLU".
- **القواعد:** مفيش sync من الشيت للـ CRM عشان مفيش مصدرين للحقيقة. الـ permissions بتتطبق على اللي بيعمل الربط.
- **الـ Data:** `sheet_sync_links`.
- **الحالة:** **[جديد]**.

### X7 — Ossos Import

- **الموجود:** Amr بيرفع export الأوردرات من Ossos (invoice، lead id، التاريخ، subtotal، discount، delivery، amount، cost، provisional profit، customer id)، والـ system بيحسب الـ GP والـ exception.
- **الإضافة:** import تلقائي من فولدر (Drive) أو API لو Ossos بيوفرها، ومنع رفع نفس الملف مرتين (hash).
- **الحالة:** **[جزئي]**.

### X8 — Import History و Rollback

- **الموجود:** history بكل import (مين، امتى، كام صف، النتيجة).
- **الإضافة:** rollback لـ import كامل خلال مدة معينة، لو مفيش حاجة اتبنت عليه (مثلاً مفيش period lock).
- **الحالة:** **[جزئي]**.

### X9 — Quarantine

- **الموجود:** الصفوف اللي فيها مشكلة بتتحفظ بسببها، وتتصلح وتدخل بعدين.
- **الحالة:** **[موجود]**.

---

## الشيتات الحالية ← مكانها في الـ CRM (خطة النقل)

| الشيت الحالي | الـ Department | مين بيكتب فيه | مكانه في الـ CRM | إزاي ننقله |
| --- | --- | --- | --- | --- |
| Lead Entry (private لكل بياع) | Sales Flowers | البياع | `leads` + add-ons + order fields | import لكل بياع بالـ IDs القديمة |
| Events Lead Entry + Central | Sales Events | Aya + البياعين | `leads` (origin = central / private) | import + ربط بالـ write-back |
| Follow-up Log | Sales | البياع | `follow_ups` | import append-only |
| Shift Roster | Flowers | Mohamed | `shifts` + `shift_assignments` | import للشهر الحالي، ثم إدخال في الـ CRM |
| Task Standards | Flowers | Mohamed | `task_standards` | إدخال يدوي (15 بند) |
| Daily Tasks | Flowers | البياع | `daily_task_instances` | بتتولد تلقائي |
| Events Handover / Closure | Events | Aya | `event_closures` | import للـ events المفتوحة |
| Date Change Control | Events | Aya | `event_date_changes` | موجود |
| Incident Log | Operations | Mohamed وغيره | `operational_incidents` | موجود |
| Manager Logs (6 managers) | كل الـ managers | الـ manager | `exception_log_entries` | import للشهر الحالي |
| Finance Workbook | Finance | Amr | `sales_invoices` + exceptions | موجود |
| Signoff | Finance | Amr | `reconciliation_cases` + `finance_approvals` | موجود |
| Chocolate Lines | Finance | Amr | `chocolate_sales_lines` | موجود |
| Manager Controls | Owner + Marwa | الـ system | `commission_results` + `kpi_scores` + `bonus_results` | بتتحسب، ونقارن بالشيت شهرين (parallel run) |
| Payout Rules | Owner | Owner | `commission_policies` + `bonus_policies` | بعد قرار draft مقابل live |
| Owner Payroll | Owner | Owner | `payroll_runs` + `payroll_lines` | آخر خطوة، بعد parallel run |
| Marketing Operations (23 sheet) | Marketing | Salma والفريق | marketing tables | على مراحل |
| Partner Control | Malak | Malak + Amr + Osama | `partner_cases` | موجود |

**الـ Parallel run:** أي حاجة فيها فلوس (commission، bonus، payroll) تتحسب في الـ CRM والشيت مع بعض لمدة cycle أو اتنين، ويتعمل تقرير فروقات. ولما الفرق يبقى صفر (أو مفسَّر)، الشيت يتقفل.
