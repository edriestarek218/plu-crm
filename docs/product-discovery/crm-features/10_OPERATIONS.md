# 10 — Operations: Production, Delivery, Events (بالتفصيل)

جزء من [كتالوج الـ features](../PLU_CRM_FULL_FEATURE_CATALOG.md).

---

### OP1 — Production Queue

- **بيعمل إيه:** شاشة للفلوريستات فيها أوردرات النهارده مترتبة بميعاد التسليم.
- **الشكل:** كروت: رقم الأوردر، المنتج والتفاصيل (ألوان، حجم، add-ons)، رسالة الكارت، ميعاد الخروج، صورة مرجعية لو موجودة. أعمدة: Waiting ← In production ← Ready.
- **القواعد:** الأوردر بيظهر هنا بس لما يبقى `confirmed`. الأوردر المتأخر عن ميعاد الخروج بيتعلّم أحمر. الفلوريستات مبيشوفوش أسعار ولا بيانات دفع.
- **الحالة:** **[جديد]**.

### OP2 — Production Assignment و Shift Checks

- **بيعمل إيه:** Ahmed Halaby يوزّع الأوردرات على الفلوريستات، ويعمل checks للشيفت (النظافة، الثلاجة، جودة الورد الوارد).
- **الـ Data:** `production_assignments (order_id, florist_employee_id, started_at, finished_at)`، `shift_checks (shift_assignment_id, checklist jsonb, checked_by)`.
- **ليه مهم:** الشكوى بتتربط بالفلوريست (SP3)، والـ checks بتدخل في الـ KPI بتاع الـ production.
- **الحالة:** **[جديد]**.

### OP3 — صورة البوكيه قبل الخروج

- **بيعمل إيه:** الفلوريست يصوّر الأوردر قبل ما يخرج.
- **الاستخدام:** البياع يبعتها للعميل ("ده البوكيه بتاعك قبل ما يخرج")، وتبقى evidence لو فيه شكوى، وممكن تتحط في الجاليري (task standard).
- **القواعد:** إجبارية قبل `ready` (configurable).
- **الحالة:** **[جديد]**.

### OP4 — Dispatch

- **بيعمل إيه:** توزيع الأوردرات الـ ready على المناديب وتتبع التوصيل.
- **إزاي بيشتغل:** شاشة بالأوردرات الـ ready مجمعة بالمنطقة والفترة ← اختيار المندوب ← `out_for_delivery` ← المندوب يعلّم `delivered` أو `failed` بسبب. ولو فيه شركة شحن خارجية، رقم التتبع بيتسجل.
- **القواعد:** لما الأوردر يخرج، يتقترح على البياع رسالة "الأوردر في الطريق" (template).
- **الـ Data:** `deliveries`.
- **الحالة:** **[جديد]**.

### OP5 — Proof of Delivery

- **بيعمل إيه:** صورة الاستلام (أو اسم المستلم) من المندوب.
- **الحالة:** **[جديد]**.

### OP6 — Delivery Zones

- **بيعمل إيه:** قايمة المناطق (التجمع، الشيخ زايد، مصر الجديدة، المعادي، ...) ولكل منطقة: الرسوم، ووقت التوصيل، والـ cut-off للـ same-day.
- **الاستخدام:** رسوم التوصيل في الأوردر (O5)، والـ AI بيوحّد اسم المنطقة من كلام العميل ("التجمع" = "القاهرة الجديدة - التجمع الخامس")، وتقرير الأوردرات حسب المنطقة.
- **الـ Data:** `delivery_zones`.
- **الحالة:** **[جديد]**.

### OP7 — Events Handover و Closure

- **بيعمل إيه:** checklist لكل event (نفس الشيت):
  - 100% payment.
  - Readiness (كل حاجة جاهزة قبل الـ event).
  - Handover للعميل.
  - Closure on time.
  - Client feedback.
  - Google review link.
- **إزاي بيشتغل:** بعد الـ event، Aya تفتح الـ closure وتعلّم كل بند بـ evidence، والـ closure بيدخل في KPI الـ operations والـ client experience.
- **الـ Data:** `event_closures (order_id, payment_complete, ready_on_time, handover_at, closed_on_time, feedback_score, review_url, closed_by)`.
- **الحالة:** **[جديد]**.

### OP8 — Event Date Change Control

- **الموجود:** طلب تغيير ← فحص التعارض مع الـ events المؤكدة في نفس اليوم ← موافقة Aya ← تحديث الـ calendar ← تأكيد.
- **الحالة:** **[موجود]**.

### OP9 — Event Calendar

- **بيعمل إيه:** كل الـ events المؤكدة على calendar، مع منع أو تحذير لو فيه تعارض (عدد الـ events في اليوم أكتر من الـ capacity).
- **الاستخدام:** البياع يشوفه قبل ما يوعد العميل بتاريخ.
- **الحالة:** **[جديد]**.

### OP10 — Incidents

- **الموجود:** النوع، الـ severity، preventable، substantiated، والمسؤول، والتأكيد من الـ manager، والـ caps على الـ KPI.
- **الإضافة:** ربط بالـ ticket (SP8) والأوردر.
- **الحالة:** **[موجود]**.

### OP11 — Partner Control

- **الموجود:** لما البياع يعلّم Collaboration Gift، Malak تفتح سجل (الفاتورة، الشريك، الـ item)، وAmr يعلّم الـ finance handover والـ reconciliation، وOsama يعلّم الـ warehouse handover، والسجل بيتقفل آخر الشهر لو كل الخطوات خلصت.
- **الإضافة:** فتح السجل أوتوماتيك من الـ flag بدل ما Malak تفتحه.
- **الحالة:** **[موجود]**.

### OP12 — Warehouse و Inventory

- **الوضع:** ده بتاع الـ ERP (Ossos). الـ CRM ممكن يعرض المتاح (read-only) عشان البياع يعرف قبل ما يوعد، بس مبيحجزش ولا بيعدّل مخزون.
- **الحالة:** ERP-owned.
