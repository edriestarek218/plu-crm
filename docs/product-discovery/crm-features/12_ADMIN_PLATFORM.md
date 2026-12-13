# 12 — Admin والـ Platform (بالتفصيل)

جزء من [كتالوج الـ features](../PLU_CRM_FULL_FEATURE_CATALOG.md).

---

### P1 — Roles و Permissions و Record Scope

- **الموجود:** roles جاهزة (owner، finance، sales، marketing، manager، support، employee) + custom roles من `/admin/access`. كل permission = resource + action. الـ record scope: own (بتاعي)، department، tenant (كله). الموظف ممكن يبقى ليه أكتر من role.
- **الحالة:** **[موجود]**.

### P2 — Field-level Permissions

- **الموجود:** لكل field: مين يقرا ومين يكتب، حسب الـ role. مثلاً الـ GP مخفي عن الـ sales.
- **الحالة:** **[موجود]**.

### P3 — Custom Fields (Column Manager)

- **الموجود:** إضافة fields لأي dataset (النوع، validation، options، label بالعربي والإنجليزي، required، hidden) من غير برمجة. technical role بس.
- **الحالة:** **[موجود]**.

### P4 — Formulas (Equation Studio)

- **الموجود:** معادلات بـ versions و test cases وموافقة قبل النشر، وحساب decimal دقيق. 3 من 32 معادلة متنشورين.
- **الحالة:** **[موجود]**.

### P5 — Audit Log Viewer

- **بيعمل إيه:** صفحة واحدة فيها كل التعديلات على كل الكيانات: مين، امتى، إيه اتغير (قبل وبعد)، من أنهي IP.
- **إزاي بيشتغل:** بيجمع من `audit_events` وكل جداول الـ `*_events` (leads، tickets، conversations، finance، formulas). filters بالمستخدم والكيان والفترة والنوع.
- **القواعد:** للـ owner والـ technical role. مبيعرضش قيم المرتبات إلا للـ owner.
- **الحالة:** **[جديد]**. الجداول موجودة والصفحة لأ.

### P6 — Notifications متعددة القنوات

- **بيعمل إيه:** التنبيهات بتوصل in-app (الجرس)، وemail، وWhatsApp للموظف، وpush على الموبايل (PWA).
- **أنواع التنبيهات:** محادثة اتعملتلك assign، P1 جديد، SLA at risk أو breached، mention، task أو follow-up جاي أو متأخر، order request جديد، تحويل مستني مراجعة، موافقة مطلوبة، الـ KPI evidence ناقصة، ميعاد الـ cycle.
- **القواعد:** dedupe (نفس التنبيه مبيتكررش). الـ WhatsApp للموظفين بـ templates utility.
- **الحالة:** **[جزئي]**. in-app بس.

### P7 — Notification Preferences

- **بيعمل إيه:** كل موظف يختار أنهي تنبيه يوصله على أنهي قناة، وساعات الهدوء (quiet hours).
- **القواعد:** الـ P1 والـ escalations مينفعش تتقفل.
- **الـ Data:** `notification_preferences (user_id, kind, channels, quiet_from, quiet_to)`.
- **الحالة:** **[جديد]**.

### P8 — Approvals Engine موحد

- **بيعمل إيه:** inbox واحد للـ manager أو الـ owner فيه كل حاجة مستنية موافقته: targets، KPI scores، refunds، إلغاء أوردرات، expenses، إجازات، جزاءات، date changes، corrections، broadcasts.
- **إزاي بيشتغل:** أي feature محتاجة موافقة بتعمل `approval_requests` row. الـ approver يوافق أو يرفض بسبب من مكان واحد، والـ feature بتكمّل.
- **القواعد:** الـ approver مينفعش يوافق على حاجة طلبها بنفسه (إلا الـ owner). escalation لو اتأخرت.
- **الحالة:** **[جديد]**.

### P9 — File Storage

- **بيعمل إيه:** تخزين الملفات بجد (صور الـ WhatsApp، الـ voice notes، الإيصالات، الـ quotes، الـ payslips، المستندات).
- **إزاي بيشتغل:** object storage (S3-compatible)، وجدول `attachments` موحد (المفتاح، النوع، الحجم، الـ hash، حالة الفحص)، وروابط مؤقتة للعرض بصلاحيات.
- **القواعد:** فحص فيروسات، وحد أقصى للحجم، ومدة احتفاظ حسب النوع.
- **الحالة:** **[جديد]**.

### P10 — Arabic / RTL

- **الموجود:** الـ nav بالعربي، والـ direction، والـ labels بالعربي للـ datasets.
- **الناقص:** كل نصوص الصفحات بالعربي، والأرقام والتواريخ بالشكل المحلي.
- **الحالة:** **[جزئي]**.

### P11 — Mobile (PWA)

- **الموجود:** responsive للتابلت والموبايل.
- **الإضافة:** PWA (يتثبت على الموبايل، push notifications، check-in للحضور، الكاميرا لصور الأوردرات).
- **الحالة:** **[جزئي]**.

### P12 — Public API و Webhooks

- **الموجود:** routes للأوردرات والعملاء بالـ session، وoutbox events للأوردرات.
- **الإضافة:** API keys بصلاحيات، وrate limits، وoutbound webhooks (order.created، payment.verified، lead.won) لأي system تاني، وdelivery worker للـ outbox.
- **الحالة:** **[جزئي]**.

### P13 — 2FA و Password Reset

- **بيعمل إيه:** تحقق بخطوتين (authenticator app) وإعادة تعيين الباسورد بالـ email.
- **القواعد:** 2FA إجباري للـ owner والـ finance.
- **الحالة:** **[جديد]**.

### P14 — Backups

- **بيعمل إيه:** backup يومي تلقائي للـ database والملفات، ونسخة off-site، واختبار restore دوري.
- **الحالة:** **[جديد]**. اتجرب restore مرة واحدة.

### P15 — Feature Flags

- **الموجود:** flags للـ WhatsApp (receive، reply، auto-ticket)، والـ AI (extraction، Grok، auto-reply، copilot)، و`EXTRACTION_ONLY_MODE`.
- **الإضافة:** صفحة تعرض حالة كل flag (read-only للـ owner).
- **الحالة:** **[موجود]**.
