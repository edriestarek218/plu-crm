# 03 — Unified Inbox والتواصل (بالتفصيل)

جزء من [كتالوج الـ features](../PLU_CRM_FULL_FEATURE_CATALOG.md).

---

### I1 — Inbox موحد (3 Panels)

- **بيعمل إيه:** كل المحادثات من كل الـ channels في شاشة واحدة.
- **الشكل:**
  - **الشمال (القايمة):** بحث، views، filters، وكل محادثة عليها: الاسم، آخر رسالة، الوقت، unread، الـ channel، الـ department، الـ intent، الـ priority، الـ SLA.
  - **النص (الـ chat):** الرسايل بالأيام، الداخلة شمال والخارجة يمين (بتتعكس في الـ RTL)، حالة كل رسالة صادرة (sent / delivered / read / failed)، الـ internal notes بلون مختلف، والـ composer تحت.
  - **اليمين (الـ context):** تابات Identity، CRM، Extraction، Actions.
- **الموبايل:** القايمة ← الـ chat ← التفاصيل كشاشات ورا بعض.
- **الحالة:** **[موجود]**.

### I2 — WhatsApp استقبال ورد يدوي

- **الموجود:** الاستقبال شغال. الرد اليدوي من صاحب المحادثة بس، ومقفول بـ flags (`WHATSAPP_ENABLED` + `WHATSAPP_MANUAL_REPLY_ENABLED`). الأخطاء متترجمة (زي قاعدة الـ 24 ساعة).
- **الناقص:** تفعيل الرد في الـ production بعد قرار، والـ templates (I10)، والميديا (I13).
- **الحالة:** **[موجود]**.

### I3 — Instagram DM و Messenger

- **بيعمل إيه:** رسايل الـ Instagram والـ Facebook تدخل نفس الـ inbox.
- **إزاي بيشتغل:** نفس الـ pipeline (webhook ← identity ← conversation ← classification). كل channel ليه identity منفصلة، والبياع يربطهم بنفس العميل.
- **القواعد:** الـ Instagram ليه قاعدة 24 ساعة زي الـ WhatsApp. الـ comments على البوستات ممكن تبقى feature منفصلة.
- **الحالة:** **[جديد]**. الـ channels متسجلة disabled.

### I4 — تسجيل المكالمات

- **بيعمل إيه:** كل مكالمة تتسجل على العميل.
- **المرحلة 1 (يدوي):** زرار [سجّل مكالمة]: داخلة/خارجة، المدة، النتيجة، ملاحظة. وبتتحسب follow-up لو مربوطة بـ lead.
- **المرحلة 2:** integration مع سنترال cloud (call logs + تسجيلات + transcription).
- **الحالة:** **[جديد]**.

### I5 — طلبات الموقع و InstaShop

- **بيعمل إيه:** طلبات WooCommerce و InstaShop تدخل الـ CRM كأوردرات أو leads.
- **إزاي بيشتغل:** webhook من WooCommerce (order created / updated)، ويتعمل customer (بالرقم) و order. الـ InstaShop من export أو API لو متاح.
- **الحالة:** **[جديد]**.

### I6 — Ownership: Claim / Transfer / Release / Take over

- **الموجود:** البياع يمسك المحادثة (claim)، يحوّلها لحد تاني بسبب (transfer)، يسيبها (release)، والـ manager ياخدها (take over). كل ده بـ `assignment_version` عشان مفيش اتنين يمسكوا نفس المحادثة، والرد مسموح لصاحبها بس.
- **الحالة:** **[موجود]**.

### I7 — Views

- **الموجود:** Active، Mine، Unassigned، Waiting، Unread، Resolved، All.
- **الإضافة:**
  - **حسب الـ priority:** P1 دلوقتي، P2.
  - **حسب الـ intent:** طلبات، شكاوى، أسئلة سعر.
  - **Drop-offs:** وقفوا عند السعر، بعد التفاصيل، طلبوا ومدفعوش.
  - **SLA:** at risk، breached.
  - **Needs review:** confidence واطي أو suggested actions مستنية.
- **Saved views:** كل موظف يحفظ filter باسم (الـ `saved_views` موجود).
- **الحالة:** **[جزئي]**.

### I8 — Chips على المحادثة

- **بيعمل إيه:** في القايمة، كل محادثة عليها: intent (لون)، P1–P4، funnel stage، customer status (VIP، عميل، جديد)، عداد الـ SLA، والـ department.
- **القواعد:** أقصى 4 chips ظاهرين، والباقي في الـ hover.
- **الحالة:** **[جديد]**.

### I9 — Quick Replies

- **بيعمل إيه:** ردود جاهزة البياع يختارها بـ `/` في الـ composer.
- **أمثلة:** `/مواعيد`، `/مناطق`، `/طرق-الدفع`، `/شكر`، `/اعتذار-تأخير`.
- **المتغيرات:** `{اسم_العميل}`، `{رقم_الأوردر}`، `{ميعاد_التوصيل}`، `{الإجمالي}`، تتملى تلقائي من الـ CRM.
- **القواعد:** فيه ردود عامة (الـ manager بيعملها) وردود شخصية لكل بياع. الرد بيتعدّل قبل الإرسال.
- **الـ Data:** `message_templates (kind = quick_reply)`.
- **الحالة:** **[جديد]**.

