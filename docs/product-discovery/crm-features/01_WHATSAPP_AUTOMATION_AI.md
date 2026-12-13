# 01 — الـ WhatsApp Automation والـ AI Classification (بالتفصيل)

جزء من [كتالوج الـ features](../PLU_CRM_FULL_FEATURE_CATALOG.md). الأرقام (A1، A2، ...) هي نفس أرقام الكتالوج.

كل feature مكتوبة بنفس الشكل:

- **بيعمل إيه:** الهدف في سطر أو اتنين.
- **مين بيستخدمه:** الـ roles.
- **إزاي بيشتغل:** الخطوات.
- **الشاشة:** فين بيظهر في الـ UI.
- **القواعد والحالات الخاصة:** الـ edge cases وإيه اللي ممنوع.
- **الـ Data:** الجداول والأعمدة (التفاصيل الكاملة في القسم 13 من الكتالوج).
- **الحالة:** موجود / جزئي / جديد / قرار.

**مبدأ ثابت في القسم ده كله:** الـ AI بيقترح، والإنسان بيعتمد. أي حاجة بتكتب في lead أو order أو customer أو بتبعت رسالة للعميل لازم موظف يضغط عليها، إلا لو الـ owner غيّر السياسة دي صراحةً (`EXTRACTION_ONLY_MODE`).

---

## A1 — استقبال الرسايل وتسجيلها مرة واحدة

- **بيعمل إيه:** أي رسالة بتوصل على رقم الـ WhatsApp Business بتتسجل في الـ CRM مرة واحدة بس، حتى لو Meta بعتتها أكتر من مرة.
- **مين بيستخدمه:** الـ system (مفيش تدخل بشري).
- **إزاي بيشتغل:**
  1. Meta بتبعت `POST` على `/api/webhooks/whatsapp`.
  2. الـ system بيتأكد من الـ signature (HMAC بالـ app secret)؛ لو غلط بيرفض الطلب.
  3. بيدور على الـ channel بالـ `phone_number_id`.
  4. بيدور على الرسالة بالـ provider message id (`external_ref`)؛ لو موجودة يتجاهلها.
  5. بيسجل الرسالة في `messages` ويفتح أو يكمّل الـ conversation المفتوحة للمرسل ده.
  6. لو الـ payload فيه status update (sent / delivered / read / failed) بيحدّث حالة الرسالة الصادرة.
  7. يحط job في الـ queue للـ classification (A4) بدل ما يعمله جوه الـ webhook، عشان الـ webhook يرد على Meta بسرعة.
- **الشاشة:** الرسالة بتظهر في الـ Unified Inbox فوراً (أو مع الـ refresh الجاي).
- **القواعد:** الـ webhook لازم يرد على Meta في أقل من ثواني، وإلا Meta بتعيد الإرسال. الـ receive بيتقفل ويتفتح بـ `WHATSAPP_RECEIVE_ENABLED`.
- **الـ Data:** `channels`, `conversations`, `messages`, `customer_activities`.
- **الحالة:** **[موجود]**. الناقص: نقل الـ classification بالكامل للـ queue.

## A2 — تحديد المرسل وربطه بالـ Customer

- **بيعمل إيه:** يعرف مين اللي بعت الرسالة: عميل موجود ولا رقم جديد.
- **مين بيستخدمه:** الـ system، والبياع بيأكد الربط.
- **إزاي بيشتغل:**
  1. ياخد الـ `wa_id` والرقم من الـ webhook (مش من نص الرسالة أبداً، لأن العميل ممكن يكتب رقم حد تاني).
  2. يوحّد الرقم (`+20 10...` و`010...` و`2010...` كلهم نفس الرقم).
  3. يدور بالترتيب: identity مربوطة قبل كده، بعدين customer بنفس الرقم، بعدين contact بنفس الرقم، بعدين اسم الـ profile (اقتراح بس).
  4. النتيجة واحدة من 4: `linked` (مربوط) / `exact` (رقم مطابق) / `ambiguous` (أكتر من عميل بنفس الرقم) / `none` (جديد).
  5. لو `none` أو `ambiguous`: يطلع suggested action "إنشاء عميل" أو "اختار العميل الصح".
- **الشاشة:** تاب Identity في الـ context panel: الرقم، اسم الـ profile، حالة الربط، زرار [ربط بعميل] و[إنشاء عميل].
- **القواعد:** مفيش إنشاء عميل تلقائي (الكود الحالي بيعمله، والـ blueprint بيقترح يتشال). أي ربط أو فك ربط بيتسجل في `identity_link_events` باسم الموظف والسبب.
- **الـ Data:** `communication_identities`, `identity_link_events`, `customers.phone_normalized`, `contacts.phone_normalized`.
- **الحالة:** **[موجود]** مع تعديل مطلوب (إلغاء الـ auto-create).

