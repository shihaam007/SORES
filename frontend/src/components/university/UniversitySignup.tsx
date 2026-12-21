"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { errorText } from "@/components/admin/AdminKit";
import { CheckIcon } from "@/components/icons";
import { PaymentFields } from "@/components/university/PaymentFields";
import { Button, ErrorNote, Input, PasswordInput, buttonClass } from "@/components/ui";
import { FEATURE_KEYS, formatMoney, type Interval } from "@/lib/admin-org-api";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { PayMethod } from "@/lib/billing-api";
import { useLocale } from "@/lib/locale";
import { UNI_TEXT } from "@/lib/uni-text";
import { priceFor, universityApi, type PaymentOptions, type UniversityPlan } from "@/lib/university-api";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FIELDS = [
  "name",
  "domain",
  "country",
  "city",
  "contact_phone",
  "message",
  "admin_full_name",
  "admin_email",
  "admin_password",
  "confirm",
] as const;
type Field = (typeof FIELDS)[number];
type Details = Record<Field, string>;
type Errors = Partial<Record<Field, string>>;
const EMPTY: Details = Object.fromEntries(FIELDS.map((k) => [k, ""])) as Details;

/** Steps 2–4 of sign-up for universities: details + admin → plan & billing period → trial or payment. */
export function UniversitySignup({
  step,
  onStep,
  onBack,
  onStart,
}: {
  step: number;
  onStep: (s: number) => void;
  onBack: () => void;
  onStart: (busy: boolean) => void;
}) {
  const { locale } = useLocale();
  const [details, setDetails] = useState<Details>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [options, setOptions] = useState<PaymentOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [plan, setPlan] = useState("");
  const [period, setPeriod] = useState<Interval>("month");
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      universityApi
        .plans()
        .then((d) => {
          setOptions(d);
          if (d.plans[0]) setPlan(d.plans[0].slug);
        })
        .catch((e) => setLoadError(errorText(e, ORG_TEXT[locale].common.loadError)));
    }, 0);
    return () => clearTimeout(id);
  }, [locale]);

  const chosen = options?.plans.find((p) => p.slug === plan) ?? null;

  if (done) return <Done email={done} />;
  if (step === 0)
    return (
      <DetailsStep
        initial={details}
        serverErrors={errors}
        onBack={onBack}
        onNext={(d) => {
          setDetails(d);
          setErrors({});
          onStep(1);
        }}
      />
    );
  if (step === 1)
    return (
      <PlanStep
        options={options}
        loadError={loadError}
        plan={plan}
        period={period}
        onPlan={setPlan}
        onPeriod={setPeriod}
        onBack={() => onStep(0)}
        onNext={() => onStep(2)}
      />
    );
  if (!chosen || !options) return null;
  return (
    <PaymentStep
      options={options}
      plan={chosen}
      period={period}
      details={details}
      onBack={() => onStep(1)}
      onStart={onStart}
      onDetailsError={(errs) => {
        setErrors(errs);
        onStep(0);
      }}
      onPlanError={() => onStep(1)}
      onRegisteredWithoutLogin={setDone}
    />
  );
}

/* ----------------------------------------------------------------- step: details */

