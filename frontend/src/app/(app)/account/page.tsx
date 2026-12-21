"use client";

import { useMemo, useState } from "react";
import { ShieldIcon } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { Button, Card, ErrorNote } from "@/components/ui";
import { fieldErrors, type Role, type User } from "@/lib/api";
import { useAuth, type ProfileUpdate } from "@/lib/auth";
import { LOCALES, type Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";

const SELF_SERVICE: Role[] = ["student", "researcher"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9][0-9\s\-()]{5,28}$/;
const FLAGS: Record<Locale, string> = { en: "/flags/gb.svg", ar: "/flags/sa.svg", so: "/flags/so.svg" };
const LANGUAGE_NAMES: Record<Locale, string> = { en: "English", ar: "العربية", so: "Soomaali" };

type FormState = {
  full_name: string;
  email: string;
  phone: string;
  role: Role;
  organization: string;
  research_interests: string;
  bio: string;
  locale: Locale;
};
type Key = keyof FormState | "current_password";

const fromUser = (u: User): FormState => ({
  full_name: u.full_name,
  email: u.email,
  phone: u.phone ?? "",
  role: u.role,
  organization: u.organization ?? "",
  research_interests: u.research_interests ?? "",
  bio: u.bio ?? "",
  locale: u.locale,
});

const inputClass =
  "w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-[15px] text-primary outline-none transition duration-150 placeholder:text-muted/70 focus:border-primary-hover focus:ring-2 focus:ring-highlight disabled:bg-soft disabled:text-muted aria-[invalid=true]:border-red-400";

function Row({
  id,
  label,
  optional,
  hint,
  error,
  counter,
  children,
}: {
  id: string;
  label: string;
  optional?: string;
  hint?: string;
  error?: string;
  counter?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-primary">
          {label}
          {optional && <span className="ms-1.5 text-xs font-normal text-muted">({optional})</span>}
        </label>
        {counter && <span className="text-xs tabular-nums text-muted">{counter}</span>}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-red-700">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

function SectionCard({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <Card className="p-6 sm:p-7">
      <h2 className="font-display text-lg">{title}</h2>
      <p className="mt-1 text-sm text-muted">{hint}</p>
      <div className="mt-5 space-y-4">{children}</div>
    </Card>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

export default function AccountPage() {
  const { user, updateProfile } = useAuth();
  const { t, locale, setLocale } = useLocale();
  const a = t.accountPage;

  const [base, setBase] = useState<FormState | null>(() => (user ? fromUser(user) : null));
  const [form, setForm] = useState<FormState | null>(base);
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  // A flag, not text: the message must follow the UI language (saving can switch it).
  const [savedOk, setSavedOk] = useState(false);
  const [pending, setPending] = useState(false);

  const changes = useMemo(() => {
    if (!form || !base) return {} as Partial<FormState>;
    const out: Partial<FormState> = {};
    for (const k of Object.keys(form) as (keyof FormState)[]) {
      const v = typeof form[k] === "string" ? (form[k] as string).trim() : form[k];
      const b = base[k];
      if (k === "email" ? String(v).toLowerCase() !== b : v !== b) (out as Record<string, unknown>)[k] = v;
    }
    return out;
  }, [form, base]);

  if (!user || !form || !base) return null;

  const dirty = Object.keys(changes).length > 0;
  const emailChanged = "email" in changes;
  const canChangeRole = SELF_SERVICE.includes(base.role);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm({ ...form, [key]: value });
    setSavedOk(false);
    if (errors[key]) setErrors({ ...errors, [key]: undefined });
  };

  function validate() {
    const e: Partial<Record<Key, string>> = {};
    if (form!.full_name.trim().length < 2) e.full_name = a.errors.name;
    if (!EMAIL_RE.test(form!.email.trim())) e.email = a.errors.email;
    else if (emailChanged && !password) e.current_password = a.errors.password;
    if (form!.phone.trim() && !PHONE_RE.test(form!.phone.trim())) e.phone = a.errors.phone;
    return e;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const v = validate();
    setErrors(v);
    setSavedOk(false);
    if (Object.values(v).some(Boolean)) {
      setFormError(a.errors.fix);
      const first = (["full_name", "email", "current_password", "phone"] as Key[]).find((k) => v[k]);
      if (first) document.getElementById(`account-${first}`)?.focus();
      return;
    }
    setFormError(null);
    setPending(true);
    try {
      const body: ProfileUpdate = { ...changes };
      if (emailChanged) body.current_password = password;
      const me = await updateProfile(body);
      const next = fromUser(me);
      setBase(next);
      setForm(next);
      setPassword("");
      setSavedOk(true);
      if (me.locale !== locale) setLocale(me.locale);
    } catch (err) {
      const fe = fieldErrors(err);
      const mapped: Partial<Record<Key, string>> = {};
      for (const k of ["full_name", "email", "phone", "role", "organization", "research_interests", "bio", "locale", "current_password"] as Key[]) {
        if (fe[k]) mapped[k] = fe[k];
      }
      setErrors(mapped);
      setFormError(Object.keys(mapped).length ? a.errors.fix : fe.detail || (err instanceof Error ? err.message : a.errors.fix));
    } finally {
      setPending(false);
    }
  }

  const described = (k: Key, hint = false) => (errors[k] ? `account-${k}-error` : hint ? `account-${k}-hint` : undefined);
  const memberSince = new Intl.DateTimeFormat(locale, { year: "numeric", month: "long" }).format(new Date(user.date_joined));

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-8 sm:px-8 sm:py-10">
      <PageHeader eyebrow={a.eyebrow} title={a.title} subtitle={a.subtitle} />

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Summary */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Card className="relative overflow-hidden p-6 text-center">
            <div aria-hidden className="absolute inset-x-0 top-0 h-20 overflow-hidden bg-ink">
              <div className="absolute -top-10 end-0 size-32 rounded-full bg-ink-soft/50 blur-2xl" />
            </div>
            <span className="relative mx-auto mt-6 grid size-20 place-items-center rounded-full border-4 border-white bg-accent font-display text-2xl font-bold text-on-accent shadow-soft">
              {initials(base.full_name)}
            </span>
            <p className="mt-3 font-display text-lg leading-tight break-words">{base.full_name}</p>
            <p className="mt-0.5 truncate text-sm text-muted" dir="ltr">
              {base.email}
            </p>
            <p className="mt-3 inline-flex rounded-full bg-highlight/70 px-3 py-1 text-xs font-semibold text-primary">
              {t.roles[base.role]}
            </p>
            <dl className="mt-5 space-y-3 border-t border-line-soft pt-5 text-start text-sm">
              {(user.institution?.name || base.organization) && (
                <div>
                  <dt className="text-xs text-muted">{user.institution ? a.linkedUniversity : a.organization}</dt>
                  <dd className="mt-0.5 font-medium">{user.institution?.name ?? base.organization}</dd>
                </div>
              )}
              {base.research_interests && (
                <div>
                  <dt className="text-xs text-muted">{a.interests}</dt>
                  <dd className="mt-0.5">{base.research_interests}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-muted">{a.language}</dt>
                <dd className="mt-0.5">{LANGUAGE_NAMES[base.locale]}</dd>
              </div>
              <p className="text-xs text-muted">{a.memberSince(memberSince)}</p>
            </dl>
          </Card>
        </aside>

        {/* Form */}
        <form onSubmit={save} noValidate className="space-y-6 lg:col-span-2">
          <SectionCard title={a.sections.personal} hint={a.sections.personalHint}>
            <Row id="account-full_name" label={a.fullName} error={errors.full_name}>
              <input
                id="account-full_name"
                value={form.full_name}
                onChange={(e) => set("full_name", e.target.value)}
                autoComplete="name"
                maxLength={150}
                aria-invalid={!!errors.full_name || undefined}
                aria-describedby={described("full_name")}
                className={inputClass}
              />
            </Row>
            <div className="grid gap-4 sm:grid-cols-2">
              <Row id="account-email" label={a.email} error={errors.email} hint={a.emailHint}>
                <input
                  id="account-email"
                  type="email"
                  dir="ltr"
                  value={form.email}
                  onChange={(e) => set("email", e.target.value)}
                  autoComplete="email"
                  maxLength={254}
                  aria-invalid={!!errors.email || undefined}
                  aria-describedby={described("email", true)}
                  className={inputClass}
                />
              </Row>
              <Row id="account-phone" label={a.phone} optional={a.optional} error={errors.phone}>
                <input
                  id="account-phone"
                  type="tel"
                  dir="ltr"
                  value={form.phone}
                  onChange={(e) => set("phone", e.target.value)}
                  autoComplete="tel"
                  maxLength={30}
                  placeholder={a.phonePlaceholder}
                  aria-invalid={!!errors.phone || undefined}
                  aria-describedby={described("phone")}
                  className={inputClass}
                />
              </Row>
            </div>
            {emailChanged && (
              <Row
                id="account-current_password"
                label={a.currentPassword}
                error={errors.current_password}
                hint={a.currentPasswordHint}
              >
                <input
                  id="account-current_password"
                  type="password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errors.current_password) setErrors({ ...errors, current_password: undefined });
                  }}
                  autoComplete="current-password"
                  aria-invalid={!!errors.current_password || undefined}
                  aria-describedby={described("current_password", true)}
                  className={inputClass}
                />
              </Row>
            )}
          </SectionCard>

          <SectionCard title={a.sections.academic} hint={a.sections.academicHint}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Row id="account-role" label={a.role} error={errors.role} hint={canChangeRole ? undefined : a.roleLocked}>
                {canChangeRole ? (
                  <select
                    id="account-role"
                    value={form.role}
                    onChange={(e) => set("role", e.target.value as Role)}
                    aria-invalid={!!errors.role || undefined}
                    aria-describedby={described("role")}
                    className={inputClass}
                  >
                    {SELF_SERVICE.map((r) => (
                      <option key={r} value={r}>
                        {t.roles[r]}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div
                    id="account-role"
                    aria-describedby="account-role-hint"
                    className="flex items-center gap-2 rounded-lg border border-line bg-soft px-3.5 py-2.5 text-[15px] text-muted"
                  >
                    <ShieldIcon className="size-4 shrink-0" />
                    {t.roles[form.role]}
                  </div>
                )}
              </Row>
              <Row id="account-organization" label={a.organization} optional={a.optional} error={errors.organization}>
                <input
                  id="account-organization"
                  value={form.organization}
                  onChange={(e) => set("organization", e.target.value)}
                  autoComplete="organization"
                  maxLength={200}
                  placeholder={user.institution?.name || a.organizationPlaceholder}
                  aria-invalid={!!errors.organization || undefined}
                  aria-describedby={described("organization")}
                  className={inputClass}
                />
              </Row>
            </div>
            <Row id="account-research_interests" label={a.interests} optional={a.optional} error={errors.research_interests}>
              <input
                id="account-research_interests"
                value={form.research_interests}
                onChange={(e) => set("research_interests", e.target.value)}
                maxLength={500}
                placeholder={a.interestsPlaceholder}
                aria-invalid={!!errors.research_interests || undefined}
                aria-describedby={described("research_interests")}
                className={inputClass}
              />
            </Row>
            <Row
              id="account-bio"
              label={a.bio}
              optional={a.optional}
              error={errors.bio}
              counter={`${form.bio.length} / 1000`}
            >
              <textarea
                id="account-bio"
                value={form.bio}
                onChange={(e) => set("bio", e.target.value)}
                rows={4}
                maxLength={1000}
                placeholder={a.bioPlaceholder}
                aria-invalid={!!errors.bio || undefined}
                aria-describedby={described("bio")}
                className={`${inputClass} resize-y`}
              />
            </Row>
          </SectionCard>

          <SectionCard title={a.sections.preferences} hint={a.sections.preferencesHint}>
            <fieldset>
              <legend className="sr-only">{a.language}</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {LOCALES.map((l) => (
                  <label
                    key={l}
                    className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-3 text-sm font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover ${
                      form.locale === l
                        ? "border-accent bg-highlight/60 text-primary"
                        : "border-line bg-white text-muted hover:border-primary/30 hover:text-primary"
                    }`}
                  >
                    <input
                      type="radio"
                      name="account-locale"
                      value={l}
                      checked={form.locale === l}
                      onChange={() => set("locale", l)}
                      className="sr-only"
                    />
                    {/* eslint-disable-next-line @next/next/no-img-element -- tiny static SVG flags, same as the language switcher */}
                    <img src={FLAGS[l]} alt="" width={24} height={18} className="h-[18px] w-6 shrink-0 rounded-[3px] object-cover ring-1 ring-black/10" />
                    <span lang={l}>{LANGUAGE_NAMES[l]}</span>
                    {form.locale === l && <span aria-hidden className="ms-auto size-2 rounded-full bg-accent" />}
                  </label>
                ))}
              </div>
            </fieldset>
          </SectionCard>

          {/* Save bar */}
          <div className="sticky bottom-4 z-10">
            <div className="rounded-xl border border-line bg-white/95 p-4 shadow-lift backdrop-blur">
              <div aria-live="polite" className="space-y-2">
                <ErrorNote message={formError} />
                {savedOk && (
                  <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
                    {a.saved}
                  </p>
                )}
              </div>
              <div className={`flex flex-col-reverse gap-2 sm:flex-row sm:items-center ${formError || savedOk ? "mt-3" : ""}`}>
                <p className="text-sm text-muted sm:me-auto">{dirty ? a.unsaved : ""}</p>
                <Button
                  variant="ghost"
                  disabled={!dirty || pending}
                  onClick={() => {
                    setForm(base);
                    setPassword("");
                    setErrors({});
                    setFormError(null);
                  }}
                >
                  {a.discard}
                </Button>
                <Button type="submit" disabled={!dirty || pending}>
                  {pending ? a.saving : a.save}
                </Button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
