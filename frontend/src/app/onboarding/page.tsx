"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { UserIcon } from "@/components/icons";
import { Field, Select, TextArea } from "@/components/admin/AdminKit";
import { BillingToggle, CatalogPlanCards } from "@/components/onboarding/CatalogPlans";
import { compactMoney } from "@/components/pricing/PricingTable";
import { Button, ErrorNote, Input } from "@/components/ui";
import type { Interval } from "@/lib/admin-org-api";
import { ApiError, fieldErrors } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PRICE_LIST, billingApi, type AccountKind, type Catalog, type PlanTier } from "@/lib/billing-api";
import { afterSignIn } from "@/lib/chat";
import { KINDS_TEXT } from "@/lib/kinds-text";
import { useLocale } from "@/lib/locale";
import { institutionPlans, type InstitutionKind } from "@/lib/members-api";
import { ONBOARDING_TEXT } from "@/lib/onboarding-text";
import { priceFor, type UniversityPlan } from "@/lib/university-api";

type Sector = "academic" | "industry";

const PHOTO_MAX = 2 * 1024 * 1024;
const PHOTO_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`step-${n}`} className="step-enter">
      <h2 id={`step-${n}`} className="flex items-center gap-3 font-display text-[22px] leading-tight text-primary sm:text-2xl">
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-tint font-sans text-sm font-semibold text-primary-hover">
          {n}
        </span>
        {title}
      </h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

/**
 * First-time onboarding, only for people who signed themselves up: name and photo, then the sector and the
 * kind of account (backend/accounts/onboarding.py KINDS):
 *   Academic: University (plan + details, reviewed by SORES) · Student / Lecturer (Free, then /affiliation)
 *   Industry: Organization (plan + details, reviewed) · Independent researcher (own plan, industry prices)
 * Prices come from the backend; the server checks every choice again.
 */