## A3 — Extraction للطلب

- **بيعمل إيه:** يطلّع البيانات المهمة من كلام العميل ويحطها في fields منظمة.
- **مين بيستخدمه:** الـ system، والبياع بيراجع.
- **إزاي بيشتغل:**
  1. الـ intent (A4) بيحدد أنهي schema تتطبق: `flowers_inquiry` / `events_inquiry` / `support_request` / `order_request`.
  2. الـ AI (Grok) أو الـ rules بيرجعوا JSON بنفس الشكل؛ كل field فيه `value` و`confidence` و`source_message_ids`.
  3. الـ schema بتتأكد إن الـ JSON سليم؛ لو الـ AI فشل أو رجع حاجة غلط، الـ system يرجع للـ rules.
  4. التواريخ النسبية بتتحول لتاريخ حقيقي حسب تاريخ الرسالة ("بكره" يوم 5 ديسمبر = 6 ديسمبر).
  5. المبالغ بتتحول لأرقام + عملة ("٥٠٠ جنيه" = 500 EGP).
- **Fields الـ Flowers:** نوع الطلب (بوكيه، arrangement، هدية)، المناسبة، تاريخ التوصيل، الوقت، المنطقة، اسم المستلم، رقم المستلم (يتعلّم "غير مؤكد")، الميزانية، الألوان، نوع الورد، الـ add-ons (شوكولاتة، premium chocolate، toppers/balloons، collaboration gift)، رسالة الكارت.
- **Fields الـ Events:** نوع الـ event، التاريخ (ومؤكد ولا لأ)، عدد الضيوف، المكان، داخلي/خارجي، الميزانية، المطلوب، صاحب القرار.
- **Fields الشكوى:** نوع المشكلة، رقم الأوردر أو الفاتورة لو اتذكر، شدة المشكلة، العميل عايز إيه (refund، إعادة، اعتذار).
- **الشاشة:** تاب Extraction: كل field وقيمته والرسالة اللي اتاخد منها (link) ونسبة الثقة، وعلامة ✓ لو موظف أكده.
- **القواعد:** أي field أكده موظف (`confirmedByHuman`) مبيتغيرش لو الـ AI اشتغل تاني. الـ AI مبيأكدش دفع ولا أوردر؛ لو العميل قال "حوّلت"، ده بيبقى `payment_mention` بس.
- **الـ Data:** `extraction_snapshots.fields`, `whatsapp_order_requests`, `ticket_field_provenance`.
- **الحالة:** **[جزئي]**. موجود لطلبات الأوردر بس، والـ schemas التانية متصممة ومش متنفذة.

## A4 — Intent Classification

- **بيعمل إيه:** يحدد العميل عايز إيه من الرسالة: بيسأل بس، بيسأل عن السعر، عنده نية شرا، طالب order، دفع، بيسأل عن order موجود، عايز يعدّل، بيشتكي، Events، B2B، شكر، أو مالوش علاقة.
- **مين بيستخدمه:** الـ system؛ البياع بيصحح لو غلط.
- **إزاي بيشتغل:**
  1. الـ worker بياخد آخر 10 رسايل في المحادثة (داخلة وخارجة) + حالة العميل.
  2. يبعتهم للـ AI مع قايمة الـ intents وأمثلة بالعامية لكل واحد (من `intent_categories.example_phrases`).
  3. الـ AI يرجع: `primary_intent`، `secondary_intents[]`، `confidence` (0–1)، وسبب قصير.
  4. لو الـ confidence أقل من 0.6: الـ intent يتعلّم "محتاج مراجعة" ومفيش automation تتنفذ عليه.
  5. النتيجة تتحفظ في snapshot جديد، والـ snapshot القديم يبقى `superseded`.
- **الشاشة:** chip ملون على المحادثة في القايمة (مثلاً "طلب order" أخضر، "شكوى" أحمر، "سعر" أصفر)، وفي تاب Extraction: الـ intent والثقة وزرار [تغيير].
- **القواعد والحالات الخاصة:**
  - رسالة فيها أكتر من حاجة ("الأوردر اللي فات وصل دبلان وعايزة أطلب تاني") = `complaint` أساسي + `order_request` ثانوي. الـ priority بتتحسب على الأعلى.
  - رسالة "تمام" أو "ok" لوحدها مالهاش intent؛ بتاخد intent آخر رسالة ليها معنى.
  - صورة من غير كلام: لو فيه image understanding (A23) بيستخدمه، لو مفيش يبقى "محتاج مراجعة".
  - الـ intents configurable: الـ owner يقدر يزود intent أو يغيّر الأسماء والأمثلة من الـ settings.
