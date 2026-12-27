"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AskBox } from "@/components/dashboard/AskBox";
import { ChatIcon, RepoIcon, SparkIcon } from "@/components/icons";
import { useAuth } from "@/lib/auth";
import { PENDING_QUESTION, listChats, setActiveChat } from "@/lib/chat";
import { useLocale } from "@/lib/locale";
import { formatDate, listRepositories, type Repository } from "@/lib/repositories";

const CARD =
  "flex min-h-32 flex-col items-start rounded-2xl border border-line bg-white p-4 text-start transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover";

function CardTag({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-highlight/50 px-2.5 py-1 text-xs font-medium text-accent">
      {icon}
      {children}
    </span>
  );
}

/** Home for signed-in people: one question box, then up to three ways to carry on. */
export default function DashboardPage() {
  const { user } = useAuth();
  const { t, locale } = useLocale();
  const h = t.home;
  const router = useRouter();
  // The newest chat; its card opens it again.
  const [lastChat] = useState(() => (user ? listChats(user.id)[0] : undefined));
  const lastQuestion = lastChat?.messages.findLast((m) => m.role === "user")?.content;
  // undefined while loading; null when there is none (or it could not be loaded).
  const [repo, setRepo] = useState<Repository | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    listRepositories()
      .then((repos) => !cancelled && setRepo(repos[0] ?? null))
      .catch(() => !cancelled && setRepo(null));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!user) return null;

  const suggestions = t.chat.suggestions.slice(0, 3 - (lastQuestion ? 1 : 0) - (repo === null ? 0 : 1));

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-65px)] max-w-[840px] flex-col justify-center px-4 py-10 sm:px-8">
      <h1 className="mb-7 text-center font-display text-[28px] leading-[1.15] text-balance sm:text-[36px]">
        {h.greeting(user.full_name.trim().split(/\s+/)[0])}
      </h1>

      <AskBox />

      <div className="mt-10 grid gap-3 sm:grid-cols-3">
        {lastQuestion && (
          <Link href="/chat" onClick={() => user && lastChat && setActiveChat(user.id, lastChat.id)} className={CARD}>
            <CardTag icon={<ChatIcon className="size-3.5" />}>{h.resume}</CardTag>
            <span dir="auto" className="mt-3 line-clamp-3 text-sm leading-relaxed">
              {lastQuestion}
            </span>
          </Link>
        )}
        {repo === undefined && <div aria-hidden className="min-h-32 animate-pulse rounded-2xl bg-soft" />}
        {repo && (
          <Link href={`/repositories/${repo.id}`} className={CARD}>
            <CardTag icon={<RepoIcon className="size-3.5" />}>{h.recentRepo}</CardTag>
            <span dir="auto" className="mt-3 line-clamp-2 text-sm leading-relaxed">
              {repo.name}
            </span>
            <span className="mt-auto pt-2 text-xs text-muted">{h.updated(formatDate(repo.updated_at, locale))}</span>
          </Link>
        )}
        {suggestions.map((question) => (
          <button
            key={question}
            type="button"
            onClick={() => {
              sessionStorage.setItem(PENDING_QUESTION, question);
              router.push("/chat");
            }}
            className={CARD}
          >
            <CardTag icon={<SparkIcon className="size-3.5" />}>{h.suggested}</CardTag>
            <span className="mt-3 text-sm leading-relaxed">{question}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