export default function OnboardingPage() {
  const { user, loading, refresh, logout } = useAuth();
  const { locale } = useLocale();
  const o = ONBOARDING_TEXT[locale];
  const router = useRouter();

  const ko = KINDS_TEXT[locale].onboarding;

  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [sector, setSector] = useState<Sector>("academic");
  const [kind, setKind] = useState<AccountKind | null>(null);
  const [period, setPeriod] = useState<Interval>("year");
  const [plan, setPlan] = useState<PlanTier>("pro");
  const [instPlans, setInstPlans] = useState<Partial<Record<InstitutionKind, UniversityPlan[]>>>({});
  const [instPlan, setInstPlan] = useState<string | null>(null);
  const [inst, setInst] = useState({ name: "", domain: "", country: "", city: "", contact_phone: "", message: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Set once the account is saved, so the "already set up" redirect does not race the chosen next page.
  const leaving = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Signed out -> sign in; already set up -> straight on.
  useEffect(() => {
    if (loading || leaving.current) return;
    if (!user) router.replace("/login");
    // Done: a paid plan that still waits for payment goes to checkout (which asks for the academic
    // verification itself if it is still missing), everyone else straight on.
    else if (user.onboarding_completed !== false) {
      sessionStorage.removeItem("sores.planChoice");
      router.replace(user.subscription?.awaiting_payment ? "/checkout" : afterSignIn(user));
    }
  }, [loading, user, router]);

  useEffect(() => {
    billingApi
      .pricing()
      .then((p) => {
        setCatalog(p.catalog);
        // A plan picked on /pricing ("segment/period/key"): Industry plans belong to independent researchers;
        // academic individuals start on Free and upgrade after joining their university.
        const [segment, interval, key] = (sessionStorage.getItem("sores.planChoice") ?? "").split("/");
        const selected = [p.catalog.free, ...p.catalog.plans[PRICE_LIST.standard]].find((item) => item.key === key);
        if (segment === "industry") {
          setSector("industry");
          if (selected) {
            setKind("researcher");
            setPeriod(interval === "month" ? "month" : "year");
          }
        }
        setPlan(segment === "industry" && selected ? selected.key : p.catalog.default_plan);
      })
      .catch(() => setLoadError(true));
  }, []);

  const orgKind: InstitutionKind | null = kind === "university" || kind === "organization" ? kind : null;
  const orgPlans = orgKind ? instPlans[orgKind] : undefined;

  // Institution plans (Free included) load the first time University or Organization is picked.
  useEffect(() => {
    if (!orgKind || instPlans[orgKind]) return;
    let cancelled = false;
    institutionPlans(orgKind)
      .then((d) => !cancelled && setInstPlans((prev) => ({ ...prev, [orgKind]: d.plans })))
      .catch(() => !cancelled && setLoadError(true));
    return () => {
      cancelled = true;
    };
  }, [orgKind, instPlans]);

  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);

  const fullName = name ?? user?.full_name ?? "";
  const nameOk = fullName.trim().length >= 2;
  // Independent researchers: Free, then the paid plans at standard (industry) prices.
  const plans = catalog ? [catalog.free, ...catalog.plans[PRICE_LIST.standard]] : [];
  const current = plans.find((p) => p.key === plan) ?? plans.find((p) => p.key === catalog?.default_plan) ?? plans[0];
  // The paid plan is suggested first for institutions; Free is one click away.
  const chosenOrgPlan = orgPlans?.find((p) => p.slug === instPlan) ?? orgPlans?.find((p) => !p.is_free) ?? orgPlans?.[0];

  function chooseSector(next: Sector) {
    setSector(next);
    setKind(null);
    setErrors({});
    setError(null);
  }

  function pickPhoto(file: File | undefined) {
    setPhotoError(null);
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return setPhotoError(o.personalize.photoType);
    if (file.size > PHOTO_MAX) return setPhotoError(o.personalize.photoTooBig);
    setPhoto(file);
  }

  const instOk = !orgKind || (inst.name.trim().length >= 2 && (orgKind === "organization" || inst.domain.trim().length >= 3));
  const ready = nameOk && !!kind && instOk && (kind !== "researcher" || !!current) && (!orgKind || !!chosenOrgPlan);

  /** Save the account (and the institution, for a university or organization), then move on. */
  async function submit() {
    if (!ready || !kind || saving) return;
    setSaving(true);
    setError(null);
    setErrors({});
    const base = { full_name: fullName.trim(), billing_period: period, avatar: photo, account_kind: kind };
    try {
      if (orgKind && chosenOrgPlan) {
        const info = Object.fromEntries(Object.entries(inst).map(([k, v]) => [k, v.trim()]));
        await billingApi.completeOnboarding({
          ...base,
          pricing: orgKind === "university" ? "academic" : "standard",
          plan: "free",
          institution_plan: chosenOrgPlan.slug,
          institution: info as typeof inst,
        });
      } else {
        await billingApi.completeOnboarding({
          ...base,
          pricing: kind === "researcher" ? "standard" : "academic",
          plan: kind === "researcher" && current ? current.key : "free",
        });
      }
      leaving.current = true;
      const me = await refresh();
      if (orgKind) router.replace("/university/billing");
      else if (kind === "student" || kind === "lecturer") router.replace("/affiliation");
      // A paid plan goes straight to checkout; nothing opens until the payment is confirmed.
      else router.replace(me?.subscription?.awaiting_payment ? "/checkout" : afterSignIn(me));
    } catch (err) {
      leaving.current = false;
      setSaving(false);
      setErrors(fieldErrors(err));
      setError(err instanceof ApiError ? err.message : o.error);
    }
  }

  if (loading || !user || user.onboarding_completed !== false) {
    return <div className="grid min-h-dvh place-items-center text-sm text-muted">…</div>;
  }

  const busy = saving;
  const kinds: AccountKind[] = sector === "academic" ? ["university", "student", "lecturer"] : ["organization", "researcher"];
  const buttonLabel = saving
    ? o.saving
    : kind === "student" || kind === "lecturer"
      ? ko.continueFree
      : kind === "researcher" && current
        ? o.continueWith(current.name)
        : orgKind && chosenOrgPlan
          ? o.continueWith(chosenOrgPlan.name)
          : ko.continue;
  const help = !nameOk
    ? o.nameRequired
    : orgKind && inst.name.trim().length < 2
      ? ko.nameRequired
      : orgKind === "university" && inst.domain.trim().length < 3
        ? ko.domainRequired
        : orgKind
          ? ko.reviewNote
          : kind === "researcher" && current?.key !== "free"
            ? o.pendingNote
            : "";
  const setField = (k: keyof typeof inst) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setInst((prev) => ({ ...prev, [k]: e.target.value }));

  return (
    <div className="flex min-h-dvh flex-col bg-page">
      <header className="flex items-center justify-between px-4 pt-4 sm:px-6">
        <Logo />
        <LanguageSwitcher />
      </header>

      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pb-10 pt-6 sm:px-6 sm:pt-10">
        <h1 className="text-center font-display text-[30px] leading-tight text-primary sm:text-[36px]">{o.title}</h1>

        <div className="mt-8 space-y-10 rounded-3xl border border-line bg-white p-5 shadow-lift sm:mt-10 sm:p-10">
          <Section n={1} title={o.personalize.title}>
            <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
              <div className="flex items-center gap-4 sm:flex-col sm:items-center">
                <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-tint text-primary-hover">
                  {preview ? (
                    // eslint-disable-next-line @next/next/no-img-element -- local preview (blob: URL)
                    <img src={preview} alt="" className="size-full object-cover" />
                  ) : (
                    <UserIcon className="size-8" />
                  )}
                </span>
                <div className="flex flex-col gap-1 sm:items-center">
                  <span className="text-sm font-medium text-primary">
                    {o.personalize.photo} <span className="font-normal text-muted">({o.personalize.optional})</span>
                  </span>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={busy}>
                      {photo ? o.personalize.change : o.personalize.upload}
                    </Button>
                    {photo && (
                      <Button variant="ghost" size="sm" onClick={() => setPhoto(null)} disabled={busy}>
                        {o.personalize.remove}
                      </Button>
                    )}
                  </div>
                  <span className="text-xs text-muted">{o.personalize.photoHint}</span>
                  <input
                    ref={fileRef}
                    type="file"
                    accept={PHOTO_TYPES.join(",")}
                    className="sr-only"
                    tabIndex={-1}
                    aria-label={o.personalize.photo}
                    onChange={(e) => {
                      pickPhoto(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </div>
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <Input
                  label={o.personalize.fullName}
                  id="full_name"
                  name="full_name"
                  autoComplete="name"
                  placeholder={o.personalize.namePlaceholder}
                  value={fullName}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={150}
                  required
                  aria-required
                  aria-invalid={!!errors.full_name}
                  aria-describedby={errors.full_name ? "full_name-error" : undefined}
                />
                {errors.full_name && (
                  <p id="full_name-error" className="text-sm text-red-700">
                    {errors.full_name}
                  </p>
                )}
                <p className="text-sm text-muted">
                  {o.signedInAs} <span dir="ltr" className="font-medium text-primary">{user.email}</span>
                </p>
              </div>
            </div>
            {(photoError || errors.avatar) && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {photoError ?? errors.avatar}
              </p>
            )}
          </Section>

          <Section n={2} title={ko.typeTitle}>
            <div className="max-w-xs">
              <Select label={ko.sector} value={sector} onChange={(e) => chooseSector(e.target.value as Sector)} disabled={busy}>
                <option value="academic">{ko.sectors.academic}</option>
                <option value="industry">{ko.sectors.industry}</option>
              </Select>
            </div>
            <div role="radiogroup" aria-label={ko.typeTitle} className={`mt-5 grid gap-3 ${kinds.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
              {kinds.map((k) => {
                const on = kind === k;
                return (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={busy}
                    onClick={() => {
                      setKind(k);
                      setErrors({});
                      setError(null);
                    }}
                    className={`flex flex-col items-start rounded-2xl border p-4 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                      on ? "border-accent bg-highlight/40 ring-1 ring-accent" : "border-line bg-white hover:border-accent"
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="font-semibold text-primary">{ko.kinds[k].title}</span>
                      <span
                        aria-hidden
                        className={`grid size-5 place-items-center rounded-full border ${on ? "border-accent bg-accent" : "border-line bg-white"}`}
                      >
                        {on && <span className="size-2 rounded-full bg-white" />}
                      </span>
                    </span>
                    <span className="mt-1.5 text-sm leading-relaxed text-muted">{ko.kinds[k].text}</span>
                  </button>
                );
              })}
            </div>
            {errors.account_kind && <p className="mt-3 text-sm text-red-700">{errors.account_kind}</p>}
          </Section>

          {(kind === "student" || kind === "lecturer") && (
            <Section n={3} title={ko.freeTitle}>
              <p className="max-w-2xl rounded-2xl border border-line bg-tint/60 px-5 py-4 text-sm leading-relaxed text-primary">
                {ko.freeText(kind === "lecturer")}
              </p>
            </Section>
          )}

          {kind === "researcher" && (
            <Section n={3} title={ko.planTitle}>
              <div className="mb-6 flex justify-center sm:justify-end">
                <BillingToggle value={period} onChange={setPeriod} />
              </div>
              {loadError && <ErrorNote message={o.plan.loadError} />}
              {!catalog && !loadError && <p className="py-10 text-center text-sm text-muted">{o.plan.loading}</p>}
              {catalog && current && (
                <CatalogPlanCards
                  plans={plans}
                  compare={catalog.compare}
                  period={period}
                  selected={current.key}
                  onSelect={setPlan}
                  label={ko.planTitle}
                />
              )}
              {errors.plan && <p className="mt-3 text-sm text-red-700">{errors.plan}</p>}
            </Section>
          )}

          {orgKind && (
            <>
              <Section n={3} title={ko.orgPlanTitle(orgKind)}>
                <div className="mb-6 flex justify-center sm:justify-end">
                  <BillingToggle value={period} onChange={setPeriod} />
                </div>
                {loadError && <ErrorNote message={ko.loadError} />}
                {!orgPlans && !loadError && <p className="py-10 text-center text-sm text-muted">{o.plan.loading}</p>}
                {orgPlans && chosenOrgPlan && (
                  <div role="radiogroup" aria-label={ko.orgPlanTitle(orgKind)} className="grid gap-3 sm:grid-cols-2">
                    {orgPlans.map((p) => {
                      const on = p.slug === chosenOrgPlan.slug;
                      const price = priceFor(p, period);
                      return (
                        <button
                          key={p.slug}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          disabled={busy}
                          onClick={() => setInstPlan(p.slug)}
                          className={`flex flex-col items-start rounded-2xl border p-5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                            on ? "border-accent bg-highlight/40 ring-1 ring-accent" : "border-line bg-white hover:border-accent"
                          }`}
                        >
                          <span className="font-semibold text-primary">{p.name}</span>
                          <span className="mt-3 flex items-baseline gap-1.5">
                            <span className="font-display text-[32px] leading-none text-primary">
                              {price ? compactMoney(price, p.currency, locale) : compactMoney("0", p.currency, locale)}
                            </span>
                            <span className="text-sm text-muted">{period === "year" ? ko.perYear : ko.perMonth}</span>
                          </span>
                          <span className="mt-3 text-sm leading-relaxed text-muted">{p.description}</span>
                          <span className="mt-3 text-sm font-medium text-primary">{ko.members(p.limits?.max_members)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {errors.institution_plan && <p className="mt-3 text-sm text-red-700">{errors.institution_plan}</p>}
              </Section>

              <Section n={4} title={ko.detailsTitle(orgKind)}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={ko.fields.name(orgKind)} value={inst.name} onChange={setField("name")} maxLength={200} required disabled={busy} />
                  <Field
                    label={ko.fields.domain(orgKind)}
                    hint={orgKind === "university" ? ko.fields.domainHint : undefined}
                    value={inst.domain}
                    onChange={setField("domain")}
                    maxLength={120}
                    dir="ltr"
                    required={orgKind === "university"}
                    disabled={busy}
                  />
                  <Field label={ko.fields.country} value={inst.country} onChange={setField("country")} maxLength={80} disabled={busy} />
                  <Field label={ko.fields.city} value={inst.city} onChange={setField("city")} maxLength={80} disabled={busy} />
                  <Field label={ko.fields.phone} value={inst.contact_phone} onChange={setField("contact_phone")} maxLength={40} disabled={busy} />
                </div>
                <div className="mt-4">
                  <TextArea label={ko.fields.message} value={inst.message} onChange={setField("message")} maxLength={2000} disabled={busy} />
                </div>
                {(errors.institution || errors.domain || errors.name) && (
                  <p className="mt-3 text-sm text-red-700">{errors.institution ?? errors.domain ?? errors.name}</p>
                )}
              </Section>
            </>
          )}
        </div>

        <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-line bg-page/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:backdrop-blur-none">
          <div className="mx-auto max-w-[1200px] space-y-3">
            {error && !Object.keys(errors).length && <ErrorNote message={error} />}
            <div className="flex flex-col-reverse items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <p id="continue-help" className="text-center text-xs text-muted sm:max-w-xl sm:text-start sm:text-sm" aria-live="polite">
                {help}
              </p>
              <Button size="lg" onClick={submit} disabled={!ready || busy} aria-describedby="continue-help" className="sm:min-w-56">
                {buttonLabel}
              </Button>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-line px-4 py-5 text-center text-sm text-muted sm:px-6">
        {o.signedInAs} <span dir="ltr" className="font-medium text-primary">{user.email}</span> ·{" "}
        <button
          type="button"
          onClick={() => {
            logout("/login");
            router.replace("/login");
          }}
          className="font-semibold text-primary-hover underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
        >
          {o.signOut}
        </button>
      </footer>
    </div>
  );
}