- **الـ Data:** `intent_categories`, `extraction_snapshots.primary_intent/secondary_intents/intent_confidence`, `conversations.current_intent`, `messages.intent`.
- **الحالة:** **[جديد]**.

## A5 — Funnel Stage و Drop-off Detection

- **بيعمل إيه:** يعرف العميل وصل لحد فين في رحلة الشرا، ولو سكت يعرف وقف عند أنهي مرحلة.
- **مين بيستخدمه:** الـ system؛ البياع والـ manager بيشوفوا النتيجة.
- **إزاي بيشتغل:**
  1. مع كل رسالة (داخلة أو خارجة) الـ AI يحدد الـ stage الحالية: تحية، بيتفرج، أخد السعر، اتكلم في التفاصيل، طلب، بعت العنوان، مستني الدفع، دفع، اتسلم، بعد البيع.
  2. الـ system يحفظ `funnel_stage` (الحالية) و`max_funnel_stage` (أبعد واحدة وصلها، مبترجعش لورا).
  3. job كل 5 دقايق يدور على المحادثات اللي آخر رسالة فيها كانت من الموظف، والعميل مردش من أكتر من `drop_off_after_minutes` للـ stage دي.
  4. يكتب `drop_off_stage` = الـ stage الحالية و`drop_off_at` = الوقت.
  5. يشغّل الـ automation rule المناسبة (مثلاً follow-up لـ "وقف عند السعر").
  6. لو العميل رجع كتب، الـ drop-off يتمسح، والـ funnel يكمّل.
- **مثال:** البياعة بعتت "البوكيه ده بـ 850 جنيه" الساعة 2. العميلة مردتش لحد الساعة 6. الـ stage = `price_shared`، والـ drop-off بيتسجل "وقفت عند السعر" الساعة 6.
- **الشاشة:** chip "وقف عند السعر - من 4 ساعات"، وview في الـ inbox اسمه Drop-offs، وwidget في الـ dashboard بالأعداد لكل stage.
- **القواعد:** مدة الـ drop-off مختلفة حسب الـ department (Flowers 4 ساعات، Events 48 ساعة) وحسب الـ stage، وكلها configurable. الوقت بيتحسب في مواعيد العمل بس.
- **الـ Data:** `funnel_stages`, `conversations.funnel_stage/max_funnel_stage/drop_off_stage/drop_off_at`, `leads.funnel_stage/drop_off_stage`.
- **الحالة:** **[جديد]**.

## A6 — Customer Status من الـ Database

- **بيعمل إيه:** يحدد العميل ده مين بالظبط: جديد، lead مفتوح، عميل، بيرجع تاني، VIP، عنده order مفتوح، عنده شكوى مفتوحة، أو مختفي من فترة.
- **مين بيستخدمه:** الـ system (بيغذي الـ priority) والبياع (يعرف بيكلم مين).
- **إزاي بيشتغل:**
  1. بعد ربط المحادثة بالعميل (A2)، الـ system يقرا `customer_metrics` + الأوردرات والتيكتات المفتوحة.
  2. يطلّع حالة واحدة أساسية + flags: مثلاً `repeat_customer` + `has_open_order`.
  3. الحالة دي مش من الـ AI؛ الـ AI ممكن يخمّن "باين عميل قديم"، بس الـ system بيعتمد على الـ database بس.
- **الشاشة:** badge جنب اسم العميل ("عميل - 4 أوردرات"، "VIP"، "عنده أوردر بكره")، وفي تاب CRM: آخر أوردر، الـ LTV، الأوردرات المفتوحة.
- **القواعد:** VIP = LTV فوق حد معين (configurable، مثلاً 20,000 جنيه في السنة) أو متعلّم يدوي بموافقة manager. Dormant = آخر أوردر من أكتر من 90 يوم.
- **الـ Data:** `customer_metrics.status/is_vip`, `orders.status`, `tickets.status`, `conversations.customer_status`.
- **الحالة:** **[جديد]**.

## A7 — Priority Score و Buckets

