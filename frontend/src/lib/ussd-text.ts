// Direct USSD (manual mobile money) on /checkout. The payment is saved as a pending manual payment
// ("pending verification"); the plan opens only when the SORES team confirms it (backend/billing/checkout.py).
import type { Locale } from "./i18n";

/** Where people send the money. Set at build time; never a personal number in the code. */
export const USSD_RECEIVER = {
  number: (process.env.NEXT_PUBLIC_USSD_RECEIVER_NUMBER ?? "").trim(),
  name: (process.env.NEXT_PUBLIC_USSD_RECEIVER_NAME ?? "").trim() || "SORES",
};

/** tel: link for the phone dialer (digits and a leading + only). */
export const telHref = (number: string) => `tel:${number.replace(/[^\d+]/g, "")}`;

export type PlanCategory = "individual" | "university" | "industry";

const en = {
  method: "Direct USSD",
  title: "Pay with mobile money (USSD)",
  plan: "Plan",
  category: "Category",
  categories: { individual: "Individual", university: "University", industry: "Industries" } as Record<PlanCategory, string>,
  cycle: "Billing cycle",
  monthly: "Monthly",
  annual: "Annual",
  price: "Amount to send",
  sendTo: "Send to",
  copy: "Copy number",
  copied: "Copied",
  dial: "Open phone dialer",
  noReceiver: "The SORES team will share the number to pay to. Enter your details below after paying.",
  steps: (amount: string, to: string) => [
    "Open your mobile money menu (EVC Plus, ZAAD or Sahal) on your phone.",
    `Send ${amount} to ${to}.`,
    "Enter the phone number you paid from and the transaction ID below, then submit.",
  ],
  sender: "Phone number you paid from",
  senderRequired: "Enter the phone number you paid from.",
  reference: "Transaction ID / reference (optional)",
  submit: "I have paid — submit for verification",
  submitting: "Submitting…",
  locked: "Your plan stays locked until the SORES team verifies the payment.",
  unavailable: "Direct USSD is not available right now. Choose another way to pay.",
  pendingVerification: "Pending verification",
  pendingBody: "Your payment was submitted. The plan opens once the SORES team verifies it.",
  viewPayment: "View payment",
};

export type UssdText = typeof en;

const so: UssdText = {
  method: "USSD toos ah",
  title: "Ku bixi lacagta mobilka (USSD)",
  plan: "Qorshe",
  category: "Qaybta",
  categories: { individual: "Shakhsi", university: "Jaamacad", industry: "Shirkado" },
  cycle: "Muddada lacag-bixinta",
  monthly: "Bille",
  annual: "Sanadle",
  price: "Lacagta la dirayo",
  sendTo: "U dir",
  copy: "Koobi lambarka",
  copied: "Waa la koobiyay",
  dial: "Fur garaacista taleefanka",
  noReceiver: "Kooxda SORES ayaa ku siin doonta lambarka lacagta loo diro. Marka aad bixiso, hoos ku qor faahfaahintaada.",
  steps: (amount: string, to: string) => [
    "Taleefankaaga ka fur menu-ga lacagta mobilka (EVC Plus, ZAAD ama Sahal).",
    `U dir ${amount} ${to}.`,
    "Hoos ku qor lambarka aad ka bixisay iyo aqoonsiga lacag-bixinta, kadibna gudbi.",
  ],
  sender: "Lambarka aad ka bixisay",
  senderRequired: "Qor lambarka aad lacagta ka bixisay.",
  reference: "Aqoonsiga lacag-bixinta / tixraac (ikhtiyaari)",
  submit: "Waan bixiyay — u gudbi xaqiijin",
  submitting: "Waa la gudbinayaa…",
  locked: "Qorshahaagu wuu xirnaanayaa ilaa kooxda SORES ay xaqiijiso lacagta.",
  unavailable: "USSD toos ah hadda lama heli karo. Dooro hab kale oo lacag-bixin.",
  pendingVerification: "Sugaya xaqiijin",
  pendingBody: "Lacag-bixintaada waa la gudbiyay. Qorshuhu wuxuu furmaa marka kooxda SORES ay xaqiijiso.",
  viewPayment: "Eeg lacag-bixinta",
};

const ar: UssdText = {
  method: "USSD مباشر",
  title: "الدفع عبر محفظة الجوال (USSD)",
  plan: "الخطة",
  category: "الفئة",
  categories: { individual: "فردي", university: "جامعة", industry: "الشركات" },
  cycle: "دورة الفوترة",
  monthly: "شهري",
  annual: "سنوي",
  price: "المبلغ المطلوب إرساله",
  sendTo: "أرسل إلى",
  copy: "نسخ الرقم",
  copied: "تم النسخ",
  dial: "فتح لوحة الاتصال",
  noReceiver: "سيرسل لك فريق SORES الرقم الذي تدفع إليه. بعد الدفع أدخل بياناتك في الأسفل.",
  steps: (amount: string, to: string) => [
    "افتح قائمة محفظة الجوال (EVC Plus أو ZAAD أو Sahal) على هاتفك.",
    `أرسل ${amount} إلى ${to}.`,
    "أدخل رقم الهاتف الذي دفعت منه ورقم العملية في الأسفل، ثم أرسل.",
  ],
  sender: "رقم الهاتف الذي دفعت منه",
  senderRequired: "أدخل رقم الهاتف الذي دفعت منه.",
  reference: "رقم العملية / المرجع (اختياري)",
  submit: "دفعت — أرسل للتحقق",
  submitting: "جارٍ الإرسال…",
  locked: "تبقى خطتك مقفلة حتى يتحقق فريق SORES من الدفع.",
  unavailable: "الدفع عبر USSD غير متاح الآن. اختر طريقة دفع أخرى.",
  pendingVerification: "بانتظار التحقق",
  pendingBody: "تم إرسال دفعتك. تُفتح الخطة بعد أن يتحقق منها فريق SORES.",
  viewPayment: "عرض الدفعة",
};

export const USSD_TEXT: Record<Locale, UssdText> = { en, so, ar };
