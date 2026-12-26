"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ConsentGate } from "@/components/forms/ConsentGate";
import { FormHeader, FormRenderer, accentStyle } from "@/components/forms/FormRenderer";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { buttonClass } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { RETURN_TO } from "@/lib/chat";
import {
  getEditableResponse,
  getPublicForm,
  recordFormView,
  storedEditToken,
  type AnswerValue,
  type PublicForm,
  type Screening,
  type SubmitResult,
} from "@/lib/forms-api";
import { loadScreening } from "@/lib/forms-offline";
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
  // The header's slot for the form's Print and Sections controls.
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);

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
        if (form.state === "open" && !form.preview && !editToken) recordFormView(slug);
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
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur print:hidden">
        <div className="mx-auto flex h-14 max-w-[760px] items-center justify-between gap-2 px-4 sm:px-6">
          <Logo />
          <div className="flex items-center gap-1">
            <div ref={setToolbar} className="contents" />
            <LanguageSwitcher />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[760px] px-4 py-6 sm:px-6 sm:py-8">
        <Body
          load={load}
          slug={slug}
          t={t}
          toolbar={toolbar}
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
        <footer className="mt-10 space-y-1 text-center text-xs text-muted print:hidden">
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
  toolbar,
  done,
  onDone,
  onAgain,
}: {
  load: Load;
  slug: string;
  t: (typeof FORMS_TEXT)["en"];
  toolbar: HTMLElement | null;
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
  if (load.edit)
    return (
      <FormRenderer
        slug={slug}
        form={form}
        t={t}
        initial={{ email: load.edit.email, answers: load.edit.answers }}
        editToken={load.edit.token}
        onDone={onDone}
        toolbar={toolbar}
      />
    );
  return <Gated slug={slug} form={form} t={t} onDone={onDone} toolbar={toolbar} />;
}

/** New responses: the consent gate first, then the questions. */
function Gated({
  slug,
  form,
  t,
  onDone,
  toolbar,
}: {
  slug: string;
  form: PublicForm;
  t: (typeof FORMS_TEXT)["en"];
  onDone: (r: SubmitResult) => void;
  toolbar: HTMLElement | null;
}) {
  const [screening, setScreening] = useState<Screening | null>(() => (form.preview ? null : loadScreening(slug)));
  if (!screening)
    return (
      <ConsentGate
        slug={slug}
        form={form}
        t={t}
        onDone={(s) => {
          setScreening(s);
          window.scrollTo({ top: 0 });
        }}
      />
    );
  return <FormRenderer slug={slug} form={form} t={t} onDone={onDone} screening={screening} toolbar={toolbar} />;
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-white p-8 text-center shadow-soft">
      <h1 className="font-display text-2xl">{title}</h1>
      {children}
    </div>
  );
}
