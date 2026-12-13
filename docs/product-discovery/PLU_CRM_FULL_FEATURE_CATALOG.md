# PLU — كتالوج الـ Features الكامل للـ CRM + شكل الـ Database

التاريخ: 13 ديسمبر 2026. الشركة: Petals & Leaves (Flowers + Events + Back office).

الملف ده بيجمع كل الـ features اللي ممكن تبقى موجودة في الـ CRM واحنا محتاجينها، مقسمة حسب الـ department، ومعاها شكل الـ database المقترح. الأساس هو اللي موجود فعلاً في PLU (106 tables، migrations `0000`–`0023`)، والمصادر هي `docs/integration/RELATIONAL_SCHEMA.md` و`docs/PLU_STANDARD_CRM_CAPABILITY_MATRIX.md` و`docs/client-business-analysis/08_CLIENT_BUSINESS_MASTER_CONTEXT.md` و`docs/crm-finalization-blueprint/05_WHATSAPP_AI_EXTRACTION.md`.

**حالة كل feature:**

| العلامة | المعنى |
| --- | --- |
| **[موجود]** | متنفذ في الكود دلوقتي |
| **[جزئي]** | فيه جزء منه، والناقص مكتوب جنبه |
| **[جديد]** | مش موجود، ومقترح |
| **[قرار]** | محتاج قرار من الـ owner قبل التنفيذ |

---

## التفاصيل الكاملة لكل feature

الملف ده هو الملخص. شرح كل feature بالتفصيل (بتعمل إيه، مين بيستخدمها، بتشتغل إزاي خطوة بخطوة، الشاشة، القواعد والحالات الخاصة، والـ data) موجود في folder [`crm-features/`](crm-features/):

| الملف | المحتوى | عدد الـ features |
| --- | --- | ---: |
| [01_WHATSAPP_AUTOMATION_AI.md](crm-features/01_WHATSAPP_AUTOMATION_AI.md) | A1–A31 | 31 |
| [02_SALES_CRM.md](crm-features/02_SALES_CRM.md) | S1–S16, C1–C12, O1–O12, T1–T7 | 47 |
| [03_UNIFIED_INBOX.md](crm-features/03_UNIFIED_INBOX.md) | I1–I18 | 18 |
| [04_SUPPORT_COMPLAINTS.md](crm-features/04_SUPPORT_COMPLAINTS.md) | SP1–SP9 | 9 |
| [05_DASHBOARDS.md](crm-features/05_DASHBOARDS.md) | 6 dashboards بكل widgets + D1–D8 | 14 |
| [06_EXCEL_SHEETS.md](crm-features/06_EXCEL_SHEETS.md) | X1–X9 + خطة نقل كل شيت | 9 |
| [07_FINANCE.md](crm-features/07_FINANCE.md) | F1–F18 | 18 |
| [08_KPI_COMMISSION.md](crm-features/08_KPI_COMMISSION.md) | K1–K15 | 15 |
| [09_HR_PAYROLL.md](crm-features/09_HR_PAYROLL.md) | H1–H14 | 14 |
| [10_OPERATIONS.md](crm-features/10_OPERATIONS.md) | OP1–OP12 | 12 |
| [11_MARKETING.md](crm-features/11_MARKETING.md) | M1–M11 | 11 |
| [12_ADMIN_PLATFORM.md](crm-features/12_ADMIN_PLATFORM.md) | P1–P15 | 15 |

---

## الفهرس

