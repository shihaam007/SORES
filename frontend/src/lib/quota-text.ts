// UI text for the admin Quota requests page (en / so / ar).

import type { Locale } from "./i18n";

const en = {
  tab: "Quota requests",
  nav: "Quota",
  title: "Quota requests",
  intro:
    "Form owners ask here for more responses or collectors than their quota allows. You approve or decline each request.",
  phase: "Arrives with the Form MVP (Phase 1)",
  phaseBody:
    "Forms do not exist yet, so no requests can be made. This page will list them as soon as the forms app is live.",
  defaultQuota: "Default responses per form",
  defaultQuotaNote: "Change it in System Settings",
  warnAt: (n: number) => `Owner is warned at ${n} responses (80%)`,
  pending: "Pending requests",
  howTitle: "How the quota works",
  // Each step gets the quota and the 80% warning point, already formatted for the locale.
  how: [
    (q, w) => `Each form can collect ${q} responses. At ${w} (80%) the owner gets a warning.`,
    (q) => `When a form reaches ${q}, it shows a polite "form is full" message to new respondents.`,
    () => "Responses that still arrive are kept as “held”. They are never thrown away.",
    () => "The owner sends a request: how many extra responses, how many collectors, and why.",
    () => "You approve or decline it here. On approval the held responses are released.",
  ] as ((quota: string, warnAt: string) => string)[],
  form: "Form",
  requestedBy: "Requested by",
  extra: "Extra responses",
  collectors: "Collectors",
  purpose: "Purpose",
  date: "Date",
  status: "Status",
  empty: "No quota requests yet.",
  loadError: "Could not load quota information.",
};

export type QuotaText = typeof en;

const so: QuotaText = {
  tab: "Codsiyada quota",
  nav: "Quota",
  title: "Codsiyada quota",
  intro:
    "Milkiilayaasha foomamka halkan ayay ka codsadaan jawaabo ama collectors ka badan inta quota-gooda u oggol yahay. Adiga ayaa ansixinaya ama diidaya codsi kasta.",
  phase: "Wuxuu la imanayaa Form MVP (Marxaladda 1)",
  phaseBody:
    "Foomamku weli ma jiraan, markaa codsi lama samayn karo. Boggani wuxuu soo bandhigi doonaa codsiyada isla marka app-ka foomamku shaqeeyo.",
  defaultQuota: "Jawaabaha caadiga ah ee foom kasta",
  defaultQuotaNote: "Ka beddel Dejinta nidaamka",
  warnAt: (n) => `Milkiilaha waa la ogeysiiyaa marka ay gaaraan ${n} jawaab (80%)`,
  pending: "Codsiyada sugaya",
  howTitle: "Sida quota-gu u shaqeeyo",
  how: [
    (q, w) => `Foom kasta wuxuu ururin karaa ${q} jawaab. Marka uu gaaro ${w} (80%), milkiilaha ogeysiis ayaa loo diraa.`,
    (q) => `Marka foomku gaaro ${q}, dadka cusub wuxuu u muujinayaa fariin edeb leh oo ah "foomku waa buuxaa".`,
    () => "Jawaabaha weli imanaya waxaa loo kaydiyaa “held”. Marnaba lama tuuro.",
    () => "Milkiiluhu wuxuu soo diraa codsi: imisa jawaab oo dheeraad ah, imisa collectors, iyo sababta.",
    () => "Halkan ayaad ka ansixinaysaa ama ka diidaysaa. Marka la ansixiyo, jawaabaha la hayay waa la sii daayaa.",
  ],
  form: "Foomka",
  requestedBy: "Codsaday",
  extra: "Jawaabo dheeraad ah",
  collectors: "Collectors",
  purpose: "Ujeeddada",
  date: "Taariikhda",
  status: "Xaaladda",
  empty: "Weli ma jiraan codsiyo quota.",
  loadError: "Xogta quota-ga lama soo rari karo.",
};

const ar: QuotaText = {
  tab: "طلبات الحصة",
  nav: "الحصص",
  title: "طلبات الحصة",
  intro: "يطلب أصحاب النماذج هنا ردودًا أو جامعي بيانات أكثر مما تسمح به حصتهم. أنت توافق على كل طلب أو ترفضه.",
  phase: "يأتي مع النسخة الأولى من النماذج (المرحلة 1)",
  phaseBody: "النماذج غير متوفرة بعد، لذا لا يمكن تقديم طلبات. ستعرض هذه الصفحة الطلبات فور تشغيل تطبيق النماذج.",
  defaultQuota: "عدد الردود الافتراضي لكل نموذج",
  defaultQuotaNote: "غيّره من إعدادات النظام",
  warnAt: (n) => `يُنبَّه المالك عند ${n} ردًا (80%)`,
  pending: "طلبات قيد الانتظار",
  howTitle: "كيف تعمل الحصة",
  how: [
    (q, w) => `يمكن لكل نموذج جمع ${q} ردًا. عند ${w} (80%) يتلقى المالك تنبيهًا.`,
    (q) => `عندما يصل النموذج إلى ${q}، تظهر للمستجيبين الجدد رسالة لطيفة بأن النموذج ممتلئ.`,
    () => "الردود التي تصل بعد ذلك تُحفظ كـ«معلّقة» ولا تُحذف أبدًا.",
    () => "يرسل المالك طلبًا: كم ردًا إضافيًا، وكم جامع بيانات، ولماذا.",
    () => "توافق عليه أو ترفضه هنا. عند الموافقة تُطلق الردود المعلّقة.",
  ],
  form: "النموذج",
  requestedBy: "مقدّم الطلب",
  extra: "ردود إضافية",
  collectors: "جامعو البيانات",
  purpose: "الغرض",
  date: "التاريخ",
  status: "الحالة",
  empty: "لا توجد طلبات حصة بعد.",
  loadError: "تعذّر تحميل معلومات الحصة.",
};

export const QUOTA_TEXT: Record<Locale, QuotaText> = { en, so, ar };
