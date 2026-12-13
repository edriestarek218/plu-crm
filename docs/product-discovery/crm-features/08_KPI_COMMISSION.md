# 08 — KPIs والـ Performance والـ Commission (بالتفصيل)

جزء من [كتالوج الـ features](../PLU_CRM_FULL_FEATURE_CATALOG.md).

قواعد ثابتة من الـ manuals:
- 100% = الشغل المطلوب. 110% و120% بس لنتايج استثنائية موثّقة وبموافقة الـ owner.
- Mohamed هو الـ approver الوحيد للـ Flowers operations، وAya للـ Events، والـ owner بيوافق على كل حاجة نهائية.
- Finance مبيوافقش على KPIs.
- الـ incentives بتتحسب على الـ payroll cycle (26 ← 25).

**تنبيه:** الـ KPI sets والـ commission tiers المحملة دلوقتي جاية من الـ JD draft (3 ديسمبر)، وده بيتعارض مع الـ Payout Rules الـ live. لازم قرار الـ owner (Q-01، Q-06، Q-07) قبل ما أي رقم فلوس يطلع.

---

### K1 — KPI Sets بـ Versions

- **الموجود:** KPI set لكل role فيه بنود، ولكل بند: weight، و thresholds (70–120%)، وطريقة الحساب. كل تعديل بيعمل version جديدة (draft ← submitted ← approved)، والـ version القديمة بتفضل للـ cycles القديمة.
- **الحالة:** **[موجود]**.

### K2 — KPI Matrices لكل Role

- **بيعمل إيه:** 13 role matrix للـ backend staff (production، warehouse، marketing، operations، finance، ...) + matrix لـ Aya كـ Events Manager + matrix لـ Malak كـ Partner Coordination.
- **الحالة:** **[جزئي]**. محملة من الـ draft.

### K3 — Evidence شهري وموافقة

- **بيعمل إيه:** لكل موظف لكل cycle: الـ reviewer يدخل الـ actual والـ applicable والـ evidence لكل بند، بعدين الـ owner يوافق.
- **إزاي بيشتغل:** الـ cycle يفتح ← البنود الأوتوماتيك تتملى لوحدها (K4، K5، K6) ← الـ reviewer يكمّل اليدوي ويرفق evidence ← submit ← الـ owner يوافق أو يرجّعه بتعليق ← approved ← يتقفل مع الـ cycle.
- **القواعد:** reminder للـ reviewer قبل ميعاد الـ finance review (28). بند من غير evidence بيتعلّم ناقص.
- **الـ Data:** `kpi_scores`, `kpi_evidence`.
- **الحالة:** **[جزئي]**.

### K4 — Sales KPIs أوتوماتيك (Flowers)

- **بيعمل إيه:** البنود دي بتتحسب من الـ CRM من غير ما حد يدخلها:

| البند | بيتحسب إزاي |
| --- | --- |
| Revenue | verified revenue (financially completed) مقابل الـ target |
| High-value orders | عدد الأوردرات 10,000+ |
| Chocolate rate | أوردرات فيها شوكولاتة ÷ كل الأوردرات |
| Add-on rate | أوردرات فيها أي add-on ÷ كل الأوردرات |
| After-sales feedback و review links | أوردرات اتطلب فيها feedback أو review ÷ الأوردرات المسلّمة |
| Follow-up compliance | follow-ups في ميعادها ÷ كل الـ follow-ups المطلوبة |
| Order accuracy | أوردرات من غير شكوى substantiated ÷ كل الأوردرات |
| Attendance | من H4 |

- **الحالة:** **[جديد]**.

### K5 — Events KPIs أوتوماتيك

| البند | بيتحسب إزاي |
| --- | --- |
| Revenue | verified |
| GP% | GP ÷ revenue (للـ owner والـ manager بس) |
| AOV | revenue ÷ عدد الـ events |
| Self-generated opportunities | leads بـ origin = private |
| External venue growth | events في أماكن خارجية مقارنة بالفترة اللي فاتت |
| Follow-up | زي الـ Flowers |
| Operations | من الـ closures والـ incidents |
| Client experience | من الـ feedback وتقييمات الـ closure |

- **الحالة:** **[جديد]**.

### K6 — Inbox KPIs

- **بيعمل إيه:** بنود جديدة من الـ automation: متوسط وقت أول رد، % الالتزام بالـ SLA، conversion من محادثة لأوردر، % الـ drop-offs اللي اتعملها follow-up.
- **القواعد:** دي اقتراح؛ تدخل الـ KPI set بس لو الـ owner وافق.
- **الحالة:** **[جديد]**.

### K7 — Incident Caps

- **الموجود:** incident Major ← الـ operations KPI أقصاه 70%. Critical ← صفر. بيتطبق بس لو الـ manager أكد الـ incident.
- **الحالة:** **[موجود]**.

### K8 — Daily Tasks Scoring و Rulings

