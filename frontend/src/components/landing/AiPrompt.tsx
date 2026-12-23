"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowUpIcon } from "@/components/icons";
import { RobotMark } from "@/components/Logo";
import { useAuth } from "@/lib/auth";
import { PENDING_QUESTION } from "@/lib/chat";
import { useLocale } from "@/lib/locale";
import { TypedExamples } from "./TypedExamples";

/** AI prompt box on the landing page. The question is handed to the AI chat, after sign-in if needed. */
export function AiPrompt({
  label,
  placeholder,
  submitLabel,
  toQuestion = (text) => text,
  examples,
  suggestions,
  large = false,
  onType,
  onExample,
  className = "",
}: {
  label: string;
  placeholder?: string;
  submitLabel: string;
  /** Turns what the visitor typed into the message sent to the assistant. */
  toQuestion?: (text: string) => string;
  /** Example questions typed out in place of a fixed placeholder. */
  examples?: string[];
  /** Topics that fill the box with a ready question. */
  suggestions?: { title: string; question: string }[];
  /** The hero's bigger box. */
  large?: boolean;
  onType?: () => void;
  onExample?: () => void;
  className?: string;
}) {
  const { user, loading } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    sessionStorage.setItem(PENDING_QUESTION, toQuestion(value));
    // While the session is still loading, /chat itself sends signed-out visitors to /login.
    router.push(user || loading ? "/chat" : "/login");
  }

  return (
    <div className={className}>
      <form
        onSubmit={onSubmit}
        className={`flex items-end gap-2 bg-white text-start text-primary transition-shadow sm:gap-3 ${
          large
            ? "rounded-2xl border border-accent-light p-3 shadow-[0_10px_30px_rgb(26_73_224/0.10)] focus-within:border-accent focus-within:ring-4 focus-within:ring-highlight sm:p-4"
            : "rounded-2xl border border-line p-2.5 shadow-lift focus-within:border-primary-hover focus-within:ring-2 focus-within:ring-highlight sm:p-3"
        }`}
      >
        <RobotMark className={`ms-1.5 shrink-0 text-accent ${large ? "mb-3 hidden w-8 sm:block" : "mb-2.5 w-6"}`} />
        <div className={`relative min-w-0 flex-1 ${large ? "ps-2 text-base sm:ps-0 sm:text-lg" : "text-base"}`}>
          {examples && !text && (
            <div className={`absolute inset-y-0 end-0 ${large ? "start-2 sm:start-0" : "start-0"}`}>
              <TypedExamples examples={examples} onDone={onExample} />
            </div>
          )}
          <textarea
            ref={inputRef}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              onType?.();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            rows={1}
            dir="auto"
            maxLength={4000}
            aria-label={label}
            placeholder={placeholder}
            className={`relative block field-sizing-content max-h-60 w-full resize-none bg-transparent py-2 outline-none placeholder:text-muted/70 ${
              large ? "min-h-16 sm:min-h-14" : "min-h-10"
            }`}
          />
        </div>
        <button
          type="submit"
          disabled={!text.trim()}
          aria-label={submitLabel}
          title={submitLabel}
          className={`grid shrink-0 place-items-center rounded-full bg-accent text-on-accent transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${large ? "size-12" : "size-10"}`}
        >
          <ArrowUpIcon className="size-5" />
        </button>
      </form>
      {suggestions && (
        <div className="mt-4 flex flex-wrap justify-start gap-2">
          {suggestions.map((s) => (
            <button
              key={s.title}
              type="button"
              onClick={() => {
                setText(s.question);
                onType?.();
                inputRef.current?.focus();
              }}
              className="rounded-full border border-line bg-white px-4 py-2 text-sm font-medium text-accent transition-colors hover:border-accent hover:bg-accent hover:text-on-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover focus-visible:ring-offset-2"
            >
              {s.title}
            </button>
          ))}
        </div>
      )}
      <p className="mt-4 min-h-5 text-sm text-muted">{!loading && !user && t.hero.signInNote}</p>
    </div>
  );
}
