// UI text for the Super Admin Repositories and Forms pages (en / so / ar).

import type { Locale } from "./i18n";

const en = {
  repos: {
    nav: "Repositories",
    title: "Repositories",
    subtitle: "Research enters the SORES repository only after approval. Review what is waiting and see every request.",
    tabs: { approval: "Approval", requests: "Requests" },
  },
  forms: {
    nav: "Forms",
    title: "Forms",
    subtitle: "Forms that researchers create to collect data.",
    soonTitle: "Forms are not live yet",
    soonBody:
      "The Forms builder is still being built. When students and researchers start creating forms, every form, its owner and its responses will be listed here for the Super Admin.",
    limitsHint: "Form limits per plan are already set in Subscriptions → Plans.",
    plans: "Open plans",
  },
};

type SectionsText = typeof en;

const so: SectionsText = {
  repos: {
    nav: "Kaydadka",
    title: "Kaydadka (Repositories)",
    subtitle: "Cilmi-baaristu waxay gashaa kaydka SORES kadib marka la ansixiyo oo keliya. Eeg kuwa sugaya iyo dhammaan codsiyada.",
    tabs: { approval: "Ansixinta", requests: "Codsiyada" },
  },
  forms: {
    nav: "Foomamka",
    title: "Foomamka",
    subtitle: "Foomamka cilmi-baarayaashu sameeyaan si ay xog u ururiyaan.",
    soonTitle: "Foomamku weli ma shaqeynayaan",
    soonBody:
      "Dhisaha foomamka weli waa la dhisayaa. Marka ardayda iyo cilmi-baarayaashu bilaabaan inay foomam sameeyaan, foom kasta, milkiilihiisa iyo jawaabihiisa halkan ayay ka soo muuqan doonaan.",
    limitsHint: "Xadka foomamka ee qorshe kasta horey ayaa loogu dejiyay Subscriptions → Plans.",
    plans: "Fur qorshayaasha",
  },
};

const ar: SectionsText = {
  repos: {
    nav: "المستودعات",
    title: "المستودعات",
    subtitle: "لا يدخل البحث مستودع SORES إلا بعد الموافقة. راجع ما ينتظر واطّلع على كل الطلبات.",
    tabs: { approval: "الموافقة", requests: "الطلبات" },
  },
  forms: {
    nav: "النماذج",
    title: "النماذج",
    subtitle: "النماذج التي ينشئها الباحثون لجمع البيانات.",
    soonTitle: "النماذج غير متاحة بعد",
    soonBody:
      "ما زالت أداة إنشاء النماذج قيد البناء. عندما يبدأ الطلاب والباحثون بإنشاء النماذج، سيظهر هنا كل نموذج ومالكه وردوده.",
    limitsHint: "حدود النماذج لكل خطة مضبوطة بالفعل في الاشتراكات ← الخطط.",
    plans: "فتح الخطط",
  },
};

export const ADMIN_SECTIONS_TEXT: Record<Locale, SectionsText> = { en, so, ar };
