"use client";

import { RobotMark } from "@/components/Logo";
import { useLocale } from "@/lib/locale";

// Same question in each language SORES speaks; shown as written, whatever the page language.
const LANGUAGE_SAMPLES = [
  { lang: "en", dir: "ltr", name: "English", text: "Ask a research question" },
  { lang: "ar", dir: "rtl", name: "العربية", text: "اطرح سؤالًا بحثيًا" },
  { lang: "so", dir: "ltr", name: "Soomaali", text: "Weydii su'aal cilmi-baaris" },
] as const;

// Illustration only: a week of form responses and a team's seats.
const WEEK = [38, 52, 44, 70, 62, 88, 76];
const MEMBERS = ["AH", "FM", "SO", "IA", "NK"];

const tile = "reveal flex flex-col overflow-hidden rounded-3xl border p-6 sm:p-8";
const light = `${tile} border-line bg-white`;

function TileText({ title, body, dark = false }: { title: string; body: string; dark?: boolean }) {
  return (
    <div className="mb-8 max-w-md">
      <h3 className="font-display text-xl leading-tight font-bold sm:text-2xl">{title}</h3>
      <p className={`mt-2 leading-relaxed ${dark ? "text-white/70" : "text-muted"}`}>{body}</p>
    </div>
  );
}

/** What SORES does, as four tiles that each show a small piece of the product. */
export function Features() {
  const { t } = useLocale();
  const f = t.features;
  const question = t.useCases.tabs.health.cards[0].question;

  return (
    <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-5">
      {/* AI assistant */}
      <article className={`${light} md:col-span-2`}>
        <TileText title={f.assistant.title} body={f.assistant.body} />
        <div aria-hidden className="mt-auto space-y-3 rounded-2xl bg-page p-4 sm:p-5">
          <div className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-ee-md bg-accent px-4 py-2.5 text-sm text-on-accent">
            {question}
          </div>
          <div className="flex max-w-[90%] items-start gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white text-accent shadow-soft">
              <RobotMark className="w-4" />
            </span>
            <div className="min-w-0 flex-1 rounded-2xl rounded-ss-md bg-white px-4 py-3 shadow-soft">
              <p className="text-sm">{f.assistant.reply}</p>
              <div className="mt-3 space-y-2">
                <div className="h-2 w-[92%] rounded-full bg-highlight" />
                <div className="h-2 w-[78%] rounded-full bg-highlight" />
                <div className="h-2 w-[60%] rounded-full bg-highlight" />
              </div>
            </div>
          </div>
        </div>
      </article>

      {/* Languages */}
      <article className={light}>
        <TileText title={f.languages.title} body={f.languages.body} />
        <ul aria-hidden className="mt-auto space-y-2.5">
          {LANGUAGE_SAMPLES.map((s) => (
            <li
              key={s.lang}
              lang={s.lang}
              dir={s.dir}
              className="flex items-center justify-between gap-3 rounded-xl border border-line-soft px-4 py-3"
            >
              <span className="text-sm font-medium">{s.text}</span>
              <span className="shrink-0 rounded-full bg-highlight px-2.5 py-0.5 text-xs font-semibold text-accent">{s.name}</span>
            </li>
          ))}
        </ul>
      </article>

      {/* Forms */}
      <article className={light}>
        <TileText title={f.forms.title} body={f.forms.body} />
        <div aria-hidden className="mt-auto rounded-2xl bg-page p-5">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-muted">{f.forms.responses}</p>
              <p className="font-display text-3xl leading-tight font-extrabold" dir="ltr">
                430
              </p>
            </div>
            <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-muted">{f.forms.week}</span>
          </div>
          <div className="mt-4 flex h-20 items-end gap-2" dir="ltr">
            {WEEK.map((v, i) => (
              <span
                key={i}
                style={{ height: `${v}%` }}
                className={`flex-1 rounded-t-md ${i === WEEK.length - 2 ? "bg-accent" : "bg-accent-light"}`}
              />
            ))}
          </div>
        </div>
      </article>

      {/* Universities */}
      <article className={`${tile} relative isolate border-ink bg-ink text-white md:col-span-2`}>
        <div aria-hidden className="absolute -end-24 -top-24 -z-10 size-80 rounded-full bg-accent/40 blur-3xl" />
        <TileText title={f.universities.title} body={f.universities.body} dark />
        <div aria-hidden className="mt-auto grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm text-white/70">{f.universities.seats}</p>
              <p className="font-display text-lg font-bold" dir="ltr">
                42 / 50
              </p>
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full w-[84%] rounded-full bg-accent-bright" />
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <p className="text-sm text-white/70">{f.universities.members}</p>
            <div className="mt-3 flex -space-x-2" dir="ltr">
              {MEMBERS.map((m, i) => (
                <span
                  key={m}
                  className={`grid size-9 place-items-center rounded-full border-2 border-ink text-xs font-semibold ${
                    i % 2 ? "bg-accent-light text-ink" : "bg-accent text-white"
                  }`}
                >
                  {m}
                </span>
              ))}
              <span className="grid size-9 place-items-center rounded-full border-2 border-ink bg-white/15 text-xs font-semibold">
                +37
              </span>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
