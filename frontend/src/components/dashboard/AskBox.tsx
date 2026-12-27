"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowUpIcon, BookIcon, CheckListIcon, FileIcon, QuoteIcon, SearchIcon, SparkIcon } from "@/components/icons";
import { RobotMark } from "@/components/Logo";
import { PENDING_QUESTION } from "@/lib/chat";
import { LIT_TEXT, startErrorCode, startLiterature } from "@/lib/literature";
import { useLocale } from "@/lib/locale";

type Mode = "ask" | "form";

const STARTER_ICONS = [SparkIcon, QuoteIcon, BookIcon, FileIcon];

/** The dashboard's question box: ask the assistant, or have it draft a data collection form. */
export function AskBox() {
  const { t, locale } = useLocale();
  const h = t.home;
  const lit = LIT_TEXT[locale];
  const [litBusy, setLitBusy] = useState(false);
  const [litError, setLitError] = useState<string | null>(null);
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("ask");
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const modes = [
    { id: "ask" as const, label: h.modeAsk, Icon: RobotMark },
    { id: "form" as const, label: h.modeForm, Icon: CheckListIcon },
  ];

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    sessionStorage.setItem(PENDING_QUESTION, mode === "form" ? t.formSection.prompt(value) : value);
    setText(""); // the page may be kept while away: coming back (e.g. "New chat") shows an empty box
    router.push("/chat");
  }

  /** The 9-step literature search: keywords, databases, 10-20 papers, analysis and references. */
  async function literature() {
    const value = text.trim();
    if (!value || litBusy) return;
    setLitBusy(true);
    setLitError(null);
    try {
      const run = await startLiterature(value);
      setText("");
      setLitBusy(false);
      router.push(`/research/literature/${run.id}`);
    } catch (err) {
      setLitError(lit.errors[startErrorCode(err)]);
      setLitBusy(false);
    }
  }

  function start(prompt: string) {
    setMode("ask");
    setText(prompt);
    // After the text is in the box, so the caret lands at the end of it.
    requestAnimationFrame(() => {
      const el = inputRef.current;
      el?.focus();
      el?.setSelectionRange(prompt.length, prompt.length);
    });
  }

  return (
    <>
      <form
        onSubmit={submit}
        className="rounded-3xl bg-accent p-0.5 shadow-[0_16px_44px_rgb(26_73_224/0.2)] focus-within:ring-4 focus-within:ring-highlight"
      >
        <div role="group" aria-label={h.modeLabel} className="flex gap-1 p-2">
          {modes.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              onClick={() => {
                setMode(id);
                inputRef.current?.focus();
              }}
              className={`inline-flex items-center gap-2 rounded-full px-3 py-2 text-[13px] font-medium whitespace-nowrap max-[359px]:px-2 max-[359px]:text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:px-3.5 sm:text-sm ${
                mode === id ? "bg-white text-accent" : "text-white hover:bg-white/15"
              }`}
            >
              <Icon className="hidden h-4 w-5 sm:block" />
              {label}
            </button>
          ))}
        </div>
        <div className="rounded-[22px] bg-white p-3 sm:p-4">
          <textarea
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            rows={3}
            dir="auto"
            maxLength={4000}
            aria-label={mode === "form" ? t.formSection.label : h.askLabel}
            placeholder={mode === "form" ? t.formSection.placeholder : h.askPlaceholder}
            className="block field-sizing-content max-h-72 min-h-28 w-full resize-none bg-transparent px-1 text-base leading-relaxed text-primary outline-none placeholder:text-muted/70 sm:text-lg"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="px-1 text-xs text-muted">{mode === "form" ? h.formHint : h.askHint}</p>
            {mode === "ask" && (
              <button
                type="button"
                onClick={literature}
                disabled={!text.trim() || litBusy}
                title={lit.buttonHint}
                className="ms-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border border-accent px-3 py-2 text-[13px] font-semibold text-accent transition-colors hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover disabled:cursor-not-allowed disabled:opacity-60 sm:px-4 sm:text-sm"
              >
                <SearchIcon className="size-4" />
                {litBusy ? lit.starting : lit.button}
              </button>
            )}
            <button
              type="submit"
              disabled={!text.trim()}
              aria-label={mode === "form" ? t.formSection.submit : t.hero.submit}
              title={mode === "form" ? t.formSection.submit : t.hero.submit}
              className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <ArrowUpIcon className="size-5" />
            </button>
          </div>
        </div>
      </form>
      {litError && (
        <p role="alert" className="mt-3 text-center text-sm text-red-700">
          {litError}
        </p>
      )}

      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {h.starters.map((s, i) => {
          const Icon = STARTER_ICONS[i];
          return (
            <button
              key={s.label}
              type="button"
              onClick={() => start(s.prompt)}
              className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-sm font-medium text-primary transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
            >
              <Icon className="size-4 text-accent" />
              {s.label}
            </button>
          );
        })}
      </div>
    </>
  );
}
