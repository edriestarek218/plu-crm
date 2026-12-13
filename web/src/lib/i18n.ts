// Shared by server and client. English strings are the keys; missing Arabic falls back to English.

export type Locale = "en" | "ar";

const AR: Record<string, string> = {
  Marketing: "التسويق", Campaigns: "الحملات", Partners: "الشركاء", "Partner cases": "حالات الشركاء", Dashboard: "لوحة المعلومات",
  "My Work": "عملي", Customers: "العملاء", Sales: "المبيعات", Service: "خدمة العملاء", Finance: "المالية", Reports: "التقارير",
  Employees: "الموظفون", Settings: "الإعدادات", Studio: "الاستوديو", Owner: "المالك", Overview: "نظرة عامة", "Month-end": "نهاية الشهر",
  Payroll: "الرواتب", "My Workspace": "مساحتي", "Import / export": "استيراد / تصدير", Contacts: "جهات الاتصال", Leads: "الفرص",
  Pipeline: "مسار المبيعات", Tasks: "المهام", "Follow-ups": "المتابعات", Inbox: "صندوق الوارد", "Unified Inbox": "صندوق الوارد الموحّد", Tickets: "التذاكر", Channels: "القنوات",
  Notifications: "الإشعارات", Analytics: "التحليلات", Operations: "العمليات", Access: "الصلاحيات", Supervision: "الإشراف",
  Organization: "المؤسسة", "Sales operations": "عمليات المبيعات", "Order references": "مراجع الطلبات", Evidence: "الأدلة",
  Handover: "التسليم", Targets: "الأهداف", Columns: "الأعمدة", Equations: "المعادلات", Scorecards: "بطاقات الأداء",
  "KPI policies": "سياسات مؤشرات الأداء", "Incident log": "سجل الحوادث", "Date changes": "تغيير المواعيد", "Background jobs": "المهام الخلفية",
  Record: "سجل", Search: "بحث", "Search records and pages": "ابحث في السجلات والصفحات", Pages: "الصفحات", Records: "السجلات",
  "No matches.": "لا توجد نتائج.", "Type at least two characters to search records.": "اكتب حرفين على الأقل للبحث في السجلات.",
  Searching: "جارٍ البحث", "Mark read": "تعليم كمقروء", "View all notifications": "عرض كل الإشعارات", "No notifications.": "لا توجد إشعارات.",
  unread: "غير مقروء", Profile: "الملف الشخصي", "Change password": "تغيير كلمة المرور", "Sign out": "تسجيل الخروج",
  Workspace: "مساحة العمل", "All workspaces": "كل مساحات العمل", Language: "اللغة", Menu: "القائمة", Close: "إغلاق",
  "Pin navigation": "تثبيت التنقل", "Unpin navigation": "إلغاء تثبيت التنقل", "Demo workspace": "بيئة تجريبية", "Skip to content": "تخطي إلى المحتوى",
  customer: "عميل", contact: "جهة اتصال", lead: "فرصة", ticket: "تذكرة", conversation: "محادثة", Export: "تصدير", Import: "استيراد",
  Filters: "عوامل التصفية", "Clear all": "مسح الكل", "Saved views": "العروض المحفوظة", "Save view": "حفظ العرض", Rows: "الصفوف",
};

export function translate(text: string, locale: Locale) {
  return locale === "ar" ? AR[text] ?? text : text;
}

export function translator(locale: Locale) {
  return (text: string) => translate(text, locale);
}
