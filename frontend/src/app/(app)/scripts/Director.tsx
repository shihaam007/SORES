import { useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { choosesOwnPlan } from "@/lib/billing-api";
import { CHECKOUT_TEXT } from "@/lib/checkout-text";
import type { Locale } from "@/lib/i18n";
import styles from "./studio.module.css";

const copy = {
  so: [
    "Ku qor fikrad cusub oo script ah",
    "Soo saar",
    "Ku dar dhammaadka",
    "Xir",
    "Waxaa la dirayaa oo keliya fikradda aad halkan ku qorto. Ha gelin xog gaar ah.",
    "Qoraalku ma soo bixin. Mar kale isku day.",
    "Qoraalku wuu ka dheer yahay inta bannaan.",
    "Luqadda",
    "Wuu qorayaa…",
  ],
  en: [
    "Describe a new script idea",
    "Generate",
    "Append to script",
    "Close",
    "Only the idea entered here is sent. Leave out private information.",
    "Generation failed. Please try again.",
    "Not enough space in this script.",
    "Language",
    "Writing…",
  ],
  ar: [
    "اكتب فكرة جديدة",
    "إنشاء",
    "إضافة في النهاية",
    "إغلاق",
    "ترسل فقط الفكرة التي تكتبها هنا. تجنب المعلومات الخاصة.",
    "تعذر إنشاء النص. حاول مجدداً.",
    "لا توجد مساحة كافية.",
    "اللغة",
    "جارٍ الكتابة…",
  ],
};
const actions = {
  so: [
    "Script cusub",
    "Sii wad script-ka",
    "Hagaaji goobtan",
    "Tilmaamo dheeraad ah (ikhtiyaari)",
    "SORES ayaa si toos ah u dooranaya adeegga AI ee loo dirayo qoraalkan iyo tilmaamahaaga.",
    "Beddel goobtan",
    "Keliya dhammaadka script-ka ayaa la isticmaalayaa.",
    "Goobtu aad bay u dheer tahay (12,000 xaraf).",
  ],
  en: [
    "New script",
    "Continue script",
    "Improve scene",
    "Optional instructions",
    "SORES automatically selects an AI provider to process this excerpt and your instructions.",
    "Replace scene",
    "Only the end of this long script is included.",
    "Scene exceeds 12,000 characters.",
  ],
  ar: [
    "نص جديد",
    "متابعة النص",
    "تحسين المشهد",
    "تعليمات اختيارية",
    "يختار SORES مزود الذكاء الاصطناعي تلقائياً لمعالجة هذا المقطع وتعليماتك.",
    "استبدال المشهد",
    "تم تضمين نهاية النص فقط.",
    "المشهد يتجاوز 12000 حرف.",
  ],
};
// Shown instead of an error when the free AI allowance is spent, and when requests come too fast.
const limits = {
  so: {
    used: "AI-ga bilaashka ah xadkiisii waa la gaaray hadda",
    rest: "Script-kaagu waa ammaan. Weli waad qori kartaa, kaydin kartaa, PDF-na waad ka soo dejisan kartaa. AI-ga mar dambe isku day.",
    slow: "Codsiyo badan ayaad degdeg u dirtay. Sug hal daqiiqo, kadib mar kale isku day.",
  },
  en: {
    used: "The free AI limit has been reached for now",
    rest: "Your script is safe. You can still write, save and download the PDF. Try the AI again later.",
    slow: "Too many requests at once. Wait a minute, then try again.",
  },
  ar: {
    used: "تم بلوغ حد الذكاء الاصطناعي المجاني حالياً",
    rest: "نصك محفوظ في مكانه. ما زال بإمكانك الكتابة والحفظ وتنزيل PDF. جرّب الذكاء الاصطناعي لاحقاً.",
    slow: "طلبات كثيرة في وقت قصير. انتظر دقيقة ثم حاول مجدداً.",
  },
};
const modes = ["create", "continue", "rewrite"] as const;
export default function Director({
  scene,
  ending,
  locale,
  apply,
}: {
  locale: Locale;
  scene: string;
  ending: string;
  apply: (text: string, rewrite: boolean) => boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [language, lang] = useState(locale);
  const [prompt, type] = useState("");
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [result, preview] = useState("");
  const [usedUp, spend] = useState(false);
  const { user } = useAuth();
  const canUpgrade =
    !!user &&
    choosesOwnPlan(user) &&
    (user.plan_usage?.tier ?? "free") === "free";
  const t = copy[locale];
  const a = actions[locale];
  const [task, mode] = useState<(typeof modes)[number]>("create");
  const context =
    task === "rewrite"
      ? scene
      : task === "continue"
        ? ending.slice(-12000)
        : "";
  const hint = task === "create" ? t[0] : a[3];
  async function generate() {
    wait(true);
    fail("");
    spend(false);
    preview("");
    try {
      const reply = await api<{ body: string }>("/scripts/director", {
        method: "POST",
        body: JSON.stringify({ language, prompt, task, context }),
      });
      preview(reply.body);
    } catch (err) {
      const limited = err instanceof ApiError && err.status === 429;
      if (limited && err.message === "ai_credits_used") spend(true);
      else fail(limited ? limits[locale].slow : t[5]);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button
        className={styles.primary}
        onClick={() => {
          mode(ending ? "continue" : "create");
          type("");
          preview("");
          fail("");
          spend(false);
          dialog.current?.showModal();
        }}
      >
        ✦ AI Director
      </button>
      <dialog
        className={styles.director}
        ref={dialog}
        aria-label="AI Director"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <div className={styles.top}>
          <h1>✦ AI Director</h1>
          <button disabled={busy} onClick={() => dialog.current?.close()}>
            {t[3]} ×
          </button>
        </div>
        <fieldset
          disabled={busy}
          onChange={() => {
            preview("");
            fail("");
            spend(false);
          }}
        >
          <div className={styles.options}>
            <select
              aria-label={t[7]}
              value={language}
              onChange={(e) => lang(e.target.value as Locale)}
            >
              <option value="so">Af-Soomaali</option>
              <option value="en">English</option>
              <option value="ar">العربية</option>
            </select>
          </div>
          <div className={styles.options}>
            {modes.map((key, index) => (
              <button
                key={key}
                aria-pressed={task === key}
                disabled={
                  key === "continue"
                    ? !ending
                    : key === "rewrite"
                      ? !scene
                      : false
                }
                onClick={() => {
                  mode(key);
                  preview("");
                  fail("");
                  type("");
                }}
              >
                {a[index]}
              </button>
            ))}
          </div>
          {context && (
            <>
              <small>{a[4]}</small>
              {task === "continue" && ending.length > 12000 && <p>{a[6]}</p>}
              {context.length > 12000 && <p role="alert">{a[7]}</p>}
              <pre dir="auto" className={styles.source}>
                {context}
              </pre>
            </>
          )}
          <textarea
            dir="auto"
            rows={4}
            maxLength={1500}
            placeholder={hint}
            aria-label={hint}
            value={prompt}
            onChange={(e) => type(e.target.value)}
          />
          {!context && <small>{t[4]}</small>}
          {error && <p role="alert">{error}</p>}
          {usedUp && (
            <div role="status" className={styles.limit}>
              <strong>{limits[locale].used}</strong>
              <p>{limits[locale].rest}</p>
              {canUpgrade && (
                // A new tab keeps the unsaved script open here.
                <a href="/plan" target="_blank" rel="noopener">
                  {CHECKOUT_TEXT[locale].upgrade}
                </a>
              )}
            </div>
          )}
          {result && <pre dir="auto">{result.replace(/^[.!@:>] /gm, "")}</pre>}
          <div className={styles.options}>
            <button
              disabled={
                task === "create"
                  ? !prompt.trim()
                  : !context || context.length > 12000
              }
              onClick={generate}
            >
              {busy ? t[8] : t[1]}
            </button>
            {result && (
              <button
                className={styles.primary}
                onClick={() => {
                  if (apply(result, task === "rewrite"))
                    dialog.current?.close();
                  else fail(t[6]);
                }}
              >
                {task === "rewrite" ? a[5] : t[2]}
              </button>
            )}
          </div>
        </fieldset>
      </dialog>
    </>
  );
}
