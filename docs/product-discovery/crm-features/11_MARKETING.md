# 11 — Marketing (بالتفصيل)

جزء من [كتالوج الـ features](../PLU_CRM_FULL_FEATURE_CATALOG.md).

قواعد ثابتة: الـ Marketing بيستلم لكل lead الـ id والـ channel والـ source note والـ campaign والـ owner، من غير أي فلوس. مبيعدّلش الـ source notes بتاعة البياع. الصرف بتأكده Finance.

---

### M1 — Campaigns و Spend

- **الموجود:** campaigns (الاسم، الـ channel، المدة، الهدف) وصرف لكل campaign بيدخله الـ marketing وبتأكده Finance.
- **الحالة:** **[موجود]**.

### M2 — Lead Attribution

- **بيعمل إيه:** كل lead يتربط بالـ campaign اللي جابه.
- **الموجود:** جدول `lead_attributions` بـ verification.
- **الناقص:** الربط الأوتوماتيك (M3، M4)، وqueue للـ marketing يراجع الـ leads اللي مصدرها مش واضح.
- **الحالة:** **[جزئي]**.

### M3 — Click-to-WhatsApp Ads Attribution

- راجع A24. ده أهم feature في القسم ده، لأن أغلب الـ leads جاية من الـ WhatsApp.
- **الحالة:** **[جديد]**.

### M4 — UTM من الموقع

- **بيعمل إيه:** الأوردر أو الـ lead اللي جاي من الموقع ياخد الـ `utm_source` و`utm_campaign` من الـ link.
- **إزاي بيشتغل:** WooCommerce بيحفظ الـ UTM مع الأوردر، والـ integration (I5) بينقله. وزرار "كلمنا على WhatsApp" في الموقع ممكن يحط كود في أول رسالة (مثلاً "#web-valentine") والـ system يقراه.
- **الحالة:** **[جديد]**.

### M5 — Verified Source Registry و Attribution Queue

- **بيعمل إيه:** قايمة رسمية بالمصادر (Facebook ads، Instagram organic، TikTok، Google، referral، walk-in، ...) وqueue للـ leads اللي محتاجة تصنيف.
- **إزاي بيشتغل:** الـ lead بيدخل بـ source note من البياع ("قالت شافتنا على انستا") ← الـ marketing يختار الـ verified source ← يتسجل مين واتأكد امتى.
- **القواعد:** الـ source note الأصلية بتفضل زي ما هي.
- **الحالة:** **[جديد]**.

### M6 — ROI لكل Campaign

- **بيعمل إيه:** الصرف (verified من Finance) مقابل الـ revenue (verified) من الـ leads اللي جت من الـ campaign.
- **الأرقام:** cost per lead، cost per order، ROAS (revenue ÷ spend)، conversion rate.
- **القواعد:** الـ marketing بيشوف الـ ROI كنسبة؛ الـ revenue التفصيلي لكل عميل للـ owner والـ Finance بس (حسب القرار).
- **الحالة:** **[جديد]**.

### M7 — Segments و Broadcast

- راجع C4 و I14.
- **الحالة:** **[جديد]**.

### M8 — Occasion Campaigns

- **بيعمل إيه:** campaigns موسمية (عيد الأم، Valentine، رمضان، العيد، رأس السنة، الـ graduation).
- **إزاي بيشتغل:** calendar للمواسم ← قبل كل موسم بأسابيع: segment (اللي اشتروا في نفس الموسم السنة اللي فاتت) ← template ← broadcast ← تتبع النتيجة.
- **الحالة:** **[جديد]**.

### M9 — Google Reviews Tracking

- **بيعمل إيه:** يتتبع مين اتطلب منه review ومين كتب فعلاً.
- **إزاي بيشتغل:** بعد التسليم، task للبياع يبعت link الـ review ← يتسجل إنه اتبعت ← لو العميل كتب، البياع (أو integration مع Google Business) يعلّم ← يدخل في الـ KPI.
- **الحالة:** **[جديد]**.

### M10 — Deliverables و PR Opportunities

- **بيعمل إيه:** tasks الفريق (تصوير، بوستات، reels، تصميم) بمواعيد ومسؤولين، وقايمة فرص PR (influencers، تعاونات) ومراحلها.
- **الحالة:** **[جديد]**. موجود في شيت الـ Marketing.

### M11 — Permissions الـ Marketing

- **الموجود:** الـ marketing مبيشوفش فلوس المبيعات ومبيعدّلش الـ source notes.
- **الحالة:** **[موجود]**.
