"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRightIcon, ChevronDownIcon, BookIcon, FileIcon, ChartIcon } from "@/components/icons";
import { useLocale } from "@/lib/locale";
import { universityApi, priceFor, type UniversityPlan } from "@/lib/university-api";
import { UNI_TEXT } from "@/lib/uni-text";
import { buttonClass } from "@/components/ui";

const kinds = ["individual","university","organization"] as const;
export type Audience = typeof kinds[number];
const icons = [FileIcon, BookIcon, ChartIcon];
const words = {
  en: {
    title: "How will you use SORES?", labels: ["Individual","University","Organization"],
    info: ["Personal research, surveys and writing", "Student projects, supervision and approvals", "Research teams, surveys and shared billing"],
    quote: "Request a quote", next: "Register", sent: "Request received. SORES will review the proposed plan before activation.",
    ready: "Registration received. Sign in to manage billing.", none: "No plans available for this group.", trial: "Start a trial", days: "days", join: "Already a member? Sign in", error: "Could not load plans. Please try again.",
  },
  so: {
    title: "Sideed u adeegsanaysaa SORES?", labels: ["Qof gaar ah","Jaamacad","Hay’ad"],
    info: ["Cilmi-baaris, xog ururin iyo qoraal kuu gaar ah", "Daraasadaha ardayda, kormeerka iyo ansixinta", "Kooxaha cilmi-baarista, sahanno iyo lacag-bixin dhexe"],
    quote: "Codso qiime", next: "Isdiiwaangeli", sent: "Codsiga waa la helay. SORES ayaa qorshaha eegi doonta ka hor hawlgelinta.",
    ready: "Diiwaangelinta waa la helay. Gal si aad u maamusho lacag-bixinta.", none: "Qorshe diyaar ah uma jiro qaybtan.", trial: "Bilow tijaabo", days: "maalmood", join: "Xubin hore ma tahay? Gal", error: "Qorshayaasha lama helin. Mar kale isku day.",
  },
  ar: {
    title: "كيف ستستخدم SORES؟", labels: ["فرد","جامعة","مؤسسة"],
    info: ["الأبحاث الشخصية والاستبيانات والكتابة", "مشاريع الطلاب والإشراف والموافقات", "فرق البحث والاستبيانات والفوترة المركزية"],
    quote: "اطلب عرض سعر", next: "تسجيل", sent: "تم استلام الطلب. سيراجع الفريق الخطة قبل التفعيل.",
    ready: "تم التسجيل. سجّل الدخول لإدارة الفواتير.", none: "لا توجد خطط متاحة لهذه الفئة.", trial: "ابدأ تجربة", days: "أيام", join: "عضو بالفعل؟ سجّل الدخول", error: "تعذّر تحميل الخطط. حاول مجددًا.",
  },
};

export function AudienceLinks({ compact=false, current }: { compact?: boolean; current?: Audience }) {
  const {locale} = useLocale();
  const c = words[locale];
  return <div className={compact ? "my-4 flex flex-wrap justify-center gap-2" : "mx-auto my-7 grid max-w-5xl gap-3 sm:grid-cols-3"}>
    {kinds.map((kind,i) => {
      const Icon = icons[i];
      return <a key={kind} href={compact && !i ? "/register" : "/pricing?for="+kind}
        aria-current={kind === current ? "page" : undefined}
        className={`rounded-2xl border border-line bg-white text-start transition hover:border-accent aria-current:border-accent aria-current:bg-accent aria-current:text-white ${compact ? "px-3 py-2 text-sm" : "flex gap-3 p-5"}`}>
        {!compact && <Icon className="mt-1 size-6 shrink-0" />}
        <span><strong>{c.labels[i]}</strong>{!compact && <span className="mt-1 block text-sm opacity-85">{c.info[i]}</span>}</span>
      </a>;
    })}
  </div>;
}

export function AudienceSelect({value,onChange}:{value:Audience;onChange:(kind:Audience)=>void}) {
  const {locale}=useLocale();
  const c=words[locale];
  const Icon=icons[kinds.indexOf(value)];
  return (
    <label className="relative inline-flex items-center">
      <Icon className="pointer-events-none absolute start-4 size-5 text-accent" />
      <select aria-label={c.title} value={value} onChange={e=>onChange(e.target.value as Audience)}
        className="h-12 min-w-48 cursor-pointer appearance-none rounded-full border border-line bg-white ps-12 pe-11 text-sm font-semibold text-primary shadow-soft hover:border-accent focus-visible:outline-accent">
        {kinds.map((kind,i)=><option key={kind} value={kind}>{c.labels[i]}</option>)}
      </select>
      <ChevronDownIcon className="pointer-events-none absolute end-4 size-4 text-muted" />
    </label>
  );
}

