"use client";

import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";

const MODULES = [
  { key: "research", phase: 3, color: "bg-iris" },
  { key: "forms", phase: 1, color: "bg-teal" },
  { key: "analysis", phase: 2, color: "bg-gold" },
  { key: "repository", phase: 4, color: "bg-navy" },
] as const;

export default function DashboardPage() {
  const { user } = useAuth();
  const { t } = useLocale();
  const firstName = user?.full_name.split(" ")[0] ?? "";

  return (
    <div className="mx-auto max-w-4xl px-8 py-16">
      <p className="text-sm text-muted">{t.dashboard.welcome(firstName)}</p>
      <h1 className="mt-1 font-display text-3xl font-bold text-navy">{t.dashboard.title}</h1>

      <form onSubmit={(e) => e.preventDefault()} className="mt-8">
        <div className="flex items-center gap-2 rounded-xl border border-line bg-white p-2 shadow-sm focus-within:border-iris focus-within:ring-2 focus-within:ring-iris-light">
          <input
            aria-label={t.dashboard.inputLabel}
            placeholder={t.dashboard.placeholder}
            className="flex-1 bg-transparent px-3 py-2.5 outline-none"
          />
          <button
            type="submit"
            disabled
            title={t.dashboard.searchSoon}
            className="rounded-xl bg-iris px-5 py-2.5 text-sm font-medium text-white opacity-60"
          >
            {t.dashboard.search}
          </button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {t.dashboard.examples.map((q) => (
            <span key={q} className="rounded-full border border-line bg-white px-3 py-1.5 text-xs text-muted">
              {q}
            </span>
          ))}
        </div>
      </form>

      <h2 className="mt-16 font-display text-lg font-semibold text-navy">{t.dashboard.modulesTitle}</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {MODULES.map((m) => (
          <div key={m.key} className="rounded-xl border border-line bg-white p-5">
            <span className={`block h-1.5 w-10 rounded-full ${m.color}`} />
            <h3 className="mt-4 font-display font-semibold text-navy">{t.dashboard.modules[m.key].title}</h3>
            <p className="mt-1 text-sm text-muted">{t.dashboard.modules[m.key].desc}</p>
            <p className="mt-4 text-xs font-medium text-iris">
              {t.common.comingSoon} · {t.common.phase(m.phase)}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