- **بيعمل إيه:** يرتب طابور المحادثات: مين يترد عليه الأول.
- **مين بيستخدمه:** البياعين (الطابور)، والـ manager (المتابعة).
- **إزاي بيشتغل:**
  1. Base score من الـ intent (الشكوى 90، السؤال عن order موجود 85، طلب order 80، الدفع 80، التعديل 75، نية الشرا 60، Events/B2B 60، السعر 40، استفسار عام 25، الشكر 10، spam صفر).
  2. Boosts: عميل قديم +10، VIP +15، التوصيل النهارده +15، بكرة +10، ميزانية 10,000+ +10، زعلان +10، تعدّى الـ SLA +20، جاي من إعلان +5.
  3. المجموع (مقفول على 150) يتحول لـ bucket: P1 من 85، P2 من 60، P3 من 35، P4 أقل من كده.
  4. بيتحسب تاني مع كل رسالة جديدة، ومع كل تغيير في حالة الـ SLA.
  5. `priority_reasons` بيتحفظ فيه كل سبب ورقمه، عشان البياع يفهم ليه المحادثة دي فوق.
- **مثال:** "الأوردر بتاعي فين المفروض يوصل من ساعة" من عميل عنده order النهارده: 85 + 10 + 15 + 10 (زعلان) = 120، يعني P1.
- **الشاشة:** القايمة مترتبة بالـ priority ثم وقت الانتظار. كل محادثة عليها P1/P2/P3/P4 بلون. hover على الـ badge يطلّع الأسباب ("شكوى +90، عميل قديم +10، التوصيل النهارده +15").
- **القواعد:** البياع يقدر يغيّر الـ priority يدوي بسبب، والتغيير بيتسجل في `conversation_events`. الأرقام كلها configurable من الـ settings.
- **الـ Data:** `extraction_snapshots.priority_score/priority/priority_reasons`, `conversations.priority/priority_score`, `intent_categories.base_priority_score`.
- **الحالة:** **[جديد]**.

## A8 — SLA Timers و Escalation

- **بيعمل إيه:** يحدد أقصى وقت للرد على كل محادثة، وينبّه قبل ما يعدّي، ويصعّد للـ manager لو عدّى.
- **مين بيستخدمه:** البياعين، والـ managers، والـ owner (التقارير).
- **إزاي بيشتغل:**
  1. أول رسالة داخلة بعد آخر رد = بداية العداد. `first_response_due_at` = وقت الرسالة + دقايق الـ SLA للـ priority (P1: 5، P2: 15، P3: 60، P4: 240).
  2. الدقايق بتتحسب في مواعيد العمل بس. رسالة جت الساعة 11 بالليل والمحل بيفتح 10 الصبح، العداد يبدأ 10 الصبح.
  3. لما يفاضل 20% من الوقت: `sla_state = at_risk` + notification للبياع المسؤول.
  4. لما يعدّي: `sla_state = breached` + notification للبياع + escalation للـ role المحدد (الـ Sales Manager أو Aya للـ Events) بعد `escalate_after_minutes`.
  5. أول رد من موظف يقفل العداد ويسجّل `first_response_at`.
  6. للشكاوى فيه عداد تاني للحل (`resolution_minutes`).
- **الشاشة:** عداد تنازلي على كل محادثة ("باقي 3 دقايق")، أصفر لما يبقى at risk، أحمر بعد ما يعدّي. Widget في الـ dashboard: نسبة الالتزام بالـ SLA لكل بياع.
- **القواعد:** المحادثة اللي مش assigned لحد بتصعّد للـ manager مباشرة. الملاحظة الداخلية (internal note) مش بتتحسب رد. الرد التلقائي (لو اتفعّل في المستقبل) برضه مش بيتحسب رد.
- **الـ Data:** `sla_policies`, `business_hours`, `holidays`, `conversations.first_response_due_at/first_response_at/sla_state/waiting_since`.
- **الحالة:** **[جديد]**.

## A9 — Sentiment

- **بيعمل إيه:** يعرف العميل مبسوط ولا عادي ولا زعلان.
- **إزاي بيشتغل:** الـ AI يحدده مع الـ intent في نفس الطلب (`positive` / `neutral` / `negative`). لو `negative`: الـ priority تزيد 10، وتظهر علامة على المحادثة. لو عميل زعلان في محادثتين ورا بعض: notification للـ manager.
- **الشاشة:** أيقونة صغيرة جنب الـ intent chip.
- **القواعد:** الـ sentiment لوحده مبيفتحش ticket؛ الشكوى بتتفتح من الـ intent بس.
- **الـ Data:** `extraction_snapshots.sentiment`, `conversations.sentiment`.
- **الحالة:** **[جديد]**.

