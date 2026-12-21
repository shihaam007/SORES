"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { FormHeader, FormRenderer, accentStyle } from "@/components/forms/FormRenderer";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { buttonClass } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { RETURN_TO } from "@/lib/chat";
import {
  getEditableResponse,
  getPublicForm,
  storedEditToken,
  type AnswerValue,
  type PublicForm,
  type SubmitResult,
} from "@/lib/forms-api";
import { FORMS_TEXT } from "@/lib/forms-text";
import { useLocale } from "@/lib/locale";

type Load =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "error"; message: string }
  | { kind: "ready"; form: PublicForm; edit?: { token: string; email: string; answers: Record<string, AnswerValue> } };

export default function PublicFormPage() {
  const { slug } = useParams<{ slug: string }>();
  const { locale } = useLocale();
  const t = FORMS_TEXT[locale];
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [done, setDone] = useState<SubmitResult | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const preview = params.get("preview") === "1";
    const editToken = params.get("edit");
    (async () => {
      try {
        const form = await getPublicForm(slug, { preview, edit: editToken });
        let edit: { token: string; email: string; answers: Record<string, AnswerValue> } | undefined;
        if (editToken && form.state === "open" && !form.preview) {
          const r = await getEditableResponse(slug, editToken);
          edit = { token: editToken, email: r.email, answers: r.answers };
        }
        if (!cancelled) setLoad({ kind: "ready", form, edit });
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) setLoad({ kind: "missing" });
        else setLoad({ kind: "error", message: err instanceof Error ? err.message : "" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, reloadKey]);

  const accent = load.kind === "ready" ? load.form.theme.accent : "#1a49e0";

  return (
    <div className="min-h-screen bg-[color-mix(in_srgb,var(--form-accent)_9%,#f4f5fb)]" style={accentStyle(accent)}>
      <header className="mx-auto flex max-w-[760px] items-center justify-between px-4 pt-5 sm:px-6">
        <Logo />
        <LanguageSwitcher />
      </header>
      <main className="mx-auto max-w-[760px] px-4 py-6 sm:px-6 sm:py-8">
        <Body
          load={load}
          slug={slug}
          t={t}
          done={done}
          onDone={(r) => {
            setDone(r);
            window.scrollTo({ top: 0 });
          }}
          onAgain={() => {
            setDone(null);
            setLoad({ kind: "loading" });
            setReloadKey((k) => k + 1);
          }}
        />
        <footer className="mt-10 space-y-1 text-center text-xs text-muted">
          <p>{t.public.neverPasswords}</p>
          <p>{t.public.madeWith}</p>
        </footer>
      </main>
    </div>
  );
}

function Body({
  load,
  slug,
  t,
  done,
  onDone,
  onAgain,
}: {
  load: Load;
  slug: string;
  t: (typeof FORMS_TEXT)["en"];
  done: SubmitResult | null;
  onDone: (r: SubmitResult) => void;
  onAgain: () => void;
}) {
  if (load.kind === "loading")
    return (
      <div className="space-y-3" aria-busy="true" aria-label={t.common.loading}>
        <div className="h-40 animate-pulse rounded-xl bg-white/70" />
        <div className="h-32 animate-pulse rounded-xl bg-white/70" />
      </div>
    );
  if (load.kind === "missing")
    return (
      <Notice title={t.public.notFoundTitle}>
        <p className="mt-2 text-muted">{t.public.notFoundBody}</p>
      </Notice>
    );
  if (load.kind === "error")
    return (
      <Notice title={t.common.error}>
        <p className="mt-2 text-muted">{load.message}</p>
        <button type="button" onClick={onAgain} className={buttonClass("outline", "md", "mt-5")}>
          {t.common.retry}
        </button>
      </Notice>
    );

  const { form } = load;
  const editHref = (token: string) => `/f/${slug}?edit=${encodeURIComponent(token)}`;

  if (done) {
    const s = form.settings;
    return (
      <FormHeader form={form}>
        <p className="mt-3 whitespace-pre-line text-primary" dir="auto" role="status">
          {done.confirmation_message || t.public.confirmationDefault}
        </p>
        <div className="mt-5 flex flex-wrap gap-4 text-sm font-medium">
          {done.edit_token && (
            <a href={editHref(done.edit_token)} className="text-[var(--form-accent)] hover:underline">
              {t.public.editResponse}
            </a>
          )}
          {!s?.limit_one_response && (
            <button type="button" onClick={onAgain} className="text-[var(--form-accent)] hover:underline">
              {t.public.again}
            </button>
          )}
        </div>
      </FormHeader>
    );
  }

  if (form.state === "closed")
    return (
      <FormHeader form={form}>
        <p className="mt-3 whitespace-pre-line text-muted" dir="auto">
          {form.closed_message || t.public.closedDefault}
        </p>
      </FormHeader>
    );

  if (form.state === "sign_in")
    return (
      <FormHeader form={form}>
        <h2 className="mt-4 text-lg font-semibold">{t.public.signInTitle}</h2>
        <p className="mt-1 text-muted">{t.public.signInBody}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/login"
            onClick={() => sessionStorage.setItem(RETURN_TO, `/f/${slug}`)}
            className="rounded-lg bg-[var(--form-accent)] px-5 py-2.5 text-sm font-semibold text-white hover:brightness-110"
          >
            {t.public.signIn}
          </Link>
          <Link
            href="/register"
            onClick={() => sessionStorage.setItem(RETURN_TO, `/f/${slug}`)}
            className="rounded-lg border border-line bg-white px-5 py-2.5 text-sm font-medium text-[var(--form-accent)] hover:bg-soft"
          >
            {t.public.signUp}
          </Link>
        </div>
      </FormHeader>
    );

  if (form.state === "responded" && !load.edit) {
    const token = form.allow_edit ? storedEditToken(slug) : null;
    return (
      <FormHeader form={form}>
        <h2 className="mt-4 text-lg font-semibold">{t.public.respondedTitle}</h2>
        <p className="mt-1 text-muted">{t.public.respondedBody}</p>
        {token && (
          <a href={editHref(token)} className="mt-4 inline-block text-sm font-medium text-[var(--form-accent)] hover:underline">
            {t.public.editResponse}
          </a>
        )}
      </FormHeader>
    );
  }

  if (!form.sections) return null;
  return (
    <FormRenderer
      slug={slug}
      form={form}
      t={t}
      initial={load.edit ? { email: load.edit.email, answers: load.edit.answers } : undefined}
      editToken={load.edit?.token}
      onDone={onDone}
    />
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-white p-8 text-center shadow-soft">
      <h1 className="font-display text-2xl">{title}</h1>
      {children}
    </div>
  );
}
