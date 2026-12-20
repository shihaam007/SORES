"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRightIcon, ChatIcon, FileIcon, PlusIcon, RepoIcon, SearchIcon, SparkIcon } from "@/components/icons";
import { StatusBadge } from "@/components/repos/RepoParts";
import { Button, Card, buttonClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { PENDING_QUESTION, loadHistory } from "@/lib/chat";
import { useLocale } from "@/lib/locale";
import { formatDate, getRepoStats, listRepositories, type RepoStats, type Repository } from "@/lib/repositories";

export default function DashboardPage() {
  const { user } = useAuth();
  const { t, locale } = useLocale();
  const o = t.overview;
  const router = useRouter();
  const [stats, setStats] = useState<RepoStats | null>(null);
  const [recent, setRecent] = useState<Repository[] | null>(null);
  const [chatCount] = useState(() => (user ? loadHistory(user.id).length : 0));
  const [question, setQuestion] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([getRepoStats(), listRepositories()])
      .then(([s, repos]) => {
        if (cancelled) return;
        setStats(s);
        setRecent(repos.slice(0, 4));
      })
      .catch(() => {
        if (cancelled) return;
        setStats({ total: 0, draft: 0, active: 0, archived: 0 });
        setRecent([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!user) return null;

  const cards = [
    { label: o.totalRepos, value: stats?.total, Icon: RepoIcon },
    { label: o.activeRepos, value: stats?.active, Icon: SparkIcon },
    { label: o.draftRepos, value: stats?.draft, Icon: FileIcon },
    { label: o.chatMessages, value: chatCount, Icon: ChatIcon },
  ];

  function askAi(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (q) sessionStorage.setItem(PENDING_QUESTION, q);
    router.push("/chat");
  }

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-8 sm:py-10">
      {/* Welcome banner */}
      <section className="relative overflow-hidden rounded-2xl bg-ink px-6 py-8 text-white shadow-lift sm:px-10 sm:py-10">
        <div aria-hidden className="pointer-events-none absolute -top-24 -end-16 size-72 rounded-full bg-accent/30 blur-3xl" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.06] [background-image:radial-gradient(white_1px,transparent_1px)] [background-size:22px_22px]"
        />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.12em] text-accent uppercase rtl:tracking-normal">{t.dashboardHero.eyebrow}</p>
            <h1 className="mt-2 font-display text-[28px] leading-[1.1] font-extrabold sm:text-[36px]">
              {o.greeting(user.full_name.trim().split(/\s+/)[0])}
            </h1>
            <p className="mt-2 max-w-xl text-white/70">{o.subtitle}</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link href="/repositories?new=1" className={buttonClass("primary", "md")}>
              <PlusIcon className="size-4" />
              {t.dashboardHero.newRepo}
            </Link>
            <Link
              href="/chat"
              className={buttonClass("ghost", "md", "border border-white/20 text-white hover:bg-white/10")}
            >
              <ChatIcon className="size-4" />
              {t.dashboardHero.openChat}
            </Link>
          </div>
        </div>
      </section>

      {/* Summary cards */}
      <dl className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map(({ label, value, Icon }, i) => (
          <Card key={label} className="group relative overflow-hidden p-5 transition-shadow hover:shadow-lift">
            <span
              aria-hidden
              className={`absolute inset-x-0 top-0 h-1 ${i === 0 ? "bg-accent" : "bg-transparent group-hover:bg-accent/60"} transition-colors`}
            />
            <div className="flex items-start justify-between gap-2">
              <dt className="text-sm font-medium text-muted">{label}</dt>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-tint text-primary-hover">
                <Icon className="size-5" />
              </span>
            </div>
            <dd className="mt-4 font-display text-4xl leading-none font-extrabold tabular-nums">
              {value ?? <span className="inline-block h-9 w-12 animate-pulse rounded bg-soft align-middle" />}
            </dd>
          </Card>
        ))}
      </dl>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-5">
        <Card className="p-6 lg:col-span-3">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-xl">{o.recentRepos}</h2>
            <Link href="/repositories" className="text-sm font-medium text-primary-hover underline-offset-2 hover:underline">
              {o.viewAll}
            </Link>
          </div>

          {recent === null ? (
            <div className="mt-5 space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-lg bg-soft" />
              ))}
            </div>
          ) : recent.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-line bg-surface px-6 py-10 text-center">
              <p className="text-muted">{o.noRepos}</p>
              <Link href="/repositories" className={buttonClass("primary", "md", "mt-4")}>
                <PlusIcon className="size-4" />
                {o.createFirst}
              </Link>
            </div>
          ) : (
            <ul className="-mx-2 mt-4 divide-y divide-line-soft">
              {recent.map((repo) => (
                <li key={repo.id}>
                  <Link
                    href={`/repositories/${repo.id}`}
                    className="flex items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-soft/60"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-tint text-primary-hover">
                      <RepoIcon className="size-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{repo.name}</span>
                      <span className="block text-xs text-muted">{o.updated(formatDate(repo.updated_at, locale))}</span>
                    </span>
                    <StatusBadge status={repo.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-6 lg:col-span-2">
          <section className="relative overflow-hidden rounded-xl border border-accent/30 bg-gradient-to-br from-highlight/70 via-white to-white p-6 shadow-soft">
            <span className="grid size-10 place-items-center rounded-lg bg-accent text-on-accent">
              <SparkIcon className="size-5" />
            </span>
            <h2 className="mt-4 font-display text-xl">{o.askAi}</h2>
            <p className="mt-1 text-sm text-muted">{o.askAiHint}</p>
            <form onSubmit={askAi} className="mt-5 flex gap-2">
              <label htmlFor="quick-ask" className="sr-only">
                {o.askPlaceholder}
              </label>
              <input
                id="quick-ask"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={o.askPlaceholder}
                className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3.5 py-2.5 text-sm text-primary outline-none transition placeholder:text-muted/70 focus:border-primary-hover focus:ring-2 focus:ring-highlight"
              />
              <Button type="submit" className="shrink-0">
                {question.trim() ? o.ask : o.openChat}
              </Button>
            </form>
          </section>

          <Link
            href="/search"
            className="group flex items-center gap-4 rounded-xl border border-line bg-white p-5 shadow-soft transition-shadow hover:shadow-lift"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-tint text-primary-hover">
              <SearchIcon className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{o.searchPapers}</span>
              <span className="block text-sm text-muted">{o.searchPapersHint}</span>
            </span>
            <ArrowRightIcon className="size-5 text-muted transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100" />
          </Link>
        </div>
      </div>
    </div>
  );
}