## A10 — Summary للمحادثة

- **بيعمل إيه:** يكتب ملخص في سطرين لأي محادثة، عشان أي حد يفتحها يفهم بسرعة من غير ما يقرا 40 رسالة.
- **إزاي بيشتغل:** مع كل snapshot جديد، الـ AI يكتب ملخص بالعربي: العميل عايز إيه، وصل لحد فين، وإيه الناقص. مثال: "عايزة بوكيه أحمر لعيد ميلاد بكرة، الميزانية 500 جنيه، اتبعتلها سعر 850 ولسه مردتش. ناقص منطقة التوصيل."
- **الشاشة:** أعلى تاب Extraction، وفي الـ lead لو اتعمل منها، وفي الـ hover على المحادثة في القايمة.
- **القواعد:** الملخص للموظفين بس، ومبيتبعتش للعميل أبداً.
- **الـ Data:** `extraction_snapshots.summary`.
- **الحالة:** **[جديد]**.

## A11 — Missing Fields + السؤال المقترح

- **بيعمل إيه:** يقول للبياع إيه اللي ناقص عشان يقدر ياخد الأوردر، ويكتبله السؤال جاهز.
- **إزاي بيشتغل:**
  1. كل schema ليها required fields (Flowers: النوع، التاريخ، المنطقة، الميزانية).
  2. أي required مش موجود يتحط في `missing_fields`.
  3. الـ AI يكتب سؤال واحد بالعامية يجمع الناقص: "تمام يا فندم، ممكن أعرف منطقة التوصيل والوقت المناسب؟"
  4. البياع يضغط [استخدم]، فالنص ينزل في الـ composer، ويقدر يعدّله، وهو اللي بيبعت.
- **الشاشة:** في تاب Extraction: "ناقص: منطقة التوصيل، الوقت" + السؤال المقترح + زرار [استخدم].
- **القواعد:** النص مبيتبعتش لوحده.
- **الـ Data:** `extraction_snapshots.missing_fields/suggested_question`.
- **الحالة:** **[جزئي]**. الـ missing موجود، السؤال المقترح لأ.

## A12 — Multi-message Extraction

- **بيعمل إيه:** يفهم المحادثة كلها مع بعض، مش كل رسالة لوحدها.
- **ليه مهم:** العملاء بيكتبوا في 5 رسايل ورا بعض: "اهلا" / "عايزة بوكيه" / "لبكرة" / "أحمر" / "التجمع".
- **إزاي بيشتغل:**
  1. لما رسالة توصل، الـ worker يستنى 20–30 ثانية (debounce)، لو جت رسايل تانية بيستنى كمان.
  2. بعدين ياخد الـ window كله (آخر 10 رسايل أو آخر 24 ساعة) ويحللهم مرة واحدة.
  3. الـ fields بتتجمع؛ آخر قيمة بتغلب لو العميل غيّر رأيه ("لا خليها بعد بكرة")، والـ field بيتعلّم "اتغير".
- **الـ Data:** `extraction_snapshots.window_message_ids`.
- **الحالة:** **[جزئي]**. موجود مع Grok، والـ debounce جديد.

## A13 — قراءة رسايل الموظف

- **بيعمل إيه:** الـ AI يقرا ردود البياع كمان، عشان يعرف إن السعر اتقال أو إن الأوردر اتأكد.
- **إزاي بيشتغل:** الـ window فيها الرسايل الصادرة متعلّمة إنها من الموظف. لو البياع كتب سعر أو بعت catalog، الـ stage تبقى `price_shared`. لو كتب "تمام اتأكد الأوردر"، تبقى `order_requested` أو `payment_pending`.
- **القواعد:** الـ AI مبيقيّمش أداء البياع من الرسايل دي في المرحلة دي (ممكن تبقى feature لوحدها بعدين).
- **الحالة:** **[جديد]**.

## A14 — Lead تلقائي (Draft)

- **بيعمل إيه:** لما العميل يبان عنده نية شرا أو يطلب، يتجهز lead بالبيانات كلها، والبياع يأكده بضغطة.
- **إزاي بيشتغل:**
  1. intent = `purchase_intent` أو `order_request` أو `events_inquiry` أو `b2b_inquiry`، والعميل معندوش lead مفتوح في نفس الـ department.
  2. يتعمل suggested action `create_lead` فيه: الـ department، العميل، الـ source = WhatsApp، الـ campaign (لو جاي من إعلان)، الـ fields المستخرجة، الـ summary كـ description، الـ stage حسب الـ funnel.
  3. البياع يضغط [إنشاء lead]، فيتفتح form متعبّي، يراجعه ويحفظ.
  4. الـ lead يتربط بالمحادثة (`leads.conversation_id`) ويطلع في الـ pipeline.
