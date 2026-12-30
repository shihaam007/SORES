"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CHAT_REFS_TEXT } from "@/components/chat/chat-text";
import { FormattedText } from "@/components/chat/FormattedText";
import { ReferencesPanel } from "@/components/chat/ReferencesPanel";
import { ArrowRightIcon, BookIcon, PlusIcon, SendIcon, SparkIcon } from "@/components/icons";
import { Button, buttonClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import {
  CHATS_CHANGED,
  ChatError,
  PENDING_QUESTION,
  activeChat,
  loadChat,
  newChatId,
  renamedTitle,
  saveChat,
  sendChat,
  setActiveChat,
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

function subscribeChats(onChange: () => void) {
  window.addEventListener(CHATS_CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHATS_CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export default function ChatPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { t, locale } = useLocale();
  const c = t.chat;
  const x = CHAT_REFS_TEXT[locale];
  const userId = user?.id ?? "anon";
  // The chat open in this tab: a saved one (its id) or a new, empty one (null). See lib/chat.ts.
  const [opened] = useState(() => activeChat(userId));
  const chatRef = useRef<string | null>(opened);
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadChat(userId, opened));
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ChatErrorCode | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [selected, setSelected] = useState<number | null>(() => lastAnswer(loadChat(userId, opened)));
  const [activeRef, setActiveRef] = useState<number | null>(null);
  const [refsOpen, setRefsOpen] = useState(false); // small screens: the References overlay
  const [docked, setDocked] = useState(true); // large screens: the References column
  const bottomRef = useRef<HTMLDivElement>(null);
  // A name the user gave this chat in the sidebar (kept in this browser) replaces its first question at the top.
  const customTitle = useSyncExternalStore(
    subscribeChats,
    () => renamedTitle(userId, activeChat(userId)),
    () => "",
  );
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);

  // Leaving the page cancels a question still on its way.
  useEffect(() => () => request.current?.abort(), []);

  /** Shows one chat (or a new, empty one) and nothing of the one before: its request is cancelled. */
  const show = useCallback((id: string | null, list: ChatMessage[]) => {
    request.current?.abort();
    request.current = null;
    chatRef.current = id;
    setMessages(list);
    setSelected(lastAnswer(list));
    setActiveRef(null);
    setRefsOpen(false);
    setInput("");
    setLoading(false);
    setError(null);
    setTruncated(false);
  }, []);

  const ask = useCallback(
    async (history: ChatMessage[]) => {
      request.current?.abort(); // one question at a time: a newer one replaces an older one
      const controller = new AbortController();
      request.current = controller;
      let id = chatRef.current;
      if (!id) {
        // The first question of a new chat gives it its id.
        id = newChatId();
        chatRef.current = id;
        setActiveChat(userId, id);
      }
      setMessages(history);
      saveChat(userId, id, history);
      setError(null);
      setTruncated(false);
      setActiveRef(null);
      setLoading(true);
      const started = Date.now();
      try {
        const reply = await sendChat(history, controller.signal);
        if (controller.signal.aborted || chatRef.current !== id) return;
        const answer: ChatMessage = {
          role: "assistant",
          content: reply.content,
          papers: reply.papers ?? [],
          results: reply.results ?? 0,
          seconds: Math.max(1, Math.round((Date.now() - started) / 1000)),
        };
        const next = [...history, answer];
        setMessages(next);
        saveChat(userId, id, next);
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

  // Each time the page is shown: a question typed into the dashboard's quick-ask box starts a new chat
  // (never added to the previous one); otherwise the chat picked meanwhile (Recent chats, or "+ New") is shown.
  useEffect(() => {
    // Deferred (and cancellable) so React's dev double-run of effects can't send it twice.
    const timer = setTimeout(() => {
      const pending = sessionStorage.getItem(PENDING_QUESTION);
      if (pending) {
        sessionStorage.removeItem(PENDING_QUESTION);
        setActiveChat(userId, null);
        show(null, []);
        void ask([{ role: "user", content: pending }]);
        return;
      }
      const open = activeChat(userId);
      if (open !== chatRef.current) show(open, loadChat(userId, open));
    }, 0);
    return () => clearTimeout(timer);
  }, [ask, show, userId]);

  // A chat picked in the sidebar while this page is open.
  useEffect(() => {
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<{ open: string | null }>).detail;
      if (!detail || detail.open === chatRef.current) return;
      show(detail.open, loadChat(userId, detail.open));
    };
    window.addEventListener(CHATS_CHANGED, onChange);
    return () => window.removeEventListener(CHATS_CHANGED, onChange);
  }, [show, userId]);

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
  // The question an answer belongs to: the user message just before it (the newest one while loading).
  const questionOf = (i: number | null) => {
    const end = i == null || loading ? messages.length : i;
    for (let j = end - 1; j >= 0; j--) if (messages[j].role === "user") return messages[j].content;
    return "";
  };
  const thread = messages.find((m) => m.role === "user")?.content ?? "";

  function openRef(i: number, n: number) {
    setSelected(i);
    setActiveRef(n);
    setRefsOpen(true);
    setDocked(true);
  }

  function newChat() {
    // A clean start: no old question, answer, references or typed text; then back to the dashboard's
    // Research assistant box, where a new chat begins.
    // The old chat stays under Recent chats.
    sessionStorage.removeItem(PENDING_QUESTION);
    setActiveChat(userId, null);
    show(null, []);
    router.push("/dashboard");
  }

  const composer = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send(input);
      }}
      className="mx-auto w-full max-w-3xl"
    >
      <div className="flex items-end gap-2 rounded-2xl border border-line bg-white p-2 shadow-lift focus-within:border-primary-hover focus-within:ring-2 focus-within:ring-highlight">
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
          placeholder={messages.length ? x.followUp : c.placeholder}
          maxLength={8000}
          className="max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] outline-none [field-sizing:content] placeholder:text-muted/70"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label={c.send}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-on-accent transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover disabled:opacity-40"
        >
          <SendIcon className="size-4 rtl:-scale-x-100" />
        </button>
      </div>
      <p className="mt-2 text-center text-xs text-muted">{c.disclaimer}</p>
    </form>
  );

  return (
    <div className="flex h-[calc(100dvh-65px)] min-h-0 border-t border-line">
      {/* conversation and synthesis */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3 sm:px-6">
          <h1 className="min-w-0 flex-1 truncate text-[15px] font-semibold">{customTitle || thread || c.title}</h1>
          {!!shown?.papers?.length && !docked && (
            <button
              type="button"
              onClick={() => {
                setDocked(true);
                setRefsOpen(true);
              }}
              className="hidden items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:bg-soft lg:inline-flex"
            >
              <BookIcon className="size-4" />
              {x.show(shown.papers.length)}
            </button>
          )}
          {messages.length > 0 && (
            <Button variant="outline" size="sm" onClick={newChat}>
              <PlusIcon className="size-4" />
              {c.newChat}
            </Button>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto" aria-live="polite" aria-busy={loading}>
          {messages.length === 0 && !loading ? (
            <div className="mx-auto flex h-full max-w-xl flex-col items-center justify-center px-6 py-10 text-center">
              <span className="grid size-14 place-items-center rounded-2xl bg-accent text-on-accent shadow-lift">
                <SparkIcon className="size-6" />
              </span>
              <h2 className="mt-5 font-display text-2xl">{c.emptyTitle}</h2>
              <p className="mt-2 text-muted">{c.emptyHint}</p>
              <div className="mt-6 grid w-full gap-2">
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
            <ol className="mx-auto max-w-3xl space-y-8 px-4 py-8 sm:px-6">
              {messages.map((m, i) =>
                m.role === "user" ? (
                  <li key={i} className="flex justify-end">
                    <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-highlight/50 px-4 py-3 text-[15px] leading-relaxed text-primary">
                      <span className="sr-only">{c.you}: </span>
                      {m.content}
                    </div>
                  </li>
                ) : (
                  <li key={i}>
                    <p className="mb-3 flex items-center gap-1.5 text-sm text-muted">
                      <SparkIcon className="size-3.5 text-accent" />
                      <span className="sr-only">{c.assistant}: </span>
                      {m.seconds ? x.answer(m.seconds) : c.assistant}
                    </p>
                    <div className="text-[15.5px] leading-[1.75] text-primary">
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
                              className={`mx-0.5 inline-flex translate-y-[-1px] items-center rounded-md px-1.5 py-px align-baseline text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                                selected === i && activeRef === n ? "bg-accent text-on-accent" : "bg-soft text-primary hover:bg-highlight/60"
                              }`}
                            >
                              {chipLabel(p, n)}
                            </button>
                          );
                        }}
                      />
                    </div>
                    {!!m.papers?.length && (
                      <button
                        type="button"
                        onClick={() => openRef(i, m.papers![0].n)}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-muted hover:bg-soft lg:hidden"
                      >
                        <BookIcon className="size-3.5" />
                        {x.show(m.papers.length)}
                      </button>
                    )}
                  </li>
                ),
              )}

              {loading && (
                <li>
                  <p className="flex items-center gap-2 text-sm text-muted">
                    <span className="flex gap-1" aria-hidden>
                      {[0, 150, 300].map((d) => (
                        <span key={d} className="size-1.5 animate-bounce rounded-full bg-accent" style={{ animationDelay: `${d}ms` }} />
                      ))}
                    </span>
                    {x.searching}
                  </p>
                  <div aria-hidden className="mt-4 animate-pulse space-y-3">
                    <div className="h-6 w-2/3 rounded bg-soft" />
                    <div className="h-3.5 w-full rounded bg-soft" />
                    <div className="h-3.5 w-11/12 rounded bg-soft" />
                    <div className="h-3.5 w-4/5 rounded bg-soft" />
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

        <div className="px-4 pt-2 pb-4 sm:px-6">{composer}</div>
      </div>

      {/* references of the selected answer */}
      <ReferencesPanel
        papers={loading ? [] : shown?.role === "assistant" ? (shown.papers ?? []) : null}
        results={shown?.results ?? 0}
        title={questionOf(selected)}
        loading={loading}
        active={activeRef}
        open={refsOpen}
        docked={docked}
        onClose={() => {
          setRefsOpen(false);
          setDocked(false);
        }}
        x={x}
      />
    </div>
  );
}
