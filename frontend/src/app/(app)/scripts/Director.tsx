import { useRef, useState } from "react";
import { api } from "@/lib/api";
import type { Locale } from "@/lib/i18n";
import styles from "./studio.module.css";

const copy = {
  so: [
    "Ku qor fikrad cusub oo script ah",
    "U dir",
    "Ku dar dhammaadka",
    "Xir",
    "Waxaa la dirayaa oo keliya fikradda aad halkan ku qorto. Ha gelin xog gaar ah.",
    "Mar kale isku day ama dooro adeegga kale.",
    "Qoraalku wuu ka dheer yahay inta bannaan.",
    "Luqadda",
    "Wuu qorayaa…",
  ],
  en: [
    "Describe a new script idea",
    "Send to",
    "Append to script",
    "Close",
    "Only the idea entered here is sent. Leave out private information.",
    "Try again or select the other provider.",
    "Not enough space in this script.",
    "Language",
    "Writing…",
  ],
  ar: [
    "اكتب فكرة جديدة",
    "إرسال إلى",
    "إضافة في النهاية",
    "إغلاق",
    "ترسل فقط الفكرة التي تكتبها هنا. تجنب المعلومات الخاصة.",
    "حاول مجدداً أو اختر المزود الآخر.",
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
    "Qoraalkan iyo tilmaamahaaga ayaa loo dirayaa",
    "Beddel goobtan",
    "Keliya dhammaadka script-ka ayaa la isticmaalayaa.",
    "Goobtu aad bay u dheer tahay (12,000 xaraf).",
  ],
  en: [
    "New script",
    "Continue script",
    "Improve scene",
    "Optional instructions",
    "This excerpt and your instructions will be sent to",
    "Replace scene",
    "Only the end of this long script is included.",
    "Scene exceeds 12,000 characters.",
  ],
  ar: [
    "نص جديد",
    "متابعة النص",
    "تحسين المشهد",
    "تعليمات اختيارية",
    "سيتم إرسال المقطع والتعليمات إلى",
    "استبدال المشهد",
    "تم تضمين نهاية النص فقط.",
    "المشهد يتجاوز 12000 حرف.",
  ],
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
  const [provider, choose] = useState("gemini");
  const [language, lang] = useState(locale);
  const [prompt, type] = useState("");
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [result, preview] = useState("");
  const t = copy[locale];
  const a = actions[locale];
  const [task, mode] = useState<(typeof modes)[number]>("create");
  const context =
    task === "rewrite"
      ? scene
      : task === "continue"
        ? ending.slice(-12000)
        : "";
  const name = provider === "gemini" ? "Gemini" : "Groq";
  const hint = task === "create" ? t[0] : a[3];
  async function generate() {
    wait(true);
    fail("");
    preview("");
    try {
      const reply = await api<{ body: string }>("/scripts/director", {
        method: "POST",
        body: JSON.stringify({ provider, language, prompt, task, context }),
      });
      preview(reply.body);
    } catch {
      fail(t[5]);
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
          }}
        >
          <div className={styles.options}>
            <select
              aria-label="AI"
              value={provider}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="gemini">Gemini</option>
              <option value="groq">Groq</option>
            </select>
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
              <small>
                {a[4]} <strong>{name}</strong>.
              </small>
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
              {busy
                ? t[8]
                : t[1] + " " + (provider === "gemini" ? "Gemini" : "Groq")}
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
