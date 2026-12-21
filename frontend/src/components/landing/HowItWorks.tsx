"use client";

import { ArrowRightIcon, FileIcon, QuoteIcon, SearchIcon } from "@/components/icons";
import { useLocale } from "@/lib/locale";

/** Skeleton line used in the little product previews. */
function Bar({ w, tone = "bg-line-soft" }: { w: string; tone?: string }) {
  return <span className={`block h-2 rounded-full ${tone}`} style={{ width: w }} />;
}

function AskPreview({ question }: { question: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-line bg-surface p-3 shadow-soft">
      <SearchIcon className="mt-0.5 size-4 shrink-0 text-muted" />
      <p className="line-clamp-2 flex-1 text-[13px] leading-snug text-primary">
        {question}
        <span aria-hidden className="ms-0.5 inline-block h-3.5 w-px translate-y-0.5 animate-pulse bg-primary" />
      </p>
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent text-on-accent">
        <ArrowRightIcon className="size-3.5 rtl:-scale-x-100" />
      </span>
    </div>
  );
}

function PapersPreview({ label }: { label: string }) {
  const rows = [
    ["78%", "52%"],
    ["64%", "40%"],
    ["86%", "47%"],
  ];
  return (
    <div className="rounded-xl border border-line bg-surface p-3 shadow-soft">
      <p className="text-[11px] font-semibold tracking-wide text-muted uppercase rtl:tracking-normal">{label}</p>
      <ul className="mt-2.5 space-y-2.5">
        {rows.map(([a, b], i) => (
          <li key={i} className="flex items-center gap-2.5">
            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-highlight text-primary-hover">
              <FileIcon className="size-3.5" />
            </span>
            <span className="flex-1 space-y-1.5">
              <Bar w={a} tone="bg-primary/15" />
              <Bar w={b} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Cite({ n }: { n: number }) {
  return (
    <span className="mx-1 inline-grid size-4 shrink-0 place-items-center rounded bg-highlight text-[10px] font-semibold text-primary-hover">
      {n}
    </span>
  );
}

function AnswerPreview({ source }: { source: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-3 shadow-soft">
      <div className="space-y-2">
        <div className="flex items-center">
          <Bar w="70%" tone="bg-primary/15" />
          <Cite n={1} />
        </div>
        <Bar w="92%" />
        <div className="flex items-center">
          <Bar w="55%" />
          <Cite n={2} />
        </div>
      </div>
      <p className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-2 py-1 text-[11px] font-medium text-primary">
        <QuoteIcon className="size-3 text-primary-hover" />
        {source} 1
      </p>
    </div>
  );
}

export function HowItWorks() {
  const { t } = useLocale();
  const h = t.howItWorks;
  const previews = [
    <AskPreview key="ask" question={t.useCases.tabs.health.cards[0].question} />,
    <PapersPreview key="papers" label={h.demoPapers} />,
    <AnswerPreview key="answer" source={h.demoSource} />,
  ];

  return (
    <ol className="mt-12 grid gap-5 md:grid-cols-3">
      {h.steps.map((step, i) => (
        <li
          key={step.title}
          className="reveal group relative flex flex-col rounded-2xl border border-line bg-white p-6 shadow-soft transition duration-300 hover:-translate-y-1 hover:border-primary/20 hover:shadow-lift"
        >
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-full bg-ink font-display text-sm text-white transition-colors duration-300 group-hover:bg-accent group-hover:text-on-accent">
              {i + 1}
            </span>
            <span className="text-xs font-semibold tracking-wide text-primary-hover uppercase rtl:tracking-normal">
              {h.step(i + 1)}
            </span>
          </div>
          <h3 className="mt-4 font-display text-xl leading-snug">{step.title}</h3>
          <p className="mt-2 text-[15px] leading-relaxed text-muted">{step.body}</p>
          <div className="mt-6 flex-1 content-end">{previews[i]}</div>
        </li>
      ))}
    </ol>
  );
}
