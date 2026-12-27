// AI literature search (backend: research/literature.py): API calls and words (en / so / ar).

import { api, ApiError } from "./api";
import type { Locale } from "./i18n";
import type { Paper } from "./papers-api";

export type RunStatus = "running" | "done" | "failed";

export interface LitPaper extends Paper {
  n: number;
  sources: string[];
  score: number;
  finding: string;
  method: string;
  gap: string;
  apa: string;
  ieee: string;
  /** What the analysis read for this paper (older runs have none). */
  read_from?: "abstract" | "pdf" | "title";
}

export interface LitRunRow {
  id: string;
  title: string;
  status: RunStatus;
  stage: number;
  collected: number;
  unique: number;
  chosen: number;
  error: string;
  created_at: string;
}

export interface LitRun extends LitRunRow {
  keywords: { keywords?: string[]; synonyms?: string[]; boolean_query?: string; search_queries?: string[] };
  sources: {
    openalex?: number | null;
    crossref?: number | null;
    google_scholar?: number | null;
    openalex_error?: string;
    crossref_error?: string;
    google_scholar_error?: string;
  };
  papers: LitPaper[];
  analysis: Partial<Record<"overview" | "findings" | "methods" | "gaps" | "directions", string>>;
  provider: string;
  locale: string;
}

export const startLiterature = (title: string) => api<LitRun>("/research/literature", { method: "POST", body: JSON.stringify({ title }) });
export const getLiterature = (id: string) => api<LitRun>(`/research/literature/${id}`);
export const listLiterature = () => api<{ results: LitRunRow[] }>("/research/literature");
export const deleteLiterature = (id: string) => api<null>(`/research/literature/${id}`, { method: "DELETE" });

/** "plan_feature" | "run_limit" | other, for a friendly message when starting fails. */
export function startErrorCode(err: unknown) {
  const code = err instanceof ApiError ? (err.data as { code?: string } | null)?.code : undefined;
  return code === "plan_feature" || code === "run_limit" ? code : err instanceof ApiError && err.status === 400 ? "title" : "failed";
}

type Text = {
  button: string;
  buttonHint: string;
  starting: string;
  errors: Record<"plan_feature" | "run_limit" | "title" | "failed", string>;
  eyebrow: string;
  steps: string[];
  running: string;
  failed: string;
  retryHint: string;
  stats: (collected: number, unique: number, chosen: number) => string;
  sources: string;
  openalex: string;
  crossref: string;
  scholar: string;
  skipped: string;
  keywords: string;
  synonyms: string;
  boolean: string;
  sections: Record<"overview" | "findings" | "methods" | "gaps" | "directions", string>;
  papersTitle: string;
  finding: string;
  method: string;
  gap: string;
  citations: (n: number) => string;
  readFrom: Record<"abstract" | "pdf" | "title", string>;
  save: string;
  saved: string;
  pdf: string;
  references: string;
  copy: string;
  copied: string;
  aiNote: (provider: string) => string;
  listTitle: string;
  listEmpty: string;
  open: string;
  remove: string;
  removeConfirm: string;
  status: Record<RunStatus, string>;
  back: string;
};