### I10 — WhatsApp Templates (Meta)

- **بيعمل إيه:** رسايل معتمدة من Meta، وهي الوحيدة المسموح بيها بعد 24 ساعة من آخر رسالة للعميل، أو لما الشركة تبدأ هي المحادثة.
- **أمثلة:** تأكيد أوردر، تذكير دفع، "الأوردر خرج للتوصيل"، طلب تقييم، تذكير مناسبة، follow-up.
- **إزاي بيشتغل:** الـ templates بتتعمل وتتبعت لـ Meta للموافقة، وحالتها (pending / approved / rejected) بتتحفظ. الـ composer بيقترح template تلقائي لو الـ 24 ساعة عدّت.
- **القواعد:** فيه 3 categories عند Meta (Marketing / Utility / Authentication) وكل واحدة ليها تكلفة مختلفة.
- **الـ Data:** `message_templates (kind = whatsapp_template, meta_status, language, variables)`.
- **الحالة:** **[جديد]**.

### I11 — إرسال Catalog وصور المنتجات

- **بيعمل إيه:** البياع يبعت صور منتجات من الـ catalog مع السعر من جوه الـ inbox.
- **إزاي بيشتغل:** زرار [Catalog] ← بحث بالاسم أو الفئة أو الميزانية ← يختار منتج أو أكتر ← يتبعتوا كصور مع caption. ممكن كمان WhatsApp Catalog الرسمي لو متربط بالـ business account.
- **القواعد:** إرسال سعر يحرّك الـ funnel لـ `price_shared` (A13).
- **الحالة:** **[جديد]**.

### I12 — Internal Notes و @Mentions

- **الموجود:** ملاحظات داخلية على المحادثة والـ ticket، مبتتبعتش للعميل.
- **الإضافة:** `@اسم` في الـ note يبعت notification للشخص ده. مثال: "@Mohamed الأوردر ده محتاج موافقة على التوصيل بعد 10".
- **الحالة:** **[جزئي]**.

### I13 — الميديا: تحميل وعرض

- **بيعمل إيه:** الصور والـ voice notes والملفات تتحمّل وتتعرض جوه الـ chat.
- **إزاي بيشتغل:** الـ webhook بيجيب media id، فـ job ينزّل الملف من Meta ويخزنه في object storage (P9). الصورة بتظهر thumbnail، والصوت بـ player، والـ PDF بـ link.
- **القواعد:** روابط Meta بتنتهي بسرعة، فلازم التحميل يحصل فوراً. الملفات بتعدي على فحص (virus scan) وحد أقصى للحجم.
- **الحالة:** **[جديد]**. metadata بس دلوقتي.

### I14 — Broadcast Campaigns

- **بيعمل إيه:** رسالة لـ segment كامل (مثلاً "عملاء عيد الأم اللي فات") بـ template معتمد.
- **إزاي بيشتغل:** اختيار segment ← template ← المتغيرات ← معاينة ← جدولة ← إرسال على دفعات (rate limit). وتقرير: اتبعت، وصل، اتقرا، رد، اشترى.
- **القواعد:** للي عامل opt-in بس (I15). أي رد بيفتح محادثة عادية في الـ inbox. محتاج موافقة الـ owner أو الـ manager قبل الإرسال.
- **الحالة:** **[جديد]**.

### I15 — Opt-in / Opt-out

- **بيعمل إيه:** يسجل مين وافق يستقبل رسايل تسويقية ومين رفض.
- **إزاي بيشتغل:** opt-in من الموقع أو من المحادثة أو من البياع (بمصدر). لو العميل كتب "stop" أو "متبعتليش تاني"، الـ AI يقترح opt-out، والبياع يأكد.
- **الـ Data:** `marketing_consents`.
- **الحالة:** **[جديد]**.

### I16 — Business Hours و Away Message

- **مواعيد العمل:** بتستخدم في الـ SLA (A8) وفي إظهار "المحل قافل" للبياعين. الـ data في `business_hours` + `holidays`.
- **الـ away message:** راجع A29.
- **الحالة:** **[قرار]** بالنسبة للـ away message، و**[جديد]** لمواعيد العمل.

### I17 — Export للمحادثات

- **الموجود:** Export inbox و Export this chat لـ xlsx: Conversations، Messages، Extraction، Order requests، مع احترام الـ permissions، ومن غير internal notes.
- **الحالة:** **[موجود]**.

### I18 — Keyboard Shortcuts

- **الموجود:** `j/k` تنقّل، `Enter` فتح، `r` رد، `n` note، `Esc` قفل.
- **الإضافة:** `/` quick replies، `a` assign لنفسي، `e` resolve، `1–4` تغيير الـ priority.
- **الحالة:** **[موجود]**.
