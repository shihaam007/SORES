"use client";

import { useEffect, useRef, useState } from "react";
import Director from "./Director";
import { api } from "@/lib/api";

import { useLocale } from "@/lib/locale";
import styles from "./studio.module.css";

type Draft = { id?: string; title: string; author: string; body: string };
const empty: Draft = { title: "", author: "", body: "" };
const labels = {
  so: [
    "Qorista Script-ka",
    "Qoraalladayda",
    "Cusub",
    "Cinwaanka",
    "Qoraaga",
    "Kaydi",
    "Tirtir",
    "Horudhac",
    "Goob",
    "Ficil",
    "Jilaa",
    "Hadal",
    "Tilmaan",
    "Kala-guur",
    "Isbeddellada aan kaydsanayn ma iska dhaafaysaa?",
    "Ma tirtiraysaa qoraalkan?",
    "Hawshu ma hirgelin. Mar kale isku day.",
    "Waa la kaydiyey",
    "Lama kaydin",
    "Soo dejiso PDF",
    "Qor",
    "eray",
  ],
  en: [
    "Script Studio",
    "My scripts",
    "New",
    "Title",
    "Author",
    "Save",
    "Delete",
    "Preview",
    "Scene",
    "Action",
    "Character",
    "Dialogue",
    "Direction",
    "Transition",
    "Discard unsaved changes?",
    "Delete this script?",
    "Request failed. Please try again.",
    "Saved",
    "Unsaved",
    "Download screenplay PDF",
    "Write",
    "words",
  ],
  ar: [
    "استوديو السيناريو",
    "نصوصي",
    "جديد",
    "العنوان",
    "الكاتب",
    "حفظ",
    "حذف",
    "معاينة",
    "مشهد",
    "حركة",
    "شخصية",
    "حوار",
    "توجيه",
    "انتقال",
    "تجاهل التغييرات؟",
    "حذف السيناريو؟",
    "تعذرت العملية. حاول مجدداً.",
    "محفوظ",
    "غير محفوظ",
    "تنزيل السيناريو PDF",
    "كتابة",
    "كلمة",
  ],
};
const marks = [".", "!", "@", ":", "(", ">"];
const formats = [
  "scene",
  "action",
  "character",
  "dialogue",
  "direction",
  "transition",
];

type Line = { kind: number; text: string };
function parse(body: string): Line[] {
  let speaking = false;
  return body.split("\n").map((raw) => {
    const at = marks.indexOf(raw[0]);
    const kind =
      at >= 0
        ? at
        : /^(INT|EXT|INT\/EXT)\./i.test(raw)
          ? 0
          : speaking && raw.trim()
            ? 3
            : 1;
    speaking = [2, 3, 4].includes(kind);
    return {
      kind,
      text:
        at === 4
          ? raw.slice(1).replace(/\)$/, "")
          : at >= 0
            ? raw.slice(1).replace(/^ /, "")
            : raw,
    };
  });
}
function encode(lines: Line[]) {
  return lines
    .map(({ kind, text }) =>
      kind === 4 ? "(" + text + ")" : marks[kind] + " " + text,
    )
    .join("\n");
}
/** The title, or the first line of the script when none was typed (AI drafts arrive without one). */
function titleOf(draft: Draft) {
  const first = parse(draft.body).find((l) => l.text.trim())?.text ?? "";
  return (draft.title.trim() || first.trim()).slice(0, 200);
}

const copy = {
  en: [
    "Scenes",
    "Characters",
    "Add scene",
    "Try a sample",
    "New scene",
    "No characters yet",
    "Enter adds a line · Tab changes format",
    "Download PDF",
    "Retry",
    "Spoken time",
    "Amina",
    "The projector flickers on.",
    "What if we could show them?",
    "A new beginning",
  ],
  so: [
    "Goobaha",
    "Jilayaasha",
    "Ku dar goob",
    "Tusaale fur",
    "Goob cusub",
    "Weli jilaa ma jiro",
    "Enter sadar cusub · Tab beddel qaabka",
    "Soo dejiso PDF",
    "Isku day mar kale",
    "Waqtiga hadalka",
    "Aamina",
    "Shaashaddii ayaa iftiintay.",
    "Ka warran haddii aan tusno?",
    "Bilow cusub",
  ],
  ar: [
    "المشاهد",
    "الشخصيات",
    "إضافة مشهد",
    "جرّب مثالاً",
    "مشهد جديد",
    "لا توجد شخصيات",
    "Enter سطر جديد · Tab تغيير التنسيق",
    "تنزيل PDF",
    "إعادة المحاولة",
    "مدة الحوار",
    "آمنة",
    "تضيء الشاشة.",
    "ماذا لو أريناهم؟",
    "بداية جديدة",
  ],
};