1. [الـ WhatsApp Automation والـ AI Classification](#1-الـ-whatsapp-automation-والـ-ai-classification) — الجزء الأهم
2. [Sales CRM: Leads, Customers, Pipeline, Orders](#2-sales-crm)
3. [Unified Inbox والتواصل](#3-unified-inbox-والتواصل)
4. [الشكاوى والـ Support](#4-الشكاوى-والـ-support)
5. [الـ Dashboards](#5-الـ-dashboards)
6. [شيتات الإكسل والـ Google Sheets](#6-شيتات-الإكسل-والـ-google-sheets)
7. [Finance](#7-finance)
8. [KPIs والـ Performance والـ Commission](#8-kpis-والـ-performance-والـ-commission)
9. [HR والـ Payroll](#9-hr-والـ-payroll)
10. [Operations: Production, Delivery, Events](#10-operations)
11. [Marketing](#11-marketing)
12. [Admin والـ Platform](#12-admin-والـ-platform)
13. [شكل الـ Database](#13-شكل-الـ-database)
14. [ترتيب التنفيذ المقترح](#14-ترتيب-التنفيذ-المقترح)

---

## 1. الـ WhatsApp Automation والـ AI Classification

### 1.1 الفكرة الأساسية: 4 أبعاد مختلفة لكل محادثة

الغلطة الشائعة إن كل حاجة تتحط في "category" واحدة. الأصح إن كل محادثة يتحسب لها 4 حاجات منفصلة، وكل واحدة بتجاوب على سؤال مختلف:

| البعد | بيجاوب على إيه | مين بيحدده | أمثلة |
| --- | --- | --- | --- |
| **Intent** (النية) | العميل عايز إيه في الرسالة دي؟ | الـ AI من نص الرسالة | بيسأل، بيسأل عن السعر، عايز يطلب، بيشتكي |
| **Funnel stage** (وصل لحد فين) | أبعد مرحلة وصلها في رحلة الشرا | الـ AI + الـ system من تاريخ المحادثة | أخد السعر، بعت العنوان، حوّل الفلوس |
| **Customer status** (هو مين) | هل هو عميل جديد ولا قديم؟ | الـ system من الـ database (مش من الـ AI) | جديد، lead مفتوح، عميل، VIP، عنده order مفتوح |
| **Priority** (نرد عليه امتى) | ترتيبه في الطابور | معادلة بتجمع التلاتة اللي فوق | P1 عاجل، P2، P3، P4 |

"وقف عند السعر" مثلاً مش intent؛ ده **drop-off**: الـ funnel stage بتاعه كانت "أخد السعر"، وبعدها سكت أكتر من مدة معينة. الـ system هو اللي بيحسبه من الوقت، مش الـ AI.

### 1.2 الـ Intent categories (النية)

القايمة دي configurable من الـ settings (جدول `intent_categories`)، والأمثلة بالعامية المصرية عشان تتحط في الـ prompt وفي الـ rules adapter:

| Key | الاسم | أمثلة رسائل | الـ Department الافتراضي | الحالة |
| --- | --- | --- | --- | --- |
| `general_inquiry` | بيسأل بس (استفسار عام) | "بتفتحوا امتى؟"، "عندكم فرع في الشيخ زايد؟"، "بتوصلوا مصر الجديدة؟" | حسب الـ channel | **[جديد]** |
| `price_inquiry` | بيسأل عن السعر | "البوكيه ده بكام؟"، "ممكن الأسعار؟"، "أرخص حاجة عندكم كام؟" | Flowers | **[جديد]** |
| `purchase_intent` | بيسأل وعنده نية شرا | "عايزة بوكيه لبكرة ينفع؟"، "ممكن توصيل للتجمع الساعة 5؟"، "عندكم ورد أبيض؟ عايزاه لعيد ميلاد" | Flowers | **[جديد]** |
| `order_request` | طلب order صريح | "عايزة أطلب"، "اعمليلي أوردر"، "تمام هاخد ده" | Flowers / Events | **[جزئي]** موجود في `whatsapp_order_requests` من غير تقسيم الـ intents التانية |
| `payment_notice` | بلّغ إنه دفع | "حوّلت"، "بعتلك الـ screenshot"، "دفعت انستاباي" + صورة | Finance + البياع | **[جديد]** |
| `order_status` | بيسأل عن order موجود | "الأوردر فين؟"، "المندوب اتأخر"، "هيوصل امتى؟" | Operations | **[جديد]** |
| `order_change` | تعديل أو إلغاء | "عايزة أغير العنوان"، "ممكن نأجل لبكرة؟"، "الغي الأوردر" | البياع صاحب الـ order | **[جديد]** |
| `complaint` | شكوى | "الورد وصل دبلان"، "ده مش اللي طلبته"، "اتأخرتوا ساعتين" | Support + Operations | **[جزئي]** فيه tickets، مفيش تصنيف تلقائي للشكوى |
| `events_inquiry` | استفسار Events | "عايزين كوشة فرح"، "عندنا خطوبة الشهر الجاي"، "event شركة 200 فرد" | Events | **[جزئي]** الـ schema متصممة في الـ blueprint |
| `b2b_inquiry` | شركة أو طلب كبير | "احنا شركة ومحتاجين 50 بوكيه"، "عايزين عقد شهري للمكتب" | Flowers corporate | **[جديد]** |
| `feedback` | شكر أو رأي | "الورد تحفة شكراً"، "أحلى بوكيه" | Marketing (فرصة Google review) | **[جديد]** |
| `other` / `spam` | مش متعلق بالشغل | إعلانات، أرقام غلط | — | **[جديد]** |

رسالة واحدة ممكن يبقى ليها intent أساسي وintents تانية (مثلاً "الأوردر اللي فات وصل دبلان، وعايزة أطلب واحد تاني لبكرة" = `complaint` + `order_request`). عشان كده الـ snapshot بيخزن `primary_intent` و`secondary_intents[]`.

### 1.3 الـ Funnel stages (العميل وصل لحد فين)

| الترتيب | Key | المعنى | إزاي بيتعرف |
| --- | --- | --- | --- |
| 1 | `greeting` | سلّم بس أو فتح المحادثة | أول رسالة من غير طلب واضح |
| 2 | `browsing` | بيسأل عن المنتجات أو الخدمة | intent = `general_inquiry` |
| 3 | `price_shared` | أخد السعر | الموظف بعت سعر (الـ AI بيقرأ الـ outbound برضه) أو بعت catalog |
| 4 | `details_shared` | اتكلم في التفاصيل (تاريخ، مكان، لون، ميزانية) | extracted fields فيها `delivery_date` أو `delivery_area` |
| 5 | `order_requested` | طلب الأوردر | intent = `order_request` |
| 6 | `address_confirmed` | بعت العنوان وبيانات المستلم | كل الـ required fields اتملت |
| 7 | `payment_pending` | مستني الدفع | الأوردر اتأكد ومفيش دفع |
| 8 | `paid` | دفع | `payment_notice` + تأكيد من Finance أو البياع |
| 9 | `fulfilled` | الأوردر اتسلم | حالة الـ delivery |
| 10 | `post_sale` | بعد البيع (feedback، review، عيد ميلاد جاي) | بعد التسليم |

**الـ Drop-off (وقف فين):** لو العميل مردش لمدة أكبر من `drop_off_after_hours` (مثلاً 4 ساعات للـ Flowers و48 ساعة للـ Events)، الـ system بيكتب `drop_off_stage` = آخر stage وصلها، و`drop_off_at`. ده اللي بيطلع في الـ dashboard كـ "وقفوا عند السعر: 23"، "وقفوا بعد ما بعتوا التفاصيل: 9"، "طلبوا ومدفعوش: 4".

### 1.4 الـ Customer status (من الـ database، مش من الـ AI)

| الحالة | الشرط |
| --- | --- |
| `unknown_new` | رقم الـ WhatsApp مش مربوط بأي customer |
| `open_lead` | مربوط بـ lead مفتوح |
| `customer` | عنده order واحد على الأقل اتسلم |
| `repeat_customer` | عنده 2 orders أو أكتر |
| `vip` | LTV أكبر من حد معين أو متعلم يدوي، أو B2B بعقد |
| `has_open_order` | عنده order لسه متسلمش (أهم حالة للـ priority) |
| `has_open_complaint` | عنده ticket شكوى مفتوح |
| `dormant` | آخر order من أكتر من 90 يوم (فرصة re-engagement) |

### 1.5 الـ Priority engine (نرد على مين الأول)

**Base score حسب الـ intent:**

| Intent | Score |
| --- | ---: |
| `complaint` | 90 |
| `order_status` (عنده order مفتوح) | 85 |
| `order_request` | 80 |
| `payment_notice` | 80 |
| `order_change` | 75 |
| `purchase_intent` | 60 |
| `events_inquiry` / `b2b_inquiry` | 60 |
| `price_inquiry` | 40 |
| `general_inquiry` | 25 |
| `feedback` | 10 |
| `other` / `spam` | 0 |

**Boosts (بتتجمع على الـ base):**

| الشرط | الإضافة |
| --- | ---: |
| عميل قديم (`customer` أو `repeat_customer`) | +10 |
| VIP أو B2B بعقد | +15 |
| التوصيل النهارده | +15 |
| التوصيل بكرة | +10 |
| الميزانية 10,000 جنيه أو أكتر (KPI الـ high-value orders) | +10 |
| sentiment سلبي (زعلان) | +10 |
| مستني أكتر من الـ SLA | +20 |
| جاي من إعلان مدفوع (Click-to-WhatsApp ad) | +5 |

**الـ buckets والـ SLA (أول رد):**

| Priority | Score | أول رد خلال | لو اتأخر |
| --- | --- | --- | --- |
| **P1 عاجل** | 85+ | 5 دقايق | notification للبياع، وبعد 10 دقايق escalation للـ manager |
| **P2 مهم** | 60–84 | 15 دقيقة | notification للبياع |
| **P3 عادي** | 35–59 | ساعة | يظهر أحمر في الـ inbox |
| **P4 منخفض** | أقل من 35 | 4 ساعات أو نفس يوم العمل | — |

الـ SLA بيتحسب في **مواعيد العمل بس** (`business_hours` + `holidays`)، وكل الأرقام دي configurable من `sla_policies`. الـ priority بتتحسب تاني مع كل رسالة جديدة ومع كل دقيقة انتظار (الـ worker بيحدّث `waiting_since`).

مثال من الطلب: عميل قديم بعت "عايزة أطلب بوكيه لبكرة" = 80 + 10 + 10 = **100 → P1**. يظهر أول واحد في الطابور، ويتعمله order request draft، والبياع يأكده.

### 1.6 الـ Pipeline الكامل من الرسالة لحد الـ action

```mermaid
flowchart TD
  A[رسالة WhatsApp داخلة] --> B[Webhook: تتسجل مرة واحدة بالـ provider id]
  B --> C[تحديد المرسل: wa_id + رقم موحد]
  C --> D{مربوط بـ customer؟}
  D -->|أيوة| E[Customer status من الـ DB]
  D -->|لا| F[Suggested action: إنشاء أو ربط customer]
  E --> G[Job في الـ queue: classify + extract]
  F --> G
  G --> H[AI: intent + funnel stage + fields + sentiment + summary]
  H --> I[Priority engine + SLA timer]
  I --> J[Automation rules]
  J --> K1[Lead جديد أو تحديث stage]
  J --> K2[Order request draft]
  J --> K3[Ticket شكوى]
  J --> K4[Follow-up مجدول]
  J --> K5[Route للـ department + assign]
  J --> K6[Notification]
  K1 & K2 & K3 & K4 & K5 --> L[مراجعة بشرية في الـ inbox: confirm / edit / dismiss]
  L --> M[الـ correction بتتسجل وتحسن دقة الـ AI]
```

### 1.7 قايمة features الـ automation

| # | Feature | الوصف | الحالة |
| --- | --- | --- | --- |
| A1 | استقبال الرسايل وتسجيلها مرة واحدة | webhook + signature + dedupe | **[موجود]** |
| A2 | تحديد المرسل وربطه بالـ customer | `communication_identities` + match بالرقم | **[موجود]** — الـ blueprint بيقترح يبطل auto-create ويبقى suggestion |
| A3 | Extraction للطلب (منتج، تاريخ، مدينة، ميزانية) | rules + Grok | **[جزئي]** لطلبات الأوردر بس |
| A4 | Intent classification (الجدول في 1.2) | intent أساسي + ثانوي + confidence | **[جديد]** |
| A5 | Funnel stage + drop-off detection | 1.3 | **[جديد]** |
| A6 | Customer status من الـ DB | 1.4 | **[جديد]** |
| A7 | Priority score + buckets | 1.5 | **[جديد]** |
| A8 | SLA timers + escalation | أول رد، وقت الحل، مواعيد العمل | **[جديد]** |
| A9 | Sentiment (راضي / عادي / زعلان) | يرفع الـ priority | **[جديد]** |
| A10 | Summary للمحادثة في سطرين | يظهر في الـ inbox والـ lead | **[جديد]** |
| A11 | Missing fields + اقتراح سؤال للعميل | "ناقص: منطقة التوصيل" + نص جاهز البياع يبعته | **[جزئي]** الـ missing موجود، النص المقترح لأ |
| A12 | Multi-message extraction | يقرا آخر N رسايل مع بعض مش كل رسالة لوحدها | **[جزئي]** موجود مع Grok |
| A13 | قراءة رسايل الموظف (outbound) | عشان يعرف إن السعر اتبعت (`price_shared`) | **[جديد]** |
| A14 | Lead تلقائي (draft) | من `purchase_intent` فما فوق | **[جديد]** |
| A15 | Lead stage تلقائي | intent يحرك الـ lead في الـ pipeline (مع موافقة) | **[جديد]** |
| A16 | Order request draft | من `order_request` | **[موجود]** في `whatsapp_order_requests` |
| A17 | Ticket شكوى تلقائي | من `complaint` + ربطه بالـ order | **[جزئي]** فيه ticket auto-create عام |
| A18 | Follow-up تلقائي بعد الـ drop-off | "وقف عند السعر" → follow-up للبياع بعد ساعتين، وتاني بعد 24 ساعة | **[جديد]** |
| A19 | Routing للـ department | Flowers / Events / Support / Finance | **[جزئي]** فيه `department` suggestion |
| A20 | Assignment تلقائي | round-robin، أو صاحب الـ lead/الـ order، أو أقل load، أو حسب الشيفت | **[جديد]** (الـ Events round-robin موجود في الشيت بس) |
| A21 | Payment screenshot detection | صورة + "حوّلت" → task لـ Finance يراجع، مع OCR للمبلغ والمرجع | **[جديد]** |
| A22 | Voice notes transcription | الـ voice notes بالعامية تتحول لنص وتدخل في الـ extraction | **[جديد]** محتاج provider |
| A23 | Image understanding | صورة بوكيه مرجعية → "عايزة زي ده" | **[جديد]** |
| A24 | Click-to-WhatsApp ad attribution | الـ webhook بيجيب `referral` (ad id، campaign) → يتربط بالـ lead | **[جديد]** |
| A25 | Automation rules builder | Trigger + Conditions + Actions من الـ UI من غير كود | **[جديد]** |
| A26 | Human review + corrections | confirm / edit / dismiss، والـ confirmed مبيتغيرش بالـ AI | **[جزئي]** |
| A27 | AI accuracy report | نسبة الـ intents اللي البياعين صححوها، لكل intent | **[جديد]** |
| A28 | Re-run extraction | زرار يعيد التحليل | **[جزئي]** |
| A29 | Away message خارج مواعيد العمل | رد ثابت معتمد | **[قرار]** السياسة الحالية `EXTRACTION_ONLY_MODE` بتمنع أي إرسال تلقائي |
| A30 | AI reply suggestions (copilot) | الـ AI يكتب رد، والبياع يعدل ويبعت | **[قرار]** موجود في الكود ومتقفل |
| A31 | Auto-reply كامل | الـ AI يرد لوحده على الاستفسارات البسيطة | **[قرار]** مش مقترح دلوقتي |

### 1.8 الـ Automation rules (أمثلة جاهزة)

| Trigger | Condition | Action |
| --- | --- | --- |
| رسالة داخلة | intent = `order_request` و customer status = `customer` | priority P1 + order draft + assign لآخر بياع اتعامل معاه + notification |
| رسالة داخلة | intent = `complaint` | ticket + ربط بآخر order + notification للبياع والـ Operations Manager + sentiment في الـ ticket |
| مفيش رد من العميل 2 ساعة | funnel stage = `price_shared` | follow-up للبياع: "العميل وقف عند السعر" + نص مقترح |
| مفيش رد من العميل 24 ساعة | funnel stage = `price_shared` أو `details_shared` | follow-up تاني + الـ lead يبقى `cold` |
| مفيش رد من البياع | تعدى الـ SLA | escalation للـ manager + تمييز أحمر |
| رسالة داخلة | intent = `events_inquiry` | route لـ Events + round-robin (Aya → Ethar → Malak) |
| رسالة داخلة | intent = `payment_notice` + صورة | task لـ Finance "راجع التحويل" + ربط بالـ order |
| الـ order اتسلم | بعد 3 ساعات | task للبياع: اطلب feedback + Google review link |
| تاريخ مناسبة العميل قرب | قبلها 7 أيام | task للبياع: كلم العميل (عيد جواز، عيد ميلاد) |
| رسالة داخلة | ميزانية 10,000+ | تمييز High-value + notification للـ manager |

كل action ليها `requires_approval` (true افتراضي لأي حاجة بتكتب في lead أو order أو customer)، عشان نفضل ماشيين على مبدأ إن الـ AI بيقترح والإنسان هو اللي بيعتمد.

---

## 2. Sales CRM

### 2.1 الـ Leads

| # | Feature | الحالة |
| --- | --- | --- |
| S1 | تسجيل lead من أي channel (WhatsApp، Instagram، تليفون، المحل، الموقع، InstaShop) | **[جزئي]** فيه leads، الـ source نص حر |
| S2 | Lead ID ثابت لكل بياع (`FL-RAD-00001`, `EV-AYA-…`) ومبيتكررش | **[جديد]** موجود `LD-#####` بس |
| S3 | Private leads (البياع والـ owner بس) و Central leads (Events) | **[جزئي]** الـ scope موجود، الـ origin لأ |
| S4 | Round-robin للـ central leads | **[جديد]** |
| S5 | Pipeline لكل department بمراحل configurable | **[موجود]** — مفيش stage editor في الـ UI |
| S6 | Lead temperature (Hot / Warm / Cold) من الـ AI والـ drop-off | **[جديد]** |
| S7 | Lead score (0–100) من الـ intent + الميزانية + التفاعل + نوع العميل | **[جديد]** |
| S8 | Lost reasons من قايمة (السعر غالي، مفيش رد، اشترى من مكان تاني، التاريخ مش متاح) | **[جديد]** موجود نص حر |
| S9 | Flowers add-ons flags (chocolate، premium chocolate، toppers/balloons، collaboration gift) | **[جديد]** |
| S10 | Order type (Paid Sale / PR / Complimentary) | **[جديد]** |
| S11 | Events fields (تاريخ الـ event، المكان، داخلي/خارجي، عدد الضيوف، صاحب القرار) | **[جديد]** |
| S12 | Ossos invoice digits + order date + order value (unverified) على الـ lead | **[جديد]** |
| S13 | Duplicate detection بالرقم | **[جزئي]** |
| S14 | Lead notes | **[جديد]** موجود على الـ customer والـ conversation بس |
| S15 | Lead timeline (كل رسالة، مكالمة، stage، follow-up) | **[جزئي]** stage history بس |
| S16 | Bulk actions (assign، تغيير stage، tag) | **[جديد]** |

### 2.2 الـ Customers (Customer 360)

| # | Feature | الحالة |
| --- | --- | --- |
| C1 | Customer profile + contacts + timeline | **[موجود]** |
| C2 | B2B vs Individual | **[موجود]** |
| C3 | Customer metrics: عدد الأوردرات، LTV، متوسط الأوردر، أول وآخر أوردر | **[جديد]** |
| C4 | Segments: VIP، Repeat، Dormant، New، High-value، RFM | **[جزئي]** tags بس |
| C5 | مناسبات العميل (أعياد ميلاد، جواز، Valentine، عيد الأم) + reminder قبلها | **[جديد]** — مهمة جداً لبيزنس الورد |
| C6 | المستلمين المحفوظين (اسم + رقم + عنوان) | **[جديد]** |
| C7 | العناوين المحفوظة + منطقة التوصيل | **[جديد]** |
| C8 | الـ Preferences (ألوان، ورد مفضل، حساسية) | **[جديد]** |
| C9 | Subscriptions (ورد أسبوعي للمكتب أو للبيت) | **[قرار]** Q مفتوح في `07` |
| C10 | Loyalty points / كوبونات | **[جديد]** اختياري |
| C11 | B2B accounts: حد ائتمان، عقد، فواتير شهرية | **[جديد]** |
| C12 | Merge للعملاء المكررين (يدوي مع مراجعة) | **[جديد]** |

### 2.3 الـ Orders (بين طلب الـ WhatsApp وفاتورة Ossos)

الوضع الحالي: الطلب بيتسجل كـ `whatsapp_order_requests` (draft)، وبعدين يتعمل `external_order_refs`، والفاتورة الرسمية في Ossos. الـ CRM ناقصه order حقيقي فيه items وحالة التوصيل والدفع.

| # | Feature | الحالة |
| --- | --- | --- |
| O1 | Order request من الـ WhatsApp (draft) | **[موجود]** |
| O2 | تحويل الـ request لـ order بـ items وأسعار | **[جديد]** |
| O3 | Order statuses: draft → confirmed → in production → ready → out for delivery → delivered / cancelled | **[جديد]** |
| O4 | تأكيد الأوردر للعميل (رسالة confirmation فيها التفاصيل، البياع بيبعتها) | **[جديد]** |
| O5 | Delivery date + time window + منطقة + رسوم توصيل | **[جديد]** |
| O6 | بيانات المستلم + رسالة الكارت | **[جديد]** |
| O7 | Payment status (unpaid / deposit / paid / refunded) + طريقة الدفع (كاش، فيزا، InstaPay، Vodafone Cash، تحويل) | **[جديد]** |
| O8 | ربط بفاتورة Ossos (`#INV-26-####`) | **[جزئي]** |
| O9 | Product catalog reference (من الـ ERP/Ossos، مش من الـ CRM) | **[جديد]** — ERP-owned |
| O10 | Quotes / proposals للـ Events (بنود + أسعار + PDF) | **[جديد]** |
| O11 | Deposits وأقساط الـ Events (عربون، باقي المبلغ، 100% قبل الـ event) | **[جديد]** |
| O12 | Delivery calendar (كل الأوردرات حسب اليوم والساعة) | **[جديد]** |

### 2.4 الـ Tasks والـ Follow-ups

| # | Feature | الحالة |
| --- | --- | --- |
| T1 | Tasks (mine / today / overdue) | **[موجود]** |
| T2 | Follow-up log (append-only) | **[موجود]** |
| T3 | Reminders (in-app + WhatsApp للموظف + email) قبل الـ due وعند الـ overdue | **[جديد]** — مطلوب من الشيت |
| T4 | Follow-up sequences (follow-up أول بعد ساعتين، تاني بعد يوم، تالت بعد 3 أيام) | **[جديد]** |
| T5 | Leads من غير follow-up date (قايمة للـ manager) | **[جديد]** |
| T6 | On-time compliance (الـ follow-up اتعمل في ميعاده؟) — بتدخل في الـ KPI | **[جديد]** |
| T7 | Calendar view | **[جديد]** |

---

## 3. Unified Inbox والتواصل

| # | Feature | الحالة |
| --- | --- | --- |
| I1 | Inbox موحد (3 panels: list، chat، context) | **[موجود]** |
| I2 | WhatsApp استقبال + رد يدوي | **[موجود]** — الرد متقفل بـ flags |
| I3 | Instagram DM + Messenger | **[جديد]** |
| I4 | تسجيل المكالمات (يدوي أو من الـ telephony) | **[جديد]** |
| I5 | طلبات الموقع (WooCommerce) و InstaShop تدخل كـ orders أو leads | **[جديد]** |
| I6 | Claim / transfer / release / take over | **[موجود]** |
| I7 | Views: Mine، Unassigned، Waiting، **حسب الـ intent**، **حسب الـ priority**، **حسب الـ drop-off** | **[جزئي]** الـ views الأساسية موجودة |
| I8 | Chips على كل محادثة: intent، priority، funnel stage، customer status، SLA countdown | **[جديد]** |
| I9 | Quick replies (ردود جاهزة بمتغيرات: اسم العميل، السعر، رابط الـ catalog) | **[جديد]** |
| I10 | WhatsApp templates المعتمدة من Meta (للرد بعد 24 ساعة) | **[جديد]** |
| I11 | إرسال catalog / صور المنتجات من جوه الـ inbox | **[جديد]** |
| I12 | Internal notes + @mentions | **[جزئي]** notes موجودة، mentions لأ |
| I13 | Media: تحميل الصور والـ voice notes وعرضها | **[جديد]** metadata بس دلوقتي |
| I14 | Broadcast campaigns (عيد الأم، Valentine) لـ segment | **[جديد]** محتاج templates + opt-in |
| I15 | Opt-in / opt-out للتسويق | **[جديد]** |
| I16 | Business hours + away message | **[قرار]** |
| I17 | Export للمحادثات (xlsx) | **[موجود]** |
| I18 | Keyboard shortcuts | **[موجود]** |

---

## 4. الشكاوى والـ Support

| # | Feature | الحالة |
| --- | --- | --- |
| SP1 | Tickets + categories + priorities + statuses | **[موجود]** |
| SP2 | Ticket تلقائي من الـ complaint intent | **[جزئي]** |
| SP3 | ربط الشكوى بالـ order والبياع والفلوريست والمندوب | **[جديد]** |
| SP4 | Complaint types: تأخير، ورد دبلان، منتج غلط، ناقص حاجة، سلوك المندوب، refund | **[جديد]** |
| SP5 | Severity (Minor / Major / Critical) + preventable + substantiated (زي الـ incident log) | **[جزئي]** موجود في `operational_incidents` منفصل |
| SP6 | الحل: refund، إعادة عمل، voucher، اعتذار + تكلفة الحل | **[جديد]** |
| SP7 | SLA للشكاوى (أول رد + وقت الحل) | **[جديد]** |
| SP8 | Root cause + تحويل الشكوى لـ incident بيأثر على الـ KPI | **[جديد]** |
| SP9 | CSAT بعد قفل الشكوى | **[جديد]** |

---

## 5. الـ Dashboards

كل role ليه dashboard، وكل رقم فيه بيفتح القايمة اللي وراه (drill-down). الأرقام بتتحسب في الـ reporting timezone وفي الـ payroll cycle (26→25) لما الموضوع يخص incentives.

### 5.1 Live Inbox Dashboard (للـ Sales Manager والـ Owner)

| Widget | التفاصيل |
| --- | --- |
| محادثات النهارده حسب الـ intent | بيسأل بس / سعر / نية شرا / طلب / شكوى / Events / B2B |
| طابور الـ priority | P1, P2, P3, P4 مستنيين دلوقتي + أقدم واحد مستني بقاله قد إيه |
| **Order requests مستنية تأكيد** | العدد + أقدم واحد (ده أهم رقم) |
| SLA | نسبة الردود في الميعاد، ومتوسط وقت أول رد، لكل بياع |
| **Funnel اليوم/الأسبوع** | محادثات → سعر → تفاصيل → طلب → دفع → اتسلم، بنسب التحويل |
| **Drop-off** | وقفوا عند السعر / بعد التفاصيل / طلبوا ومدفعوش، مع زرار "افتح القايمة" |
| شكاوى مفتوحة | حسب الـ severity والنوع |
| Load البياعين | محادثات مفتوحة لكل بياع + مين online |
| مصادر المحادثات | إعلانات (لكل campaign) / organic / عملاء قدام |
| دقة الـ AI | نسبة التصحيحات لكل intent |

### 5.2 Seller Dashboard ("يومي")

محادثاتي حسب الـ priority، الـ follow-ups المطلوبة النهارده والمتأخرة، الـ drop-offs بتاعتي، الـ leads بتاعتي حسب الـ stage، المبيعات مقابل الـ target (unverified ثم verified)، tasks الشيفت، الـ KPIs بتاعتي. مفيش GP ولا commission ولا payroll (قاعدة من الـ manuals: الـ Sales مبيشوفوش GP).

### 5.3 Sales Manager Dashboard

Revenue لكل department ولكل بياع مقابل الـ target، الـ conversion rate لكل بياع، الـ pipeline value، الـ high-value orders (10K+)، معدل الـ add-ons (chocolate، toppers)، follow-up compliance، leads من غير follow-up، lost reasons، متوسط وقت الرد، أفضل وأسوأ channels.

### 5.4 Finance Dashboard

الفواتير المستوردة، الـ exceptions (`MISSING LEAD ID`، `DUPLICATE INVOICE`، `INCOMPLETE DIRECT COSTS`، `NEGATIVE GP`)، الـ reconciliation، الـ GP لكل department، تحويلات مستنية مراجعة، الـ refunds، المصاريف مقابل الـ budget، الـ B2B receivables (aging)، حالة الـ month-end.

### 5.5 KPI & HR Dashboard

الـ scorecards لكل موظف، الـ KPI evidence الناقصة، الـ incidents اللي بتأثر على الـ KPI، الحضور والتأخير، الإجازات، حالة الـ payroll cycle (open / finance review / owner review / locked / paid).

### 5.6 Owner Dashboard

كل اللي فوق مختصر: Revenue وGP وtarget achievement لكل department، cash، الـ commission والـ bonus المتوقعين، الـ payroll الإجمالي (owner بس)، الشكاوى الـ Critical، الـ marketing ROI.

### 5.7 Features عامة للـ Dashboards

| # | Feature | الحالة |
| --- | --- | --- |
| D1 | Dashboards حسب الـ role | **[جزئي]** |
| D2 | Period filter + مقارنة بالفترة اللي فاتت | **[موجود]** |
| D3 | إخفاء/إظهار widgets لكل user | **[موجود]** `dashboard_preferences` |
| D4 | Drill-down من أي رقم للقايمة | **[جديد]** |
| D5 | Revenue / conversion / SLA (دلوقتي counts بس) | **[جديد]** |
| D6 | Scheduled reports (تقرير يومي على الـ WhatsApp أو الـ email للـ owner الساعة 10 بالليل) | **[جديد]** |
| D7 | Export أي widget لـ Excel | **[جديد]** |
| D8 | Real-time refresh | **[جزئي]** كل 15 ثانية |

---

## 6. شيتات الإكسل والـ Google Sheets

الهدف إن الـ CRM يبقى الـ source of truth، والشيتات تبقى import (للبيانات اللي جاية من برة زي Ossos) و export (للتقارير) بس. مفيش حد يكتب في شيت والـ CRM يقرا منه بعد الـ go-live.

### 6.1 Features

| # | Feature | الحالة |
| --- | --- | --- |
| X1 | Import من Excel/CSV بـ profiles وmapping ومعاينة قبل التأكيد | **[موجود]** |
| X2 | Export لكل قايمة مع احترام الـ permissions | **[موجود]** |
| X3 | Templates للـ import لكل dataset | **[موجود]** |
| X4 | Excel report pack لكل department بزرار واحد (multi-sheet workbook) | **[جديد]** |
| X5 | Scheduled exports (يومي/أسبوعي/شهري → email أو Google Drive) | **[جديد]** |
| X6 | Google Sheets sync (one-way من الـ CRM للشيت، للي متعودين على الشيت) | **[جديد]** |
| X7 | Ossos order export import (موجود) + import تلقائي من فولدر أو API | **[جزئي]** |
| X8 | Import history + rollback | **[جزئي]** history موجود |
| X9 | Quarantine للصفوف الغلط | **[موجود]** |

### 6.2 الشيتات الحالية → مكانها في الـ CRM

| الشيت الحالي | الـ Department | مكانه في الـ CRM | الحالة |
| --- | --- | --- | --- |
| Lead Entry (private لكل بياع) | Sales Flowers | `leads` (scope = own) + add-ons + order fields | **[جزئي]** |
| Events Lead Entry + Central | Sales Events | `leads` + round-robin + events fields | **[جزئي]** |
| Follow-up Log | Sales | `follow_ups` | **[موجود]** |
| Daily Tasks (roster × standards) | Sales Flowers | `shift_assignments` + `task_standards` + `daily_task_instances` | **[جديد]** |
| Events Handover / Closure | Events Ops | `event_closures` | **[جديد]** |
| Date Change Control | Events Ops | `event_date_changes` | **[موجود]** |
| Incident Log | Operations | `operational_incidents` | **[موجود]** |
| Manager exception logs + monthly confirmations | كل الـ managers | `exception_log_entries` + `monthly_review_confirmations` | **[جديد]** |
| Finance (Ossos import + costs + GP + exceptions) | Finance | `sales_invoices` + `finance_exceptions` | **[موجود]** |
| Signoff queue | Finance | `reconciliation_cases` + `finance_approvals` | **[موجود]** |
| Chocolate lines | Finance | `chocolate_sales_lines` | **[موجود]** |
| Manager Controls (verification chain، commission، KPI، bonus) | Owner | `commission_results` + `kpi_scores` + `bonus_results` | **[جزئي]** |
| Payout Rules | Owner | `commission_policies` + `commission_bands` + `bonus_policies` | **[قرار]** draft vs live |
| Owner Payroll | Owner | `payroll_runs` + `payroll_lines` (owner-only) | **[جزئي]** imported rows |
| Month-end | Owner | `payroll_cycles` + locks + correction log | **[جزئي]** |
| Marketing Operations (23 sheets) | Marketing | `marketing_campaigns` + `marketing_spend` + `lead_attributions` + deliverables | **[جزئي]** |
| Partner Control | Partner coordination | `partner_cases` | **[موجود]** |

---

## 7. Finance

| # | Feature | الحالة |
| --- | --- | --- |
| F1 | Import فواتير Ossos + exception formula | **[موجود]** |
| F2 | التكاليف المباشرة اليدوية (توصيل، مصاريف تانية) + GP | **[موجود]** |
| F3 | Duplicate invoices detection + resolution | **[موجود]** |
| F4 | Reconciliation بين المبيعات و Ossos | **[موجود]** |
| F5 | Finance approvals / signoff | **[موجود]** |
| F6 | ربط الفاتورة بالـ payroll cycle (`reporting_period`) | **[قرار]** D10/Q-16 — بدونه مفيش commission |
| F7 | Payments ledger (كل دفعة: مبلغ، طريقة، مرجع، screenshot، مين راجعها) | **[جديد]** |
| F8 | مراجعة التحويلات (InstaPay / Vodafone Cash) من screenshot الـ WhatsApp | **[جديد]** |
| F9 | Refunds + ربطها بالشكوى | **[قرار]** سياسة الـ refund مفتوحة |
| F10 | Expenses (مصاريف التشغيل بالـ category والـ department + إيصال + موافقة) | **[جديد]** |
| F11 | Petty cash (العهدة) | **[جديد]** |
| F12 | Budgets لكل department لكل شهر + actual vs budget | **[جديد]** |
| F13 | P&L مبسط لكل department | **[جديد]** |
| F14 | B2B receivables + aging (30/60/90) | **[جديد]** |
| F15 | Marketing spend verification | **[موجود]** |
| F16 | Partner gifts finance handover + reconciliation | **[موجود]** |
| F17 | Period locks | **[موجود]** `calculation_period_locks` |
| F18 | Audit trail لكل تعديل مالي | **[موجود]** |

---

## 8. KPIs والـ Performance والـ Commission

| # | Feature | الحالة |
| --- | --- | --- |
| K1 | KPI sets بـ versions وweights وthresholds (70–120%) | **[موجود]** |
| K2 | KPI matrices لكل role (13 role matrix للـ backend staff + Aya + Malak) | **[جزئي]** محملة من الـ draft |
| K3 | Evidence شهري (الـ reviewer بيدخله) + موافقة الـ owner | **[جزئي]** |
| K4 | Sales KPIs محسوبة تلقائي من الـ CRM: revenue، orders 10K+، chocolate/add-on rate، feedback & review links، follow-up compliance، order accuracy، attendance | **[جديد]** |
| K5 | Events KPIs: revenue، GP%، AOV، self-generated opportunities، external venue growth | **[جديد]** |
| K6 | Inbox KPIs: وقت أول رد، SLA compliance، conversion من محادثة لـ order | **[جديد]** |
| K7 | Incident caps (Major → 70%، Critical → 0% لو verified) | **[موجود]** |
| K8 | Daily tasks scoring + rulings (Mohamed) | **[جديد]** |
| K9 | Manager exception logs (positive / negative / neutral) | **[جديد]** |
| K10 | Targets لكل department ولكل بياع + ramp للجديد | **[جزئي]** |
| K11 | Verification chain: SELLER ENTRY → MANAGER VERIFIED → FINANCE VERIFIED → FINANCIALLY COMPLETED | **[جديد]** |
| K12 | Commission engine (commissionable GP × band حسب نسبة تحقيق الـ target) | **[جزئي]** `PLU_COMMISSION_ENGINE.md` |
| K13 | Backend bonus (base 1,500/750/500/300 × multiplier 0–1.2) | **[جديد]** |
| K14 | Scorecard لكل موظف + leaderboard | **[جزئي]** |
| K15 | الموظف يشوف الـ incentive بتاعه امتى | **[قرار]** |

---

## 9. HR والـ Payroll

| # | Feature | الحالة |
| --- | --- | --- |
| H1 | Employees + departments + teams + manager | **[موجود]** |
| H2 | ملف الموظف: تاريخ التعيين، العقد، الرقم القومي، الحساب البنكي (confidential) | **[جديد]** |
| H3 | Shifts + roster (صباحي، مسائي، ليلي، طويل؛ Gallery أو Workstation) | **[جديد]** |
| H4 | الحضور والانصراف + التأخير + approved late arrival | **[جديد]** |
| H5 | الإجازات (طلب، موافقة، رصيد) | **[جديد]** |
| H6 | Payroll cycles (26→25، استثناء أكتوبر 1–25) + المواعيد (finance review 28، owner 30/31، تحويل يوم 1) | **[جديد]** |
| H7 | الراتب الأساسي (owner بس، RLS منفصل) | **[جزئي]** موجود في الـ imported rows |
| H8 | Additions / deductions / سلف / أقساط / جزاءات بسبب وموافقة | **[جديد]** |
| H9 | حساب الـ payroll: max(0, salary + additions − deductions + variable pay + bonus) بعد الـ lock | **[موجود]** الـ formula |
| H10 | Payslip لكل موظف (PDF) | **[جديد]** |
| H11 | تسجيل التحويل (تاريخ + مرجع) | **[موجود]** |
| H12 | Month lock + correction log (تصحيح بعد القفل بسبب وموافقة) | **[جديد]** |
| H13 | Bank transfer export (ملف للبنك) | **[جديد]** |
| H14 | Backend staff logins | **[قرار]** |

---

## 10. Operations

| # | Feature | الحالة |
| --- | --- | --- |
| OP1 | Production queue للفلوريست (أوردرات النهارده حسب ميعاد التسليم) | **[جديد]** |
| OP2 | Production assignment + shift checks (Ahmed Halaby) | **[جديد]** |
| OP3 | صورة البوكيه قبل الخروج (تتبعت للعميل وتتحفظ كـ evidence) | **[جديد]** |
| OP4 | Dispatch: توزيع الأوردرات على المناديب + حالة التوصيل | **[جديد]** |
| OP5 | Proof of delivery (صورة / توقيع) | **[جديد]** |
| OP6 | Delivery zones + رسوم + وقت التوصيل | **[جديد]** |
| OP7 | Events: handover / closure (100% payment، readiness، handover، closure on time، feedback، review link) | **[جديد]** |
| OP8 | Event date change control + conflict check | **[موجود]** |
| OP9 | Event calendar (كل الـ events المؤكدة + منع التعارض) | **[جديد]** |
| OP10 | Incidents | **[موجود]** |
| OP11 | Partner control (collaboration gifts) | **[موجود]** |
| OP12 | Warehouse / inventory | ERP-owned (Ossos) — الـ CRM بيعرض بس |

---

## 11. Marketing

| # | Feature | الحالة |
| --- | --- | --- |
| M1 | Campaigns + spend (Finance بتراجعه) | **[موجود]** |
| M2 | Lead attribution (كل lead جه منين) | **[جزئي]** |
| M3 | Click-to-WhatsApp ads attribution تلقائي من الـ `referral` | **[جديد]** |
| M4 | UTM من الموقع | **[جديد]** |
| M5 | Verified source registry + attribution queue | **[جديد]** |
| M6 | ROI لكل campaign (spend مقابل verified revenue) | **[جديد]** |
| M7 | Segments + broadcast (مع opt-in) | **[جديد]** |
| M8 | Occasion campaigns (عيد الأم، Valentine، رمضان) | **[جديد]** |
| M9 | Google reviews tracking (مين طلب، مين كتب) | **[جديد]** |
| M10 | Deliverables + PR opportunities | **[جديد]** |
| M11 | Marketing مبيشوفش فلوس المبيعات ومبيعدلش الـ source notes بتاعة البياع | **[موجود]** في الـ permissions |

---

## 12. Admin والـ Platform

| # | Feature | الحالة |
| --- | --- | --- |
| P1 | Roles + permissions + record scope (own / department / tenant) | **[موجود]** |
| P2 | Field-level permissions | **[موجود]** |
| P3 | Custom fields (column manager) | **[موجود]** |
| P4 | Formulas (equation studio) | **[موجود]** |
| P5 | Audit log viewer لكل الـ entities | **[جديد]** الجداول موجودة، الصفحة لأ |
| P6 | Notifications: in-app + email + WhatsApp للموظف + push | **[جزئي]** in-app بس |
| P7 | Notification preferences لكل user | **[جديد]** |
| P8 | Approvals engine موحد (أي حاجة محتاجة موافقة تظهر في inbox واحد للـ manager) | **[جديد]** |
| P9 | File storage حقيقي (صور، PDFs، إيصالات) | **[جديد]** |
| P10 | Arabic / RTL كامل | **[جزئي]** |
| P11 | PWA للموبايل | **[جزئي]** responsive |
| P12 | Public API + API keys + outbound webhooks | **[جزئي]** |
| P13 | 2FA + password reset | **[جديد]** |
| P14 | Backups تلقائية | **[جديد]** |
| P15 | Feature flags (WhatsApp، AI، auto-reply) | **[موجود]** |

---

## 13. شكل الـ Database

### 13.1 المبادئ (نفس اللي ماشي عليه PLU)

- كل table فيها `organization_id` و row-level security.
- الـ foreign keys composite `(x_id, organization_id)` عشان مفيش ربط بين tenants.
- أي history يبقى append-only (`*_events`).
- `record_version` على أي حاجة بتتعدل من أكتر من حد.
- الـ AI مبيكتبش في الجداول الأساسية؛ بيكتب في `extraction_snapshots` و`suggested_actions`، والإنسان هو اللي بيطبق.
- الرواتب في جداول owner-only بـ policy منفصلة.

### 13.2 الخريطة العامة

```mermaid
flowchart LR
  subgraph Existing["موجود"]
    ORG[Tenancy & users]
    CRM[customers, leads, pipeline, tasks]
    COMM[conversations, messages]
    TKT[tickets]
    FIN[sales_invoices, finance_*]
    KPI[kpi_*, incidents]
    MKT[marketing_*]
  end
  subgraph New["جديد"]
    AI[AI classification & automation]
    ORD[orders, payments, delivery]
    CUST[customer metrics, occasions, segments]
    HR[shifts, attendance, leave]
    PAY[payroll cycles & runs]
    COMP[commission & bonus]
    RPT[scheduled reports & sheet sync]
  end
  COMM --> AI
  AI --> CRM
  AI --> ORD
  AI --> TKT
  CRM --> ORD
  ORD --> FIN
  FIN --> COMP
  KPI --> COMP
  HR --> PAY
  COMP --> PAY
  CRM --> CUST
  MKT --> AI
```

### 13.3 AI Classification & Automation (جديد)

```mermaid
erDiagram
  intent_categories {
    uuid id PK
    uuid organization_id FK
    text key "general_inquiry, price_inquiry, purchase_intent, order_request, ..."
    text name
    text name_ar
    integer base_priority_score
    uuid default_department_id FK
    text extraction_schema_key
    jsonb example_phrases
    boolean enabled
    integer sort_order
  }
  funnel_stages {
    uuid id PK
    uuid organization_id FK
    uuid department_id FK
    text key "greeting, browsing, price_shared, ..."
    text name_ar
    integer sort_order
    integer drop_off_after_minutes
  }
  extraction_snapshots {
    uuid id PK
    uuid organization_id FK
    uuid conversation_id FK
    uuid trigger_message_id FK
    integer version
    text primary_intent
    jsonb secondary_intents
    numeric intent_confidence
    text funnel_stage
    text sentiment "positive, neutral, negative"
    text urgency "today, tomorrow, this_week, none"
    text customer_status
    integer priority_score
    text priority "P1, P2, P3, P4"
    jsonb priority_reasons
    uuid department_suggestion_id FK
    text summary
    jsonb fields "value, confidence, source_message_ids"
    jsonb missing_fields
    text suggested_question
    jsonb window_message_ids
    text adapter_key "rules, grok:model, human"
    text prompt_version
    text status "proposed, reviewed, applied, superseded, discarded"
    uuid reviewed_by FK
    timestamptz reviewed_at
    text error
    timestamptz created_at
  }
  suggested_actions {
    uuid id PK
    uuid organization_id FK
    uuid snapshot_id FK
    text action_type "create_lead, update_lead_stage, create_order_request, create_ticket, schedule_follow_up, route, link_customer"
    jsonb payload
    text required_grant
    text state "suggested, applied, dismissed, expired"
    text applied_record_type
    uuid applied_record_id
    uuid decided_by FK
    timestamptz decided_at
  }
  ai_corrections {
    uuid id PK
    uuid organization_id FK
    uuid snapshot_id FK
    text field_key
    jsonb ai_value
    jsonb human_value
    uuid corrected_by FK
    timestamptz created_at
  }
  sla_policies {
    uuid id PK
    uuid organization_id FK
    text priority
    text intent_key
    uuid department_id FK
    integer first_response_minutes
    integer resolution_minutes
    integer escalate_after_minutes
    uuid escalate_to_role_id FK
    uuid business_hours_id FK
  }
  business_hours {
    uuid id PK
    uuid organization_id FK
    text name
    jsonb weekly_schedule "day, open, close"
    text timezone
  }
  holidays {
    uuid id PK
    uuid organization_id FK
    date day
    text name
    uuid business_hours_id FK
  }
  automation_rules {
    uuid id PK
    uuid organization_id FK
    text name
    text trigger_event "message_received, no_customer_reply, no_staff_reply, order_delivered, occasion_due, sla_breached"
    jsonb conditions
    jsonb actions
    boolean requires_approval
    integer run_order
    boolean enabled
    integer version
    uuid created_by FK
    timestamptz updated_at
  }
  automation_runs {
    uuid id PK
    uuid organization_id FK
    uuid rule_id FK
    integer rule_version
    text trigger_record_type
    uuid trigger_record_id
    text status "matched, skipped, applied, failed"
    jsonb result
    text error
    timestamptz created_at
  }
  ad_referrals {
    uuid id PK
    uuid organization_id FK
    uuid conversation_id FK
    uuid message_id FK
    text source_type "ad, post"
    text source_id
    text source_url
    text headline
    text ctwa_clid
    uuid campaign_id FK
    timestamptz created_at
  }
  intent_categories ||--o{ sla_policies : "intent_key"
  extraction_snapshots ||--o{ suggested_actions : "snapshot_id"
  extraction_snapshots ||--o{ ai_corrections : "snapshot_id"
  business_hours ||--o{ sla_policies : "business_hours_id"
  business_hours ||--o{ holidays : "business_hours_id"
  automation_rules ||--o{ automation_runs : "rule_id"
```

**تعديلات على جداول موجودة:**

| الجدول | أعمدة جديدة |
| --- | --- |
| `conversations` | `latest_snapshot_id`, `current_intent`, `funnel_stage`, `max_funnel_stage`, `drop_off_stage`, `drop_off_at`, `customer_status`, `priority`, `priority_score`, `first_response_due_at`, `first_response_at`, `sla_state` (`ok`, `at_risk`, `breached`), `last_inbound_at`, `last_outbound_at`, `waiting_since`, `lead_id`, `order_id`, `sentiment` |
| `messages` | `intent` (للرسالة لوحدها), `snapshot_id`, `template_id` |
| `message_attachments` | `media_id`, `storage_key`, `transcription_text`, `transcription_state`, `ocr_text`, `vision_summary` |
| `whatsapp_order_requests` | `snapshot_id`, `order_id` (لما يتحول لـ order) |
| `notifications` | `channel` (`in_app`, `email`, `whatsapp`, `push`), `priority`, `delivered_at` |

### 13.4 Sales: Leads, Orders, Payments, Delivery

```mermaid
erDiagram
  customers ||--o{ leads : ""
  customers ||--o{ orders : ""
  leads ||--o{ orders : ""
  conversations ||--o{ orders : ""
  whatsapp_order_requests ||--o| orders : ""
  orders ||--o{ order_items : ""
  orders ||--o{ order_status_events : ""
  orders ||--o{ payments : ""
  orders ||--o| deliveries : ""
  delivery_zones ||--o{ orders : ""
  orders ||--o{ order_add_ons : ""
  sales_invoices ||--o| orders : "ossos_invoice"
  quotes ||--o{ quote_items : ""
  leads ||--o{ quotes : ""
  quotes ||--o| orders : "accepted"
  lead_sources ||--o{ leads : ""
  lost_reasons ||--o{ leads : ""

  orders {
    uuid id PK
    uuid organization_id FK
    text order_number "OR-26-00001"
    uuid customer_id FK
    uuid lead_id FK
    uuid conversation_id FK
    uuid order_request_id FK
    uuid department_id FK
    uuid seller_employee_id FK
    text order_type "paid_sale, pr, complimentary"
    text status "draft, confirmed, in_production, ready, out_for_delivery, delivered, cancelled"
    date delivery_date
    text delivery_window
    uuid delivery_zone_id FK
    text delivery_address
    text recipient_name
    text recipient_phone
    text card_message
    numeric subtotal
    numeric discount
    numeric delivery_fee
    numeric total
    text currency
    text payment_status "unpaid, deposit, paid, refunded"
    text ossos_invoice_no
    uuid sales_invoice_id FK
    uuid confirmed_by FK
    timestamptz confirmed_at
    text cancel_reason
    integer record_version
    timestamptz created_at
  }
  order_items {
    uuid id PK
    uuid order_id FK
    text catalog_ref "ERP SKU"
    text name
    numeric quantity
    numeric unit_price
    jsonb options "colours, size"
  }
  order_add_ons {
    uuid id PK
    uuid order_id FK
    text add_on_type "chocolate, premium_chocolate, toppers_balloons, collaboration_gift"
    numeric amount
  }
  order_status_events {
    uuid id PK
    uuid order_id FK
    text from_status
    text to_status
    uuid actor_id FK
    text note
    timestamptz created_at
  }
  payments {
    uuid id PK
    uuid organization_id FK
    uuid order_id FK
    uuid sales_invoice_id FK
    uuid customer_id FK
    text kind "deposit, payment, refund"
    text method "cash, card, instapay, vodafone_cash, bank_transfer"
    numeric amount
    text reference
    uuid proof_attachment_id FK
    uuid source_message_id FK
    text status "reported, verified, rejected"
    uuid verified_by FK
    timestamptz verified_at
    timestamptz paid_at
  }
  delivery_zones {
    uuid id PK
    uuid organization_id FK
    text name
    text name_ar
    numeric fee
    integer eta_minutes
    boolean active
  }
  deliveries {
    uuid id PK
    uuid order_id FK
    uuid driver_employee_id FK
    text status "pending, assigned, picked_up, delivered, failed"
    timestamptz dispatched_at
    timestamptz delivered_at
    uuid proof_attachment_id FK
    text failure_reason
  }
  quotes {
    uuid id PK
    uuid lead_id FK
    text quote_number
    integer version
    text status "draft, sent, accepted, rejected, expired"
    numeric total
    date valid_until
    uuid document_attachment_id FK
  }
  quote_items {
    uuid id PK
    uuid quote_id FK
    text description
    numeric quantity
    numeric unit_price
  }
  lead_sources {
    uuid id PK
    text key "whatsapp, instagram, phone, walk_in, website, instashop, referral, ad"
    text name_ar
  }
  lost_reasons {
    uuid id PK
    text key "price, no_reply, competitor, date_unavailable, other"
    text name_ar
  }
```

**تعديلات على `leads`:**

| العمود | النوع | الغرض |
| --- | --- | --- |
| `owner_lead_code` | text unique | `FL-RAD-00001` / `EV-AYA-00001` |
| `origin` | text | `private` / `central` |
| `source_id` | uuid → `lead_sources` | بدل الـ source النص الحر |
| `campaign_id` | uuid → `marketing_campaigns` | |
| `conversation_id` | uuid → `conversations` | المحادثة اللي طلع منها |
| `intent` | text | آخر intent |
| `funnel_stage` / `drop_off_stage` | text | |
| `temperature` | text | `hot` / `warm` / `cold` |
| `lead_score` | integer | 0–100 |
| `lost_reason_id` | uuid → `lost_reasons` | |
| `order_type` | text | `paid_sale` / `pr` / `complimentary` |
| `invoice_digits`, `order_date`, `order_value_unverified` | text, date, numeric | من الشيت الحالي |
| `event_date`, `event_type`, `venue`, `venue_kind`, `guest_count`, `decision_maker` | | الـ Events |
| `won_at` | timestamptz | |

`lead_counters` يبقى لكل `(organization_id, owner_prefix)` بدل counter واحد للـ org.

### 13.5 Customer 360

```mermaid
erDiagram
  customers ||--|| customer_metrics : ""
  customers ||--o{ customer_occasions : ""
  customers ||--o{ customer_recipients : ""
  customers ||--o{ customer_addresses : ""
  customers ||--o{ subscriptions : ""
  customers ||--o{ customer_segment_members : ""
  customer_segments ||--o{ customer_segment_members : ""
  customers ||--o{ feedback_responses : ""
  customers ||--o{ marketing_consents : ""

  customer_metrics {
    uuid customer_id PK
    integer orders_count
    numeric lifetime_value
    numeric average_order_value
    date first_order_on
    date last_order_on
    integer days_since_last_order
    text rfm_segment
    boolean is_vip
    text status "unknown_new, open_lead, customer, repeat_customer, vip, dormant"
    timestamptz computed_at
  }
  customer_occasions {
    uuid id PK
    uuid customer_id FK
    text occasion_type "birthday, anniversary, valentine, mothers_day, other"
    date occasion_date
    boolean recurring_yearly
    uuid recipient_id FK
    integer remind_days_before
    date last_reminded_on
  }
  customer_recipients {
    uuid id PK
    uuid customer_id FK
    text name
    text phone
    text relation
  }
  customer_addresses {
    uuid id PK
    uuid customer_id FK
    text label
    text address
    uuid delivery_zone_id FK
    boolean is_default
  }
  subscriptions {
    uuid id PK
    uuid customer_id FK
    text plan
    text frequency "weekly, biweekly, monthly"
    numeric price
    date next_delivery_on
    text status "active, paused, cancelled"
  }
  customer_segments {
    uuid id PK
    text name
    text kind "static, dynamic"
    jsonb rules
  }
  customer_segment_members {
    uuid segment_id PK,FK
    uuid customer_id PK,FK
    timestamptz added_at
  }
  feedback_responses {
    uuid id PK
    uuid customer_id FK
    uuid order_id FK
    uuid ticket_id FK
    text kind "csat, nps, review_request"
    integer score
    text comment
    text google_review_url
    timestamptz responded_at
  }
  marketing_consents {
    uuid id PK
    uuid customer_id FK
    text channel "whatsapp, sms, email"
    text state "opted_in, opted_out"
    text source
    timestamptz changed_at
  }
```

### 13.6 Support (تعديلات على الموجود)

| الجدول | أعمدة جديدة |
| --- | --- |
| `tickets` | `order_id`, `complaint_type`, `severity` (`minor`/`major`/`critical`), `preventable`, `substantiated`, `root_cause`, `responsible_employee_id`, `first_response_at`, `sla_due_at`, `sla_state`, `incident_id` (لو اتحول لـ incident) |
| `complaint_resolutions` (جديد) | `id`, `ticket_id`, `resolution_type` (`refund`, `remake`, `voucher`, `apology`), `cost`, `payment_id` (لو refund), `approved_by`, `created_at` |

### 13.7 Finance (جديد)

| الجدول | الأعمدة الأساسية |
| --- | --- |
| `expense_categories` | `id`, `key`, `name_ar`, `parent_id` |
| `expenses` | `id`, `department_id`, `category_id`, `amount`, `paid_on`, `payee`, `method`, `receipt_attachment_id`, `status` (`submitted`/`approved`/`rejected`/`paid`), `submitted_by`, `approved_by`, `payroll_cycle_id` |
| `petty_cash_accounts` | `id`, `custodian_employee_id`, `balance` |
| `petty_cash_transactions` | `id`, `account_id`, `kind` (`top_up`/`spend`/`return`), `amount`, `expense_id`, `created_by` |
| `budgets` | `id`, `department_id`, `category_id`, `period_month`, `amount` |
| `receivables` (view) | من `orders` + `payments` لعملاء الـ B2B: المستحق، المدفوع، الأيام |

و`sales_invoices.reporting_period` يتحول لـ `payroll_cycle_id` → `payroll_cycles` بعد قرار D10.

### 13.8 KPIs و Commission و Bonus

```mermaid
erDiagram
  payroll_cycles ||--o{ kpi_scores : ""
  kpi_sets ||--o{ kpi_scores : ""
  employees ||--o{ kpi_scores : ""
  kpi_scores ||--o{ kpi_evidence : ""
  commission_policies ||--o{ commission_bands : ""
  commission_policies ||--o{ commission_results : ""
  payroll_cycles ||--o{ commission_results : ""
  bonus_policies ||--o{ bonus_results : ""
  payroll_cycles ||--o{ bonus_results : ""
  employees ||--o{ exception_log_entries : ""
  payroll_cycles ||--o{ monthly_review_confirmations : ""
  task_standards ||--o{ daily_task_instances : ""
  shift_assignments ||--o{ daily_task_instances : ""
  daily_task_instances ||--o{ task_rulings : ""

  kpi_scores {
    uuid id PK
    uuid kpi_set_id FK
    integer kpi_set_version
    uuid employee_id FK
    uuid payroll_cycle_id FK
    jsonb item_scores
    numeric total_score
    numeric cap_applied
    text status "draft, reviewed, approved"
    uuid approved_by FK
  }
  kpi_evidence {
    uuid id PK
    uuid kpi_score_id FK
    text kpi_item_key
    numeric actual
    numeric applicable
    text evidence_ref
    uuid attachment_id FK
    uuid entered_by FK
  }
  commission_policies {
    uuid id PK
    uuid department_id FK
    integer version
    date effective_from
    text basis "commissionable_gp"
    text status "draft, approved"
  }
  commission_bands {
    uuid id PK
    uuid policy_id FK
    numeric achievement_from_pct
    numeric rate_pct
  }
  commission_results {
    uuid id PK
    uuid policy_id FK
    uuid employee_id FK
    uuid payroll_cycle_id FK
    numeric target
    numeric achieved_revenue
    numeric achievement_pct
    numeric commissionable_gp
    numeric rate_pct
    numeric amount
    jsonb invoice_ids
    text status "preview, verified, locked"
  }
  bonus_policies {
    uuid id PK
    text role_code
    numeric base_amount
    jsonb multiplier_bands
    integer version
  }
  bonus_results {
    uuid id PK
    uuid policy_id FK
    uuid employee_id FK
    uuid payroll_cycle_id FK
    numeric kpi_score
    numeric multiplier
    numeric amount
    text status "preview, approved, locked"
  }
  exception_log_entries {
    uuid id PK
    uuid manager_employee_id FK
    uuid employee_id FK
    uuid payroll_cycle_id FK
    text polarity "positive, negative, neutral"
    text category
    text description
    uuid evidence_attachment_id FK
    timestamptz occurred_at
  }
  monthly_review_confirmations {
    uuid id PK
    uuid manager_employee_id FK
    uuid payroll_cycle_id FK
    timestamptz confirmed_at
  }
  task_standards {
    uuid id PK
    uuid department_id FK
    text key "offer_chocolate, upload_gallery_photos, google_review, ..."
    text name_ar
    text measure "quantity, compliance"
    numeric target
    integer version
  }
  daily_task_instances {
    uuid id PK
    uuid standard_id FK
    uuid shift_assignment_id FK
    uuid employee_id FK
    date work_date
    numeric actual
    numeric applicable
    boolean compliant
    numeric score
  }
  task_rulings {
    uuid id PK
    uuid task_instance_id FK
    text decision "approved_exception, rejected"
    text reason
    uuid ruled_by FK
  }
```

### 13.9 HR و Payroll

```mermaid
erDiagram
  employees ||--o{ employee_compensation : "owner only"
  employees ||--o{ shift_assignments : ""
  shifts ||--o{ shift_assignments : ""
  employees ||--o{ attendance_records : ""
  employees ||--o{ leave_requests : ""
  leave_types ||--o{ leave_requests : ""
  payroll_cycles ||--o{ payroll_runs : ""
  payroll_runs ||--o{ payroll_lines : ""
  employees ||--o{ payroll_lines : ""
  payroll_lines ||--o{ payroll_adjustments : ""
  payroll_cycles ||--o{ payroll_corrections : ""

  payroll_cycles {
    uuid id PK
    text code "2026-11"
    date starts_on "26 Oct"
    date ends_on "25 Nov"
    date finance_review_due "28"
    date owner_review_due "30"
    date transfer_on "1"
    text status "open, finance_review, owner_review, locked, paid"
    uuid locked_by FK
    timestamptz locked_at
  }
  employee_compensation {
    uuid id PK
    uuid employee_id FK
    numeric base_salary
    jsonb fixed_allowances
    date effective_from
    date effective_to
  }
  shifts {
    uuid id PK
    text key "morning, afternoon, night, long"
    time starts_at
    time ends_at
  }
  shift_assignments {
    uuid id PK
    uuid shift_id FK
    uuid employee_id FK
    date work_date
    text location "gallery, workstation"
  }
  attendance_records {
    uuid id PK
    uuid employee_id FK
    date work_date
    timestamptz check_in
    timestamptz check_out
    integer late_minutes
    boolean late_approved
    text source "manual, device, app"
  }
  leave_types {
    uuid id PK
    text key "annual, sick, unpaid, emergency"
    numeric yearly_days
  }
  leave_requests {
    uuid id PK
    uuid employee_id FK
    uuid leave_type_id FK
    date from_date
    date to_date
    text status "requested, approved, rejected"
    uuid decided_by FK
  }
  payroll_runs {
    uuid id PK
    uuid payroll_cycle_id FK
    text status "draft, verified, approved, paid"
    uuid approved_by FK
  }
  payroll_lines {
    uuid id PK
    uuid payroll_run_id FK
    uuid employee_id FK
    numeric salary
    numeric additions
    numeric deductions
    numeric variable_pay "commission"
    numeric bonus
    numeric net "max(0, ...)"
    date transfer_date
    text transfer_reference
  }
  payroll_adjustments {
    uuid id PK
    uuid payroll_line_id FK
    text kind "addition, deduction, advance, loan_installment, penalty"
    numeric amount
    text reason
    uuid approved_by FK
  }
  payroll_corrections {
    uuid id PK
    uuid payroll_cycle_id FK
    text entity
    uuid entity_id
    jsonb before
    jsonb after
    text reason
    uuid approved_by FK
  }
```

`employee_compensation` و`payroll_lines` و`payroll_adjustments` عليهم RLS policy بتسمح للـ owner بس (نفس فكرة الـ owner-only grant الموجودة). الـ `owner_payroll_rows` و`owner_month_end_rows` الحالية يفضلوا كـ imported history.

### 13.10 Reports و Sheets و Dashboards

| الجدول | الأعمدة الأساسية |
| --- | --- |
| `scheduled_reports` | `id`, `name`, `report_key` أو `exchange_profile_id`, `filters`, `format` (`xlsx`/`csv`/`pdf`), `cron`, `timezone`, `destination` (`email`/`whatsapp`/`google_drive`/`google_sheet`), `recipients`, `enabled`, `last_run_at` |
| `scheduled_report_runs` | `id`, `report_id`, `status`, `file_attachment_id`, `error`, `created_at` |
| `sheet_sync_links` | `id`, `dataset_key`, `google_sheet_id`, `tab_name`, `direction` (`export_only`), `last_synced_at`, `last_error` |
| `daily_metric_snapshots` | `id`, `metric_key`, `day`, `department_id`, `employee_id`, `value`, `computed_at` — للـ dashboards السريعة |
| `dashboard_layouts` | `id`, `role_code`, `widgets` jsonb — الـ default لكل role (الـ per-user موجود في `dashboard_preferences`) |
| `attachments` (جديد موحد) | `id`, `storage_key`, `file_name`, `content_type`, `byte_size`, `sha256`, `scan_state`, `uploaded_by`, `created_at` — كل الـ `*_attachment_id` فوق بتشاور عليه |
| `approval_requests` | `id`, `entity`, `entity_id`, `kind`, `requested_by`, `assigned_role_id`, `status`, `decided_by`, `decided_at`, `reason` — inbox موحد للموافقات |
| `notification_preferences` | `user_id`, `kind`, `channels` jsonb, `quiet_from`, `quiet_to` |

### 13.10.1 جداول إضافية (من ملفات التفاصيل)

| الجدول | الأعمدة الأساسية | الـ Feature |
| --- | --- | --- |
| `message_templates` | `id`, `kind` (`quick_reply`/`whatsapp_template`), `name`, `language`, `category` (`marketing`/`utility`), `body`, `variables` jsonb, `meta_status` (`pending`/`approved`/`rejected`), `owner_user_id` (للردود الشخصية), `enabled` | I9, I10 |
| `follow_up_sequences` | `id`, `name`, `department_id`, `trigger_stage`, `steps` jsonb (`after_minutes`, `suggested_text`, `template_id`), `enabled` | A18, T4 |
| `sequence_enrollments` | `id`, `sequence_id`, `conversation_id`, `lead_id`, `current_step`, `next_due_at`, `state` (`active`/`stopped_by_reply`/`completed`/`cancelled`) | A18, T4 |
| `production_assignments` | `id`, `order_id`, `florist_employee_id`, `assigned_by`, `started_at`, `finished_at`, `photo_attachment_id` | OP2, OP3, SP3 |
| `shift_checks` | `id`, `shift_assignment_id`, `checklist` jsonb, `checked_by`, `checked_at` | OP2 |
| `event_closures` | `id`, `order_id`, `payment_complete`, `ready_on_time`, `handover_at`, `closed_on_time`, `feedback_score`, `review_url`, `closed_by`, `closed_at` | OP7 |
| `round_robin_queues` | `id`, `department_id`, `members` jsonb (ترتيب الموظفين), `last_assigned_employee_id`, `enabled` | S4, A20 |
| `employee_profiles` | `employee_id`, `hired_on`, `contract_type`, `national_id` (confidential), `bank_account` (confidential), `emergency_contact`, `lead_prefix` (`RAD`, `AYA`, ...) | H2, S2 |

### 13.11 الـ flow الكامل في الـ database (من الرسالة للراتب)

```mermaid
flowchart LR
  M[messages] --> S[extraction_snapshots]
  S --> SA[suggested_actions]
  SA --> L[leads]
  SA --> WOR[whatsapp_order_requests]
  SA --> T[tickets]
  WOR --> O[orders]
  L --> O
  O --> P[payments]
  O --> D[deliveries]
  O --> INV[sales_invoices من Ossos]
  INV --> FE[finance_exceptions / approvals]
  FE --> CR[commission_results]
  KS[kpi_scores] --> BR[bonus_results]
  CR --> PL[payroll_lines]
  BR --> PL
  PC[payroll_cycles] --> PL
```

---

## 14. ترتيب التنفيذ المقترح

| المرحلة | المحتوى | ليه الأول |
| --- | --- | --- |
| **1 — Inbox ذكي** | intent + funnel stage + customer status + priority + SLA + drop-off + views وchips في الـ inbox + Live Inbox Dashboard | ده اللي بيحدد مين يترد عليه الأول، وهو أكبر طلب دلوقتي |
| **2 — من المحادثة للأوردر** | suggested actions (lead، order، ticket، follow-up) + `orders` + `payments` + تأكيد الأوردر + follow-up sequences للـ drop-off + reminders | بيقفل الدايرة من الرسالة لحد الأوردر المؤكد |
| **3 — Leads زي الشيت** | owner lead codes، add-ons، order type، Events fields، round-robin، lost reasons، Excel report packs | عشان البياعين يبطلوا الشيتات |
| **4 — Finance + Commission** | ربط الفواتير بالـ payroll cycle، verification chain، commission + bonus results، expenses | محتاج قرارات D10 و Q-01/Q-06/Q-07 الأول |
| **5 — HR + Payroll** | shifts، attendance، leave، daily tasks، payroll cycles وruns، payslips | |
| **6 — Operations + Marketing** | production queue، dispatch، event calendar، CTWA attribution، ROI، broadcasts، occasions | |
| **7 — اختياري** | voice notes، image understanding، AI reply copilot، away message، Instagram، subscriptions، loyalty | محتاج قرارات وproviders |

**قرارات مطلوبة من الـ owner قبل المراحل:** سياسة الرد التلقائي (مسموح away message بس؟ ولا مفيش أي إرسال تلقائي؟)، أرقام الـ SLA والـ priority، مين بيأكد الأوردر (البياع ولا الـ manager)، قرار D10 (أنهي تاريخ بيحدد الـ payroll cycle)، سياسة الـ commission (draft ولا live sheets)، الـ refunds، والـ subscriptions.