- **القواعد:** لو فيه lead مفتوح بالفعل، الاقتراح يبقى `update_lead` مش `create_lead`. `general_inquiry` و`price_inquiry` لوحدهم مبيعملوش lead (الـ owner يقدر يغيّر ده من الـ automation rules).
- **الـ Data:** `suggested_actions`, `leads`.
- **الحالة:** **[جديد]**.

## A15 — Lead Stage تلقائي

- **بيعمل إيه:** الـ lead يتحرك في الـ pipeline مع تقدّم المحادثة.
- **إزاي بيشتغل:** mapping بين الـ funnel stage والـ pipeline stage (مثلاً `price_shared` = "Proposal"، `paid` = "Won"). لما الـ funnel يتقدّم يتعمل suggested action `update_lead_stage`، والبياع يأكد. لو العميل وقف خالص (drop-off أكتر من 7 أيام مثلاً)، يتقترح "Lost" بسبب "مفيش رد".
- **القواعد:** Won بيحتاج order مؤكد. الحركة لورا مبتتقترحش تلقائي. كل حركة بتتسجل في `lead_stage_events`.
- **الحالة:** **[جديد]**.

## A16 — Order Request Draft

- **بيعمل إيه:** لما العميل يطلب، يتعمل طلب أوردر في Sales → Orders مستني مراجعة.
- **إزاي بيشتغل (الموجود):** الطلب الواضح بيعمل request غير مُراجع. الرسايل اللي بعدها بتكمّل نفس الـ request بدل ما تعمل واحد جديد. الموظف بيختار الـ department (Flowers / Events / Other) ونوع العميل (B2B / Individual)، ويأكد المنتج من الـ catalog الحقيقي.
- **الإضافة المقترحة:** زرار [تحويل لأوردر] يعمل `orders` (O2) من الـ request، ويربطهم ببعض.
- **القواعد:** الـ request مبيحجزش منتج، ومبيعملش فاتورة، ومبيأكدش دفع.
- **الـ Data:** `whatsapp_order_requests` + `order_id` جديد.
- **الحالة:** **[موجود]**.

## A17 — Ticket شكوى تلقائي

- **بيعمل إيه:** أي شكوى تتحول لـ ticket مربوط بالأوردر.
- **إزاي بيشتغل:**
  1. intent = `complaint`.
  2. الـ system يدور على آخر order للعميل (أو الأوردر اللي اتذكر رقمه).
  3. يتعمل suggested action `create_ticket` فيه: نوع الشكوى، الـ severity المقترحة، الأوردر، البياع، والفلوريست والمندوب لو معروفين.
  4. الـ priority تبقى P1 ويتبعت notification للبياع والـ Operations Manager.
  5. لو فيه ticket مفتوح لنفس العميل، الرسالة تتضاف عليه بدل ما يتفتح جديد.
- **الحالة:** **[جزئي]**. فيه ticket auto-create عام من غير تصنيف وربط بالأوردر.

## A18 — Follow-up تلقائي بعد الـ Drop-off

- **بيعمل إيه:** مفيش عميل وقف عند السعر يتنسي.
- **إزاي بيشتغل:**
  1. الـ drop-off (A5) يشغّل rule حسب الـ stage.
  2. الـ rule تعمل follow-up للبياع صاحب المحادثة، بميعاد ونص مقترح.
  3. Sequence افتراضي للـ Flowers: بعد ساعتين ("لسه محتاجة البوكيه؟ نقدر نوفرلك خيار في ميزانيتك")، بعد 24 ساعة (عرض بديل)، بعد 3 أيام (الـ lead يبقى Cold).
  4. للـ Events: بعد يومين، بعد أسبوع، بعد أسبوعين.
  5. لو العميل رد في أي وقت، باقي الـ sequence يتلغي.
- **القواعد:** بعد 24 ساعة من آخر رسالة من العميل، WhatsApp مش بيسمح بنص حر؛ لازم template معتمد من Meta (I10). الـ system يقترح الـ template المناسب.
- **الـ Data:** `follow_ups`, `follow_up_sequences`, `sequence_enrollments` (أو `automation_rules` + `automation_runs`).
- **الحالة:** **[جديد]**.

## A19 — Routing للـ Department

