"use client";

import { useLocale } from "@/lib/locale";
import { AiPrompt } from "./AiPrompt";

/** "Create a data collection form": a topic prompt beside an example of the kind of form it drafts. */
export function FormSection() {
  const { t } = useLocale();
  const f = t.formSection;
  const x = f.example;

  return (
    <section id="forms" className="scroll-mt-20">
      <div className="mx-auto grid max-w-[1200px] items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:gap-16">
        <div className="min-w-0">
          <h2 className="font-display text-[28px] leading-[1.1] sm:text-[40px]">
            {f.title1} <span className="text-accent-strong">{f.title2}</span>
          </h2>
          <p className="mt-4 max-w-xl leading-relaxed text-muted">{f.subtitle}</p>
          <AiPrompt
            className="mt-8"
            label={f.label}
            placeholder={f.placeholder}
            submitLabel={f.submit}
            toQuestion={f.prompt}
          />
        </div>

        {/* Illustration only: nothing here can be filled in. */}
        <div className="rounded-3xl bg-highlight p-4 sm:p-8">
          <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-lift">
            <div className="h-1.5 bg-accent" />
            <div className="p-5 sm:p-6">
              <p className="text-xs font-semibold text-primary-hover">{x.tag}</p>
              <p className="mt-1 font-display text-xl leading-tight">{x.title}</p>
              <ol className="mt-5 space-y-5 text-sm">
                <li>
                  <p className="font-medium">1. {x.q1}</p>
                  <div className="mt-2 rounded-lg border border-line px-3 py-2.5 text-muted">{x.a1}</div>
                </li>
                <li>
                  <p className="font-medium">2. {x.q2}</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {x.a2.map((a, i) => (
                      <span
                        key={a}
                        className={`rounded-lg border px-3 py-2.5 text-center ${
                          i === 0 ? "border-accent bg-highlight/60 font-medium" : "border-line text-muted"
                        }`}
                      >
                        {a}
                      </span>
                    ))}
                  </div>
                </li>
                <li>
                  <p className="font-medium">3. {x.q3}</p>
                  <ul className="mt-2 space-y-2 text-muted">
                    {x.a3.map((a, i) => (
                      <li key={a} className="flex items-center gap-2.5">
                        <span className={`size-4 shrink-0 rounded-full border ${i === 1 ? "border-[5px] border-accent" : "border-muted/50"}`} />
                        {a}
                      </li>
                    ))}
                  </ul>
                </li>
              </ol>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
