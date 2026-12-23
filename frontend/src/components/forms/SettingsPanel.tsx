"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DeleteToast } from "./DeleteToast";
import { RefreshIcon, TrashIcon } from "@/components/icons";
import { Button, ErrorNote } from "@/components/ui";
import { fieldErrors } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  addCollaborator,
  deleteForm,
  listCollaborators,
  patchForm,
  regenerateLink,
  removeCollaborator,
  updateCollaborator,
  type CollectEmails,
  type Collaborator,
  type FormDetail,
  type FormSettings,
} from "@/lib/forms-api";
import type { FormsText } from "@/lib/forms-text";
import { Switch, fieldBase, fieldClass } from "./parts";

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-white shadow-soft">
      <h2 className="border-b border-line px-5 py-3.5 font-display text-lg">{title}</h2>
      <div className="divide-y divide-line">{children}</div>
    </section>
  );
}

const Row = ({ children }: { children: React.ReactNode }) => <div className="px-5 py-4">{children}</div>;

export function SettingsPanel({ form, onForm, t }: { form: FormDetail; onForm: (f: FormDetail) => void; t: FormsText }) {
  const router = useRouter();
  const [deletion, setDeletion] = useState<"confirm" | "busy" | null>(null);
  const s = form.settings;
  const canEdit = form.role !== "viewer";
  const isOwner = form.role === "owner";
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState(0);
  const [texts, setTexts] = useState({ closed_message: s.closed_message, confirmation_message: s.confirmation_message });
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    if (!savedAt) return;
    const timer = setTimeout(() => setSavedAt(0), 1800);
    return () => clearTimeout(timer);
  }, [savedAt]);

  async function save(body: Parameters<typeof patchForm>[1]) {
    setError(null);
    try {
      onForm(await patchForm(form.id, body));
      setSavedAt((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : t.common.error);
    }
  }
  const setting = <K extends keyof FormSettings>(key: K, value: FormSettings[K]) => {
    onForm({ ...form, settings: { ...s, [key]: value } }); // instant feedback; the server answer replaces it
    save({ settings: { [key]: value } as Partial<FormSettings> });
  };
  const setText = (key: "closed_message" | "confirmation_message", value: string) => {
    setTexts((x) => ({ ...x, [key]: value }));
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(() => save({ settings: { [key]: value } }), 600);
  };

  const accepting = form.status === "published";

  return (
    <div className="mx-auto max-w-[780px] space-y-5">
      <div aria-live="polite" className="h-5 text-end text-sm text-emerald-700">
        {savedAt ? t.settings.saved : ""}
      </div>
      <ErrorNote message={error} />

      <Group title={t.settings.responses}>
        <Row>
          {form.status === "draft" ? (
            <p className="text-sm text-muted">{t.settings.draftNote}</p>
          ) : (
            <Switch
              checked={accepting}
              disabled={!canEdit}
              onChange={(on) => save({ status: on ? "published" : "closed" })}
              label={t.settings.accepting}
              description={t.settings.acceptingHelp}
            />
          )}
          <label className="mt-4 block text-sm">
            <span className="mb-1.5 block font-medium">{t.settings.closedMessage}</span>
            <textarea
              dir="auto"
              rows={2}
              disabled={!canEdit}
              maxLength={2000}
              value={texts.closed_message}
              onChange={(e) => setText("closed_message", e.target.value)}
              placeholder={t.settings.closedPlaceholder}
              className={`${fieldClass} field-sizing-content resize-y`}
            />
          </label>
        </Row>
        <Row>
          <fieldset disabled={!canEdit}>
            <legend className="text-sm font-medium">{t.settings.collectEmails}</legend>
            <div className="mt-2 space-y-1.5">
              {(["off", "input", "verified"] as CollectEmails[]).map((mode) => (
                <label key={mode} className="flex items-center gap-2.5 text-sm">
                  <input type="radio" name="collect" className="size-4 accent-[var(--color-accent)]" checked={s.collect_emails === mode} onChange={() => setting("collect_emails", mode)} />
                  {t.settings.collect[mode]}
                </label>
              ))}
            </div>
          </fieldset>
        </Row>
        <Row>
          <Switch
            checked={s.require_sign_in}
            disabled={!canEdit || s.collect_emails === "verified"}
            onChange={(v) => setting("require_sign_in", v)}
            label={t.settings.requireSignIn}
            description={t.settings.requireSignInHelp}
          />
        </Row>
        <Row>
          <Switch checked={s.limit_one_response} disabled={!canEdit} onChange={(v) => setting("limit_one_response", v)} label={t.settings.limitOne} description={t.settings.limitOneHelp} />
          {s.limit_one_response && !s.require_sign_in && (
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">{t.settings.limitOneNote}</p>
          )}
        </Row>
        <Row>
          <Switch checked={s.allow_edit} disabled={!canEdit} onChange={(v) => setting("allow_edit", v)} label={t.settings.allowEdit} description={t.settings.allowEditHelp} />
        </Row>
      </Group>

      <Group title={t.settings.presentation}>
        <Row>
          <label className="block text-sm">
            <span className="mb-1.5 block font-medium">{t.settings.confirmation}</span>
            <textarea
              dir="auto"
              rows={2}
              disabled={!canEdit}
              maxLength={2000}
              value={texts.confirmation_message}
              onChange={(e) => setText("confirmation_message", e.target.value)}
              placeholder={t.settings.confirmationPlaceholder}
              className={`${fieldClass} field-sizing-content resize-y`}
            />
          </label>
        </Row>
        <Row>
          <Switch checked={s.show_progress} disabled={!canEdit} onChange={(v) => setting("show_progress", v)} label={t.settings.showProgress} />
        </Row>
        <Row>
          <Switch checked={s.shuffle_questions} disabled={!canEdit} onChange={(v) => setting("shuffle_questions", v)} label={t.settings.shuffle} description={t.settings.shuffleHelp} />
        </Row>
      </Group>

      <Group title={t.settings.sharing}>
        <Row>
          <Switch checked={s.public_link} disabled={!canEdit} onChange={(v) => setting("public_link", v)} label={t.settings.publicLink} description={t.settings.publicLinkHelp} />
        </Row>
        {isOwner && (
          <Row>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">{t.settings.regenerate}</p>
                <p className="text-sm text-muted">{t.settings.regenerateHelp}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  if (!window.confirm(t.settings.regenerateConfirm)) return;
                  try {
                    onForm(await regenerateLink(form.id));
                    setSavedAt((n) => n + 1);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : t.common.error);
                  }
                }}
              >
                <RefreshIcon className="size-4" />
                {t.settings.regenerate}
              </Button>
            </div>
          </Row>
        )}
        <Row>
          <People form={form} t={t} />
        </Row>
      </Group>

      {isOwner && (
        <section className="rounded-xl border border-red-200 bg-white p-5 shadow-soft">
          <h2 className="font-display text-lg text-red-800">{t.settings.dangerZone}</h2>
          <p className="mt-1 text-sm text-muted">{t.settings.deleteHelp}</p>
          {deletion && <DeleteToast title={form.title} t={t} busy={deletion === "busy"} cancel={() => setDeletion(null)}
            confirm={async () => {
              setDeletion("busy");
              try {
                await deleteForm(form.id);
                router.replace("/forms");
              } catch (e) {
                setDeletion(null);
                setError(e instanceof Error ? e.message : t.common.error);
              }
            }} />}
          <button
            type="button"
            disabled={deletion === "busy"}
            onClick={() => setDeletion("confirm")}
            className="mt-4 inline-flex items-center gap-2 rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
          >
            <TrashIcon className="size-4" />
            {t.settings.dangerZone}
          </button>
        </section>
      )}
    </div>
  );
}