- **بيعمل إيه:** المحادثة تروح للـ department الصح.
- **إزاي بيشتغل:** من الـ intent (`events_inquiry` → Events، `complaint` → Support + Operations، `payment_notice` → Finance + البياع، الباقي → Flowers) أو من الـ channel (لو فيه رقم مخصص للـ Events). لو العميل عنده lead أو order مفتوح، المحادثة تروح لصاحبه بغض النظر عن الـ intent.
- **الشاشة:** department chip على المحادثة + زرار [تحويل لـ department تاني].
- **الحالة:** **[جزئي]**. فيه department suggestion في الـ order requests.

## A20 — Assignment تلقائي

- **بيعمل إيه:** المحادثة تتوزع على بياع بدل ما تفضل unassigned.
- **الطرق (configurable لكل department):**
  1. **Sticky:** العميل القديم يروح لآخر بياع اتعامل معاه (لو موجود في الشيفت).
  2. **Round-robin:** بالدور (Events: Aya ← Ethar ← Malak زي الشيت).
  3. **Least load:** لأقل بياع عنده محادثات مفتوحة.
  4. **Shift-aware:** بس للي في الشيفت دلوقتي (من `shift_assignments`).
- **القواعد:** لو البياع مردش في الـ SLA، المحادثة ممكن تتنقل تلقائي لحد تاني (اختياري). كل assignment بيتسجل في `conversation_events`. الـ assignment ليه `assignment_version` عشان مفيش اتنين يمسكوا نفس المحادثة.
- **الحالة:** **[جديد]**.

## A21 — Payment Screenshot Detection

- **بيعمل إيه:** لما العميل يبعت screenshot تحويل، الـ system يعرف ويجهّز المراجعة لـ Finance.
- **إزاي بيشتغل:**
  1. intent = `payment_notice` + صورة في نفس الوقت.
  2. الصورة تتحمّل وتتخزن (I13).
  3. OCR يطلّع المبلغ ورقم العملية والتاريخ والطريقة (InstaPay، Vodafone Cash).
  4. يتعمل `payments` row بحالة `reported` مربوط بالأوردر المفتوح.
  5. task لـ Finance "راجع التحويل" + notification للبياع.
  6. Finance يطابق مع الحساب ويضغط [تأكيد] أو [رفض بسبب].
- **القواعد:** الـ AI مبيقولش للعميل "وصل" أبداً. لو المبلغ المقروء مختلف عن قيمة الأوردر: علامة تحذير.
- **الحالة:** **[جديد]**.

## A22 — Voice Notes Transcription

- **بيعمل إيه:** الـ voice note بالعامية تتحول لنص وتدخل في الـ extraction.
- **إزاي بيشتغل:** تحميل الملف من Meta، ثم إرساله لـ speech-to-text provider يدعم العامية المصرية، والنص يتحفظ في `message_attachments.transcription_text` ويظهر تحت الـ player في الـ chat.
- **القواعد:** Meta مش بتدي نص الـ voice notes، فلازم provider إضافي بموافقة على الـ data policy. لحد ما يتعمل، الـ snapshot يتعلّم `unprocessed_media` عشان البياع يسمع بنفسه.
- **الحالة:** **[جديد]** محتاج provider.

## A23 — Image Understanding

- **بيعمل إيه:** يفهم الصور: بوكيه مرجعي ("عايزة زي ده")، screenshot من الـ Instagram لمنتج، صورة شكوى (ورد دبلان).
- **إزاي بيشتغل:** vision model يكتب وصف قصير ("بوكيه ورد أبيض وبينك متوسط الحجم")، والوصف يدخل في الـ extraction. صور الشكوى تتحفظ كـ evidence على الـ ticket.
- **الحالة:** **[جديد]**.

## A24 — Click-to-WhatsApp Ad Attribution

- **بيعمل إيه:** يعرف العميل جه من أنهي إعلان بالظبط.
- **إزاي بيشتغل:** لما العميل يدوس على إعلان Facebook أو Instagram ويفتح WhatsApp، أول رسالة بتيجي فيها `referral` (ad id، headline، source url، ctwa_clid). الـ system يحفظها ويربطها بالـ campaign عن طريق الـ ad id، والـ lead ياخد الـ campaign تلقائي.
- **ليه مهم:** ده بيحل مشكلة "Attribution NOT READY" في الـ Marketing من غير ما البياع يسأل العميل "عرفتنا منين".
- **الـ Data:** `ad_referrals`, `leads.campaign_id`, `lead_attributions`.
- **الحالة:** **[جديد]**.

## A25 — Automation Rules Builder

