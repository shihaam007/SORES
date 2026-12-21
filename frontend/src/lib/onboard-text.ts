// UI text for sign-up onboarding (en / so / ar): account type -> details -> plan.
// Form labels (name, email, password…) come from MESSAGES[locale].auth; plan limits, features,
// payment methods and price labels from ORG_TEXT[locale].billing, the same words Admin uses.

import type { Locale } from "./i18n";

export type AccountChoice = "student" | "researcher" | "lecturer" | "institution" | "industry";
export type Sector = "academic" | "industry";

const en = {
  steps: { type: "Account type", details: "Your details", plan: "Your plan", review: "Review" },
  stepOf: (n: number, total: number) => `Step ${n} of ${total}`,
  back: "Back",
  continue: "Continue",
  type: {
    title: "How will you use SORES?",
    subtitle: "Pick the option that fits you best.",
    cards: {
      student: { title: "Student", points: ["Manage your academic research.", "Create research projects and surveys."] },
      researcher: {
        title: "Independent researcher",
        points: ["Conduct and organize independent research.", "Access research tools."],
      },
      lecturer: {
        title: "Lecturer / Supervisor",
        points: ["Supervise student research.", "Review projects and give feedback."],
      },
      institution: {
        title: "University / Institution",
        points: ["Manage institutional research.", "Manage students, lecturers and research activity."],
      },
      industry: {
        title: "Industry",
        points: ["Research for your company or organization.", "Industry plans and team tools."],
      },
    } as Record<AccountChoice, { title: string; points: string[] }>,
    sectors: {
      academic: { title: "Academic", points: ["Students, researchers, lecturers and universities."] },
      industry: { title: "Industry", points: ["Companies, NGOs and organizations doing research."] },
    } as Record<Sector, { title: string; points: string[] }>,
    whichAcademic: "Which one describes you?",
    notes: {
      lecturer:
        "Lecturer access is given by your university. We create your account now; your university admin or the SORES team then confirms you as a lecturer.",
      institution:
        "Register your university and its admin account now. Start with a 3-day free trial or pay to activate University Pro; the SORES team reviews every registration.",
      industry: "You'll create your own account and choose from the Industry plans.",
    } as Partial<Record<AccountChoice, string>>,
  },
  details: {
    title: "Create your account",
    subtitle: (type: string) => `Signing up as: ${type}`,
    change: "Change",
  },
  institution: {
    title: "Register your university",
    subtitle: "Tell us about your institution. We review every request before the account is opened.",
    fields: {
      name: "University or institution name",
      domain: "Website domain (optional)",
      contactName: "Your full name",
      contactEmail: "Your work email",
      contactPhone: "Phone (optional)",
      country: "Country (optional)",
      city: "City (optional)",
      message: "Anything we should know? (optional)",
    },
    required: "Please fill in this field.",
    submit: "Send request",
    pending: "Sending…",
    doneTitle: "Request received",
    doneBody: (name: string, email: string) =>
      `Thank you. The SORES team will review the request for ${name} and reply to ${email}. Once it is approved, you will receive your university admin account.`,
    home: "Back to the home page",
  },
  plan: {
    title: "Choose your plan",
    subtitle: "Start free, or pick a plan with more room for your research. You can change later through support.",
    recommended: "Recommended",
    unlimited: "Unlimited",
    choose: (name: string) => `Choose ${name}`,
    startFree: (name: string) => `Start with ${name}`,
    later: "Decide later",
    loadError: "Could not load the plans. Please try again.",
    noPlans: "No plans are available right now. You can continue and choose later.",
    lecturerNote: "Your lecturer request was sent. Until it is confirmed, your account works like an independent researcher’s.",
    pay: {
      title: (name: string) => `Pay for ${name}`,
      subtitle: "Your plan starts as soon as the SORES team confirms your payment.",
      howTo: "How to pay",
      noInstructions: "The SORES team will contact you with the payment details.",
      method: "Payment method",
      reference: "Transaction reference (optional)",
      referenceHint: "The code from your payment confirmation message. It helps us find your payment faster.",
      chooseMethod: "Choose how you will pay.",
      submit: "I have paid / will pay",
      pending: "Sending…",
      cancel: "Choose another plan",
    },
    done: {
      activeTitle: (name: string) => `You’re on ${name}`,
      activeBody: "Your account is ready.",
      awaitingTitle: "Waiting for payment confirmation",
      awaitingBody: (name: string) =>
        `Your ${name} plan opens as soon as the SORES team confirms your payment. We will send you a notification.`,
      useFree: (name: string) => `Use ${name} instead`,
      dashboard: "Go to my dashboard",
    },
  },
  banner: {
    noPlan: "Choose a plan to finish setting up your account.",
    choose: "Choose a plan",
    awaiting: (name: string) => `Your ${name} plan is waiting for payment confirmation.`,
    view: "View",
  },
  pageTitle: "Your plan",
  managed: "Your plan is managed by your university or the SORES team.",
};

