# 05 — الـ Dashboards (بالتفصيل)

جزء من [كتالوج الـ features](../PLU_CRM_FULL_FEATURE_CATALOG.md).

قواعد عامة لكل الـ dashboards:
- كل رقم بيفتح القايمة اللي وراه (drill-down) بنفس الـ filters.
- الأرقام بتحترم الـ permissions: البياع بيشوف بتاعه بس، والـ manager بيشوف الـ department، والـ owner بيشوف كله.
- الفترة الافتراضية: النهارده للتشغيل، والـ payroll cycle الحالي (26 ← 25) لأي حاجة ليها علاقة بالـ targets والـ incentives، والشهر الميلادي للمحاسبة.
- كل widget مكتوب عليه مصدره وتعريفه (من `PLU_DASHBOARD_METRIC_REGISTRY.md`)، وأي رقم "تقديري" أو "unverified" بيتعلّم.

---

## 5.1 Live Inbox Dashboard

**مين:** Sales Manager، Aya (للـ Events)، الـ Owner. **التحديث:** كل 15–30 ثانية.

| Widget | بيعرض إيه | بيتحسب إزاي | لما تدوس عليه |
| --- | --- | --- | --- |
| المحادثات حسب الـ intent | bar chart: استفسار عام، سعر، نية شرا، طلب، دفع، سؤال عن أوردر، تعديل، شكوى، Events، B2B | `conversations.current_intent` للمحادثات اللي جالها رسالة النهارده | قايمة المحادثات بالـ intent ده |
| طابور الـ priority | 4 أرقام كبيرة: P1، P2، P3، P4 المستنيين رد دلوقتي + أقدم واحد مستني بقاله قد إيه | `waiting_since` مش null | الـ inbox مترتب بالـ priority |
| **Order requests مستنية تأكيد** | العدد + أقدم واحد + القيمة التقديرية | `whatsapp_order_requests.status = unreviewed` | Sales → Orders |
| SLA | % الردود في الميعاد، ومتوسط أول رد، والـ breaches النهارده، لكل بياع | `first_response_at` مقابل `first_response_due_at` | قايمة الـ breaches |
| **Funnel** | محادثات ← أخدوا سعر ← تفاصيل ← طلبوا ← دفعوا ← اتسلم، بالعدد والنسبة بين كل مرحلة | `max_funnel_stage` في الفترة | المحادثات في كل مرحلة |
| **Drop-offs** | وقفوا عند السعر، وقفوا بعد التفاصيل، طلبوا ومدفعوش، مع زرار [افتح] | `drop_off_stage` في الفترة ومفيش رد بعدها | قايمة للـ follow-up |
| الشكاوى المفتوحة | حسب الـ severity والنوع، والأقدم | `tickets` المفتوحة من نوع شكوى | قايمة التيكتات |
| Load البياعين | لكل بياع: المحادثات المفتوحة، P1 عنده، متوسط وقت الرد النهارده، online أو لأ | assignments + آخر نشاط | محادثات البياع |
| مصادر المحادثات | إعلانات (لكل campaign)، organic، عملاء قدام | `ad_referrals` + `customer_status` | المحادثات من المصدر |
| دقة الـ AI | % الـ intents اللي اتصححت النهارده/الأسبوع | `ai_corrections` | تقرير A27 |

## 5.2 Seller Dashboard ("يومي")

**مين:** كل بياع. **مبيظهرش:** GP، commission، payroll، أرقام بياعين تانيين (إلا الـ leaderboard لو الـ owner فعّله).

| Widget | التفاصيل |
| --- | --- |
| محادثاتي | مترتبة بالـ priority، مع عداد الـ SLA |
| Follow-ups النهارده | المطلوب، والمتأخر (أحمر)، واللي اتعمل |
| الـ drop-offs بتاعتي | العملاء اللي وقفوا عندي، مع نص مقترح |
| الـ leads بتاعتي | العدد في كل stage + Hot leads |
| المبيعات مقابل الـ target | progress bar: unverified (اللي دخلته) و verified (اللي Finance أكدته)، والمتبقي، والمعدل اليومي المطلوب عشان أوصل |
| Tasks الشيفت | الـ daily tasks من الـ roster × standards، والمطلوب مقابل المنجز |
| الـ KPIs بتاعتي | كل بند ونسبته (chocolate rate، follow-up compliance، ...) |
| المناسبات الجاية | عملائي اللي عندهم مناسبة الأسبوع ده |

## 5.3 Sales Manager Dashboard

**مين:** Mohamed (Flowers)، Aya (Events)، الـ Owner.

| Widget | التفاصيل |
| --- | --- |
| Revenue مقابل الـ target | لكل department ولكل بياع، verified و unverified، مع الـ pace (هنوصل ولا لأ بالمعدل ده) |
| Conversion rate | من محادثة لأوردر، ومن lead لـ won، لكل بياع |
| Pipeline value | قيمة الـ leads المفتوحة في كل stage (مكتوب عليها "تقديري") |
| High-value orders | عدد الأوردرات 10K+ (KPI) |
| Add-on rates | % الأوردرات اللي فيها شوكولاتة / premium / toppers، لكل بياع |
| Follow-up compliance | % في الميعاد، لكل بياع |
| Leads من غير follow-up | العدد + القايمة |
| Lost reasons | pie chart بالأسباب، لكل بياع |
| متوسط وقت الرد | لكل بياع، ومقارنة بالأسبوع اللي فات |
| أفضل channels | الأوردرات والـ revenue لكل channel |
| AOV | متوسط قيمة الأوردر لكل بياع |