export const LIT_TEXT: Record<Locale, Text> = {
  en: {
    button: "Literature search",
    buttonHint: "Find 10–20 papers and write a short review with references",
    starting: "Starting…",
    errors: {
      plan_feature: "AI literature search is part of the Pro plan.",
      run_limit: "You have used today's literature searches. Please try again tomorrow.",
      title: "Write a research title of at least 5 characters.",
      failed: "The literature search could not start. Please try again.",
    },
    eyebrow: "AI literature search",
    steps: [
      "Research title",
      "AI keyword generation",
      "Search multiple databases",
      "Collect 50–100 papers",
      "Remove duplicates & rank",
      "Select 10–20 relevant papers",
      "Read abstracts",
      "AI research analysis",
      "Summary, citations & references",
    ],
    running: "Working on it. This usually takes under a minute; you can leave this page and come back from My research.",
    failed: "The literature search stopped before it finished.",
    retryHint: "Try again in a moment, or with a shorter title.",
    stats: (c, u, s) => `${c} papers collected · ${u} after removing duplicates · ${s} selected`,
    sources: "Databases",
    openalex: "OpenAlex",
    crossref: "Crossref",
    scholar: "Google Scholar (via Gemini)",
    skipped: "skipped",
    keywords: "Keywords",
    synonyms: "Synonyms",
    boolean: "Boolean query",
    sections: { overview: "Summary", findings: "Key findings", methods: "Methods", gaps: "Research gaps", directions: "Future research" },
    papersTitle: "Selected papers",
    finding: "Finding",
    method: "Method",
    gap: "Gap",
    citations: (n) => `${n} citations`,
    readFrom: { abstract: "Read: abstract", pdf: "Read: open-access PDF", title: "Read: title only" },
    save: "Save",
    saved: "Saved",
    pdf: "PDF",
    references: "References",
    copy: "Copy",
    copied: "Copied",
    aiNote: (p) => `Written by AI (${p}) from the abstracts above. Check important facts in the papers themselves.`,
    listTitle: "AI literature searches",
    listEmpty: "No literature searches yet. Start one from the Research assistant on your dashboard.",
    open: "Open",
    remove: "Delete",
    removeConfirm: "Delete this literature search?",
    status: { running: "Running", done: "Done", failed: "Failed" },
    back: "My research",
  },
  so: {
    button: "Raadi suugaanta",
    buttonHint: "Hel 10–20 warqadood oo qor dib-u-eegis kooban oo leh references",
    starting: "Waa la bilaabayaa…",
    errors: {
      plan_feature: "Raadinta suugaanta AI waxay ku jirtaa qorshaha Pro.",
      run_limit: "Raadinta suugaanta maanta waad dhammaysay. Fadlan berri isku day.",
      title: "Qor ciwaan cilmi-baaris oo ugu yaraan 5 xaraf ah.",
      failed: "Raadinta suugaanta lama bilaabi karin. Fadlan mar kale isku day.",
    },
    eyebrow: "Raadinta suugaanta AI",
    steps: [
      "Ciwaanka cilmi-baarista",
      "AI wuxuu sameynayaa keywords",
      "Raadinta database-yo badan",
      "Ururinta 50–100 warqadood",
      "Ka saarista kuwa soo noqnoqda & kala horreysiin",
      "Xulashada 10–20 warqadood",
      "Akhrinta abstracts-ka",
      "Falanqeynta AI",
      "Soo koobid, citations & references",
    ],
    running: "Waa la shaqeynayaa. Badanaa wuxuu qaataa wax ka yar daqiiqad; waad ka bixi kartaa boggan, kadibna ka fur My research.",
    failed: "Raadinta suugaanta way istaagtay ka hor intaanay dhammaan.",
    retryHint: "Mar kale isku day wax yar kadib, ama ciwaan ka gaaban.",
    stats: (c, u, s) => `${c} warqadood ayaa la ururiyay · ${u} kadib marka kuwa soo noqnoqda laga saaro · ${s} ayaa la xushay`,
    sources: "Database-yada",
    openalex: "OpenAlex",
    crossref: "Crossref",
    scholar: "Google Scholar (Gemini)",
    skipped: "waa laga booday",
    keywords: "Keywords",
    synonyms: "Ereyo la macne ah",
    boolean: "Boolean query",
    sections: { overview: "Soo koobid", findings: "Natiijooyinka muhiimka ah", methods: "Hababka", gaps: "Banaanada cilmi-baarista", directions: "Cilmi-baaris mustaqbalka" },
    papersTitle: "Warqadaha la xushay",
    finding: "Natiijo",
    method: "Hab",
    gap: "Banaan",
    citations: (n) => `${n} citations`,
    readFrom: { abstract: "La akhriyay: abstract", pdf: "La akhriyay: PDF furan", title: "La akhriyay: ciwaanka oo keliya" },
    save: "Kaydi",
    saved: "La kaydiyay",
    pdf: "PDF",
    references: "References",
    copy: "Koobi",
    copied: "La koobiyay",
    aiNote: (p) => `Waxaa qoray AI (${p}) iyadoo ka akhrisay abstracts-ka kore. Xaqiiji xaqiiqooyinka muhiimka ah warqadaha laftooda.`,
    listTitle: "Raadinta suugaanta AI",
    listEmpty: "Weli raadin suugaan ma jirto. Ka bilow Research assistant-ka dashboard-kaaga.",
    open: "Fur",
    remove: "Tirtir",
    removeConfirm: "Ma tirtirtaa raadintan suugaanta?",
    status: { running: "Socda", done: "Dhammaaday", failed: "Fashilmay" },
    back: "My research",
  },
  ar: {
    button: "بحث في الأدبيات",
    buttonHint: "اعثر على 10–20 ورقة واكتب مراجعة قصيرة مع المراجع",
    starting: "جارٍ البدء…",
    errors: {
      plan_feature: "البحث في الأدبيات بالذكاء الاصطناعي جزء من خطة Pro.",
      run_limit: "استخدمت عمليات البحث المتاحة لليوم. حاول غدًا.",
      title: "اكتب عنوان بحث من 5 أحرف على الأقل.",
      failed: "تعذّر بدء البحث في الأدبيات. حاول مرة أخرى.",
    },
    eyebrow: "البحث في الأدبيات بالذكاء الاصطناعي",
    steps: [
      "عنوان البحث",
      "توليد الكلمات المفتاحية",
      "البحث في قواعد بيانات متعددة",
      "جمع 50–100 ورقة",
      "إزالة التكرار والترتيب",
      "اختيار 10–20 ورقة",
      "قراءة الملخصات",
      "تحليل الذكاء الاصطناعي",
      "الملخص والاستشهادات والمراجع",
    ],
    running: "جارٍ العمل. يستغرق عادة أقل من دقيقة؛ يمكنك مغادرة الصفحة والعودة من أبحاثي.",
    failed: "توقف البحث في الأدبيات قبل أن ينتهي.",
    retryHint: "حاول بعد قليل، أو بعنوان أقصر.",
    stats: (c, u, s) => `${c} ورقة جُمعت · ${u} بعد إزالة التكرار · ${s} مختارة`,
    sources: "قواعد البيانات",
    openalex: "OpenAlex",
    crossref: "Crossref",
    scholar: "Google Scholar (عبر Gemini)",
    skipped: "تم التخطي",
    keywords: "الكلمات المفتاحية",
    synonyms: "المرادفات",
    boolean: "الاستعلام المنطقي",
    sections: { overview: "الملخص", findings: "أهم النتائج", methods: "المناهج", gaps: "الفجوات البحثية", directions: "أبحاث مستقبلية" },
    papersTitle: "الأوراق المختارة",
    finding: "النتيجة",
    method: "المنهج",
    gap: "الفجوة",
    citations: (n) => `${n} استشهاد`,
    readFrom: { abstract: "قُرئ: الملخص", pdf: "قُرئ: ملف PDF مفتوح", title: "قُرئ: العنوان فقط" },
    save: "حفظ",
    saved: "محفوظة",
    pdf: "PDF",
    references: "المراجع",
    copy: "نسخ",
    copied: "تم النسخ",
    aiNote: (p) => `كتبه الذكاء الاصطناعي (${p}) من الملخصات أعلاه. تحقق من الحقائق المهمة في الأوراق نفسها.`,
    listTitle: "عمليات البحث في الأدبيات",
    listEmpty: "لا توجد عمليات بحث بعد. ابدأ من مساعد البحث في لوحة التحكم.",
    open: "فتح",
    remove: "حذف",
    removeConfirm: "حذف عملية البحث هذه؟",
    status: { running: "قيد التشغيل", done: "مكتمل", failed: "فشل" },
    back: "أبحاثي",
  },
};
