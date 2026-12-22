"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { BriefcaseIcon, CheckIcon, GraduationIcon, UserIcon } from "@/components/icons";
import { BillingToggle, CatalogPlanCards } from "@/components/onboarding/CatalogPlans";
import { Button, ErrorNote, Input } from "@/components/ui";
import type { Interval } from "@/lib/admin-org-api";
import { ApiError, fieldErrors } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { billingApi, type AccountType, type Catalog, type PlanTier } from "@/lib/billing-api";
import { afterSignIn } from "@/lib/chat";
import { useLocale } from "@/lib/locale";
import { ONBOARDING_TEXT } from "@/lib/onboarding-text";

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

function TypeCard({
  value,
  selected,
  onSelect,
  Icon,
  title,
  points,
  badge,
}: {
  value: AccountType;
  selected: boolean;
  onSelect: () => void;
  Icon: (p: { className?: string }) => React.ReactNode;
  title: string;
  points: string[];
  badge?: string;
}) {
  return (
    <label
      className={`relative flex cursor-pointer gap-4 rounded-2xl border-2 bg-white p-5 transition-[border-color,box-shadow,transform] duration-200 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover has-[:focus-visible]:ring-offset-2 ${
        selected ? "border-accent shadow-lift" : "border-line hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-soft"
      }`}
    >
      <input type="radio" name="account-type" value={value} checked={selected} onChange={onSelect} className="sr-only" />
      <span
        aria-hidden
        className={`grid size-12 shrink-0 place-items-center rounded-xl transition-colors ${
          selected ? "bg-accent text-white" : "bg-tint text-primary-hover"
        }`}
      >
        <Icon className="size-6" />
      </span>
      <span className="min-w-0 pe-8">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-display text-lg leading-snug text-primary">{title}</span>
          {badge && (
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">{badge}</span>
          )}
        </span>
        <span className="mt-1.5 block text-sm text-muted">{points.join(" · ")}</span>
      </span>
      <span
        aria-hidden
        className={`absolute end-4 top-4 grid size-6 place-items-center rounded-full border-2 transition-colors ${
          selected ? "border-accent bg-accent text-white" : "border-line bg-white text-transparent"
        }`}
      >
        <CheckIcon className="size-3.5" />
      </span>
    </label>
  );
}

/**
 * First-time onboarding, only for people who signed themselves up: name and photo, Academic or Industry,
 * then a plan. Plans and prices come from backend/billing/catalog.py; the server checks the choice again.
 */
