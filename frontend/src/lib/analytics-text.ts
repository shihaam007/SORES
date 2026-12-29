// UI text for the Super Admin "Website analytics" page (en / so / ar).

import type { Service } from "./analytics-api";
import type { Locale } from "./i18n";

const en = {
  nav: "Website analytics",
  title: "Website analytics",
  subtitle: "How many people open each service, and how many actually use it.",
  totalAccounts: "Registered accounts",
  period: "Period",
  ranges: { "7": "Last 7 days", "30": "Last 30 days", all: "All time" },
  visitors: "Visitors",
  users: "Users",
  visitorsHint: "Different accounts that opened the service.",
  usersHint: "Different accounts that used it (for example created a form, a script or a thesis), each counted once.",
  service: "Service",
  trackingSince: (d: string) => `Visits tracked since ${d}. Earlier visits were not recorded.`,
  notTracking: "No visits recorded yet. Visits are counted from now on.",
  empty: "Nobody has opened or used these services in this period.",
  retry: "Try again",
  loadError: "Could not load the analytics.",
  services: {
    assistant: "Research assistant",
    search: "My research papers",
    forms: "My forms",
    scripts: "Script Studio",
    thesis: "AI Thesis Agent",
    saved: "My saved papers",
    research: "My research",
    reviews: "Reviews",
    library: "Research library",
  } satisfies Record<Service, string>,
};

type AnalyticsText = typeof en;

const so: AnalyticsText = {
  nav: "Falanqaynta website-ka",
  title: "Falanqaynta website-ka",
  subtitle: "Imisa qof ayaa fura adeeg kasta, imisana dhab ahaan u isticmaala.",
  totalAccounts: "Akoonnada diiwaangashan",
  period: "Muddada",
  ranges: { "7": "7-dii maalmood ee u dambeeyay", "30": "30-kii maalmood ee u dambeeyay", all: "Waqtiga oo dhan" },
  visitors: "Booqdayaal",
  users: "Isticmaalayaal",
  visitorsHint: "Akoonno kala duwan oo furay adeegga.",
  usersHint: "Akoonno kala duwan oo isticmaalay (tusaale foom, script ama thesis sameeyay), mid kasta hal mar ayaa la tiriyaa.",
  service: "Adeegga",
  trackingSince: (d: string) => `Booqashooyinka waxaa la diiwaangelinayay laga bilaabo ${d}. Kuwii ka horreeyay lama kaydin.`,
  notTracking: "Weli booqasho lama diiwaangelin. Hadda wixii ka dambeeya ayaa la tirinayaa.",
  empty: "Muddadan qofna ma furin mana isticmaalin adeegyadan.",
  retry: "Isku day mar kale",
  loadError: "Falanqaynta lama soo rari karin.",
  services: {
    assistant: "Kaaliyaha cilmi-baarista",
    search: "Waraaqahayga cilmi-baarista",
    forms: "Foomamkayga",
    scripts: "Qorista Script-ka",
    thesis: "AI Thesis Agent",
    saved: "Waraaqahayga la kaydiyay",
    research: "Cilmi-baaristayda",
    reviews: "Dib-u-eegis",
    library: "Maktabadda cilmi-baarista",
  },
};

const ar: AnalyticsText = {
  nav: "تحليلات الموقع",
  title: "تحليلات الموقع",
  subtitle: "كم شخصًا يفتح كل خدمة، وكم منهم يستخدمها فعلًا.",
  totalAccounts: "الحسابات المسجّلة",
  period: "الفترة",
  ranges: { "7": "آخر 7 أيام", "30": "آخر 30 يومًا", all: "كل الوقت" },
  visitors: "الزوار",
  users: "المستخدمون",
  visitorsHint: "حسابات مختلفة فتحت الخدمة.",
  usersHint: "حسابات مختلفة استخدمتها (مثلًا أنشأت نموذجًا أو سيناريو أو أطروحة)، كل حساب يُحسب مرة واحدة.",
  service: "الخدمة",
  trackingSince: (d: string) => `تُسجَّل الزيارات منذ ${d}. الزيارات قبل ذلك غير مسجّلة.`,
  notTracking: "لم تُسجَّل أي زيارة بعد. تُحسب الزيارات من الآن.",
  empty: "لم يفتح أحد هذه الخدمات أو يستخدمها في هذه الفترة.",
  retry: "حاول مرة أخرى",
  loadError: "تعذّر تحميل التحليلات.",
  services: {
    assistant: "مساعد البحث",
    search: "أوراقي البحثية",
    forms: "نماذجي",
    scripts: "استوديو السيناريو",
    thesis: "وكيل الأطروحة بالذكاء الاصطناعي",
    saved: "أوراقي المحفوظة",
    research: "أبحاثي",
    reviews: "المراجعات",
    library: "مكتبة الأبحاث",
  },
};

export const ANALYTICS_TEXT: Record<Locale, AnalyticsText> = { en, so, ar };
