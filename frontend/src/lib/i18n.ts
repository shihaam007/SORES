// UI text for every supported language. Add a key to `en` first; TypeScript then
// requires the same key in every other language.

export const LOCALES = ["en", "ar", "so"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "sores.locale";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function dirOf(locale: Locale): "ltr" | "rtl" {
  return locale === "ar" ? "rtl" : "ltr";
}

const en = {
  meta: {
    title: "SORES — Somali Researchers",
    description:
      "An AI platform that helps Somali researchers: papers, forms, analysis and a repository.",
  },
  language: {
    label: "Language",
  },
  common: {
    loading: "Loading…",
    error: "Something went wrong.",
    comingSoon: "Coming soon",
    phase: (n: number) => `Phase ${n}`,
  },
  home: {
    login: "Log in",
    startFree: "Start free",
    eyebrow: "Somali Researchers",
    title: "Simple research, accurate data, shared knowledge.",
    body: "Find papers with AI, build data-collection forms, get instant analysis, and publish your research in your university's repository. All in one place.",
    createAccount: "Create an account",
    loginToAccount: "Log in to your account",
  },
  authAside: {
    flow: "Question → papers → form → data → analysis → publication.",
    tagline: "All in one place. Simple research, accurate data, shared knowledge.",
  },
  login: {
    title: "Welcome back",
    subtitle: "Log in to your SORES account.",
    email: "Email",
    password: "Password",
    submit: "Log in",
    pending: "Logging in…",
    invalid: "Incorrect email or password.",
    noAccount: "Don't have an account?",
    signUp: "Sign up",
  },
  register: {
    title: "Create an account",
    subtitle: "It's free. Start your research today.",
    fullName: "Full name",
    email: "Email",
    password: "Password (at least 8 characters)",
    submit: "Sign up",
    pending: "Creating account…",
    emailTaken: "This email is already registered.",
    haveAccount: "Already have an account?",
    login: "Log in",
  },
  nav: {
    search: "Search (AI)",
    projects: "Projects",
    forms: "Forms",
    library: "Library",
    groups: "Groups",
    repository: "Repository",
    logout: "Log out",
  },
  roles: {
    student: "Student / Researcher",
    lecturer: "Lecturer",
    inst_admin: "University",
    super_admin: "Super Admin",
  },
  dashboard: {
    welcome: (name: string) => `Welcome, ${name}`,
    title: "What are you researching today?",
    inputLabel: "Research question",
    placeholder: "Ask a research question…",
    searchSoon: "The AI Research Assistant is being built in Phase 3",
    search: "Search",
    examples: [
      "What impact do droughts have on the education of Somali children?",
      "Mobile money adoption among small businesses in East Africa",
      "Rates of malnutrition among pregnant mothers in Mogadishu",
    ],
    modulesTitle: "SORES modules",
    modules: {
      research: { title: "AI Research Assistant", desc: "Papers, summaries, extraction table" },
      forms: { title: "Form Builder", desc: "Forms + link + QR code" },
      analysis: { title: "Auto-Analysis", desc: "Statistics, charts, AI report" },
      repository: { title: "Repository", desc: "University research" },
    },
  },
  pages: {
    projects: {
      title: "Projects",
      desc: "Research Workspace: saved papers, forms, analysis and drafts, for each project.",
    },
    forms: {
      title: "Forms",
      desc: "Form Builder: drag-and-drop, link + QR code, and the 500-response rule.",
    },
    library: {
      title: "Library",
      desc: "Papers you've saved, exportable to BibTeX/RIS.",
    },
    groups: {
      title: "Groups",
      desc: "Lecturer groups: join code, milestones and comments.",
    },
    repository: {
      title: "Repository",
      desc: "A searchable archive of research from Somali universities.",
    },
  },
};

export type Messages = typeof en;

const ar: Messages = {
  meta: {
    title: "SORES — الباحثون الصوماليون",
    description:
      "منصة ذكاء اصطناعي تساعد الباحثين الصوماليين: أوراق علمية، ونماذج، وتحليل، ومستودع للأبحاث.",
  },
  language: {
    label: "اللغة",
  },
  common: {
    loading: "جارٍ التحميل…",
    error: "حدث خطأ ما.",
    comingSoon: "قريبًا",
    phase: (n: number) => `المرحلة ${n}`,
  },
  home: {
    login: "تسجيل الدخول",
    startFree: "ابدأ مجانًا",
    eyebrow: "الباحثون الصوماليون",
    title: "بحث بسيط، بيانات دقيقة، ومعرفة مشتركة.",
    body: "ابحث عن الأوراق العلمية باستخدام الذكاء الاصطناعي، وأنشئ نماذج لجمع البيانات، واحصل على تحليل فوري، وانشر بحثك في مستودع جامعتك. كل ذلك في مكان واحد.",
    createAccount: "إنشاء حساب",
    loginToAccount: "سجّل الدخول إلى حسابك",
  },
  authAside: {
    flow: "سؤال ← أوراق علمية ← نموذج ← بيانات ← تحليل ← نشر.",
    tagline: "كل شيء في مكان واحد. بحث بسيط، بيانات دقيقة، ومعرفة مشتركة.",
  },
  login: {
    title: "مرحبًا بعودتك",
    subtitle: "سجّل الدخول إلى حسابك في SORES.",
    email: "البريد الإلكتروني",
    password: "كلمة المرور",
    submit: "تسجيل الدخول",
    pending: "جارٍ تسجيل الدخول…",
    invalid: "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    noAccount: "ليس لديك حساب؟",
    signUp: "أنشئ حسابًا",
  },
  register: {
    title: "إنشاء حساب",
    subtitle: "مجاني. ابدأ بحثك اليوم.",
    fullName: "الاسم الكامل",
    email: "البريد الإلكتروني",
    password: "كلمة المرور (8 أحرف على الأقل)",
    submit: "إنشاء حساب",
    pending: "جارٍ إنشاء الحساب…",
    emailTaken: "هذا البريد الإلكتروني مسجّل بالفعل.",
    haveAccount: "لديك حساب بالفعل؟",
    login: "تسجيل الدخول",
  },
  nav: {
    search: "البحث الذكي",
    projects: "المشاريع",
    forms: "النماذج",
    library: "المكتبة",
    groups: "المجموعات",
    repository: "المستودع",
    logout: "تسجيل الخروج",
  },
  roles: {
    student: "طالب / باحث",
    lecturer: "محاضر",
    inst_admin: "جامعة",
    super_admin: "مسؤول عام",
  },
  dashboard: {
    welcome: (name: string) => `مرحبًا، ${name}`,
    title: "ما الذي تبحث فيه اليوم؟",
    inputLabel: "سؤال البحث",
    placeholder: "اطرح سؤالًا بحثيًا…",
    searchSoon: "يجري بناء مساعد البحث الذكي في المرحلة 3",
    search: "بحث",
    examples: [
      "ما أثر موجات الجفاف على تعليم الأطفال الصوماليين؟",
      "انتشار المال عبر الهاتف المحمول بين الشركات الصغيرة في شرق أفريقيا",
      "معدلات سوء التغذية لدى الأمهات الحوامل في مقديشو",
    ],
    modulesTitle: "أقسام SORES",
    modules: {
      research: { title: "مساعد البحث الذكي", desc: "أوراق علمية، وملخصات، وجدول استخلاص" },
      forms: { title: "منشئ النماذج", desc: "نماذج + رابط + رمز QR" },
      analysis: { title: "التحليل التلقائي", desc: "إحصاءات، ورسوم بيانية، وتقرير بالذكاء الاصطناعي" },
      repository: { title: "المستودع", desc: "أبحاث الجامعات" },
    },
  },
  pages: {
    projects: {
      title: "المشاريع",
      desc: "مساحة عمل البحث: الأوراق المحفوظة والنماذج والتحليلات والمسودات لكل مشروع.",
    },
    forms: {
      title: "النماذج",
      desc: "منشئ النماذج: سحب وإفلات، ورابط + رمز QR، وحدّ 500 استجابة.",
    },
    library: {
      title: "المكتبة",
      desc: "الأوراق العلمية التي حفظتها، مع إمكانية تصديرها بصيغة BibTeX/RIS.",
    },
    groups: {
      title: "المجموعات",
      desc: "مجموعات المحاضرين: رمز الانضمام، والمراحل الرئيسية، والتعليقات.",
    },
    repository: {
      title: "المستودع",
      desc: "أرشيف قابل للبحث لأبحاث الجامعات الصومالية.",
    },
  },
};

const so: Messages = {
  meta: {
    title: "SORES — Somali Researchers",
    description:
      "Madal AI ah oo caawisa cilmi-baarayaasha Soomaaliyeed: papers, foomam, falanqayn iyo repository.",
  },
  language: {
    label: "Luqadda",
  },
  common: {
    loading: "Waa la soo rarayaa…",
    error: "Khalad ayaa dhacay.",
    comingSoon: "Dhawaan",
    phase: (n: number) => `Marxaladda ${n}`,
  },
  home: {
    login: "Gal",
    startFree: "Bilow bilaash",
    eyebrow: "Somali Researchers",
    title: "Cilmi-baaris fudud, xog sax ah, aqoon la wadaago.",
    body: "Raadi papers adigoo AI isticmaalaya, samee foomam xog-ururin, hel falanqayn toos ah, kuna daabac cilmi-baaristaada repository-ga jaamacadda. Dhammaan hal meel.",
    createAccount: "Samee akoon",
    loginToAccount: "Gal akoonkaaga",
  },
  authAside: {
    flow: "Su'aal → papers → foom → xog → falanqayn → daabacaad.",
    tagline: "Dhammaan hal meel. Cilmi-baaris fudud, xog sax ah, aqoon la wadaago.",
  },
  login: {
    title: "Ku soo dhawoow",
    subtitle: "Gal akoonkaaga SORES.",
    email: "Email",
    password: "Password",
    submit: "Gal",
    pending: "Waa la galayaa…",
    invalid: "Email-ka ama password-ka waa khalad.",
    noAccount: "Akoon ma lihid?",
    signUp: "Is-diiwaangeli",
  },
  register: {
    title: "Samee akoon",
    subtitle: "Bilaash ah. Ku bilow cilmi-baaristaada maanta.",
    fullName: "Magaca oo buuxa",
    email: "Email",
    password: "Password (ugu yaraan 8 xaraf)",
    submit: "Is-diiwaangeli",
    pending: "Waa la abuurayaa…",
    emailTaken: "Email-kan horey ayaa loo diiwaangeliyay.",
    haveAccount: "Akoon ma leedahay?",
    login: "Gal",
  },
  nav: {
    search: "Raadin (AI)",
    projects: "Mashaariic",
    forms: "Foomam",
    library: "Maktabad",
    groups: "Kooxo",
    repository: "Repository",
    logout: "Ka bax",
  },
  roles: {
    student: "Arday / Cilmi-baare",
    lecturer: "Macallin",
    inst_admin: "Jaamacad",
    super_admin: "Super Admin",
  },
  dashboard: {
    welcome: (name: string) => `Ku soo dhawoow, ${name}`,
    title: "Maxaad maanta cilmi-baaraysaa?",
    inputLabel: "Su'aal cilmi-baaris",
    placeholder: "Weydii su'aal cilmi-baaris…",
    searchSoon: "AI Research Assistant waxaa la dhisayaa Marxaladda 3",
    search: "Raadi",
    examples: [
      "Waa maxay saameynta abaaraha ku leeyihiin waxbarashada carruurta Soomaaliyeed?",
      "Mobile money adoption among small businesses in East Africa",
      "Heerka nafaqo-darrada hooyooyinka uurka leh ee Muqdisho",
    ],
    modulesTitle: "Qaybaha SORES",
    modules: {
      research: { title: "AI Research Assistant", desc: "Papers, soo koobid, extraction table" },
      forms: { title: "Form Builder", desc: "Foomam + link + QR code" },
      analysis: { title: "Auto-Analysis", desc: "Tirakoob, jaantusyo, warbixin AI" },
      repository: { title: "Repository", desc: "Cilmi-baarisyada jaamacadaha" },
    },
  },
  pages: {
    projects: {
      title: "Mashaariic",
      desc: "Research Workspace: papers la kaydiyay, foomam, falanqayn iyo qabyo-qoraallo, mashruuc kasta.",
    },
    forms: {
      title: "Foomam",
      desc: "Form Builder: drag-and-drop, link + QR code, iyo xeerka 500-ka jawaab.",
    },
    library: {
      title: "Maktabad",
      desc: "Papers-ka aad kaydisay, oo la dhoofin karo BibTeX/RIS.",
    },
    groups: {
      title: "Kooxo",
      desc: "Kooxaha macallinka: join code, milestones iyo faallooyin.",
    },
    repository: {
      title: "Repository",
      desc: "Kaydka cilmi-baarisyada jaamacadaha Soomaaliyeed, oo la raadin karo.",
    },
  },
};

export const MESSAGES: Record<Locale, Messages> = { en, ar, so };
