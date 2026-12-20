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
    title: "SORES — AI research assistant",
    description:
      "SORES helps researchers find papers, summarise them and extract data — with a source for every answer.",
  },
  language: {
    label: "Language",
  },
  common: {
    loading: "Loading…",
    error: "Something went wrong.",
    comingSoon: "Coming soon",
    phase: (n: number) => `Phase ${n}`,
    openMenu: "Open menu",
    closeMenu: "Close menu",
  },
  landingNav: {
    useCases: "Use cases",
    principles: "Principles",
    impact: "Impact",
    contact: "Contact",
    signIn: "Sign in",
    signUp: "Sign up",
  },
  hero: {
    badgeNew: "New",
    badgeText: "Extraction tables",
    titleLine1: "Rigorous research,",
    titleLine2: "without the busywork.",
    subtitle:
      "Ask a question. SORES finds the papers, summarises them and extracts the data — with a source for every answer.",
    signUp: "Sign up",
    contact: "Contact",
    trusted: (n: string) => `Trusted by ${n} researchers`,
  },
  useCases: {
    title: "Built for every field",
    subtitle: "The kinds of questions researchers bring to SORES.",
    tablistLabel: "Fields",
    tabs: {
      health: {
        label: "Health",
        cards: [
          { title: "Maternal health", question: "What factors reduce maternal mortality in rural Somalia?" },
          { title: "Disease outbreaks", question: "How effective are oral cholera vaccination campaigns in East Africa?" },
          { title: "Nutrition", question: "What interventions reduce child malnutrition after droughts?" },
        ],
      },
      education: {
        label: "Education",
        cards: [
          { title: "Access to school", question: "How does drought affect school attendance for Somali children?" },
          {
            title: "Teaching quality",
            question: "What teacher-training approaches improve learning outcomes in low-income countries?",
          },
          { title: "Girls' education", question: "Which programmes keep girls in secondary school in the Horn of Africa?" },
        ],
      },
      business: {
        label: "Business",
        cards: [
          { title: "Mobile money", question: "How has mobile money changed small-business growth in East Africa?" },
          { title: "Remittances", question: "What role do diaspora remittances play in household investment?" },
          { title: "Livestock trade", question: "What drives livestock export prices in the Horn of Africa?" },
        ],
      },
      public: {
        label: "Public sector",
        cards: [
          { title: "Governance", question: "How do local councils improve public service delivery?" },
          { title: "Climate resilience", question: "Which early-warning systems reduce drought losses for pastoralists?" },
          { title: "Urban planning", question: "How does rapid urbanisation affect housing in Mogadishu?" },
        ],
      },
    },
  },
  principles: {
    title: "Three principles",
    subtitle: "How SORES approaches every question.",
    items: [
      {
        name: "Systematic",
        body: "Every search follows the same clear steps, so your results can be repeated and reviewed.",
      },
      {
        name: "Transparent",
        body: "Every answer links to the exact passage it came from. You can always check the source.",
      },
      {
        name: "Unbounded",
        body: "Search hundreds of papers at once, in any field, in English, Arabic or Somali.",
      },
    ],
  },
  impact: {
    title: "Research, accelerated",
    stats: [
      { value: "75%", label: "faster literature reviews" },
      { value: "500+", label: "papers analysed in a single search" },
      { value: "3", label: "languages: English, Arabic and Somali" },
    ],
  },
  testimonial: {
    quote:
      "SORES turned weeks of reading into an afternoon. My students now spend their time on analysis, not on searching.",
    attribution: "Lecturer, Faculty of Health Sciences",
  },
  footer: {
    tagline: "AI research assistant for Somali researchers.",
    contactTitle: "Contact",
    contactBody: "Questions, partnerships or a plan for your university? We'd love to hear from you.",
    rights: (year: number) => `© ${year} SORES. All rights reserved.`,
    terms: "Terms",
    privacy: "Privacy",
  },
  auth: {
    signInTitle: "Sign in to SORES",
    signInSubtitle: "Welcome back. Pick up where you left off.",
    signUpTitle: "Create your account",
    signUpSubtitle: "Free to start. Your research, in one place.",
    google: "Continue with Google",
    github: "Continue with GitHub",
    oauthSoon: (provider: string) => `Sign-in with ${provider} is coming soon. Please use your email for now.`,
    or: "or",
    fullName: "Full name",
    email: "Email",
    password: "Password",
    passwordHint: "Password (at least 8 characters)",
    signInSubmit: "Sign in",
    signInPending: "Signing in…",
    signUpSubmit: "Create account",
    signUpPending: "Creating account…",
    invalid: "Incorrect email or password.",
    emailTaken: "This email is already registered.",
    noAccount: "New to SORES?",
    signUpLink: "Create an account",
    haveAccount: "Already have an account?",
    signInLink: "Sign in",
    legal: "By continuing, you agree to the {terms} and {privacy}.",
    terms: "Terms of Service",
    privacy: "Privacy Policy",
  },
  legalPages: {
    termsTitle: "Terms of Service",
    privacyTitle: "Privacy Policy",
    body: "This page is being prepared and will be published before launch.",
    back: "Back to home",
  },
  appNav: {
    newSearch: "New search",
    projects: "Projects",
    saved: "Saved papers",
    settings: "Settings",
    logout: "Log out",
    admin: "Admin",
  },
  admin: {
    title: "Admin dashboard",
    totalUsers: "Total users",
    activeUsers: "Active users",
    students: "Students",
    lecturers: "Lecturers",
    institutions: "Institutions",
    superAdmins: "Super admins",
    signups: "Sign-ups, last 30 days",
    signupsChart: "Sign-ups per day, last 30 days",
    users: "Users",
    search: "Search",
    searchPlaceholder: "Name or email",
    role: "Role",
    allRoles: "All",
    name: "Name",
    email: "Email",
    status: "Status",
    joined: "Joined",
    active: "Active",
    disabled: "Disabled",
    noUsers: "No users found.",
  },
  roles: {
    student: "Student",
    researcher: "Independent researcher",
    lecturer: "Lecturer",
    inst_admin: "University",
    super_admin: "Super Admin",
  },
  search: {
    welcome: (name: string) => `Welcome, ${name}`,
    title: "What are you researching today?",
    inputLabel: "Research question",
    placeholder: "Ask a research question…",
    submit: "Search",
    examplesLabel: "Try an example",
    examples: [
      "How does drought affect school attendance for Somali children?",
      "Mobile money adoption among small businesses in East Africa",
      "Rates of malnutrition among pregnant mothers in Mogadishu",
    ],
    upload: "Upload PDF",
    uploadNote: (name: string) => `"${name}" is ready. Chatting with your PDFs arrives in Phase 3.`,
  },
  results: {
    sampleBanner:
      "Example results. Live AI search arrives in Phase 3 — these sample papers show how your results will look.",
    question: "Question",
    answerTitle: "Synthesised answer",
    sourcesHint: "Select a citation number to see the exact quote from the paper.",
    citationLabel: (n: number) => `Show source ${n}`,
    source: "Source",
    close: "Close",
    papers: (n: number) => `${n} papers`,
    columns: {
      title: "Paper title",
      authors: "Authors",
      year: "Year",
      summary: "Summary",
      findings: "Key findings",
      citations: "Citations",
    },
    addColumn: "Add column",
    columnName: "Column name",
    columnPlaceholder: "e.g. Sample size",
    add: "Add",
    cancel: "Cancel",
    pendingExtraction: "Extracted when AI search launches",
    removeColumn: (name: string) => `Remove column ${name}`,
    showQuote: "Show source quote",
    hideQuote: "Hide source quote",
    exportCsv: "Export CSV",
    exportPdf: "Export PDF",
  },
  projectsPage: {
    title: "Projects",
    emptyTitle: "No projects yet",
    emptyBody:
      "Projects keep your searches, papers and tables together. Saving projects arrives in Phase 3.",
    cta: "Start a search",
  },
  savedPage: {
    title: "Saved papers",
    emptyTitle: "No saved papers yet",
    emptyBody: "Papers you save from your searches will appear here, ready to export to BibTeX or RIS.",
    cta: "Start a search",
  },
  settingsPage: {
    title: "Settings",
    profile: "Profile",
    name: "Name",
    email: "Email",
    role: "Role",
    language: "Language",
    languageHint: "Choose the language for SORES. Your choice is saved to your account.",
    account: "Account",
  },
  pages: {
    forms: {
      title: "Forms",
      desc: "Form Builder: drag-and-drop, link + QR code, and the 500-response rule.",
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
    title: "SORES — مساعد البحث بالذكاء الاصطناعي",
    description:
      "تساعد SORES الباحثين على العثور على الأوراق العلمية وتلخيصها واستخلاص بياناتها — مع مصدر لكل إجابة.",
  },
  language: {
    label: "اللغة",
  },
  common: {
    loading: "جارٍ التحميل…",
    error: "حدث خطأ ما.",
    comingSoon: "قريبًا",
    phase: (n: number) => `المرحلة ${n}`,
    openMenu: "فتح القائمة",
    closeMenu: "إغلاق القائمة",
  },
  landingNav: {
    useCases: "حالات الاستخدام",
    principles: "المبادئ",
    impact: "الأثر",
    contact: "تواصل معنا",
    signIn: "تسجيل الدخول",
    signUp: "إنشاء حساب",
  },
  hero: {
    badgeNew: "جديد",
    badgeText: "جداول الاستخلاص",
    titleLine1: "بحث علمي دقيق،",
    titleLine2: "من دون عناء.",
    subtitle:
      "اطرح سؤالًا، وستجد SORES الأوراق العلمية وتلخّصها وتستخلص بياناتها — مع مصدر لكل إجابة.",
    signUp: "إنشاء حساب",
    contact: "تواصل معنا",
    trusted: (n: string) => `يثق بها ${n} باحث`,
  },
  useCases: {
    title: "مصمَّم لكل المجالات",
    subtitle: "نوع الأسئلة التي يطرحها الباحثون على SORES.",
    tablistLabel: "المجالات",
    tabs: {
      health: {
        label: "الصحة",
        cards: [
          { title: "صحة الأمهات", question: "ما العوامل التي تقلل وفيات الأمهات في المناطق الريفية بالصومال؟" },
          { title: "تفشي الأمراض", question: "ما مدى فعالية حملات التطعيم الفموي ضد الكوليرا في شرق أفريقيا؟" },
          { title: "التغذية", question: "ما التدخلات التي تقلل سوء تغذية الأطفال بعد موجات الجفاف؟" },
        ],
      },
      education: {
        label: "التعليم",
        cards: [
          { title: "الوصول إلى المدارس", question: "كيف يؤثر الجفاف على الحضور المدرسي للأطفال الصوماليين؟" },
          {
            title: "جودة التعليم",
            question: "ما أساليب تدريب المعلمين التي تحسّن نتائج التعلم في البلدان منخفضة الدخل؟",
          },
          { title: "تعليم الفتيات", question: "ما البرامج التي تُبقي الفتيات في المدارس الثانوية في القرن الأفريقي؟" },
        ],
      },
      business: {
        label: "الأعمال",
        cards: [
          {
            title: "المال عبر الهاتف المحمول",
            question: "كيف غيّر المال عبر الهاتف المحمول نمو الشركات الصغيرة في شرق أفريقيا؟",
          },
          { title: "التحويلات المالية", question: "ما دور تحويلات المغتربين في استثمارات الأسر؟" },
          { title: "تجارة المواشي", question: "ما الذي يحدد أسعار تصدير المواشي في القرن الأفريقي؟" },
        ],
      },
      public: {
        label: "القطاع العام",
        cards: [
          { title: "الحوكمة", question: "كيف تحسّن المجالس المحلية تقديم الخدمات العامة؟" },
          { title: "الصمود المناخي", question: "ما أنظمة الإنذار المبكر التي تقلل خسائر الرعاة من الجفاف؟" },
          { title: "التخطيط الحضري", question: "كيف يؤثر التحضر السريع على الإسكان في مقديشو؟" },
        ],
      },
    },
  },
  principles: {
    title: "ثلاثة مبادئ",
    subtitle: "كيف تتعامل SORES مع كل سؤال.",
    items: [
      { name: "منهجي", body: "يتبع كل بحث الخطوات الواضحة نفسها، بحيث يمكن تكرار نتائجك ومراجعتها." },
      { name: "شفاف", body: "ترتبط كل إجابة بالمقطع الذي جاءت منه تمامًا، فيمكنك دائمًا التحقق من المصدر." },
      {
        name: "بلا حدود",
        body: "ابحث في مئات الأوراق العلمية دفعة واحدة، في أي مجال، بالعربية أو الإنجليزية أو الصومالية.",
      },
    ],
  },
  impact: {
    title: "بحث أسرع",
    stats: [
      { value: "75%", label: "أسرع في مراجعة الأدبيات" },
      { value: "500+", label: "ورقة علمية تُحلَّل في بحث واحد" },
      { value: "3", label: "لغات: العربية والإنجليزية والصومالية" },
    ],
  },
  testimonial: {
    quote: "حوّلت SORES أسابيع من القراءة إلى ساعات قليلة. أصبح طلابي يقضون وقتهم في التحليل لا في البحث.",
    attribution: "محاضر، كلية العلوم الصحية",
  },
  footer: {
    tagline: "مساعد بحث بالذكاء الاصطناعي للباحثين الصوماليين.",
    contactTitle: "تواصل معنا",
    contactBody: "لديك أسئلة أو فرص شراكة أو خطة لجامعتك؟ يسعدنا أن نسمع منك.",
    rights: (year: number) => `© ${year} SORES. جميع الحقوق محفوظة.`,
    terms: "الشروط",
    privacy: "الخصوصية",
  },
  auth: {
    signInTitle: "سجّل الدخول إلى SORES",
    signInSubtitle: "مرحبًا بعودتك. تابع من حيث توقفت.",
    signUpTitle: "أنشئ حسابك",
    signUpSubtitle: "ابدأ مجانًا. أبحاثك كلها في مكان واحد.",
    google: "المتابعة باستخدام Google",
    github: "المتابعة باستخدام GitHub",
    oauthSoon: (provider: string) =>
      `سيتوفر تسجيل الدخول عبر ${provider} قريبًا. يُرجى استخدام بريدك الإلكتروني حاليًا.`,
    or: "أو",
    fullName: "الاسم الكامل",
    email: "البريد الإلكتروني",
    password: "كلمة المرور",
    passwordHint: "كلمة المرور (8 أحرف على الأقل)",
    signInSubmit: "تسجيل الدخول",
    signInPending: "جارٍ تسجيل الدخول…",
    signUpSubmit: "إنشاء الحساب",
    signUpPending: "جارٍ إنشاء الحساب…",
    invalid: "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    emailTaken: "هذا البريد الإلكتروني مسجّل بالفعل.",
    noAccount: "جديد على SORES؟",
    signUpLink: "أنشئ حسابًا",
    haveAccount: "لديك حساب بالفعل؟",
    signInLink: "سجّل الدخول",
    legal: "بالمتابعة، فإنك توافق على {terms} و{privacy}.",
    terms: "شروط الخدمة",
    privacy: "سياسة الخصوصية",
  },
  legalPages: {
    termsTitle: "شروط الخدمة",
    privacyTitle: "سياسة الخصوصية",
    body: "يجري إعداد هذه الصفحة وستُنشر قبل الإطلاق.",
    back: "العودة إلى الصفحة الرئيسية",
  },
  appNav: {
    newSearch: "بحث جديد",
    projects: "المشاريع",
    saved: "الأوراق المحفوظة",
    settings: "الإعدادات",
    logout: "تسجيل الخروج",
    admin: "الإدارة",
  },
  admin: {
    title: "لوحة الإدارة",
    totalUsers: "إجمالي المستخدمين",
    activeUsers: "المستخدمون النشطون",
    students: "الطلاب",
    lecturers: "المحاضرون",
    institutions: "المؤسسات",
    superAdmins: "المسؤولون العامّون",
    signups: "التسجيلات خلال آخر 30 يومًا",
    signupsChart: "التسجيلات اليومية خلال آخر 30 يومًا",
    users: "المستخدمون",
    search: "بحث",
    searchPlaceholder: "الاسم أو البريد الإلكتروني",
    role: "الدور",
    allRoles: "الكل",
    name: "الاسم",
    email: "البريد الإلكتروني",
    status: "الحالة",
    joined: "تاريخ الانضمام",
    active: "نشط",
    disabled: "معطّل",
    noUsers: "لم يتم العثور على مستخدمين.",
  },
  roles: {
    student: "طالب",
    researcher: "باحث مستقل",
    lecturer: "محاضر",
    inst_admin: "جامعة",
    super_admin: "مسؤول عام",
  },
  search: {
    welcome: (name: string) => `مرحبًا، ${name}`,
    title: "ما الذي تبحث فيه اليوم؟",
    inputLabel: "سؤال البحث",
    placeholder: "اطرح سؤالًا بحثيًا…",
    submit: "بحث",
    examplesLabel: "جرّب مثالًا",
    examples: [
      "كيف يؤثر الجفاف على الحضور المدرسي للأطفال الصوماليين؟",
      "انتشار المال عبر الهاتف المحمول بين الشركات الصغيرة في شرق أفريقيا",
      "معدلات سوء التغذية لدى الأمهات الحوامل في مقديشو",
    ],
    upload: "رفع ملف PDF",
    uploadNote: (name: string) => `الملف "${name}" جاهز. ستتوفر المحادثة مع ملفات PDF في المرحلة 3.`,
  },
  results: {
    sampleBanner:
      "نتائج توضيحية. سيتوفر البحث الذكي المباشر في المرحلة 3 — توضح هذه الأوراق النموذجية شكل نتائجك.",
    question: "السؤال",
    answerTitle: "الإجابة المُجمَّعة",
    sourcesHint: "اختر رقم الاستشهاد لرؤية الاقتباس الدقيق من الورقة.",
    citationLabel: (n: number) => `عرض المصدر ${n}`,
    source: "المصدر",
    close: "إغلاق",
    papers: (n: number) => `${n} أوراق علمية`,
    columns: {
      title: "عنوان الورقة",
      authors: "المؤلفون",
      year: "السنة",
      summary: "الملخص",
      findings: "النتائج الرئيسية",
      citations: "الاستشهادات",
    },
    addColumn: "إضافة عمود",
    columnName: "اسم العمود",
    columnPlaceholder: "مثال: حجم العينة",
    add: "إضافة",
    cancel: "إلغاء",
    pendingExtraction: "يُستخلص عند إطلاق البحث الذكي",
    removeColumn: (name: string) => `حذف العمود ${name}`,
    showQuote: "عرض الاقتباس",
    hideQuote: "إخفاء الاقتباس",
    exportCsv: "تصدير CSV",
    exportPdf: "تصدير PDF",
  },
  projectsPage: {
    title: "المشاريع",
    emptyTitle: "لا توجد مشاريع بعد",
    emptyBody: "تجمع المشاريع عمليات البحث والأوراق والجداول في مكان واحد. سيتوفر حفظ المشاريع في المرحلة 3.",
    cta: "ابدأ بحثًا",
  },
  savedPage: {
    title: "الأوراق المحفوظة",
    emptyTitle: "لا توجد أوراق محفوظة بعد",
    emptyBody: "ستظهر هنا الأوراق التي تحفظها من عمليات البحث، جاهزة للتصدير بصيغة BibTeX أو RIS.",
    cta: "ابدأ بحثًا",
  },
  settingsPage: {
    title: "الإعدادات",
    profile: "الملف الشخصي",
    name: "الاسم",
    email: "البريد الإلكتروني",
    role: "الدور",
    language: "اللغة",
    languageHint: "اختر لغة SORES. يُحفظ اختيارك في حسابك.",
    account: "الحساب",
  },
  pages: {
    forms: {
      title: "النماذج",
      desc: "منشئ النماذج: سحب وإفلات، ورابط + رمز QR، وحدّ 500 استجابة.",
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
    title: "SORES — Kaaliyaha cilmi-baarista AI",
    description:
      "SORES waxay cilmi-baarayaasha ka caawisaa helidda papers-ka, soo koobiddooda iyo soo saaridda xogta — jawaab kasta isheeda ayay leedahay.",
  },
  language: {
    label: "Luqadda",
  },
  common: {
    loading: "Waa la soo rarayaa…",
    error: "Khalad ayaa dhacay.",
    comingSoon: "Dhawaan",
    phase: (n: number) => `Marxaladda ${n}`,
    openMenu: "Fur menu-ga",
    closeMenu: "Xir menu-ga",
  },
  landingNav: {
    useCases: "Isticmaalka",
    principles: "Mabaadi'da",
    impact: "Saameynta",
    contact: "Xiriir",
    signIn: "Gal",
    signUp: "Is-diiwaangeli",
  },
  hero: {
    badgeNew: "Cusub",
    badgeText: "Jadwalada soo saarista xogta",
    titleLine1: "Cilmi-baaris tayo leh,",
    titleLine2: "shaqo badan la'aan.",
    subtitle:
      "Weydii su'aal. SORES ayaa helaysa papers-ka, soo koobaysa, kana soo saaraysa xogta — jawaab kasta isheeda ayay leedahay.",
    signUp: "Is-diiwaangeli",
    contact: "Nala soo xiriir",
    trusted: (n: string) => `${n} cilmi-baare ayaa ku kalsoon`,
  },
  useCases: {
    title: "Loogu talagalay qayb kasta",
    subtitle: "Noocyada su'aalaha cilmi-baarayaashu u keenaan SORES.",
    tablistLabel: "Qaybaha",
    tabs: {
      health: {
        label: "Caafimaad",
        cards: [
          {
            title: "Caafimaadka hooyada",
            question: "Waa maxay arrimaha yareeya dhimashada hooyooyinka ee miyiga Soomaaliya?",
          },
          {
            title: "Faafitaanka cudurrada",
            question: "Intee in le'eg ayay waxtar leeyihiin ololaha tallaalka afka ee daacuunka ee Bariga Afrika?",
          },
          { title: "Nafaqo", question: "Waa maxay waxqabadyada yareeya nafaqo-darrada carruurta abaaraha kadib?" },
        ],
      },
      education: {
        label: "Waxbarasho",
        cards: [
          {
            title: "Helitaanka iskuulka",
            question: "Sidee abaartu u saameysaa imaanshaha iskuulka ee carruurta Soomaaliyeed?",
          },
          {
            title: "Tayada waxbarashada",
            question:
              "Waa maxay hababka tababarka macallimiinta ee horumariya natiijooyinka waxbarashada ee dalalka dakhligoodu hooseeyo?",
          },
          {
            title: "Waxbarashada gabdhaha",
            question: "Barnaamijyadee ayaa gabdhaha ku haya dugsiyada sare ee Geeska Afrika?",
          },
        ],
      },
      business: {
        label: "Ganacsi",
        cards: [
          {
            title: "Lacagta mobilada",
            question: "Sidee lacagta mobilada u beddeshay koritaanka ganacsiyada yaryar ee Bariga Afrika?",
          },
          { title: "Xawaaladaha", question: "Waa maxay doorka xawaaladaha qurbajoogta ee maalgashiga qoysaska?" },
          { title: "Ganacsiga xoolaha", question: "Maxaa go'aamiya qiimaha dhoofinta xoolaha ee Geeska Afrika?" },
        ],
      },
      public: {
        label: "Waaxda dadweynaha",
        cards: [
          { title: "Maamul wanaag", question: "Sidee golayaasha deegaanku u horumariyaan bixinta adeegyada dadweynaha?" },
          {
            title: "Adkeysiga cimilada",
            question: "Nidaamyadee digniinta hore ayaa yareeya khasaaraha abaaraha ee xoolo-dhaqatada?",
          },
          {
            title: "Qorsheynta magaalooyinka",
            question: "Sidee magaalo-galka degdegga ahi u saameeyaa guryaha Muqdisho?",
          },
        ],
      },
    },
  },
  principles: {
    title: "Saddex mabaadi'",
    subtitle: "Sida SORES ay u wajahdo su'aal kasta.",
    items: [
      {
        name: "Habaysan",
        body: "Raadin kastaa waxay raacdaa tallaabooyin isku mid ah oo cad, si natiijooyinkaaga dib loogu celin karo loona dib-u-eegi karo.",
      },
      {
        name: "Daah-furan",
        body: "Jawaab kastaa waxay ku xiran tahay qoraalka saxda ah ee ay ka timid. Had iyo jeer waad hubin kartaa isha.",
      },
      {
        name: "Xad la'aan",
        body: "Ka raadi boqollaal papers hal mar, qayb kasta, af Ingiriis, Carabi ama Soomaali.",
      },
    ],
  },
  impact: {
    title: "Cilmi-baaris la dardargeliyay",
    stats: [
      { value: "75%", label: "dib-u-eegis suugaaneed oo ka dhakhso badan" },
      { value: "500+", label: "papers lagu falanqeeyo hal raadin" },
      { value: "3", label: "luqadood: Ingiriis, Carabi iyo Soomaali" },
    ],
  },
  testimonial: {
    quote:
      "SORES waxay toddobaadyo akhris ah u beddeshay hal galab. Ardaydayda hadda waqtigooda waxay galiyaan falanqaynta, ma aha raadinta.",
    attribution: "Macallin, Kulliyadda Cilmiga Caafimaadka",
  },
  footer: {
    tagline: "Kaaliye cilmi-baaris AI ah oo loogu talagalay cilmi-baarayaasha Soomaaliyeed.",
    contactTitle: "Nala soo xiriir",
    contactBody: "Su'aalo, iskaashi ama qorshe jaamacaddaada ah? Waan jeclaan lahayn inaan kaa maqalno.",
    rights: (year: number) => `© ${year} SORES. Xuquuqda oo dhan way dhowran tahay.`,
    terms: "Shuruudaha",
    privacy: "Xogta gaarka ah",
  },
  auth: {
    signInTitle: "Gal SORES",
    signInSubtitle: "Ku soo dhawoow mar kale. Ka sii wad meeshii aad joogtay.",
    signUpTitle: "Samee akoonkaaga",
    signUpSubtitle: "Bilaash ku bilow. Cilmi-baaristaada oo dhan hal meel.",
    google: "Ku sii wad Google",
    github: "Ku sii wad GitHub",
    oauthSoon: (provider: string) => `Ku galitaanka ${provider} dhawaan ayuu imanayaa. Hadda fadlan isticmaal email-kaaga.`,
    or: "ama",
    fullName: "Magaca oo buuxa",
    email: "Email",
    password: "Password",
    passwordHint: "Password (ugu yaraan 8 xaraf)",
    signInSubmit: "Gal",
    signInPending: "Waa la galayaa…",
    signUpSubmit: "Samee akoon",
    signUpPending: "Waa la abuurayaa…",
    invalid: "Email-ka ama password-ka waa khalad.",
    emailTaken: "Email-kan horey ayaa loo diiwaangeliyay.",
    noAccount: "Ku cusub SORES?",
    signUpLink: "Samee akoon",
    haveAccount: "Akoon ma leedahay?",
    signInLink: "Gal",
    legal: "Markaad sii wadato, waxaad aqbashay {terms} iyo {privacy}.",
    terms: "Shuruudaha Adeegga",
    privacy: "Siyaasadda Xogta Gaarka ah",
  },
  legalPages: {
    termsTitle: "Shuruudaha Adeegga",
    privacyTitle: "Siyaasadda Xogta Gaarka ah",
    body: "Boggan waa la diyaarinayaa, waxaana la daabici doonaa ka hor bilowga.",
    back: "Ku noqo bogga hore",
  },
  appNav: {
    newSearch: "Raadin cusub",
    projects: "Mashaariic",
    saved: "Papers la kaydiyay",
    settings: "Dejinta",
    logout: "Ka bax",
    admin: "Maamulka",
  },
  admin: {
    title: "Dashboard-ka maamulka",
    totalUsers: "Isticmaalayaasha oo dhan",
    activeUsers: "Isticmaalayaasha firfircoon",
    students: "Ardayda",
    lecturers: "Macallimiinta",
    institutions: "Hay'adaha",
    superAdmins: "Super admin-yada",
    signups: "Is-diiwaangelinta, 30-kii maalmood ee u dambeeyay",
    signupsChart: "Is-diiwaangelinta maalin kasta, 30-kii maalmood ee u dambeeyay",
    users: "Isticmaalayaasha",
    search: "Raadi",
    searchPlaceholder: "Magac ama email",
    role: "Doorka",
    allRoles: "Dhammaan",
    name: "Magaca",
    email: "Email",
    status: "Xaaladda",
    joined: "Ku biiray",
    active: "Firfircoon",
    disabled: "La joojiyay",
    noUsers: "Isticmaale lama helin.",
  },
  roles: {
    student: "Arday",
    researcher: "Cilmi-baare madax-bannaan",
    lecturer: "Macallin",
    inst_admin: "Jaamacad",
    super_admin: "Super Admin",
  },
  search: {
    welcome: (name: string) => `Ku soo dhawoow, ${name}`,
    title: "Maxaad maanta cilmi-baaraysaa?",
    inputLabel: "Su'aal cilmi-baaris",
    placeholder: "Weydii su'aal cilmi-baaris…",
    submit: "Raadi",
    examplesLabel: "Isku day tusaale",
    examples: [
      "Sidee abaartu u saameysaa imaanshaha iskuulka ee carruurta Soomaaliyeed?",
      "Mobile money adoption among small businesses in East Africa",
      "Heerka nafaqo-darrada hooyooyinka uurka leh ee Muqdisho",
    ],
    upload: "Soo geli PDF",
    uploadNote: (name: string) => `"${name}" waa diyaar. La sheekaysiga PDF-yadaada wuxuu imanayaa Marxaladda 3.`,
  },
  results: {
    sampleBanner:
      "Natiijooyin tusaale ah. Raadinta AI ee tooska ah waxay imanaysaa Marxaladda 3 — papers-kan tusaalaha ahi waxay muujinayaan sida natiijooyinkaagu u ekaan doonaan.",
    question: "Su'aasha",
    answerTitle: "Jawaabta la isku duubay",
    sourcesHint: "Dooro lambarka tixraaca si aad u aragto qoraalka saxda ah ee paper-ka.",
    citationLabel: (n: number) => `Muuji isha ${n}`,
    source: "Isha",
    close: "Xir",
    papers: (n: number) => `${n} papers`,
    columns: {
      title: "Cinwaanka paper-ka",
      authors: "Qorayaasha",
      year: "Sannadka",
      summary: "Soo koobid",
      findings: "Natiijooyinka muhiimka ah",
      citations: "Tixraacyada",
    },
    addColumn: "Ku dar tiir",
    columnName: "Magaca tiirka",
    columnPlaceholder: "tusaale: Tirada muunadda",
    add: "Ku dar",
    cancel: "Jooji",
    pendingExtraction: "Waa la soo saari doonaa marka raadinta AI la furo",
    removeColumn: (name: string) => `Ka saar tiirka ${name}`,
    showQuote: "Muuji qoraalka isha",
    hideQuote: "Qari qoraalka isha",
    exportCsv: "U dhoofi CSV",
    exportPdf: "U dhoofi PDF",
  },
  projectsPage: {
    title: "Mashaariic",
    emptyTitle: "Weli mashruuc ma jiro",
    emptyBody:
      "Mashaariicdu waxay isku meel ku hayaan raadintaada, papers-ka iyo jadwalada. Kaydinta mashaariicda waxay imanaysaa Marxaladda 3.",
    cta: "Bilow raadin",
  },
  savedPage: {
    title: "Papers la kaydiyay",
    emptyTitle: "Weli paper la kaydiyay ma jiro",
    emptyBody:
      "Papers-ka aad ka kaydiso raadintaada halkan ayay ka muuqan doonaan, iyagoo diyaar u ah in loo dhoofiyo BibTeX ama RIS.",
    cta: "Bilow raadin",
  },
  settingsPage: {
    title: "Dejinta",
    profile: "Xogta shakhsiga",
    name: "Magaca",
    email: "Email",
    role: "Doorka",
    language: "Luqadda",
    languageHint: "Dooro luqadda SORES. Doorashadaada waxaa lagu kaydiyaa akoonkaaga.",
    account: "Akoonka",
  },
  pages: {
    forms: {
      title: "Foomam",
      desc: "Form Builder: drag-and-drop, link + QR code, iyo xeerka 500-ka jawaab.",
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
