// Words for plan cards and "Compare all features" (/pricing, /onboarding), en / so / ar.
// What each plan includes comes from backend/billing/catalog.py (limits, features, compare rows);
// this file only names those keys.

import type { Locale } from "./i18n";

/** n = the number, shown = n formatted for the locale (e.g. 5,000). */
type Count = (n: number, shown: string) => string;

interface PlansText {
  everythingIn: (plan: string) => string;
  /** Card bullets for limits. */
  bullet: {
    max_projects: Count;
    max_forms: Count;
    max_responses_per_month: Count;
    max_collaborators: Count;
    unlimited_projects: string;
    unlimited_forms: string;
    unlimited_responses: string;
    unlimited_collaborators: string;
  };
  /** Names of compare rows and enforced features, by key. */
  rows: Record<string, string>;
  groups: Record<"research" | "surveys" | "ai" | "teams", string>;
  comingSoon: string;
  university: string;
  universityNote: string;
  unlimited: string;
  included: string;
  notIncluded: string;
  compareTitle: string;
  compareSubtitle: string;
  feature: string;
  free: string;
  useFree: string;
  freeForever: string;
  usage: {
    title: string;
    current: (plan: string) => string;
    university: string;
    staff: string;
    thisMonth: string;
    of: (used: string, max: string) => string;
  };
}

const en: PlansText = {
  everythingIn: (plan) => `Everything in ${plan}`,
  bullet: {
    max_projects: (n, s) => (n === 1 ? "1 research project" : `${s} research projects`),
    max_forms: (n, s) => (n === 1 ? "1 survey" : `${s} surveys`),
    max_responses_per_month: (n, s) => `${s} survey responses per month`,
    max_collaborators: (n, s) => (n === 1 ? "1 collaborator per survey" : `Up to ${s} collaborators per survey`),
    unlimited_projects: "Unlimited research projects",
    unlimited_forms: "Unlimited surveys",
    unlimited_responses: "Unlimited survey responses",
    unlimited_collaborators: "Unlimited collaborators",
  },
  rows: {
    max_projects: "Research projects",
    research_management: "Research project management",
    supervisor_review: "Supervisor review",
    discovery: "Research search & discovery",
    references: "Reference management",
    reports: "Research reports",
    advanced_reports: "Advanced reports",
    max_forms: "Surveys",
    max_responses_per_month: "Survey responses per month",
    summary_charts: "Response summaries & charts",
    advanced_analytics: "Advanced survey analytics",
    csv_export: "CSV export",
    pdf_word_export: "PDF & Word export",
    excel_export: "Excel export",
    ai_assistant: "AI Research Assistant",
    max_collaborators: "Collaborators per survey",
    workspace: "Institutional workspace",
    team_management: "Team management",
    rbac: "Role-based access control",
    admin_dashboard: "Admin dashboard",
    approval_workflows: "Research approval workflows",
    repository: "Research repository",
    usage_quota: "Usage & quota management",
    institution_analytics: "Institution analytics",
    audit_logs: "Audit logs",
    member_management: "Student & lecturer management",
    dedicated_support: "Dedicated support",
  },
  groups: { research: "Research", surveys: "Surveys & data", ai: "AI & collaboration", teams: "Universities & teams" },
  comingSoon: "Coming soon",
  university: "University workspace",
  universityNote: "Set up together with the SORES team",
  unlimited: "Unlimited",
  included: "Included",
  notIncluded: "Not included",
  compareTitle: "Compare all features",
  compareSubtitle: "Limits are checked by SORES itself, not only shown here. “Coming soon” features are not available yet.",
  feature: "Feature",
  free: "Free",
  useFree: "Use Free",
  freeForever: "Free forever, no card needed",
  usage: {
    title: "Your usage",
    current: (plan) => `Current plan: ${plan}`,
    university: "Your university workspace has no limits.",
    staff: "Staff accounts have no limits.",
    thisMonth: "this month",
    of: (used, max) => `${used} of ${max}`,
  },
};

