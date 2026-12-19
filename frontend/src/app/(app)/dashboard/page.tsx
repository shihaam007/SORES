"use client";

import { useAuth } from "@/lib/auth";

const EXAMPLES = [
  "Waa maxay saameynta abaaraha ku leeyihiin waxbarashada carruurta Soomaaliyeed?",
  "Mobile money adoption among small businesses in East Africa",
  "Heerka nafaqo-darrada hooyooyinka uurka leh ee Muqdisho",
];

const MODULES = [
  { title: "AI Research Assistant", desc: "Papers, soo koobid, extraction table", phase: "Marxaladda 3", color: "bg-iris" },
  { title: "Form Builder", desc: "Foomam + link + QR code", phase: "Marxaladda 1", color: "bg-teal" },
  { title: "Auto-Analysis", desc: "Tirakoob, jaantusyo, warbixin AI", phase: "Marxaladda 2", color: "bg-gold" },
  { title: "Repository", desc: "Cilmi-baarisyada jaamacadaha", phase: "Marxaladda 4", color: "bg-navy" },
];

export default function DashboardPage() {
  const { user } = useAuth();
  const firstName = user?.full_name.split(" ")[0];

  return (
    <div className="mx-auto max-w-4xl px-8 py-16">
      <p className="text-sm text-muted">Ku soo dhawoow, {firstName}</p>
      <h1 className="mt-1 font-display text-3xl font-bold text-navy">Maxaad maanta cilmi-baaraysaa?</h1>

      <form onSubmit={(e) => e.preventDefault()} className="mt-8">
        <div className="flex items-center gap-2 rounded-xl border border-line bg-white p-2 shadow-sm focus-within:border-iris focus-within:ring-2 focus-within:ring-iris-light">
          <input
            aria-label="Su'aal cilmi-baaris"
            placeholder="Weydii su'aal cilmi-baaris…"
            className="flex-1 bg-transparent px-3 py-2.5 outline-none"
          />
          <button
            type="submit"
            disabled
            title="AI Research Assistant waxaa la dhisayaa Marxaladda 3"
            className="rounded-xl bg-iris px-5 py-2.5 text-sm font-medium text-white opacity-60"
          >
            Raadi
          </button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {EXAMPLES.map((q) => (
            <span key={q} className="rounded-full border border-line bg-white px-3 py-1.5 text-xs text-muted">
              {q}
            </span>
          ))}
        </div>
      </form>

      <h2 className="mt-16 font-display text-lg font-semibold text-navy">Qaybaha SORES</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {MODULES.map((m) => (
          <div key={m.title} className="rounded-xl border border-line bg-white p-5">
            <span className={`block h-1.5 w-10 rounded-full ${m.color}`} />
            <h3 className="mt-4 font-display font-semibold text-navy">{m.title}</h3>
            <p className="mt-1 text-sm text-muted">{m.desc}</p>
            <p className="mt-4 text-xs font-medium text-iris">Dhawaan · {m.phase}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