- **بيعمل إيه:** نفس الشيت: الـ roster × الـ 15 task standard = tasks يومية لكل بياع.
- **إزاي بيشتغل:**
  1. Mohamed يدخل الـ roster (مين في أنهي شيفت وفين).
  2. كل يوم الصبح، الـ system يولّد الـ tasks لكل بياع في الشيفت (مثلاً: اعرض شوكولاتة، ارفع صور الجاليري، اطلب Google review، اعرف العملاء الـ repeat واعرض اشتراك).
  3. البياع يسجل الـ actual والـ applicable أو compliant.
  4. الـ system يحسب الـ score.
  5. أي اعتراض (مثلاً تأخير بعذر) يروح لـ Mohamed، وهو يحكم (approved exception أو rejected) والحكم بيتسجل.
- **الـ Data:** `task_standards`, `shift_assignments`, `daily_task_instances`, `task_rulings`.
- **الحالة:** **[جديد]**.

### K9 — Manager Exception Logs

- **بيعمل إيه:** كل manager (Mohamed، Aya، Ahmed، Osama، Salma، Amr) عنده log شهري واحد: سجلات إيجابية أو سلبية أو محايدة عن الموظفين والتشغيل، مع evidence، وفي آخر الشهر تأكيد إن المراجعة خلصت.
- **القواعد:** Ahmed بيكتب بالعربي، فالـ UI لازم يدعم ده. السجلات append-only. الموظف مبيشوفش السجلات السلبية إلا لو الـ owner قرر.
- **الـ Data:** `exception_log_entries`, `monthly_review_confirmations`.
- **الحالة:** **[جديد]**.

### K10 — Targets

- **بيعمل إيه:** target لكل department ولكل بياع لكل cycle (مثلاً نوفمبر: Flowers 750K، والبياعين 250/250/250/150K؛ Events 650K، والبياعين 240/240/170K) + ramp للموظف الجديد (Adham من 26 أكتوبر).
- **الموجود:** targets بموافقة.
- **القرار المفتوح:** مجموع targets البياعين (900K) أكبر من target الـ department (750K)، فأنهي واحد بيتحسب عليه الـ band؟
- **الحالة:** **[جزئي]**.

### K11 — Verification Chain

- **بيعمل إيه:** كل بيعة بتعدي بـ 4 مراحل قبل ما تتحسب في الـ commission:
  1. **SELLER ENTRY:** البياع دخلها.
  2. **MANAGER VERIFIED:** الـ manager أكدها.
  3. **FINANCE VERIFIED:** Finance لقتها في Ossos وطابقت.
  4. **FINANCIALLY COMPLETED:** اتدفعت بالكامل ومفيش exception مفتوح.
- **الشاشة:** كل أوردر عليه الـ 4 خطوات، وdashboard بعدد الأوردرات المتعلقة في كل خطوة.
- **القواعد:** الـ commission بيتحسب على FINANCIALLY COMPLETED بس.
- **الحالة:** **[جديد]**.

### K12 — Commission Engine

- **المعادلة (من الـ Payout Rules الـ live):**
  - Commissionable GP = مجموع max(0, GP) للأوردرات الـ financially completed في الـ cycle.
  - النسبة حسب % تحقيق الـ target:

| التحقيق | Flowers | Events |
| --- | ---: | ---: |
| أقل من 80% | 0% | 0% |
| 80% | 0.50% | 0.75% |
| 90% | 0.65% | 1.00% |
| 100% | 0.80% | 1.25% |
| 110% | 1.00% | 1.50% |
| 120% | 1.25% | 1.75% |

  - Commission = Commissionable GP × النسبة.
- **إزاي بيشتغل:** preview طول الـ cycle (للـ owner، وللبياع لو اتقرر) ← بعد الـ finance review يبقى verified ← مع قفل الـ cycle يبقى locked ويروح الـ payroll (`variable_pay`).
- **القواعد:** الـ bands والنسب في `commission_bands` بـ versions، والـ cycle بيستخدم الـ version اللي كانت effective وقتها. النتيجة بتحفظ الـ invoice IDs اللي اتحسبت عشان أي حد يراجع.
- **الحالة:** **[جزئي]**. فيه `PLU_COMMISSION_ENGINE.md`، والقرار draft مقابل live مفتوح.

### K13 — Backend Bonus

- **المعادلة:** Bonus = Base × Multiplier.
  - Base حسب المستوى: 1,500 / 750 / 500 / 300 جنيه.
  - Multiplier من 0 لـ 1.2 حسب الـ KPI score (bands).
- **إزاي بيشتغل:** بعد ما الـ KPI score يتوافق عليه (K3)، الـ bonus بيتحسب ويروح الـ payroll.
- **الـ Data:** `bonus_policies`, `bonus_results`.
- **الحالة:** **[جديد]**.

### K14 — Scorecards و Leaderboard

- **الموجود:** scorecard لكل موظف.
- **الإضافة:** تاريخ الـ scores عبر الـ cycles (trend)، وleaderboard للبياعين (revenue، conversion، add-ons) لو الـ owner فعّله، ومن غير أرقام فلوس للـ sales.
- **الحالة:** **[جزئي]**.

### K15 — الموظف يشوف الـ Incentive امتى

- **الخيارات:** (أ) طول الشهر كـ preview، (ب) بعد الـ finance review، (ج) بعد الـ lock بس، (د) مبيشوفهوش خالص.
- **الحالة:** **[قرار]**.
