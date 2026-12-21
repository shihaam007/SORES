// UI text for the account menu and the "already signed in" notice (en / so / ar).

import type { Locale } from "./i18n";

const en = {
  menu: "Account menu",
  profile: "My profile",
  switch: "Switch account",
  switchHint: "Sign out, then sign in or create another account",
  logout: "Log out",
  signedInAs: "Signed in as",
  already: (name: string) => `You are signed in as ${name}`,
  alreadyBody: "To use a different account, sign out first. Nothing from this account is kept on this device.",
  continueAs: (name: string) => `Continue as ${name}`,
  useAnother: "Sign out and use another account",
  createAnother: "Sign out and create a new account",
};

export type AccountText = typeof en;

const so: AccountText = {
  menu: "Menu-ga akoonka",
  profile: "Profile-kayga",
  switch: "Beddel akoonka",
  switchHint: "Ka bax, kadibna gal ama samee akoon kale",
  logout: "Ka bax",
  signedInAs: "Waxaad ku jirtaa",
  already: (name: string) => `Waxaad ku jirtaa akoonka ${name}`,
  alreadyBody: "Si aad akoon kale u isticmaasho, marka hore ka bax. Qalabkan waxba kuma hadhayaan akoonkan.",
  continueAs: (name: string) => `Ku sii wad ${name}`,
  useAnother: "Ka bax oo isticmaal akoon kale",
  createAnother: "Ka bax oo samee akoon cusub",
};

const ar: AccountText = {
  menu: "قائمة الحساب",
  profile: "ملفي الشخصي",
  switch: "تبديل الحساب",
  switchHint: "سجّل الخروج، ثم سجّل الدخول أو أنشئ حسابًا آخر",
  logout: "تسجيل الخروج",
  signedInAs: "مسجّل الدخول باسم",
  already: (name: string) => `أنت مسجّل الدخول باسم ${name}`,
  alreadyBody: "لاستخدام حساب آخر، سجّل الخروج أولًا. لا يبقى شيء من هذا الحساب على هذا الجهاز.",
  continueAs: (name: string) => `المتابعة باسم ${name}`,
  useAnother: "تسجيل الخروج واستخدام حساب آخر",
  createAnother: "تسجيل الخروج وإنشاء حساب جديد",
};

export const ACCOUNT_TEXT: Record<Locale, AccountText> = { en, so, ar };
