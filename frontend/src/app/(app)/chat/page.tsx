"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CHAT_REFS_TEXT } from "@/components/chat/chat-text";
import { FormattedText } from "@/components/chat/FormattedText";
import { ReferencesPanel } from "@/components/chat/ReferencesPanel";
import { ArrowRightIcon, BookIcon, PlusIcon, SendIcon, SparkIcon } from "@/components/icons";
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
  type ChatPaper,
} from "@/lib/chat";
import { useLocale } from "@/lib/locale";

/** "Ali 2022" for a citation chip; "[n]" when the paper is unknown. */
function chipLabel(p: ChatPaper | undefined, n: number) {
  if (!p) return `[${n}]`;
  const first = p.authors.find((a) => a !== "et al.");
  const last = first?.trim().split(/\s+/).at(-1);
  return [last, p.year].filter(Boolean).join(" ") || `[${n}]`;
}

const lastAnswer = (list: ChatMessage[]) => {
  for (let i = list.length - 1; i >= 0; i--) if (list[i].role === "assistant") return i;
  return null;
};

export default function ChatPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { t, locale } = useLocale();
  const c = t.chat;
  const x = CHAT_REFS_TEXT[locale];
  const userId = user?.id ?? "anon";
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadHistory(userId));
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ChatErrorCode | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [selected, setSelected] = useState<number | null>(() => lastAnswer(loadHistory(userId)));
  const [activeRef, setActiveRef] = useState<number | null>(null);
  const [refsOpen, setRefsOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);

  // Leaving the page cancels a question still on its way.
  useEffect(() => () => request.current?.abort(), []);

  const ask = useCallback(
    async (history: ChatMessage[]) => {
      request.current?.abort(); // one question at a time: a newer one replaces an older one
      const controller = new AbortController();
      request.current = controller;
      setMessages(history);
      saveHistory(userId, history);
      setError(null);
      setTruncated(false);
      setActiveRef(null);
      setLoading(true);
      try {
        const reply = await sendChat(history, controller.signal);
        if (controller.signal.aborted) return;
        const answer: ChatMessage = { role: "assistant", content: reply.content, papers: reply.papers ?? [], results: reply.results ?? 0 };
        const next = [...history, answer];
        setMessages(next);
        saveHistory(userId, next);
        setSelected(next.length - 1);
        setTruncated(reply.truncated);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof ChatError ? err.code : "failed");
      } finally {
        if (request.current === controller) {
          request.current = null;
          setLoading(false);
          inputRef.current?.focus();
        }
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
    timeout: x.timeout,
    failed: c.failed,
  };
  const lastIsUser = messages.at(-1)?.role === "user";
  const shown = selected != null ? messages[selected] : undefined;

  function openRef(i: number, n: number) {
    setSelected(i);
    setActiveRef(n);
    setRefsOpen(true);
  }

  return (
    <div className="mx-auto flex h-[calc(100dvh-65px)] max-w-7xl flex-col px-4 sm:px-8">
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
            onClick={() => {
              // A clean start: no old question, answer, references or typed text; then back to the dashboard's
              // Research assistant box, where a new chat begins.
              request.current?.abort();
              request.current = null;
              sessionStorage.removeItem(PENDING_QUESTION);
              clearHistory(userId);
              setMessages([]);
              setSelected(null);
              setActiveRef(null);
              setRefsOpen(false);
              setInput("");
              setLoading(false);
              setError(null);
              setTruncated(false);
              router.push("/dashboard");
            }}
          >
            <PlusIcon className="size-4" />
            {c.newChat}
          </Button>
        )}
      </div>

      <div className="flex min-h-0 flex-1 gap-4 pb-4">
        {/* conversation and synthesis */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-line bg-surface" aria-live="polite" aria-busy={loading}>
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
                {messages.map((m, i) =>
                  m.role === "user" ? (
                    <li key={i} className="flex justify-end">
                      <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-ee-md bg-ink px-4 py-3 text-[15px] leading-relaxed text-white sm:max-w-[75%]">
                        <span className="sr-only">{c.you}: </span>
                        {m.content}
                      </div>
                    </li>
                  ) : (
                    <li key={i} className="flex gap-3">
                      <span aria-hidden className="mt-1 grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-on-accent">
                        <SparkIcon className="size-4" />
                      </span>
                      <div
                        className={`min-w-0 flex-1 rounded-2xl rounded-es-md border bg-white px-4 py-3 text-[15px] leading-relaxed text-primary shadow-soft sm:px-5 sm:py-4 ${
                          selected === i && m.papers?.length ? "border-accent/40" : "border-line"
                        }`}
                      >
                        <span className="sr-only">{c.assistant}: </span>
                        <FormattedText
                          text={m.content}
                          cite={(n) => {
                            const p = m.papers?.find((q) => q.n === n);
                            if (!p) return null; // only real papers become citations
                            return (
                              <button
                                type="button"
                                onClick={() => openRef(i, n)}
                                title={p.title}
                                className={`mx-0.5 inline-flex translate-y-[-1px] items-center rounded-md border px-1.5 py-px align-baseline text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                                  selected === i && activeRef === n ? "border-accent bg-accent text-on-accent" : "border-line bg-soft text-primary hover:border-accent/60"
                                }`}
                              >
                                {chipLabel(p, n)}
                              </button>
                            );
                          }}
                        />
                        {!!m.papers?.length && (
                          <button
                            type="button"
                            onClick={() => openRef(i, m.papers![0].n)}
                            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-soft lg:hidden"
                          >
                            <BookIcon className="size-3.5" />
                            {x.show(m.papers.length)}
                          </button>
                        )}
                      </div>
                    </li>
                  ),
                )}

                {loading && (
                  <li className="flex gap-3">
                    <span aria-hidden className="mt-1 grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-on-accent">
                      <SparkIcon className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1 rounded-2xl rounded-es-md border border-line bg-white px-4 py-4 shadow-soft sm:px-5">
                      <p className="flex items-center gap-2 text-sm text-muted">
                        <span className="flex gap-1" aria-hidden>
                          {[0, 150, 300].map((d) => (
                            <span key={d} className="size-1.5 animate-bounce rounded-full bg-accent" style={{ animationDelay: `${d}ms` }} />
                          ))}
                        </span>
                        {x.searching}
                      </p>
                      <div aria-hidden className="mt-4 animate-pulse space-y-2.5">
                        <div className="h-5 w-2/3 rounded bg-soft" />
                        <div className="h-3 w-full rounded bg-soft" />
                        <div className="h-3 w-11/12 rounded bg-soft" />
                        <div className="h-3 w-4/5 rounded bg-soft" />
                      </div>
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
            className="pt-4"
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

        {/* references of the selected answer */}
        <ReferencesPanel
          papers={loading ? [] : shown?.role === "assistant" ? (shown.papers ?? []) : null}
          results={shown?.results ?? 0}
          loading={loading}
          active={activeRef}
          open={refsOpen}
          onClose={() => setRefsOpen(false)}
          x={x}
        />
      </div>
    </div>
  );
}
