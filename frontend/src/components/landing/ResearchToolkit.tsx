"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightIcon, DownloadIcon, PlusIcon } from "@/components/icons";
import { useAuth } from "@/lib/auth";
import { PENDING_QUESTION } from "@/lib/chat";
import { useLocale } from "@/lib/locale";
import { toolkitCopy } from "./toolkitCopy";

const heading = "font-display text-3xl leading-tight sm:text-4xl";
const wrap = "relative z-10 mx-auto max-w-[1200px] px-4 py-14 sm:px-6 sm:py-20";
const action = "inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white hover:bg-accent-hover";

export function ResearchToolkit() {
  const { t, locale } = useLocale();
  const c = toolkitCopy[locale];
  const { user, loading } = useAuth();
  const router = useRouter();
  const fields = Object.values(t.useCases.tabs);
  const [field, setField] = useState(0);
  const [choice, setChoice] = useState(0);
  const [draft, setDraft] = useState<string | null>(null);
  const question = draft ?? fields[field].cards[choice].question;
  const empty = () => c.fields.map(() => "");
  const [rows, setRows] = useState(() => [empty(), empty()]);
  const [checked, setChecked] = useState(() => c.checks.map(() => false));
  const count = checked.filter(Boolean).length;

  function download() {
    const text = [
      "SORES", c.question, question, "", c.compare,
      ...rows.map((row, i) => [i + 1, ...row.map((value, j) => c.fields[j] + " — " + (value || "…"))].join("\n")),
      "", c.review, ...c.checks.map((item,i) => (checked[i] ? "[✓] " : "[ ] ") + item),
    ].join("\n\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], {type: "text/plain;charset=utf-8"}));
    link.download = "SORES-" + locale + ".txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return (
    <>
      <section id="features" className="scroll-mt-20 border-y border-line bg-white">
        <div className={wrap}>
          <h2 className={heading}>{c.title}</h2>
          <p className="mt-3 text-muted">{c.intro}</p>
          <div className="mt-7 flex flex-wrap gap-2">
            {fields.map((item,i) => (
              <button key={item.label} aria-pressed={field === i} className="rounded-full border border-line px-4 py-2 text-sm font-semibold hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-white"
                onClick={() => { setField(i); setChoice(0); setDraft(null); }}>{item.label}</button>
            ))}
          </div>
          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.15fr]">
            <div className="space-y-2" key={field}>
              {fields[field].cards.map((card,i) => (
                <button key={card.title} aria-pressed={choice === i && draft === null}
                  className="step-enter flex w-full items-center justify-between gap-4 rounded-2xl border border-line p-4 text-start hover:border-accent aria-pressed:border-accent aria-pressed:bg-page/60"
                  onClick={() => {setChoice(i); setDraft(null);}}>
                  <span><strong className="block text-accent">{card.title}</strong><span className="mt-1 block text-sm leading-relaxed text-muted">{card.question}</span></span>
                  <ArrowRightIcon className="size-5 shrink-0 text-accent rtl:rotate-180" />
                </button>
              ))}
            </div>
            <div className="flex flex-col rounded-3xl bg-linear-to-br from-[#10255e] to-[#173fa5] p-6 text-white sm:p-8">
              <label htmlFor="study-question" className="font-semibold text-highlight">{c.question}</label>
              <textarea id="study-question" dir="auto" rows={4} maxLength={4000} value={question} onChange={e => setDraft(e.target.value)}
                className="my-4 w-full flex-1 resize-y rounded-lg bg-transparent font-display text-xl leading-snug outline-offset-4 sm:text-2xl" />
              <div className="flex flex-wrap items-center gap-4">
                <button disabled={!question.trim()} className="rounded-xl bg-white px-5 py-3 font-semibold text-accent disabled:opacity-50"
                  onClick={() => {
                    sessionStorage.setItem(PENDING_QUESTION, question.trim());
                    router.push(user || loading ? "/chat" : "/login");
                  }}>{c.ask}</button>
                <a href="#compare" className="inline-flex items-center gap-2 text-sm font-medium hover:underline">{c.compare}<ArrowRightIcon className="size-4 rotate-90" /></a>
              </div>
              {!user && <p className="mt-4 text-xs text-highlight">{t.hero.signInNote}</p>}
            </div>
          </div>
        </div>
      </section>
      <section id="compare" className={wrap + " scroll-mt-20"}>
        <h2 className={heading}>{c.compare}</h2>
        <p className="mt-3 max-w-2xl text-muted">{c.notes}</p>
        <div className="mt-7 overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
          <div className="hidden grid-cols-4 bg-[#112865] text-sm font-semibold text-white md:grid">
            {c.fields.map(label => <div key={label} className="p-4">{label}</div>)}
          </div>
          {rows.map((row,i) => (
            <div key={i} className="grid gap-px border-b-4 border-line bg-line last:border-0 md:grid-cols-4 md:border-b">
              {row.map((value,j) => (
                <label key={j} className="bg-white p-3">
                  <span className="mb-1 block text-sm font-medium text-accent md:sr-only">{c.fields[j]} · {i+1}</span>
                  <textarea dir="auto" rows={2} value={value} placeholder={j === 0 ? "0"+(i+1)+"  ·  DOI / URL" : "…"}
                    className="block w-full resize-y rounded-lg p-1 text-sm focus:bg-page/50 focus:outline-accent"
                    onChange={e => setRows(rows.map((r,k) => k === i ? r.map((v,l) => l === j ? e.target.value : v) : r))} />
                </label>
              ))}
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-4">
          <button className={action} onClick={() => setRows([...rows,empty()])}><PlusIcon className="size-4" />{c.add}</button>
          {rows.length > 1 && !rows[rows.length-1].some(Boolean) && <button className="text-sm text-muted hover:underline" onClick={() => setRows(rows.slice(0,-1))}>{c.remove}</button>}
        </div>
      </section>
      <section id="faq" className="scroll-mt-20 border-t border-line bg-white">
        <div className={wrap + " grid items-start gap-8 lg:grid-cols-[2fr_3fr] lg:gap-16"}>
          <div>
            <h2 className={heading}>{c.review}</h2>
            <div className="my-6 flex items-center gap-4">
              <progress className="h-2 min-w-0 flex-1 accent-accent" aria-label={c.review} value={count} max={checked.length} />
              <b className="text-accent" aria-live="polite">{count} / {checked.length}</b>
            </div>
            <button className={action} onClick={download}><DownloadIcon className="size-5" />{c.save}</button>
            <p className="mt-3 text-sm leading-relaxed text-muted">{c.hint}</p>
          </div>
          <div className="divide-y divide-line">
            {c.checks.map((item,i) => (
              <label key={i} className="flex cursor-pointer items-start gap-4 py-4 first:pt-0">
                <input type="checkbox" checked={checked[i]} onChange={() => setChecked(checked.map((v,j) => i === j ? !v : v))} className="mt-1 size-5 shrink-0 accent-accent" />
                {item}
              </label>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