## 5.4 Finance Dashboard

**مين:** Amr، الـ Owner.

| Widget | التفاصيل |
| --- | --- |
| الفواتير المستوردة | العدد والقيمة في الفترة، وآخر import امتى |
| Exceptions | `MISSING LEAD ID`، `DUPLICATE INVOICE`، `INCOMPLETE DIRECT COSTS`، `NEGATIVE GP — REVIEW`، بالعدد لكل نوع |
| Reconciliation | الفواتير الناقصة، والـ lead id المختلف، والـ revenue المختلف، المستني signoff |
| GP | لكل department، والـ GP% |
| التحويلات المستنية مراجعة | `payments.status = reported` |
| Refunds | العدد والقيمة والسبب |
| المصاريف مقابل الـ budget | لكل department و category |
| B2B receivables | المستحق والمتأخر (30/60/90) |
| حالة الـ month-end | الخطوات اللي خلصت واللي فاضلة |

## 5.5 KPI و HR Dashboard

**مين:** الـ managers (لفرقهم)، الـ Owner.

| Widget | التفاصيل |
| --- | --- |
| Scorecards | لكل موظف: الـ score الحالي، وحالته (draft / reviewed / approved) |
| Evidence ناقصة | بنود KPI ملهاش evidence والـ cycle قرب يخلص |
| Incidents | اللي بتأثر على الـ KPI (Major، Critical) |
| الحضور | التأخير، الغياب، الـ approved late arrivals |
| الإجازات | الطلبات المستنية، ومين في إجازة النهارده |
| Monthly confirmations | الـ managers اللي أكدوا مراجعة الشهر واللي لسه |
| حالة الـ payroll cycle | open ← finance review ← owner review ← locked ← paid، مع المواعيد |

## 5.6 Owner Dashboard

| Widget | التفاصيل |
| --- | --- |
| Revenue و GP و target achievement | لكل department، والشركة كلها |
| Cash | المحصّل في الفترة، والمستحق |
| Incentives المتوقعة | commission + bonus (preview) لكل department |
| Payroll الإجمالي | owner بس |
| Critical issues | شكاوى Critical، و SLA breaches، و exceptions مالية كبيرة |
| Marketing ROI | الصرف مقابل الـ verified revenue لكل campaign |
| Funnel الشركة | زي 5.1 بس على الشهر |
| Customers | جدد، و repeat، و dormant، و LTV |

---

## 5.7 Features عامة

### D1 — Dashboards حسب الـ Role

- **بيعمل إيه:** كل role بيفتح على الـ dashboard بتاعه تلقائي. لو حد ليه أكتر من role بيختار.
- **الـ Data:** `dashboard_layouts (role_code, widgets)`.
- **الحالة:** **[جزئي]**.

### D2 — Period Filter والمقارنة

- **الموجود:** اختيار الفترة (النهارده، الأسبوع، الشهر، الـ cycle، custom) ومقارنة بالفترة اللي قبلها، في الـ reporting timezone.
- **الحالة:** **[موجود]**.

### D3 — إخفاء وإظهار Widgets

- **الموجود:** كل user يخفي اللي مش محتاجه (`dashboard_preferences`).
- **الإضافة:** ترتيب الـ widgets بالسحب.
- **الحالة:** **[موجود]**.

### D4 — Drill-down

- **بيعمل إيه:** أي رقم بيفتح القايمة اللي طلّعته بنفس الـ filters، والقايمة دي تقدر تعملها export.
- **القواعد:** الرقم في الـ widget لازم يساوي عدد الصفوف في القايمة.
- **الحالة:** **[جديد]**.

### D5 — Revenue و Conversion و SLA

- **بيعمل إيه:** دلوقتي الـ dashboards فيها counts بس. الإضافة هي أرقام الفلوس ونسب التحويل والـ SLA.
- **القواعد:** الـ revenue بيتعرض بنوعين: unverified (من البياع) و verified (من Finance)، ومفيش خلط بينهم.
- **الحالة:** **[جديد]**.

### D6 — Scheduled Reports

- **بيعمل إيه:** تقرير بيتبعت لوحده.
- **أمثلة:** تقرير يومي للـ owner الساعة 11 بالليل (المبيعات، الأوردرات، الشكاوى، الـ SLA)، تقرير أسبوعي لكل manager، تقرير شهري لـ Finance.
- **إزاي بيشتغل:** يتعمل PDF أو xlsx أو ملخص نصي، ويتبعت email أو WhatsApp للموظف (template utility).
- **الـ Data:** `scheduled_reports`, `scheduled_report_runs`.
- **الحالة:** **[جديد]**.

### D7 — Export أي Widget

- **بيعمل إيه:** زرار على كل widget يطلّع البيانات اللي وراه Excel.
- **الحالة:** **[جديد]**.

### D8 — Real-time Refresh

- **الموجود:** الصفحات بتتحدث كل 15 ثانية لو مفيش form بيتعدّل.
- **الإضافة:** push حقيقي (SSE بـ data) للـ Live Inbox Dashboard.
- **الحالة:** **[جزئي]**.