export default function OnboardingPage() {
  const { user, loading, refresh, logout } = useAuth();
  const { locale } = useLocale();
  const o = ONBOARDING_TEXT[locale];
  const router = useRouter();

  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [accountType, setAccountType] = useState<AccountType>("academic");
  const [period, setPeriod] = useState<Interval>("year");
  const [plan, setPlan] = useState<PlanTier>("pro");
  const [saving, setSaving] = useState<"plan" | "free" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  // Signed out -> sign in; already set up -> straight on.
  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/login");
    // Done: a paid plan that still waits for payment goes to checkout, everyone else straight on.
    else if (user.onboarding_completed !== false) router.replace(user.subscription?.awaiting_payment ? "/checkout" : afterSignIn(user));
  }, [loading, user, router]);

  useEffect(() => {
    billingApi
      .pricing()
      .then((p) => {
        setCatalog(p.catalog);
        setPlan(p.catalog.default_plan);
      })
      .catch(() => setLoadError(true));
  }, []);

  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);

  const fullName = name ?? user?.full_name ?? "";
  const nameOk = fullName.trim().length >= 2;
  // Free first, then the paid plans for this account type.
  const plans = catalog ? [catalog.free, ...catalog.plans[accountType]] : [];
  // Plus is Academic only: switching to Industry moves the choice to Pro (the default).
  const current = plans.find((p) => p.key === plan) ?? plans.find((p) => p.key === catalog?.default_plan) ?? plans[0];

  function chooseType(next: AccountType) {
    setAccountType(next);
    if (catalog && !catalog.plans[next].some((p) => p.key === plan)) setPlan(catalog.default_plan);
  }

  function pickPhoto(file: File | undefined) {
    setPhotoError(null);
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return setPhotoError(o.personalize.photoType);
    if (file.size > PHOTO_MAX) return setPhotoError(o.personalize.photoTooBig);
    setPhoto(file);
  }

  async function submit(kind: "plan" | "free") {
    if (!nameOk || !current || saving) return;
    setSaving(kind);
    setError(null);
    setErrors({});
    try {
      await billingApi.completeOnboarding({
        full_name: fullName.trim(),
        account_type: accountType,
        plan: kind === "free" || current.key === "free" ? "free" : current.key,
        billing_period: period,
        avatar: photo,
      });
      const me = await refresh();
      // A paid plan goes to checkout: nothing opens until the payment is confirmed.
      router.replace(me?.subscription?.awaiting_payment ? "/checkout" : afterSignIn(me));
    } catch (err) {
      setSaving(null);
      setErrors(fieldErrors(err));
      setError(err instanceof ApiError ? err.message : o.error);
    }
  }

  if (loading || !user || user.onboarding_completed !== false) {
    return <div className="grid min-h-dvh place-items-center text-sm text-muted">…</div>;
  }

  const busy = saving !== null;
  const disabled = !nameOk || !current || busy;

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

          <Section n={2} title={o.type.title}>
            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="sr-only">{o.type.title}</legend>
              <TypeCard
                value="academic"
                selected={accountType === "academic"}
                onSelect={() => chooseType("academic")}
                Icon={GraduationIcon}
                title={o.type.academic.title}
                points={o.type.academic.points}
                badge={o.type.discounts}
              />
              <TypeCard
                value="industry"
                selected={accountType === "industry"}
                onSelect={() => chooseType("industry")}
                Icon={BriefcaseIcon}
                title={o.type.industry.title}
                points={o.type.industry.points}
              />
            </fieldset>
          </Section>

          <Section n={3} title={o.plan.title}>
            <div className="mb-6 flex justify-center">
              <BillingToggle value={period} onChange={setPeriod} />
            </div>
            {loadError && <ErrorNote message={o.plan.loadError} />}
            {!catalog && !loadError && <p className="py-10 text-center text-sm text-muted">{o.plan.loading}</p>}
            {catalog && current && (
              <CatalogPlanCards
                key={accountType}
                plans={plans}
                compare={catalog.compare}
                period={period}
                selected={current.key}
                onSelect={setPlan}
                label={o.plan.title}
              />
            )}
            {errors.plan && <p className="mt-3 text-sm text-red-700">{errors.plan}</p>}
          </Section>
        </div>

        <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-line bg-page/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:backdrop-blur-none">
          <div className="mx-auto max-w-[1200px] space-y-3">
            {error && !Object.keys(errors).length && <ErrorNote message={error} />}
            <div className="flex flex-col-reverse items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <p id="continue-help" className="text-center text-xs text-muted sm:max-w-md sm:text-start sm:text-sm" aria-live="polite">
                {nameOk ? o.pendingNote : o.nameRequired}
              </p>
              <div className="flex flex-col-reverse gap-1 sm:flex-row sm:gap-3">
                <Button variant="ghost" size="lg" className="whitespace-nowrap" onClick={() => submit("free")} disabled={disabled} aria-describedby="continue-help">
                  {saving === "free" ? o.saving : o.skip}
                </Button>
                <Button size="lg" onClick={() => submit("plan")} disabled={disabled} aria-describedby="continue-help" className="sm:min-w-56">
                  {saving === "plan" ? o.saving : o.continueWith(current?.name ?? "Pro")}
                </Button>
              </div>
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