function People({ form, t }: { form: FormDetail; t: FormsText }) {
  const router = useRouter();
  const { user } = useAuth();
  const isOwner = form.role === "owner";
  const [people, setPeople] = useState<Collaborator[] | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Collaborator["role"]>("viewer");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listCollaborators(form.id)
      .then((r) => !cancelled && setPeople(r.results))
      .catch(() => !cancelled && setPeople([]));
    return () => {
      cancelled = true;
    };
  }, [form.id]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const c = await addCollaborator(form.id, email.trim(), role);
      setPeople((p) => [...(p ?? []).filter((x) => x.id !== c.id), c]);
      setEmail("");
    } catch (err) {
      setError(fieldErrors(err).email ?? (err instanceof Error ? err.message : t.common.error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <p className="text-sm font-medium">{t.settings.people}</p>
      <p className="text-sm text-muted">{t.settings.peopleHelp}</p>
      <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
        <li className="flex items-center gap-3 px-3 py-2.5 text-sm">
          <span className="min-w-0 flex-1 truncate">
            {form.owner.full_name} <span className="text-muted" dir="ltr">· {form.owner.email}</span>
          </span>
          <span className="text-muted">{t.roles.owner}</span>
        </li>
        {(people ?? []).map((c) => {
          const me = c.user.id === user?.id;
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1 truncate">
                {c.user.full_name} <span className="text-muted" dir="ltr">· {c.user.email}</span>
              </span>
              {isOwner ? (
                <select
                  aria-label={`${c.user.full_name}: ${t.roles[c.role]}`}
                  value={c.role}
                  onChange={async (e) => {
                    const r = e.target.value as Collaborator["role"];
                    try {
                      const upd = await updateCollaborator(form.id, c.id, r);
                      setPeople((p) => (p ?? []).map((x) => (x.id === c.id ? upd : x)));
                    } catch (err) {
                      setError(err instanceof Error ? err.message : t.common.error);
                    }
                  }}
                  className={`${fieldBase} w-auto py-1`}
                >
                  <option value="editor">{t.roles.editor}</option>
                  <option value="viewer">{t.roles.viewer}</option>
                </select>
              ) : (
                <span className="text-muted">{t.roles[c.role]}</span>
              )}
              {(isOwner || me) && (
                <button
                  type="button"
                  onClick={async () => {
                    if (me && !window.confirm(t.settings.leaveConfirm)) return;
                    try {
                      await removeCollaborator(form.id, c.id);
                      if (me) router.replace("/forms");
                      else setPeople((p) => (p ?? []).filter((x) => x.id !== c.id));
                    } catch (err) {
                      setError(err instanceof Error ? err.message : t.common.error);
                    }
                  }}
                  className="rounded-md px-2 py-1 text-muted hover:bg-soft hover:text-primary"
                >
                  {me ? t.settings.leave : t.builder.remove}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {people && people.length === 0 && <p className="mt-2 text-sm text-muted">{t.settings.noPeople}</p>}
      {isOwner && (
        <form onSubmit={add} className="mt-3 flex flex-wrap gap-2">
          <label className="min-w-56 flex-1">
            <span className="sr-only">{t.settings.email}</span>
            <input type="email" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t.settings.email} className={fieldClass} />
          </label>
          <label>
            <span className="sr-only">{t.roles.viewer}</span>
            <select value={role} onChange={(e) => setRole(e.target.value as Collaborator["role"])} className={`${fieldBase} w-auto`}>
              <option value="viewer">{t.roles.viewer}</option>
              <option value="editor">{t.roles.editor}</option>
            </select>
          </label>
          <Button type="submit" size="sm" disabled={pending || !email.trim()}>
            {t.settings.add}
          </Button>
        </form>
      )}
      <div className="mt-2">
        <ErrorNote message={error} />
      </div>
    </div>
  );
}