export default function ScriptStudio() {
  const { locale } = useLocale();
  const t = labels[locale];
  const [draft, set] = useState(empty);
  const [saved, remember] = useState(empty);
  const [list, update] = useState<Omit<Draft, "body">[]>([]);
  const [busy, lock] = useState(true);
  const [error, fail] = useState(false);
  const [preview, show] = useState(false);
  const refs = useRef<(HTMLTextAreaElement | null)[]>([]);
  const [active, select] = useState(0);
  const [retry, refresh] = useState(0);
  const c = copy[locale];
  const dirty = draft !== saved;
  useEffect(() => {
    let live = true;
    api<Omit<Draft, "body">[]>("/scripts")
      .then((rows) => {
        if (live) {
          update(rows);
          fail(false);
        }
      })
      .catch(() => {
        if (live) fail(true);
      })
      .finally(() => {
        if (live) lock(false);
      });
    return () => {
      live = false;
    };
  }, [retry]);
  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    function guard(e: MouseEvent) {
      if (
        e.target instanceof Element &&
        e.target.closest("a[href]:not([target]):not([download])") &&
        !confirm(t[14])
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", guard, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", guard, true);
    };
  }, [dirty, t]);

  async function run(action: "open" | "save" | "delete", id = draft.id) {
    if (action === "open" && dirty && !confirm(t[14])) return;
    if (action === "delete" && !confirm(t[15])) return;
    lock(true);
    fail(false);
    try {
      const url = id ? "/scripts/" + id : "/scripts";
      let next = empty;
      if (action === "save") {
        const { author, body } = draft;
        const title = titleOf(draft);
        next = await api<Draft>(url, {
          method: id ? "PUT" : "POST",
          body: JSON.stringify({ title, author, body }),
        });
        update((rows) => [next, ...rows.filter((row) => row.id !== next.id)]);
      } else if (action === "delete") {
        await api(url, { method: "DELETE" });
        update((rows) => rows.filter((row) => row.id !== id));
      } else if (id) {
        next = await api<Draft>(url);
      }
      select(0);
      set(next);
      remember(next);
      show(false);
    } catch {
      fail(true);
    } finally {
      lock(false);
    }
  }

  const lines: Line[] = draft.body
    ? parse(draft.body)
    : [{ kind: 0, text: "" }];
  const scenes = lines.flatMap((line, i) => (line.kind === 0 ? [i] : []));
  const people = [
    ...new Set(
      lines
        .filter((l) => l.kind === 2 && l.text.trim())
        .map((l) => l.text.trim().toUpperCase()),
    ),
  ];
  const count = (text: string) =>
    text.trim().split(/\s+/).filter(Boolean).length;
  const words = lines.reduce((n, l) => n + count(l.text), 0);
  const seconds = Math.ceil(
    lines.reduce((n, l) => n + (l.kind === 3 ? count(l.text) : 0), 0) / 2.5,
  );
  function focus(i: number, pos?: number) {
    select(i);
    requestAnimationFrame(() => {
      const el = refs.current[i];
      if (!el) return;
      el.focus({ preventScroll: true });
      el.setSelectionRange(pos ?? el.value.length, pos ?? el.value.length);
      el.scrollIntoView({ block: "nearest" });
    });
  }
  function edit(rows: Line[], i?: number, pos?: number) {
    const body = encode(rows);
    if (body.length > 200000) {
      fail(true);
      return;
    }
    set({ ...draft, body });
    if (i !== undefined) focus(i, pos);
  }
  function replace(i: number, line: Line, move = false) {
    edit(
      lines.map((row, j) => (j === i ? line : row)),
      move ? i : undefined,
    );
  }
  function insert(i: number, start: number, end: number, paste?: string) {
    const line = lines[i];
    const left = line.text.slice(0, start),
      right = line.text.slice(end);
    const parts = paste
      ? parse(paste.replace(/\r\n?/g, "\n"))
      : [
          { kind: line.kind, text: "" },
          { kind: [1, 1, 3, 1, 3, 0][line.kind], text: "" },
        ];
    if (!paste || left) parts[0].kind = line.kind;
    parts[0].text = left + parts[0].text;
    const last = parts[parts.length - 1],
      pos = last.text.length;
    last.text += right;
    edit(
      [...lines.slice(0, i), ...parts, ...lines.slice(i + 1)],
      i + parts.length - 1,
      pos,
    );
  }
  const [exporting, setExporting] = useState(false);
  async function download() {
    setExporting(true);
    try {
      const { downloadScreenplay } = await import("./screenplay");
      await downloadScreenplay(titleOf(draft), draft.author, lines, locale);
    } catch {
      fail(true);
    } finally {
      setExporting(false);
    }
  }
  const sceneStart = scenes.filter((i) => i <= active).at(-1) ?? 0;
  const sceneEnd = scenes.find((i) => i > active) ?? lines.length;
  const selected = lines.slice(sceneStart, sceneEnd);
  const ending = words ? encode(lines).trimEnd() : "";
  const sample =
    ". INT. STUDIO – DAY\n! " +
    c[11] +
    "\n@ " +
    c[10] +
    "\n: " +
    c[12] +
    "\n> CUT TO:\n. EXT. MOGADISHU – DAY";
  return (
    <section className={styles.studio}>
      <fieldset disabled={busy} className={styles.controls}>
        <div className={styles.top}>
          <h1>{t[0]}</h1>
          <select
            aria-label={t[1]}
            value={draft.id || ""}
            onChange={(e) => run("open", e.target.value)}
          >
            <option disabled value="">
              {t[1]}
            </option>
            {list.map((row) => (
              <option key={row.id} value={row.id}>
                {row.title}
              </option>
            ))}
          </select>
          <button onClick={() => run("open", "")}>＋ {t[2]}</button>
          <span className={styles.status} aria-live="polite">
            {busy ? "…" : dirty ? t[18] : draft.id ? "✓ " + t[17] : ""}
          </span>
          <button onClick={() => show(!preview)}>
            {preview ? t[20] : t[7]}
          </button>
          <button
            disabled={!words || exporting}
            title={t[19]}
            onClick={download}
          >
            {exporting ? "…" : "↓ " + c[7]}
          </button>
          <button
            className={styles.primary}
            disabled={!dirty || !titleOf(draft)}
            onClick={() => run("save")}
          >
            {t[5]}
          </button>
        </div>
        {error && (
          <div role="alert">
            {t[16]}{" "}
            <button
              onClick={() => {
                lock(true);
                refresh((n) => n + 1);
              }}
            >
              {c[8]}
            </button>
          </div>
        )}
        {!preview && (
          <>
            <div className={styles.toolbar}>
              <Director
                locale={locale}
                scene={
                  selected.some((l) => l.text.trim()) ? encode(selected) : ""
                }
                ending={ending}
                apply={(text, rewrite) => {
                  const before = rewrite
                    ? lines.slice(0, sceneStart)
                    : words
                      ? lines
                      : [];
                  const after = rewrite ? lines.slice(sceneEnd) : [];
                  const rows = [...before, ...parse(text), ...after];
                  if (encode(rows).length > 200000) return false;
                  edit(rows, before.length);
                  return true;
                }}
              />
              {formats.map((kind, k) => (
                <button
                  key={kind}
                  aria-pressed={lines[active]?.kind === k}
                  onClick={() =>
                    replace(active, { ...lines[active], kind: k }, true)
                  }
                >
                  {t[k + 8]}
                </button>
              ))}
            </div>
            <div className={styles.workspace}>
              <aside className={styles.outline}>
                <h3>
                  {c[0]} <span>{scenes.length}</span>
                </h3>
                {scenes.map((i, n) => (
                  <button
                    key={i}
                    aria-current={
                      active >= i && active < (scenes[n + 1] ?? lines.length)
                    }
                    onClick={() => focus(i)}
                  >
                    <b>{String(n + 1).padStart(2, "0")}</b>
                    {lines[i].text || c[4]}
                  </button>
                ))}
                <button
                  className={styles.add}
                  onClick={() =>
                    edit([...lines, { kind: 0, text: "" }], lines.length)
                  }
                >
                  ＋ {c[2]}
                </button>
                <h3>
                  {c[1]} <span>{people.length}</span>
                </h3>
                {!people.length && <small>{c[5]}</small>}
                {people.map((name) => (
                  <button
                    key={name}
                    onClick={() =>
                      focus(
                        lines.findIndex(
                          (l) =>
                            l.kind === 2 &&
                            l.text.trim().toUpperCase() === name,
                        ),
                      )
                    }
                  >
                    <b>{name[0]}</b>
                    {name}
                  </button>
                ))}
                <div className={styles.stats}>
                  {words} {t[21]}
                  <br />
                  {c[9]} ≈ {Math.floor(seconds / 60)}:
                  {String(seconds % 60).padStart(2, "0")}
                </div>
                {draft.id && (
                  <button
                    className={styles.remove}
                    onClick={() => run("delete")}
                  >
                    {t[6]}
                  </button>
                )}
              </aside>
              <div className={styles.canvas}>
                <div className={styles.hint}>
                  {c[6]}
                  {!draft.id && !words && !draft.title && !draft.author && (
                    <button
                      onClick={() => {
                        set({ ...empty, title: c[13], body: sample });
                        focus(0);
                      }}
                    >
                      {c[3]} ↗
                    </button>
                  )}
                </div>
                <div className={styles.sheet}>
                  <input
                    aria-label={t[3]}
                    placeholder={t[3]}
                    maxLength={200}
                    value={draft.title}
                    onChange={(e) => set({ ...draft, title: e.target.value })}
                  />
                  <input
                    aria-label={t[4]}
                    placeholder={t[4]}
                    maxLength={150}
                    value={draft.author}
                    onChange={(e) => set({ ...draft, author: e.target.value })}
                  />
                  {lines.map((line, i) => (
                    <div key={i} className={styles[formats[line.kind]]}>
                      <textarea
                        rows={1}
                        ref={(el) => {
                          refs.current[i] = el;
                          if (el) {
                            el.style.height = "auto";
                            el.style.height = el.scrollHeight + "px";
                          }
                        }}
                        aria-label={t[8 + line.kind] + " " + (i + 1)}
                        placeholder={
                          line.kind === 0
                            ? "INT. STUDIO – DAY"
                            : t[8 + line.kind]
                        }
                        value={line.text}
                        onFocus={() => select(i)}
                        onChange={(e) =>
                          replace(i, { ...line, text: e.target.value })
                        }
                        onPaste={(e) => {
                          const text = e.clipboardData.getData("text");
                          if (/[\r\n]/.test(text)) {
                            e.preventDefault();
                            insert(
                              i,
                              e.currentTarget.selectionStart,
                              e.currentTarget.selectionEnd,
                              text,
                            );
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.nativeEvent.isComposing) return;
                          const { selectionStart: a, selectionEnd: b } =
                            e.currentTarget;
                          if (e.key === "Enter") {
                            e.preventDefault();
                            insert(i, a, b);
                          } else if (e.key === "Tab" && !e.shiftKey) {
                            e.preventDefault();
                            replace(
                              i,
                              { ...line, kind: (line.kind + 1) % 6 },
                              true,
                            );
                          } else if (
                            e.key === "Backspace" &&
                            a === 0 &&
                            b === 0 &&
                            i > 0
                          ) {
                            e.preventDefault();
                            const prev = lines[i - 1];
                            edit(
                              [
                                ...lines.slice(0, i - 1),
                                {
                                  kind: prev.text ? prev.kind : line.kind,
                                  text: prev.text + line.text,
                                },
                                ...lines.slice(i + 1),
                              ],
                              i - 1,
                              prev.text.length,
                            );
                          } else if (e.key === "ArrowUp" && a === 0 && i > 0) {
                            e.preventDefault();
                            focus(i - 1);
                          } else if (
                            e.key === "ArrowDown" &&
                            b === line.text.length &&
                            i + 1 < lines.length
                          ) {
                            e.preventDefault();
                            focus(i + 1, 0);
                          }
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </fieldset>
      <article className={styles.paper} hidden={!preview}>
        <header>
          <h2>{draft.title}</h2>
          {draft.author}
        </header>
        {lines.map((l, i) => (
          <p key={i} className={styles[formats[l.kind]]}>
            {l.kind === 4 ? "(" + l.text + ")" : l.text || "\u00a0"}
          </p>
        ))}
      </article>
    </section>
  );
}