- **بيعمل إيه:** الـ owner أو الـ manager يعمل قواعد "لو حصل كذا اعمل كذا" من غير برمجة.
- **التركيب:**
  - **Trigger:** رسالة داخلة، العميل مردش X دقيقة، البياع مردش X دقيقة، الأوردر اتسلم، مناسبة العميل قربت، الـ SLA اتكسر، lead اتحرك stage.
  - **Conditions:** intent، priority، department، customer status، funnel stage، الميزانية، الـ channel، الـ tags، الوقت.
  - **Actions:** assign، route، غيّر الـ priority، اعمل lead / order draft / ticket / follow-up / task، notify حد، ضيف tag، اقترح template.
- **الشاشة:** صفحة Automation فيها قايمة القواعد (enabled/disabled) وeditor بـ 3 أجزاء (When / If / Then)، وزرار [جرّب على محادثة قديمة] بيوري هيعمل إيه من غير ما ينفذ.
- **القواعد:** أي action بتكتب في الـ CRM `requires_approval = true` افتراضي. كل تشغيل بيتسجل في `automation_runs`. القواعد ليها versions، والتعديل بيعمل version جديد. فيه حماية من الـ loops (rule مبتشغلش نفسها).
- **الحالة:** **[جديد]**.

## A26 — Human Review و Corrections

- **بيعمل إيه:** البياع يأكد أو يصحح أو يرفض أي حاجة الـ AI قالها.
- **إزاي بيشتغل:** لكل field: [✓ تأكيد] أو [تعديل]. للـ intent: [تغيير]. لكل suggested action: [تطبيق] أو [تجاهل]. التصحيح بيعمل snapshot جديد بـ `adapter_key = human` وبيسجل الفرق في `ai_corrections`.
- **القواعد:** المؤكَّد مبيتغيرش بالـ AI. اللي يقدر يراجع: صاحب المحادثة أو حد في الـ department عنده الـ permission.
- **الحالة:** **[جزئي]**.

## A27 — AI Accuracy Report

- **بيعمل إيه:** يقيس الـ AI بيغلط قد إيه، عشان نعرف نثق فيه وفين نحسّن الـ prompt.
- **إزاي بيشتغل:** من `ai_corrections`: نسبة الصح لكل intent، والـ fields اللي بتتصحح أكتر حاجة، والـ confidence مقابل الغلط الفعلي. ومقارنة بين الـ rules والـ Grok وبين prompt version وتانية.
- **الشاشة:** صفحة في الـ Admin + widget صغير في الـ Live Inbox Dashboard.
- **الحالة:** **[جديد]**.

## A28 — Re-run Extraction

- **بيعمل إيه:** زرار يعيد تحليل المحادثة (بعد تعديل الـ prompt أو لو النتيجة غريبة).
- **القواعد:** بيعمل snapshot version جديد، والمؤكَّد يفضل زي ما هو. محتاج permission `crm.tickets:write` أو ما يعادلها.
- **الحالة:** **[جزئي]**.

## A29 — Away Message خارج مواعيد العمل

- **بيعمل إيه:** رد ثابت معتمد لما العميل يكتب والمحل قافل: "أهلاً بيك في Petals & Leaves، مواعيدنا من 10 الصبح لـ 12 بالليل، هنرد عليك أول ما نفتح."
- **القواعد:** رسالة واحدة لكل عميل في الليلة، والنص معتمد من الـ owner ومش من الـ AI.
- **الحالة:** **[قرار]**. السياسة الحالية بتمنع أي إرسال تلقائي.

## A30 — AI Reply Suggestions (Copilot)

- **بيعمل إيه:** الـ AI يكتب رد مقترح، والبياع يعدّله ويبعته.
- **الكود الحالي:** `queueAiSuggestion` و`dispatchPendingAiJob` موجودين ومتقفلين، وفيهم تأكد إن الـ assignee متغيرش قبل الإرسال.
- **القواعد لو اتفعّل:** الـ AI مبيقولش أسعار إلا من الـ catalog، ومبيأكدش أوردرات ولا دفع، ولازم البياع يضغط [إرسال].
- **الحالة:** **[قرار]**.

## A31 — Auto-reply كامل

- **بيعمل إيه:** الـ AI يرد لوحده على الأسئلة البسيطة (المواعيد، الفروع، مناطق التوصيل).
- **التوصية:** مش دلوقتي. لو اتعمل، يبقى لـ `general_inquiry` بس، بإجابات من knowledge base معتمدة، ومع takeover فوري لأي موظف.
- **الحالة:** **[قرار]**.