function DetailsStep({
  initial,
  serverErrors,
  onBack,
  onNext,
}: {
  initial: Details;
  serverErrors: Errors;
  onBack: () => void;
  onNext: (d: Details) => void;
}) {
  const { t, locale } = useLocale();
  const u = UNI_TEXT[locale];
  const f = u.details.fields;
  const [errors, setErrors] = useState<Errors>(serverErrors);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const v = Object.fromEntries(FIELDS.map((k) => [k, String(form.get(k) ?? "").trim()])) as Details;
    v.admin_password = String(form.get("admin_password") ?? "");
    v.confirm = String(form.get("confirm") ?? "");
    const errs: Errors = {};
    if (!v.name) errs.name = u.details.required;
    if (!v.admin_full_name) errs.admin_full_name = u.details.required;
    if (!EMAIL_RE.test(v.admin_email)) errs.admin_email = u.details.emailInvalid;
    if (v.admin_password.length < 8) errs.admin_password = u.details.passwordShort;
    else if (v.confirm !== v.admin_password) errs.confirm = u.details.mismatch;
    setErrors(errs);
    if (Object.keys(errs).length === 0) onNext(v);
  }

  const err = (k: Field) => ({
    "aria-invalid": !!errors[k],
    "aria-describedby": errors[k] ? `uni-${k}-error` : undefined,
  });
  const msg = (k: Field) =>
    errors[k] ? (
      <p id={`uni-${k}-error`} className="mt-1.5 text-sm text-red-700">
        {errors[k]}
      </p>
    ) : null;
  const text = (k: Field, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <Input label={label} id={`uni-${k}`} name={k} defaultValue={initial[k]} {...err(k)} {...extra} />
      {msg(k)}
    </div>
  );

  return (
    <div className="step-enter mx-auto max-w-2xl">
      <h1 className="text-center font-display text-[28px] leading-tight sm:text-[32px]">{u.details.title}</h1>
      <p className="mt-2 text-center text-sm text-muted">{u.details.subtitle}</p>
      <form
        onSubmit={submit}
        onInput={(e) => {
          const name = (e.target as HTMLInputElement).name as Field;
          setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
        }}
        className="mt-8 space-y-8"
        noValidate
      >
        <fieldset className="space-y-4">
          <legend className="mb-3 font-display text-lg font-semibold">{u.details.university}</legend>
          {text("name", f.name, { required: true, maxLength: 200, autoComplete: "organization" })}
          <div className="grid gap-4 sm:grid-cols-2">
            {text("domain", f.domain, { dir: "ltr", maxLength: 120, placeholder: "example.edu.so" })}
            {text("contact_phone", f.phone, { type: "tel", dir: "ltr", maxLength: 40, autoComplete: "tel" })}
            {text("country", f.country, { maxLength: 80, autoComplete: "country-name" })}
            {text("city", f.city, { maxLength: 80, autoComplete: "address-level2" })}
          </div>
          <label htmlFor="uni-message" className="block">
            <span className="mb-1.5 block text-sm font-medium text-primary">{f.message}</span>
            <textarea
              id="uni-message"
              name="message"
              rows={2}
              maxLength={2000}
              defaultValue={initial.message}
              className="w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-[15px] outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight"
            />
          </label>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="font-display text-lg font-semibold">{u.details.admin}</legend>
          <p className="-mt-2 text-sm text-muted">{u.details.adminHint}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {text("admin_full_name", f.adminName, { required: true, maxLength: 150, autoComplete: "name" })}
            {text("admin_email", f.adminEmail, { required: true, type: "email", dir: "ltr", autoComplete: "email" })}
            <div>
              <PasswordInput
                label={f.password}
                showLabel={t.auth.showPassword}
                hideLabel={t.auth.hidePassword}
                id="uni-admin_password"
                name="admin_password"
                autoComplete="new-password"
                defaultValue={initial.admin_password}
                minLength={8}
                dir="ltr"
                required
                {...err("admin_password")}
              />
              {msg("admin_password")}
            </div>
            <div>
              <PasswordInput
                label={f.confirm}
                showLabel={t.auth.showPassword}
                hideLabel={t.auth.hidePassword}
                id="uni-confirm"
                name="confirm"
                autoComplete="new-password"
                defaultValue={initial.confirm}
                dir="ltr"
                required
                {...err("confirm")}
              />
              {msg("confirm")}
            </div>
          </div>
        </fieldset>

        <div className="flex gap-3">
          <Button variant="outline" size="lg" onClick={onBack}>
            {UNI_TEXT[locale].payment.back}
          </Button>
          <Button type="submit" size="lg" className="flex-1">
            {u.details.next}
          </Button>
        </div>
      </form>
    </div>
  );
}

/* -------------------------------------------------------------------- step: plan */