export type OnboardText = typeof en;

const so: OnboardText = {
  steps: { type: "Nooca akoonka", details: "Xogtaada", plan: "Qorshahaaga", review: "Dib-u-eegis" },
  stepOf: (n: number, total: number) => `Tallaabada ${n} ee ${total}`,
  back: "Dib u noqo",
  continue: "Sii wad",
  type: {
    title: "Sidee u isticmaali doontaa SORES?",
    subtitle: "Dooro midka sida ugu fiican kuugu habboon.",
    cards: {
      student: { title: "Arday", points: ["Maamul cilmi-baaristaada waxbarasho.", "Samee mashruucyo cilmi-baaris iyo sahamin."] },
      researcher: {
        title: "Cilmi-baare madax-bannaan",
        points: ["Samee oo habee cilmi-baaris madax-bannaan.", "Isticmaal qalabka cilmi-baarista."],
      },
      lecturer: {
        title: "Macallin / Kormeere",
        points: ["Kormeer cilmi-baarista ardayda.", "Dib u eeg mashruucyada oo bixi talo."],
      },
      institution: {
        title: "Jaamacad / Machad",
        points: ["Maamul cilmi-baarista machadka.", "Maamul ardayda, macallimiinta iyo hawlaha cilmi-baarista."],
      },
      industry: {
        title: "Industry",
        points: ["Cilmi-baaris loogu talagalay shirkaddaada ama hay'addaada.", "Qorshayaasha Industry iyo qalabka kooxaha."],
      },
    },
    sectors: {
      academic: { title: "Academic", points: ["Arday, cilmi-baare, macallin iyo jaamacad."] },
      industry: { title: "Industry", points: ["Shirkado, NGO-yo iyo hay'ado cilmi-baaris sameeya."] },
    },
    whichAcademic: "Midkee adiga ku habboon?",
    notes: {
      lecturer:
        "Doorka macallinka waxaa bixisa jaamacaddaada. Hadda akoonkaaga ayaan sameyneynaa; kadib admin-ka jaamacaddaada ama kooxda SORES ayaa kuu xaqiijinaya macallin ahaan.",
      institution:
        "Hadda diiwaangeli jaamacaddaada iyo akoonka maamulaheeda. Ku bilow tijaabo bilaash ah oo 3 maalmood ah ama bixi si aad u furto University Pro; kooxda SORES ayaa dib u eegta diiwaangelin kasta.",
      industry: "Waxaad samaysan doontaa akoonkaaga, kadibna waxaad ka dooran doontaa qorshayaasha Industry.",
    },
  },
  details: {
    title: "Samee akoonkaaga",
    subtitle: (type: string) => `Waxaad isu diiwaangelinaysaa: ${type}`,
    change: "Beddel",
  },
  institution: {
    title: "Diiwaangeli jaamacaddaada",
    subtitle: "Noo sheeg machadkaaga. Codsi kasta waan dib u eegnaa ka hor inta aan akoonka la furin.",
    fields: {
      name: "Magaca jaamacadda ama machadka",
      domain: "Domain-ka website-ka (ikhtiyaari)",
      contactName: "Magacaaga oo buuxa",
      contactEmail: "Email-kaaga shaqada",
      contactPhone: "Telefoon (ikhtiyaari)",
      country: "Dalka (ikhtiyaari)",
      city: "Magaalada (ikhtiyaari)",
      message: "Wax kale oo aan ogaanno? (ikhtiyaari)",
    },
    required: "Fadlan buuxi meeshan.",
    submit: "Dir codsiga",
    pending: "Waa la dirayaa…",
    doneTitle: "Codsiga waa la helay",
    doneBody: (name: string, email: string) =>
      `Mahadsanid. Kooxda SORES ayaa dib u eegaysa codsiga ${name}, waxayna kugu soo jawaabi doontaa ${email}. Marka la ansixiyo, waxaad heli doontaa akoonka admin-ka jaamacadda.`,
    home: "Ku noqo bogga hore",
  },
  plan: {
    title: "Dooro qorshahaaga",
    subtitle: "Ku bilow bilaash, ama dooro qorshe meel badan u leh cilmi-baaristaada. Mar dambe waad ku beddeli kartaa caawimaadda.",
    recommended: "Lagu talinayo",
    unlimited: "Xad la'aan",
    choose: (name: string) => `Dooro ${name}`,
    startFree: (name: string) => `Ku bilow ${name}`,
    later: "Mar dambe go'aami",
    loadError: "Qorshayaasha lama soo rarin. Fadlan isku day mar kale.",
    noPlans: "Hadda qorshe la heli karo ma jiro. Waad sii wadi kartaa, mar dambena dooro.",
    lecturerNote: "Codsigaaga macallinka waa la diray. Inta laga xaqiijinayo, akoonkaagu wuxuu u shaqeynayaa sida cilmi-baare madax-bannaan.",
    pay: {
      title: (name: string) => `Bixi ${name}`,
      subtitle: "Qorshahaagu wuxuu bilaabanayaa marka kooxda SORES xaqiijiso lacagtaada.",
      howTo: "Sida loo bixiyo",
      noInstructions: "Kooxda SORES ayaa kula soo xiriiri doonta faahfaahinta lacag-bixinta.",
      method: "Habka lacag-bixinta",
      reference: "Lambarka macaamilka (ikhtiyaari)",
      referenceHint: "Koodhka ku jira fariinta xaqiijinta lacagta. Wuxuu naga caawinayaa inaan dhakhso u helno lacagtaada.",
      chooseMethod: "Dooro sida aad u bixin doonto.",
      submit: "Waan bixiyay / waan bixin doonaa",
      pending: "Waa la dirayaa…",
      cancel: "Dooro qorshe kale",
    },
    done: {
      activeTitle: (name: string) => `Waxaad ku jirtaa ${name}`,
      activeBody: "Akoonkaagu waa diyaar.",
      awaitingTitle: "Sugaya xaqiijinta lacagta",
      awaitingBody: (name: string) =>
        `Qorshahaaga ${name} wuxuu furmayaa marka kooxda SORES xaqiijiso lacagtaada. Ogeysiis ayaan kuu soo diri doonnaa.`,
      useFree: (name: string) => `Isticmaal ${name} beddelkeeda`,
      dashboard: "Tag dashboard-kayga",
    },
  },
  banner: {
    noPlan: "Dooro qorshe si aad u dhammaystirto akoonkaaga.",
    choose: "Dooro qorshe",
    awaiting: (name: string) => `Qorshahaaga ${name} wuxuu sugayaa xaqiijinta lacagta.`,
    view: "Eeg",
  },
  pageTitle: "Qorshahaaga",
  managed: "Qorshahaaga waxaa maamula jaamacaddaada ama kooxda SORES.",
};