export function TeamPlans({kind,period}:{kind:Exclude<Audience,"individual">;period:"month"|"year"}) {
  const {locale,t} = useLocale();
  const c = words[locale];
  const f = UNI_TEXT[locale].details.fields;
  const [plans,setPlans] = useState<UniversityPlan[]>();
  const [selected,setSelected] = useState<UniversityPlan>();
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [done,setDone] = useState("");
  useEffect(() => {
    universityApi.plans(kind).then(data => {
      setPlans(data.plans);

    }).catch(() => setError(c.error));
  }, [kind,c.error]);
  const custom = !!selected?.custom;
  if (done) return <div className="mx-auto max-w-xl rounded-3xl bg-white p-8 text-center"><p role="status">{done}</p><Link href="/login" className="mt-5 block font-bold text-accent">{t.landingNav.signIn}</Link></div>;
  return <div className="mx-auto max-w-3xl">
    {!plans && !error && <p role="status">…</p>}
    {plans?.length === 0 && <p>{c.none}</p>}

    <div className="grid gap-4">
      {plans?.map(plan => {
        const interval = priceFor(plan,period) ? period : plan.monthly_price ? "month" : "year";
        const amount = priceFor(plan,interval);
        if (!plan.custom && !amount) return null;
        return <div key={plan.id} className="flex flex-wrap items-center justify-between gap-5 rounded-3xl border border-line bg-white p-6 shadow-soft">
          <div><h2 className="font-display text-2xl">{plan.name}</h2>
          {!plan.custom && <p className="mt-2 text-lg font-bold text-accent">{amount} {plan.currency} {interval==="year" ? UNI_TEXT[locale].plan.perYear : UNI_TEXT[locale].plan.perMonth}</p>}
          {plan.trial_enabled && !plan.custom && <p className="text-sm text-muted">{c.trial} · {plan.trial_days} {c.days}</p>}</div>
          <button className={buttonClass("primary")} onClick={() => {setSelected(plan);setError("");}}>{plan.custom ? c.quote : c.next}<ArrowRightIcon className="size-4 rtl:rotate-180" /></button>
        </div>;
      })}
    </div>
    {selected && <form key={selected.id} className="mt-5 grid gap-4 rounded-3xl bg-white p-6 sm:grid-cols-2" onSubmit={async e => {
      e.preventDefault();
      if (busy) return;
      const data = new FormData(e.currentTarget);
      const value = (key:string) => String(data.get(key) ?? "").trim();
      setBusy(true);setError("");
      try {
        await universityApi.register({kind, name:value("name"),admin_full_name:value("admin_full_name"),admin_email:value("admin_email"),
          admin_password:String(data.get("admin_password")),message:value("message"),locale,plan:selected.slug,billing_period:priceFor(selected,period) ? period : selected.yearly_price ? "year" : "month",start_trial:!custom && selected.trial_enabled && data.has("trial")});
        setDone(custom ? c.sent : c.ready);
      } catch(err) {setError(err instanceof Error ? err.message : c.error);}
      finally {setBusy(false);}
    }}>
      <h3 className="font-display text-xl sm:col-span-2">{selected.name}</h3>
      {[[f.name,"name","text"],[f.adminName,"admin_full_name","text"],[f.adminEmail,"admin_email","email"],[f.password,"admin_password","password"],[f.message,"message","text"]].map(([label,key,type]) =>
        <label key={key} className="min-w-0 text-sm font-medium">{label}<input className="mt-2 block w-full rounded-xl border border-line p-3" type={type} name={key} required={key!=="message"} minLength={type==="password"?8:1} autoComplete={type==="password"?"new-password":"off"}/></label>)}
      {!custom && selected.trial_enabled && <label className="self-center"><input name="trial" type="checkbox"/> {c.trial} · {selected.trial_days} {c.days}</label>}
      <button disabled={busy} className={buttonClass("primary","lg","sm:col-span-2")}>{busy?"…":custom?c.quote:c.next}</button>
    </form>}
    {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
    <Link className="mt-6 block text-center font-medium text-accent" href="/login">{c.join}</Link>
  </div>;
}

export function AudienceTitle() {
  const {locale} = useLocale();
  return <>{words[locale].title}</>;
}

export function Solutions() {
  const {locale}=useLocale();
  const c=words[locale];
  return <details className="group relative" onBlur={e=>{
    if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open=false;
  }} onKeyDown={e=>{
    if(e.key==="Escape" && e.currentTarget.open){
      e.stopPropagation();
      e.currentTarget.open=false;
      e.currentTarget.querySelector("summary")?.focus();
    }
  }}>
    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-4 py-3 font-medium hover:text-accent min-[1220px]:px-0 min-[1220px]:text-sm [&::-webkit-details-marker]:hidden">
      {({en:"Solutions",so:"Adeegyada",ar:"الحلول"})[locale]}
      <svg aria-hidden viewBox="0 0 16 16" className="size-4 transition-transform group-open:rotate-180"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
    </summary>
    <div className="step-enter rounded-2xl border border-line bg-white p-2 min-[1220px]:absolute min-[1220px]:start-0 min-[1220px]:top-full min-[1220px]:mt-3 min-[1220px]:w-96 min-[1220px]:shadow-lift">
      {kinds.map((kind,i)=>{
        const Icon=icons[i];
        return <a key={kind} href={"/pricing?for="+kind} className="flex gap-3 rounded-xl p-3 text-sm hover:bg-page">
          <Icon className="size-6 shrink-0 text-accent"/>
          <span><strong>{c.labels[i]}</strong><span className="mt-1 block text-muted">{c.info[i]}</span></span>
        </a>;
      })}
    </div>
  </details>;
}
