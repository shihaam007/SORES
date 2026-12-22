"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FormattedText } from "@/components/chat/FormattedText";
import { ArrowRightIcon, PlusIcon, SendIcon, SparkIcon } from "@/components/icons";
import { Button, buttonClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import {
  ChatError,
  PENDING_QUESTION,
  clearHistory,
  loadHistory,
  saveHistory,
  sendChat,
  type ChatErrorCode,
  type ChatMessage,
} from "@/lib/chat";
import { useLocale } from "@/lib/locale";

export default function ChatPage() {
  const { user } = useAuth();
  const { t } = useLocale();
  const c = t.chat;
  const userId = user?.id ?? "anon";
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadHistory(userId));
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ChatErrorCode | null>(null);
  const [truncated, setTruncated] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const ask = useCallback(
    async (history: ChatMessage[]) => {
      setMessages(history);
      saveHistory(userId, history);
      setError(null);
      setTruncated(false);
      setLoading(true);
      try {
        const reply = await sendChat(history);
        const next = [...history, { role: "assistant" as const, content: reply.content }];
        setMessages(next);
        saveHistory(userId, next);
        setTruncated(reply.truncated);
      } catch (err) {
        setError(err instanceof ChatError ? err.code : "failed");
      } finally {
        setLoading(false);
        inputRef.current?.focus();
      }
    },
    [userId],
  );

  function send(text: string) {
    const content = text.trim();
    if (!content || loading) return;
    setInput("");
    void ask([...messages, { role: "user", content }]);
  }

  // A question typed into the dashboard's quick-ask box.
  useEffect(() => {
    const pending = sessionStorage.getItem(PENDING_QUESTION);
    if (!pending) return;
    // Deferred (and cancellable) so React's dev double-run of effects can't send it twice.
    const timer = setTimeout(() => {
      sessionStorage.removeItem(PENDING_QUESTION);
      void ask([...loadHistory(userId), { role: "user", content: pending }]);
    }, 0);
    return () => clearTimeout(timer);
  }, [ask, userId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading, error]);

  const errorText: Record<ChatErrorCode, string> = {
    not_configured: c.notConfigured,
    busy: c.busy,
    refused: c.refused,
    plan_feature: c.planFeature,
    failed: c.failed,
  };
  const lastIsUser = messages.at(-1)?.role === "user";

  return (
    <div className="mx-auto flex h-[calc(100dvh-65px)] max-w-4xl flex-col px-4 sm:px-8">
      <div className="flex items-center justify-between gap-4 py-6">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-[0.12em] text-primary-hover uppercase rtl:tracking-normal">{t.appNav.workspace}</p>
          <h1 className="mt-1 font-display text-[28px] leading-[1.1]">{c.title}</h1>
          <p className="mt-1 text-sm text-muted">{c.subtitle}</p>
        </div>
        {messages.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => {
              clearHistory(userId);
              setMessages([]);
              setError(null);
              setTruncated(false);
              inputRef.current?.focus();
            }}
          >
            <PlusIcon className="size-4" />
            {c.newChat}
          </Button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-line bg-surface" aria-live="polite">
        {messages.length === 0 && !loading ? (
          <div className="flex h-full flex-col items-center justify-center px-6 py-10 text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-accent text-on-accent shadow-lift">
              <SparkIcon className="size-6" />
            </span>
            <h2 className="mt-5 font-display text-2xl">{c.emptyTitle}</h2>
            <p className="mt-2 max-w-md text-muted">{c.emptyHint}</p>
            <div className="mt-6 grid w-full max-w-xl gap-2">
              {c.suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3 text-start text-sm shadow-soft transition-colors hover:border-accent/50 hover:bg-highlight/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
                >
                  <span>{s}</span>
                  <ArrowRightIcon className="size-4 shrink-0 text-muted transition-colors group-hover:text-primary-hover rtl:-scale-x-100" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <ol className="space-y-5 p-4 sm:p-6">
            {messages.map((m, i) => (
              <li key={i} className={`flex gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                {m.role === "assistant" && (
                  <span aria-hidden className="mt-1 grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-on-accent">
                    <SparkIcon className="size-4" />
                  </span>
                )}
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed sm:max-w-[75%] ${
                    m.role === "user"
                      ? "whitespace-pre-wrap rounded-ee-md bg-ink text-white"
                      : "rounded-es-md border border-line bg-white text-primary shadow-soft"
                  }`}
                >
                  <span className="sr-only">{m.role === "user" ? c.you : c.assistant}: </span>
                  {m.role === "user" ? m.content : <FormattedText text={m.content} />}
                </div>
              </li>
            ))}

            {loading && (
              <li className="flex gap-3">
                <span aria-hidden className="mt-1 grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-on-accent">
                  <SparkIcon className="size-4" />
                </span>
                <div className="flex items-center gap-2 rounded-2xl rounded-es-md border border-line bg-white px-4 py-3 text-sm text-muted shadow-soft">
                  <span className="flex gap-1" aria-hidden>
                    {[0, 150, 300].map((d) => (
                      <span key={d} className="size-1.5 animate-bounce rounded-full bg-accent" style={{ animationDelay: `${d}ms` }} />
                    ))}
                  </span>
                  {c.thinking}
                </div>
              </li>
            )}

            {truncated && !loading && <li className="text-center text-xs text-muted">{c.truncated}</li>}

            {error && !loading && (
              <li role="alert" className="mx-auto flex max-w-lg flex-col items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-center text-sm text-red-800">
                {errorText[error]}
                {error === "plan_feature" && (
                  <Link href="/plan" className={buttonClass("primary", "sm")}>
                    {c.upgrade}
                  </Link>
                )}
                {lastIsUser && error !== "refused" && error !== "plan_feature" && (
                  <Button variant="outline" size="sm" onClick={() => void ask(messages)}>
                    {c.retry}
                  </Button>
                )}
              </li>
            )}
          </ol>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="py-4"
      >
        <div className="flex items-end gap-2 rounded-2xl border border-line bg-white p-2 shadow-soft focus-within:border-primary-hover focus-within:ring-2 focus-within:ring-highlight">
          <label htmlFor="chat-input" className="sr-only">
            {c.placeholder}
          </label>
          <textarea
            id="chat-input"
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(input);
              }
            }}
            placeholder={c.placeholder}
            maxLength={8000}
            className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] outline-none [field-sizing:content] placeholder:text-muted/70"
          />
          <Button type="submit" disabled={loading || !input.trim()} aria-label={c.send} className="shrink-0">
            <SendIcon className="size-4 rtl:-scale-x-100" />
            <span className="hidden sm:inline">{c.send}</span>
          </Button>
        </div>
        <p className="mt-2 text-center text-xs text-muted">{c.disclaimer}</p>
      </form>
    </div>
  );
}
