"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { PENDING_QUESTION } from "@/lib/chat";
import { ArrowRightIcon, SearchIcon } from "@/components/icons";
import { useLocale } from "@/lib/locale";
import { ResearchBook } from "./ResearchBook";

export function Hero() {
  const { t } = useLocale();
  const hero = t.hero;
  const router = useRouter();
  const { user, loading } = useAuth();

  return (
    <section className="relative -mt-20 overflow-hidden bg-[#f3f7ff] bg-[radial-gradient(ellipse_at_50%_100%,#dbe8ff,transparent_58%),linear-gradient(160deg,#f7faff,#edf4ff)] text-center text-primary">
      <div className="mx-auto flex min-h-[min(96svh,1020px)] max-w-[1280px] flex-col items-center px-4 pt-[clamp(6.75rem,15svh,9rem)]">
        <p className="flex items-center justify-center gap-3 text-xs font-bold tracking-[0.16em] text-accent uppercase rtl:tracking-normal">
          <span aria-hidden className="h-px w-7 bg-accent-light" />
          {hero.eyebrow}
          <span aria-hidden className="h-px w-7 bg-accent-light" />
        </p>
        <h1 className="mt-[clamp(0.75rem,2svh,1.5rem)] font-display text-[clamp(2rem,min(5.8vw,9svh),5rem)] max-sm:text-[clamp(1.85rem,9.3vw,2.75rem)] leading-[1.1] font-extrabold tracking-[-0.05em] text-balance rtl:leading-[1.4] rtl:tracking-normal">
          {hero.title1}{" "}
          <span className="inline-block text-accent ltr:font-serif ltr:font-medium ltr:italic">{hero.title2}</span>
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-balance text-muted sm:text-lg">{hero.subtitle}</p>
        <form
          role="search"
          className="mt-7 flex w-full max-w-2xl items-center gap-3 rounded-full bg-white p-2 ps-5 text-primary border border-line shadow-[0_10px_32px_#1a49e01a] transition-shadow focus-within:ring-4 focus-within:ring-accent/20"
          onSubmit={(event) => {
            event.preventDefault();
            const query = String(new FormData(event.currentTarget).get("q") ?? "").trim();
            if (!query) return;
            sessionStorage.setItem(PENDING_QUESTION, query);
            router.push(user || loading ? "/chat" : "/login");
          }}
        >
          <SearchIcon className="hidden size-5 shrink-0 text-muted sm:block" />
          <input type="search" name="q" dir="auto" required pattern=".*\S.*" maxLength={4000}
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
            aria-label={hero.searchHint} placeholder={hero.searchHint} />
          <button type="submit" aria-label={hero.searchLabel}
            className="flex h-12 min-w-12 items-center justify-center gap-2 rounded-full bg-accent font-semibold text-white transition-colors hover:bg-accent-hover sm:px-6">
            <SearchIcon className="size-5 sm:hidden" />
            <span className="hidden sm:inline">{hero.searchLabel}</span>
            <ArrowRightIcon className="hidden size-4 sm:block rtl:rotate-180" />
          </button>
        </form>
        <a href="#how-it-works" className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-accent hover:underline">
          {t.landingNav.howItWorks}
          <ArrowRightIcon className="size-4 rotate-90" />
        </a>
        <div className="relative flex min-h-[clamp(12rem,33svh,24rem)] w-full flex-1 items-center justify-center">
          <svg aria-hidden="true" viewBox="0 0 1440 360" preserveAspectRatio="none" className="pointer-events-none absolute bottom-0 left-1/2 -z-10 h-full w-screen -translate-x-1/2">
            <g fill="none" stroke="#4e7ff6" strokeOpacity=".16">
              {Array.from({ length: 22 }, (_, i) => (
                <path key={i} d={`M0 ${60+i*12} C300 ${360-i*13} 420 ${180+i*8} 720 290 S1140 ${-40+i*16} 1440 ${235-i*8}`} />
              ))}
            </g>
          </svg>
          <div data-book className="absolute inset-0 flex items-center justify-center">
            <ResearchBook />
          </div>
        </div>
      </div>
    </section>
  );
}
