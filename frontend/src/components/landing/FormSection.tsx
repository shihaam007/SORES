"use client";

import { useEffect, useRef, useState } from "react";
import { BookIcon, CheckIcon, ChartIcon, FileIcon, FormIcon, SearchIcon } from "@/components/icons";
import { useLocale } from "@/lib/locale";
import { AiPrompt } from "./AiPrompt";
import { researchSteps } from "./researchSteps";

import styles from "./ResearchProgress.module.css";

const icons = [SearchIcon, FileIcon, FormIcon, ChartIcon, BookIcon];

export function FormSection() {
  const { t, locale } = useLocale();
  const copy = researchSteps[locale];
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const section = useRef<HTMLElement>(null);
  const [title, description, example, ...rows] = copy.steps[index];
  const survey = t.formSection.example;

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const stop = () => { if (motion.matches) setPaused(true); };
    stop();
    motion.addEventListener("change", stop);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.intersectionRatio >= 0.25), { threshold: 0.25 });
    observer.observe(section.current!);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", stop);
    };
  }, []);

  return (
    <section id="forms" ref={section} className="mx-auto max-w-[1200px] scroll-mt-20 px-4 py-12 sm:px-6 sm:py-16">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-2xl leading-tight sm:text-4xl">{copy.title}</h2>
        <button type="button" onClick={() => setPaused(!paused)} className="shrink-0 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-accent">
          <span aria-hidden>{paused ? "▶" : "Ⅱ"}</span> {paused ? copy.play : copy.pause}
        </button>
      </div>
      <div className={styles.track} role="group" aria-label={copy.title}>
        <div className={styles.rail} aria-hidden>
          <div className={styles.fill} style={{ width: (index / (icons.length - 1)) * 100 + "%" }} />
        </div>
        {copy.labels.map((label, i) => {
          const Icon = i < index ? CheckIcon : icons[i];
          const active = i === index;
          return (
            <button id={"research-step-" + i} key={i} type="button" aria-pressed={active} aria-current={active ? "step" : undefined}
              aria-label={i+1 + ". " + label}
              onClick={() => { setPaused(true); setIndex(i); }}
              className={styles.step + (i < index ? " " + styles.done : "")}>
              <span className={styles.node} aria-hidden>
                <Icon className="size-5 sm:size-6" />
                {active && (
                  <svg className={styles.clock} viewBox="0 0 80 80">
                    <circle cx="40" cy="40" r="38" fill="none" stroke="currentColor" className="text-accent"
                      strokeWidth="3.5" strokeLinecap="round" pathLength="100"
                      style={{ animationPlayState: visible && !paused ? "running" : "paused" }}
                      onAnimationEnd={() => setIndex(current => (current + 1) % icons.length)} />
                  </svg>
                )}
              </span>
              <span className="hidden sm:block">{label}</span>
              <span className="sm:hidden">0{i+1}</span>
            </button>
          );
        })}
      </div>
      <div className="grid items-center gap-6 rounded-3xl border border-line bg-white p-5 sm:p-8 lg:grid-cols-2 lg:gap-12">
        <div onFocusCapture={() => setPaused(true)}>
          <div key={index} className="step-enter lg:min-h-48">
            <p className="text-sm font-bold text-accent" dir="ltr">0{index+1} / 05 <span className="sm:hidden">· {copy.labels[index]}</span></p>
            <h3 className="mt-3 font-display text-2xl leading-tight sm:text-3xl">{title}</h3>
            <p className="mt-3 leading-relaxed text-muted">{description}</p>
          </div>
          <AiPrompt className="mt-5" label={copy.input} placeholder={copy.input} submitLabel={copy.submit}
            toQuestion={index === 2 ? t.formSection.prompt : topic => [title, topic].join(" — ")} />
        </div>
        <div className="rounded-2xl bg-page p-3 sm:p-6">
          <div key={index} className="step-enter min-h-72 rounded-xl border border-line bg-white p-5 shadow-soft">
            <p className="text-xs font-semibold text-accent">{copy.sample}</p>
            <h4 className="mt-2 font-display text-xl">{example}</h4>
            {index === 2 ? (
              <div className="mt-4 space-y-3 text-sm">
                <p>{survey.q2}</p>
                <div className="flex gap-2">{survey.a2.map(a => <span key={a} className="flex-1 rounded-lg border border-line p-2 text-center first:bg-page">{a}</span>)}</div>
                <p>{survey.q3}</p>
                {survey.a3.map(a => <p key={a} className="text-muted">○ {a}</p>)}
              </div>
            ) : index === 3 ? (
              <div className="mt-4 space-y-4 text-sm">
                <p className="text-muted">{rows[0]}</p>
                {survey.a3.map((a,i) => {
                  const value = [86, 64, 42][i];
                  return <div key={a}>
                    <div className="mb-1 flex justify-between"><span>{a}</span><strong>{value}%</strong></div>
                    <div className="h-3 rounded-full bg-page"><div className="h-full rounded-full bg-accent" style={{width: value + "%"}} /></div>
                  </div>;
                })}
              </div>
            ) : (
              <ol className="mt-4 space-y-3 text-sm">
                {rows.map((row,i) => <li key={row} className="step-enter flex items-start gap-3 rounded-lg bg-page/70 p-3" style={{animationDelay: i*120+"ms"}}>
                  <span className="font-bold text-accent">{index === 4 ? "□" : "0"+(i+1)}</span>{row}
                </li>)}
              </ol>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