const so: PlansText = {
  everythingIn: (plan) => `Wax kasta oo ku jira ${plan}`,
  bullet: {
    max_projects: (n, s) => `${s} mashruuc cilmi-baaris`,
    max_forms: (n, s) => `${s} sahan (survey)`,
    max_responses_per_month: (n, s) => `${s} jawaabood oo sahan ah bishii`,
    max_collaborators: (n, s) => `Ilaa ${s} wada-shaqeeye sahankiiba`,
    unlimited_projects: "Mashaariic cilmi-baaris oo aan xad lahayn",
    unlimited_forms: "Sahanno aan xad lahayn",
    unlimited_responses: "Jawaabo sahan oo aan xad lahayn",
    unlimited_collaborators: "Wada-shaqeeyayaal aan xad lahayn",
  },
  rows: {
    max_projects: "Mashaariicda cilmi-baarista",
    research_management: "Maamulka mashaariicda cilmi-baarista",
    supervisor_review: "Dib-u-eegista kormeeraha",
    discovery: "Raadinta iyo helitaanka cilmi-baarista",
    references: "Maamulka tixraacyada",
    reports: "Warbixinnada cilmi-baarista",
    advanced_reports: "Warbixinno heer sare ah",
    max_forms: "Sahannada",
    max_responses_per_month: "Jawaabaha sahanka bishii",
    summary_charts: "Soo koobidda jawaabaha iyo shaxanka",
    advanced_analytics: "Falanqayn sahan oo heer sare ah",
    csv_export: "U dhoofinta CSV",
    pdf_word_export: "U dhoofinta PDF iyo Word",
    excel_export: "U dhoofinta Excel",
    ai_assistant: "Kaaliyaha Cilmi-baarista AI",
    max_collaborators: "Wada-shaqeeyayaasha sahankiiba",
    workspace: "Goob-shaqo jaamacadeed",
    team_management: "Maamulka kooxda",
    rbac: "Xakamaynta gelitaanka iyadoo loo eegayo doorka",
    admin_dashboard: "Dashboard-ka maamulka",
    approval_workflows: "Habka ansixinta cilmi-baarista",
    repository: "Kaydka cilmi-baarista",
    usage_quota: "Maamulka isticmaalka iyo xadka",
    institution_analytics: "Falanqaynta jaamacadda",
    audit_logs: "Diiwaannada hubinta (audit logs)",
    member_management: "Maamulka ardayda iyo macallimiinta",
    dedicated_support: "Taageero gaar ah",
  },
  groups: { research: "Cilmi-baaris", surveys: "Sahanno iyo xog", ai: "AI iyo wada-shaqayn", teams: "Jaamacadaha iyo kooxaha" },
  comingSoon: "Dhowaan",
  university: "Goob-shaqo jaamacadeed",
  universityNote: "Waxaa la dejiyaa iyadoo lala kaashanayo kooxda SORES",
  unlimited: "Xad la'aan",
  included: "Waa ku jiraa",
  notIncluded: "Kuma jiro",
  compareTitle: "Isbarbardhig dhammaan adeegyada",
  compareSubtitle: "Xadka waxaa hubiya SORES lafteeda, ma aha oo keliya halkan in lagu muujiyo. Adeegyada “Dhowaan” weli lama heli karo.",
  feature: "Adeeg",
  free: "Free",
  useFree: "Isticmaal Free",
  freeForever: "Bilaash weligeed, kaar looma baahna",
  usage: {
    title: "Isticmaalkaaga",
    current: (plan) => `Qorshaha hadda: ${plan}`,
    university: "Goob-shaqada jaamacaddaadu xad ma leh.",
    staff: "Akoonnada shaqaalaha xad ma leh.",
    thisMonth: "bishan",
    of: (used, max) => `${used} ka mid ah ${max}`,
  },
};

const ar: PlansText = {
  everythingIn: (plan) => `كل ما في ${plan}`,
  bullet: {
    max_projects: (n, s) => (n === 1 ? "مشروع بحثي واحد" : `${s} مشاريع بحثية`),
    max_forms: (n, s) => (n === 1 ? "استبيان واحد" : `${s} استبيانات`),
    max_responses_per_month: (n, s) => `${s} ردّ على الاستبيانات شهريًا`,
    max_collaborators: (n, s) => `حتى ${s} متعاونين لكل استبيان`,
    unlimited_projects: "مشاريع بحثية غير محدودة",
    unlimited_forms: "استبيانات غير محدودة",
    unlimited_responses: "ردود غير محدودة على الاستبيانات",
    unlimited_collaborators: "متعاونون بلا حدود",
  },
  rows: {
    max_projects: "المشاريع البحثية",
    research_management: "إدارة المشاريع البحثية",
    supervisor_review: "مراجعة المشرف",
    discovery: "البحث عن الأبحاث واكتشافها",
    references: "إدارة المراجع",
    reports: "تقارير البحث",
    advanced_reports: "تقارير متقدمة",
    max_forms: "الاستبيانات",
    max_responses_per_month: "ردود الاستبيانات شهريًا",
    summary_charts: "ملخصات الردود والرسوم البيانية",
    advanced_analytics: "تحليلات متقدمة للاستبيانات",
    csv_export: "تصدير CSV",
    pdf_word_export: "تصدير PDF و Word",
    excel_export: "تصدير Excel",
    ai_assistant: "مساعد البحث بالذكاء الاصطناعي",
    max_collaborators: "المتعاونون لكل استبيان",
    workspace: "مساحة عمل مؤسسية",
    team_management: "إدارة الفريق",
    rbac: "التحكم في الوصول حسب الدور",
    admin_dashboard: "لوحة الإدارة",
    approval_workflows: "مسارات اعتماد الأبحاث",
    repository: "مستودع الأبحاث",
    usage_quota: "إدارة الاستخدام والحصص",
    institution_analytics: "تحليلات المؤسسة",
    audit_logs: "سجلات التدقيق",
    member_management: "إدارة الطلاب والمحاضرين",
    dedicated_support: "دعم مخصص",
  },
  groups: { research: "البحث", surveys: "الاستبيانات والبيانات", ai: "الذكاء الاصطناعي والتعاون", teams: "الجامعات والفرق" },
  comingSoon: "قريبًا",
  university: "مساحة عمل جامعية",
  universityNote: "يتم إعدادها مع فريق SORES",
  unlimited: "غير محدود",
  included: "مشمول",
  notIncluded: "غير مشمول",
  compareTitle: "مقارنة جميع الميزات",
  compareSubtitle: "تتحقق SORES نفسها من الحدود، ولا تكتفي بعرضها هنا. ميزات «قريبًا» غير متاحة بعد.",
  feature: "الميزة",
  free: "مجاني",
  useFree: "استخدم الخطة المجانية",
  freeForever: "مجاني دائمًا، دون بطاقة",
  usage: {
    title: "استخدامك",
    current: (plan) => `الخطة الحالية: ${plan}`,
    university: "لا توجد حدود في مساحة عمل جامعتك.",
    staff: "لا توجد حدود لحسابات الموظفين.",
    thisMonth: "هذا الشهر",
    of: (used, max) => `${used} من ${max}`,
  },
};

export const PLANS_TEXT: Record<Locale, PlansText> = { en, so, ar };
