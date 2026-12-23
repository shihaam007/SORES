"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ShieldIcon } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { Button, Card, ErrorNote } from "@/components/ui";
import { API_URL, api, fieldErrors, type Role, type User } from "@/lib/api";
import { useAuth, type ProfileUpdate } from "@/lib/auth";
import { LOCALES, type Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";

const SELF_SERVICE: Role[] = ["student", "researcher"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9][0-9\s\-()]{5,28}$/;
const FLAGS: Record<Locale, string> = { en: "/flags/gb.svg", ar: "/flags/sa.svg", so: "/flags/so.svg" };
const LANGUAGE_NAMES: Record<Locale, string> = { en: "English", ar: "العربية", so: "Soomaali" };
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_MAX = 2 * 1024 * 1024; // same limit as the server
const INTERESTS_MAX = 500;

/** "Public health, WASH" <-> ["Public health", "WASH"] (commas, Arabic commas or semicolons). */
const toTags = (text: string) => text.split(/[,،;]/).map((x) => x.trim()).filter(Boolean);

function CameraIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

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
    <Card className="min-w-0 p-6 sm:p-7">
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
  const { user, updateProfile, refresh } = useAuth();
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
  // Profile photo: a picked file, or a request to remove the current one (both saved with Save changes).
  const [photo, setPhoto] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const photoPreview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => (photoPreview ? URL.revokeObjectURL(photoPreview) : undefined), [photoPreview]);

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

  const photoChanged = !!photo || removePhoto;
  const dirty = Object.keys(changes).length > 0 || photoChanged;
  const savedPhoto = user.avatar_url ? `${API_URL}/${user.avatar_url}` : null;
  const shownPhoto = photoPreview ?? (removePhoto ? null : savedPhoto);
  const tags = toTags(form.research_interests);
  const used = user.plan_usage?.used;
  // Only real counts from the server, and only when there is something to show.
  const stats = [
    used?.max_projects ? a.stats.projects(used.max_projects) : null,
    used?.max_forms ? a.stats.forms(used.max_forms) : null,
    used?.max_responses_per_month ? a.stats.responses(used.max_responses_per_month) : null,
  ].filter((x): x is string => !!x);
  const emailChanged = "email" in changes;
  const canChangeRole = SELF_SERVICE.includes(base.role);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm({ ...form, [key]: value });
    setSavedOk(false);
    if (errors[key]) setErrors({ ...errors, [key]: undefined });
  };

  function pickPhoto(file: File | undefined) {
    setPhotoError(null);
    setSavedOk(false);
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return setPhotoError(a.photo.badType);
    if (file.size > PHOTO_MAX) return setPhotoError(a.photo.tooBig);
    setPhoto(file);
    setRemovePhoto(false);
  }

  function setTags(next: string[]) {
    set("research_interests", next.join(", "));
  }

  /** Adds the typed interest; false when it would not fit. */
  function addTag(raw: string) {
    const parts = toTags(raw).filter((x) => !tags.some((t) => t.toLowerCase() === x.toLowerCase()));
    if (!parts.length) {
      setTagDraft("");
      return true;
    }
    const next = [...tags, ...parts];
    if (next.join(", ").length > INTERESTS_MAX) return false;
    setTags(next);
    setTagDraft("");
    return true;
  }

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
      let me: User;
      if (photoChanged) {
        const data = new FormData();
        for (const [k, v] of Object.entries(body)) if (v !== undefined) data.append(k, String(v));
        if (photo) data.append("avatar", photo);
        else data.append("remove_avatar", "true");
        await api<User>("/me", { method: "PATCH", body: data });
        me = await refresh(); // the rest of the app sees the new photo and fields
      } else {
        me = await updateProfile(body);
      }
      const next = fromUser(me);
      setBase(next);
      setForm(next);
      setPassword("");
      setPhoto(null);
      setRemovePhoto(false);
      setSavedOk(true);
      if (me.locale !== locale) setLocale(me.locale);
    } catch (err) {
      const fe = fieldErrors(err);
      const mapped: Partial<Record<Key, string>> = {};
      for (const k of ["full_name", "email", "phone", "role", "organization", "research_interests", "bio", "locale", "current_password"] as Key[]) {
        if (fe[k]) mapped[k] = fe[k];
      }
      if (fe.avatar) setPhotoError(fe.avatar);
      setErrors(mapped);
      setFormError(Object.keys(mapped).length || fe.avatar ? a.errors.fix : fe.detail || (err instanceof Error ? err.message : a.errors.fix));
    } finally {
      setPending(false);
    }
  }

  const described = (k: Key, hint = false) => (errors[k] ? `account-${k}-error` : hint ? `account-${k}-hint` : undefined);
  const memberSince = new Intl.DateTimeFormat(locale, { year: "numeric", month: "long" }).format(new Date(user.date_joined));

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-8 sm:px-8 sm:py-10">
      <PageHeader eyebrow={a.eyebrow} title={a.title} subtitle={a.subtitle} />

      <form onSubmit={save} noValidate className="mt-8 space-y-6">
        {/* Profile header */}
        <Card className="overflow-hidden">
          <div aria-hidden className="h-1.5 bg-accent" />
          <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-start sm:p-7">
            <div className="flex shrink-0 flex-col items-center gap-2">
              <div className="relative">
                {shownPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element -- the photo comes from the API or a local preview
                  <img src={shownPhoto} alt="" className="size-28 rounded-full border-4 border-white object-cover shadow-soft ring-1 ring-line" />
                ) : (
                  <span className="grid size-28 place-items-center rounded-full border-4 border-white bg-accent font-display text-3xl font-bold text-on-accent shadow-soft ring-1 ring-line">
                    {initials(form.full_name || base.full_name)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  aria-label={shownPhoto ? a.photo.change : a.photo.upload}
                  title={shownPhoto ? a.photo.change : a.photo.upload}
                  className="absolute bottom-1 end-1 grid size-9 place-items-center rounded-full border border-line bg-white text-primary shadow-soft transition-colors hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
                >
                  <CameraIcon className="size-[18px]" />
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept={PHOTO_TYPES.join(",")}
                  className="sr-only"
                  tabIndex={-1}
                  aria-label={a.photo.label}
                  onChange={(e) => {
                    pickPhoto(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </div>
              <div className="flex flex-wrap justify-center gap-x-3 text-xs font-medium">
                {photo || removePhoto ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPhoto(null);
                      setRemovePhoto(false);
                      setPhotoError(null);
                    }}
                    className="text-primary underline-offset-2 hover:underline"
                  >
                    {a.photo.reset}
                  </button>
                ) : (
                  savedPhoto && (
                    <button
                      type="button"
                      onClick={() => {
                        setRemovePhoto(true);
                        setSavedOk(false);
                      }}
                      className="text-red-700 underline-offset-2 hover:underline"
                    >
                      {a.photo.remove}
                    </button>
                  )
                )}
              </div>
              <p className="max-w-40 text-center text-xs text-muted">
                {photo ? a.photo.pending : removePhoto ? a.photo.removing : a.photo.hint}
              </p>
              {photoError && (
                <p role="alert" className="max-w-48 text-center text-xs text-red-700">
                  {photoError}
                </p>
              )}
            </div>

            <div className="min-w-0 flex-1 text-center sm:text-start">
              <h2 className="font-display text-2xl leading-tight break-words">{base.full_name}</h2>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <span className="inline-flex rounded-full bg-highlight/70 px-3 py-1 text-xs font-semibold text-primary">{t.roles[base.role]}</span>
                {(user.institution?.name || base.organization) && (
                  <span className="text-sm text-muted">{user.institution?.name ?? base.organization}</span>
                )}
              </div>
              <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className="text-xs text-muted">{a.email}</dt>
                  <dd className="truncate font-medium" dir="ltr">
                    {base.email}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">{a.language}</dt>
                  <dd className="font-medium">{LANGUAGE_NAMES[base.locale]}</dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-muted">{a.memberSince(memberSince)}</p>
              {stats.length > 0 && (
                <ul aria-label={a.stats.label} className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
                  {stats.map((s) => (
                    <li key={s} className="rounded-full border border-line bg-soft px-3 py-1 text-xs font-medium text-primary tabular-nums">
                      {s}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Card>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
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
            {emailChanged && (
              <Row id="account-current_password" label={a.currentPassword} error={errors.current_password} hint={a.currentPasswordHint}>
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
          </SectionCard>

          <SectionCard title={a.sections.academic} hint={a.sections.academicHint}>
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
            <Row
              id="account-research_interests"
              label={a.interests}
              optional={a.optional}
              error={errors.research_interests}
              hint={a.tags.hint}
              counter={`${form.research_interests.length} / ${INTERESTS_MAX}`}
            >
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-white px-2 py-2 focus-within:border-primary-hover focus-within:ring-2 focus-within:ring-highlight">
                {tags.map((tag) => (
                  <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-highlight/60 py-0.5 ps-2.5 pe-1 text-sm text-primary" dir="auto">
                    {tag}
                    <button
                      type="button"
                      onClick={() => setTags(tags.filter((x) => x !== tag))}
                      aria-label={a.tags.remove(tag)}
                      className="grid size-5 place-items-center rounded-full text-muted hover:bg-white hover:text-primary"
                    >
                      <span aria-hidden>×</span>
                    </button>
                  </span>
                ))}
                <input
                  id="account-research_interests"
                  value={tagDraft}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (/[,،;]/.test(v)) {
                      if (!addTag(v)) setTagDraft(v.replace(/[,،;]/g, ""));
                    } else setTagDraft(v);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addTag(tagDraft);
                    } else if (e.key === "Backspace" && !tagDraft && tags.length) {
                      setTags(tags.slice(0, -1));
                    }
                  }}
                  onBlur={() => tagDraft.trim() && addTag(tagDraft)}
                  placeholder={tags.length ? "" : a.tags.add}
                  aria-invalid={!!errors.research_interests || undefined}
                  aria-describedby={described("research_interests", true)}
                  className="min-w-32 flex-1 bg-transparent px-1.5 py-0.5 text-[15px] text-primary outline-none placeholder:text-muted/70"
                />
              </div>
            </Row>
            <Row id="account-bio" label={a.bio} optional={a.optional} error={errors.bio} counter={`${form.bio.length} / 1000`}>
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
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-primary">{a.language}</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {LOCALES.map((l) => (
                  <label
                    key={l}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover ${
                      form.locale === l
                        ? "border-accent bg-highlight/60 text-primary"
                        : "border-line bg-white text-muted hover:border-primary/30 hover:text-primary"
                    }`}
                  >
                    <input type="radio" name="account-locale" value={l} checked={form.locale === l} onChange={() => set("locale", l)} className="sr-only" />
                    {/* eslint-disable-next-line @next/next/no-img-element -- tiny static SVG flags, same as the language switcher */}
                    <img src={FLAGS[l]} alt="" width={24} height={18} className="h-[18px] w-6 shrink-0 rounded-[3px] object-cover ring-1 ring-black/10" />
                    <span lang={l}>{LANGUAGE_NAMES[l]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </SectionCard>
        </div>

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
                  setPhoto(null);
                  setRemovePhoto(false);
                  setPhotoError(null);
                  setTagDraft("");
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
  );
}