function PlanStep({
  options,
  loadError,
  plan,
  period,
  onPlan,
  onPeriod,
  onBack,
  onNext,
}: {
  options: PaymentOptions | null;
  loadError: string | null;
  plan: string;
  period: Interval;
  onPlan: (slug: string) => void;
  onPeriod: (p: Interval) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { locale } = useLocale();
  const u = UNI_TEXT[locale].plan;
  const bt = ORG_TEXT[locale].billing;
  const chosen = options?.plans.find((p) => p.slug === plan);
  const periodOk = !!chosen && priceFor(chosen, period) !== null;

  return (
    <div className="step-enter mx-auto max-w-3xl">
      <h1 className="text-center font-display text-[28px] leading-tight sm:text-[32px]">{u.title}</h1>
      <p className="mx-auto mt-2 max-w-xl text-center text-muted">{u.subtitle}</p>
      <div className="mt-4">
        <ErrorNote message={loadError} />
      </div>
      {!options && !loadError && <p className="mt-10 text-center text-muted">…</p>}
      {options && options.plans.length === 0 && <p className="mt-8 text-center text-muted">{u.noPlans}</p>}

      {chosen && (
        <div role="radiogroup" aria-label={u.period} className="mx-auto mt-8 flex w-fit rounded-full border border-line bg-white p-1">
          {(["month", "year"] as Interval[]).map((p) => {
            const available = priceFor(chosen, p) !== null;
            if (!available) return null;
            const on = period === p;
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onPeriod(p)}
                className={`inline-flex items-center gap-2 rounded-full px-5 py-2 text-sm font-medium transition-colors ${
                  on ? "bg-primary text-white" : "text-muted hover:text-primary"
                }`}
              >
                {p === "month" ? u.monthly : u.yearly}
                {p === "year" && chosen.yearly_saving_percent ? (
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${on ? "bg-accent text-on-accent" : "bg-highlight text-primary-hover"}`}>
                    {u.save(chosen.yearly_saving_percent)}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      )}

      <div role="radiogroup" aria-label={u.title} className="mt-6 grid gap-5">
        {options?.plans.map((p) => (
          <PlanCard
            key={p.id}
            plan={p}
            period={period}
            selected={p.slug === plan}
            onSelect={() => {
              onPlan(p.slug);
              if (priceFor(p, period) === null) onPeriod("month");
            }}
            labels={{ ...u, features: bt.features, limits: bt.limits, unlimited: ORG_TEXT[locale].common.unlimited }}
            locale={locale}
          />
        ))}
      </div>

      <div className="mt-8 flex gap-3">
        <Button variant="outline" size="lg" onClick={onBack}>
          {UNI_TEXT[locale].payment.back}
        </Button>
        <Button size="lg" className="flex-1" disabled={!chosen || !periodOk} onClick={onNext}>
          {u.next}
        </Button>
      </div>
    </div>
  );
}

function PlanCard({
  plan,
  period,
  selected,
  onSelect,
  labels,
  locale,
}: {
  plan: UniversityPlan;
  period: Interval;
  selected: boolean;
  onSelect: () => void;
  labels: (typeof UNI_TEXT)["en"]["plan"] & {
    features: Record<string, string>;
    limits: Record<string, string>;
    unlimited: string;
  };
  locale: string;
}) {
  const price = priceFor(plan, period) ?? plan.monthly_price;
  const per = priceFor(plan, period) && period === "year" ? labels.perYear : labels.perMonth;
  const features = FEATURE_KEYS.filter((k) => plan.features[k]);
  const limits = Object.entries(plan.limits).filter(([k]) => labels.limits[k]);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`rounded-2xl border-2 bg-white p-6 text-start transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover focus-visible:ring-offset-2 ${
        selected ? "border-primary-hover shadow-lift" : "border-line hover:border-primary/30 hover:shadow-soft"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold">{plan.name}</h2>
          {plan.description && <p className="mt-1 max-w-md text-sm text-muted">{plan.description}</p>}
          {plan.trial_enabled && (
            <span className="mt-3 inline-block rounded-full bg-highlight px-2.5 py-1 text-xs font-semibold text-primary-hover">
              {labels.trial(plan.trial_days)}
            </span>
          )}
        </div>
        <p className="text-end">
          <span className="font-display text-3xl font-extrabold">{price ? formatMoney(price, plan.currency, locale) : "—"}</span>{" "}
          <span className="text-sm text-muted">{per}</span>
        </p>
      </div>
      {(features.length > 0 || limits.length > 0) && (
        <>
          <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-muted">{labels.included}</p>
          <ul className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
            {limits.map(([k, v]) => (
              <li key={k} className="flex items-start gap-2">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary-hover" />
                {labels.limits[k]}: {v ?? labels.unlimited}
              </li>
            ))}
            {features.map((k) => (
              <li key={k} className="flex items-start gap-2">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary-hover" />
                {labels.features[k]}
              </li>
            ))}
          </ul>
        </>
      )}
    </button>
  );
}

/* ----------------------------------------------------------------- step: payment */

const DETAIL_KEYS: Field[] = ["name", "domain", "country", "city", "contact_phone", "message", "admin_full_name", "admin_email", "admin_password"];

function PaymentStep({
  options,
  plan,
  period,
  details,
  onBack,
  onStart,
  onDetailsError,
  onPlanError,
  onRegisteredWithoutLogin,
}: {
  options: PaymentOptions;
  plan: UniversityPlan;
  period: Interval;
  details: Details;
  onBack: () => void;
  onStart: (busy: boolean) => void;
  onDetailsError: (e: Errors) => void;
  onPlanError: () => void;
  onRegisteredWithoutLogin: (email: string) => void;
}) {
  const { locale } = useLocale();
  const { login } = useAuth();
  const router = useRouter();
  const u = UNI_TEXT[locale].payment;
  const [mode, setMode] = useState<"trial" | "pay">(plan.trial_enabled ? "trial" : "pay");
  const [method, setMethod] = useState<PayMethod | "">("");
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const amount = priceFor(plan, period) ?? "0";
  const perLabel = period === "year" ? UNI_TEXT[locale].plan.perYear : UNI_TEXT[locale].plan.perMonth;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "pay" && !method) return setError(u.chooseMethod);
    if (mode === "pay" && !reference.trim()) return setError(u.needReference);
    setError(null);
    setPending(true);
    onStart(true);
    try {
      await universityApi.register({
        name: details.name,
        domain: details.domain,
        country: details.country,
        city: details.city,
        contact_phone: details.contact_phone,
        message: details.message,
        admin_full_name: details.admin_full_name,
        admin_email: details.admin_email,
        admin_password: details.admin_password,
        locale,
        plan: plan.slug,
        billing_period: period,
        start_trial: mode === "trial",
        ...(mode === "pay" ? { provider: method, reference: reference.trim() } : {}),
      });
    } catch (err) {
      onStart(false);
      setPending(false);
      const data = err instanceof ApiError && err.data && typeof err.data === "object" ? (err.data as Record<string, unknown>) : {};
      // Serializer errors come as lists, service errors (e.g. start_trial) as plain strings.
      const first = (k: string) => {
        const v = data[k];
        if (Array.isArray(v)) return v.length ? String(v[0]) : undefined;
        return typeof v === "string" ? v : undefined;
      };
      const detailErrors: Errors = {};
      for (const k of DETAIL_KEYS) if (first(k)) detailErrors[k] = first(k);
      if (Object.keys(detailErrors).length) return onDetailsError(detailErrors);
      if (first("plan") || first("billing_period")) return onPlanError();
      if (first("start_trial")) setMode("pay");
      return setError(errorText(err, ORG_TEXT[locale].common.loadError));
    }
    // Registered: sign the new university admin in.
    try {
      await login(details.admin_email, details.admin_password);
      router.replace(mode === "trial" ? "/university" : "/university/billing");
    } catch {
      onStart(false);
      onRegisteredWithoutLogin(details.admin_email);
    }
  }

  const option = (value: "trial" | "pay", title: string, body: string) => (
    <label
      className={`flex cursor-pointer gap-4 rounded-2xl border-2 bg-white p-5 transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover ${
        mode === value ? "border-primary-hover shadow-lift" : "border-line hover:border-primary/30"
      }`}
    >
      <input
        type="radio"
        name="start"
        value={value}
        checked={mode === value}
        onChange={() => {
          setMode(value);
          setError(null);
        }}
        className="mt-1 size-4 accent-primary-hover"
      />
      <span>
        <span className="block font-display text-lg font-semibold">{title}</span>
        <span className="mt-1 block text-sm text-muted">{body}</span>
      </span>
    </label>
  );

  return (
    <form onSubmit={submit} className="step-enter mx-auto max-w-2xl" noValidate>
      <h1 className="text-center font-display text-[28px] leading-tight sm:text-[32px]">{u.title}</h1>
      <p className="mt-2 text-center text-muted">
        {plan.name} · {formatMoney(amount, plan.currency, locale)} {perLabel}
      </p>

      <fieldset className="mt-8 space-y-3">
        <legend className="sr-only">{u.title}</legend>
        {plan.trial_enabled && option("trial", u.trialTitle(plan.trial_days), u.trialBody(plan.trial_days))}
        {option("pay", u.payTitle, u.payBody)}
      </fieldset>

      {mode === "pay" && (
        <div className="step-enter mt-6 rounded-2xl border border-line bg-white p-5">
          <p className="mb-5 flex items-baseline justify-between gap-4 border-b border-line pb-4">
            <span className="text-sm text-muted">{u.total}</span>
            <span className="font-display text-2xl font-extrabold">{formatMoney(amount, plan.currency, locale)}</span>
          </p>
          <PaymentFields
            methods={options.payment_methods}
            instructions={options.payment_instructions}
            method={method}
            reference={reference}
            onMethod={(m) => {
              setMethod(m);
              setError(null);
            }}
            onReference={(r) => {
              setReference(r);
              setError(null);
            }}
            idPrefix="signup-pay"
          />
        </div>
      )}

      <div className="mt-5">
        <ErrorNote message={error} />
      </div>
      <div className="mt-6 flex gap-3">
        <Button variant="outline" size="lg" onClick={onBack} disabled={pending}>
          {u.back}
        </Button>
        <Button type="submit" size="lg" className="flex-1" disabled={pending}>
          {pending ? u.pending : mode === "trial" ? u.submitTrial(plan.trial_days) : u.submitPay}
        </Button>
      </div>
    </form>
  );
}

function Done({ email }: { email: string }) {
  const { locale } = useLocale();
  const d = UNI_TEXT[locale].done;
  return (
    <div className="step-enter mx-auto max-w-lg text-center">
      <span aria-hidden className="mx-auto grid size-14 place-items-center rounded-full bg-primary-hover text-white">
        <CheckIcon className="size-7" />
      </span>
      <h1 className="mt-5 font-display text-[28px] leading-tight">{d.title}</h1>
      <p className="mt-3 text-muted">{d.body(email)}</p>
      <Link href="/login" className={buttonClass("primary", "lg", "mt-8")}>
        {d.signIn}
      </Link>
    </div>
  );
}