const ar: OnboardText = {
  steps: { type: "نوع الحساب", details: "بياناتك", plan: "خطتك", review: "المراجعة" },
  stepOf: (n: number, total: number) => `الخطوة ${n} من ${total}`,
  back: "رجوع",
  continue: "متابعة",
  type: {
    title: "كيف ستستخدم SORES؟",
    subtitle: "اختر الخيار الأنسب لك.",
    cards: {
      student: { title: "طالب", points: ["إدارة أبحاثك الأكاديمية.", "إنشاء مشاريع بحثية واستبيانات."] },
      researcher: { title: "باحث مستقل", points: ["إجراء الأبحاث المستقلة وتنظيمها.", "الوصول إلى أدوات البحث."] },
      lecturer: { title: "محاضر / مشرف", points: ["الإشراف على أبحاث الطلاب.", "مراجعة المشاريع وتقديم الملاحظات."] },
      institution: { title: "جامعة / مؤسسة", points: ["إدارة أبحاث المؤسسة.", "إدارة الطلاب والمحاضرين والأنشطة البحثية."] },
      industry: { title: "قطاع الأعمال", points: ["أبحاث لشركتك أو مؤسستك.", "خطط قطاع الأعمال وأدوات الفرق."] },
    },
    sectors: {
      academic: { title: "أكاديمي", points: ["الطلاب والباحثون والمحاضرون والجامعات."] },
      industry: { title: "قطاع الأعمال", points: ["الشركات والمنظمات غير الحكومية والمؤسسات البحثية."] },
    },
    whichAcademic: "أيّها يصفك؟",
    notes: {
      lecturer:
        "صلاحية المحاضر تمنحها جامعتك. سننشئ حسابك الآن، ثم يؤكد مسؤول جامعتك أو فريق SORES صفتك كمحاضر.",
      institution: "سجّل جامعتك وحساب مسؤولها الآن. ابدأ بتجربة مجانية لمدة 3 أيام أو ادفع لتفعيل University Pro، ويراجع فريق SORES كل تسجيل.",
      industry: "ستنشئ حسابك الخاص وتختار من خطط قطاع الأعمال.",
    },
  },
  details: {
    title: "أنشئ حسابك",
    subtitle: (type: string) => `التسجيل بصفة: ${type}`,
    change: "تغيير",
  },
  institution: {
    title: "سجّل جامعتك",
    subtitle: "أخبرنا عن مؤسستك. نراجع كل طلب قبل فتح الحساب.",
    fields: {
      name: "اسم الجامعة أو المؤسسة",
      domain: "نطاق الموقع (اختياري)",
      contactName: "اسمك الكامل",
      contactEmail: "بريدك الإلكتروني للعمل",
      contactPhone: "الهاتف (اختياري)",
      country: "الدولة (اختياري)",
      city: "المدينة (اختياري)",
      message: "هل هناك ما يجب أن نعرفه؟ (اختياري)",
    },
    required: "يرجى ملء هذا الحقل.",
    submit: "إرسال الطلب",
    pending: "جارٍ الإرسال…",
    doneTitle: "تم استلام الطلب",
    doneBody: (name: string, email: string) =>
      `شكرًا لك. سيراجع فريق SORES طلب ${name} ويرد على ${email}. بعد الموافقة ستحصل على حساب مسؤول الجامعة.`,
    home: "العودة إلى الصفحة الرئيسية",
  },
  plan: {
    title: "اختر خطتك",
    subtitle: "ابدأ مجانًا أو اختر خطة تمنح أبحاثك مساحة أكبر. يمكنك التغيير لاحقًا عبر الدعم.",
    recommended: "موصى بها",
    unlimited: "غير محدود",
    choose: (name: string) => `اختر ${name}`,
    startFree: (name: string) => `ابدأ بـ ${name}`,
    later: "القرار لاحقًا",
    loadError: "تعذّر تحميل الخطط. يرجى المحاولة مرة أخرى.",
    noPlans: "لا توجد خطط متاحة الآن. يمكنك المتابعة والاختيار لاحقًا.",
    lecturerNote: "تم إرسال طلب المحاضر. إلى أن يتم تأكيده، يعمل حسابك كحساب باحث مستقل.",
    pay: {
      title: (name: string) => `الدفع لخطة ${name}`,
      subtitle: "تبدأ خطتك فور تأكيد فريق SORES لدفعتك.",
      howTo: "طريقة الدفع",
      noInstructions: "سيتواصل معك فريق SORES بتفاصيل الدفع.",
      method: "وسيلة الدفع",
      reference: "رقم العملية (اختياري)",
      referenceHint: "الرمز الوارد في رسالة تأكيد الدفع. يساعدنا في العثور على دفعتك بسرعة.",
      chooseMethod: "اختر وسيلة الدفع.",
      submit: "دفعت / سأدفع",
      pending: "جارٍ الإرسال…",
      cancel: "اختر خطة أخرى",
    },
    done: {
      activeTitle: (name: string) => `أنت الآن على خطة ${name}`,
      activeBody: "حسابك جاهز.",
      awaitingTitle: "بانتظار تأكيد الدفع",
      awaitingBody: (name: string) => `تُفتح خطة ${name} فور تأكيد فريق SORES لدفعتك. سنرسل لك إشعارًا.`,
      useFree: (name: string) => `استخدم ${name} بدلًا من ذلك`,
      dashboard: "الانتقال إلى لوحة التحكم",
    },
  },
  banner: {
    noPlan: "اختر خطة لإكمال إعداد حسابك.",
    choose: "اختر خطة",
    awaiting: (name: string) => `خطة ${name} بانتظار تأكيد الدفع.`,
    view: "عرض",
  },
  pageTitle: "خطتك",
  managed: "تدير جامعتك أو فريق SORES خطتك.",
};

export const ONBOARD_TEXT: Record<Locale, OnboardText> = { en, so, ar };
