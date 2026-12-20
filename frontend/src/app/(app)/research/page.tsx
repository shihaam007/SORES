"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Dialog, Field, Notice, Pager, Select, TextArea, errorText } from "@/components/admin/AdminKit";
import { REQ_TONE } from "@/components/research/ReviewBoard";
import { Button, Card, ErrorNote } from "@/components/ui";
import { PAGE_SIZE } from "@/lib/admin-api";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";
import { OPEN_STATUSES, researchApi, type Person, type Project } from "@/lib/research-api";
import { RS_TEXT } from "@/lib/rs-text";
import { openParam } from "@/lib/support-api";

type View = "mine" | "published";
type Kind = "edit" | "submit" | "withdraw" | "delete" | "unpublish" | "details";

export default function MyResearchPage() {
  const { locale } = useLocale();
  const { user } = useAuth();
  const r = RS_TEXT[locale].research;
  const c = ORG_TEXT[locale].common;
  const [view, setView] = useState<View>("mine");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Project[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ kind: Kind | "new"; project?: Project } | null>(null);
  const [version, setVersion] = useState(0);

  const load = useCallback(() => {
    setLoading(true);
    researchApi
      .projects({ scope: view, search: search.trim(), page, page_size: PAGE_SIZE })
      .then((d) => {
        setRows(d.results);
        setCount(d.count);
        setError(null);
      })
      .catch((e) => setError(errorText(e, c.loadError)))
      .finally(() => setLoading(false));
  }, [view, search, page, c.loadError]);

  useEffect(() => {
    const id = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, search, version]);

  // Notification links: /research?open=<id>
  useEffect(() => {
    const id = openParam();
    if (id) researchApi.project(id).then((project) => setDialog({ kind: "details", project })).catch(() => {});
  }, []);

  const done = (message: string) => {
    setDialog(null);
    setNotice(message);
    setVersion((v) => v + 1);
  };

  return (
    <div className="mx-auto max-w-[1000px] px-4 py-10 sm:px-8 sm:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[32px] leading-tight">{r.title}</h1>
          <p className="mt-2 text-muted">{r.subtitle}</p>
        </div>
        <Button onClick={() => setDialog({ kind: "new" })}>{r.add}</Button>
      </div>

      <div className="mt-8 flex flex-wrap items-end gap-3">
        <div role="tablist" className="flex gap-2">
          {(Object.keys(r.views) as View[]).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => {
                setView(v);
                setPage(1);
              }}
              className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${
                view === v ? "border-primary bg-primary text-white" : "border-line bg-white hover:bg-soft"
              }`}
            >
              {r.views[v]}
            </button>
          ))}
        </div>
        <div className="ms-auto w-full sm:w-72">
          <Field
            label={c.search}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      <div className="mt-4 space-y-3" aria-live="polite">
        <Notice message={notice} />
        <ErrorNote message={error} />
      </div>

      <div className={`mt-4 space-y-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
        {rows.map((p) => (
          <ProjectCard
            key={p.id}
            project={p}
            mine={p.owner.id === user?.id}
            onAction={(kind) => setDialog({ kind, project: p })}
          />
        ))}
        {!loading && rows.length === 0 && (
          <Card className="px-6 py-12 text-center text-muted">{r.empty[view]}</Card>
        )}
      </div>
      <Pager page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} labels={c} />

      {dialog?.kind === "new" && <ProjectDialog onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.kind === "edit" && dialog.project && (
        <ProjectDialog project={dialog.project} onClose={() => setDialog(null)} onDone={done} />
      )}
      {dialog?.kind === "details" && dialog.project && (
        <DetailsDialog project={dialog.project} onClose={() => setDialog(null)} />
      )}
      {dialog && dialog.project && ["submit", "withdraw", "delete", "unpublish"].includes(dialog.kind) && (
        <ConfirmDialog
          kind={dialog.kind as "submit" | "withdraw" | "delete" | "unpublish"}
          project={dialog.project}
          onClose={() => setDialog(null)}
          onDone={done}
        />
      )}
    </div>
  );
}

function statusOf(p: Project) {
  const req = p.latest_request;
  if (req && (OPEN_STATUSES.includes(req.status) || p.visibility !== "published")) return req.status;
  return null;
}

function ProjectCard({ project: p, mine, onAction }: { project: Project; mine: boolean; onAction: (k: Kind) => void }) {
  const { locale } = useLocale();
  const r = RS_TEXT[locale].research;
  const reqStatus = statusOf(p);
  const isOpen = !!p.latest_request && OPEN_STATUSES.includes(p.latest_request.status);
  const published = p.visibility === "published";
  const feedback =
    p.latest_request && ["changes_requested", "rejected"].includes(p.latest_request.status)
      ? p.latest_request.decision_comment || p.latest_request.supervisor_comment
      : "";
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  const actions: Kind[] = !mine
    ? ["details"]
    : isOpen
      ? ["details", "withdraw"]
      : published
        ? ["details", "unpublish"]
        : ["edit", "submit", "delete"];

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg leading-snug">{p.title}</h2>
          <p className="mt-1 text-sm text-muted">
            {[mine ? null : r.by(p.owner.full_name), p.field, p.institution?.name ?? r.independent]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone={published ? "green" : "gray"}>{published ? r.published : r.private}</Badge>
          {mine && reqStatus && <Badge tone={REQ_TONE[reqStatus]}>{RS_TEXT[locale].reqStatus[reqStatus]}</Badge>}
        </div>
      </div>

      {p.abstract && <p className="mt-3 line-clamp-3 text-sm">{p.abstract}</p>}
      {p.supervisor && <p className="mt-2 text-xs text-muted">{r.supervisedBy(p.supervisor.full_name)}</p>}

      {mine && feedback && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          <span className="font-medium">{r.feedback}: </span>
          {feedback}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {actions.map((k) => (
          <Button
            key={k}
            size="sm"
            variant={k === "submit" ? "primary" : k === "delete" ? "ghost" : "outline"}
            onClick={() => onAction(k)}
          >
            {r.actions[k]}
          </Button>
        ))}
        <span className="ms-auto text-xs text-muted">
          {r.updated}: {fmt.format(new Date(p.updated_at))}
        </span>
      </div>
    </Card>
  );
}

function ProjectDialog({ project, onClose, onDone }: { project?: Project; onClose: () => void; onDone: (m: string) => void }) {
  const { locale } = useLocale();
  const r = RS_TEXT[locale].research;
  const c = ORG_TEXT[locale].common;
  const [form, setForm] = useState({
    title: project?.title ?? "",
    abstract: project?.abstract ?? "",
    field: project?.field ?? "",
    keywords: (project?.keywords ?? []).join(", "),
    supervisor: project?.supervisor?.id ?? "",
  });
  const [lecturers, setLecturers] = useState<Person[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    researchApi.supervisors().then(setLecturers).catch(() => setLecturers([]));
  }, []);

  // Keep a current supervisor visible even if they are no longer in the list.
  const options =
    project?.supervisor && lecturers && !lecturers.some((l) => l.id === project.supervisor?.id)
      ? [project.supervisor, ...lecturers]
      : (lecturers ?? []);

  async function submit() {
    const body = {
      title: form.title.trim(),
      abstract: form.abstract.trim(),
      field: form.field.trim(),
      keywords: form.keywords
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 15),
      supervisor: form.supervisor || null,
    };
    setError(null);
    setPending(true);
    try {
      if (project) await researchApi.update(project.id, body);
      else await researchApi.create(body);
      onDone(project ? r.done.updated : r.done.created);
    } catch (e) {
      setError(errorText(e, c.loadError));
      setPending(false);
    }
  }

  return (
    <Dialog
      title={project ? r.dialog.editTitle(project.title) : r.dialog.newTitle}
      wide
      error={error}
      pending={pending}
      confirmLabel={c.save}
      cancelLabel={c.cancel}
      pendingLabel={c.saving}
      confirmDisabled={form.title.trim().length < 3}
      onSubmit={submit}
      onClose={onClose}
    >
      <Field label={r.fields.title} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required maxLength={300} autoFocus />
      <TextArea label={r.fields.abstract} rows={6} maxLength={5000} value={form.abstract} onChange={(e) => setForm({ ...form, abstract: e.target.value })} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={r.fields.field} hint={r.fields.fieldHint} value={form.field} maxLength={120} onChange={(e) => setForm({ ...form, field: e.target.value })} />
        <Field label={r.fields.keywords} hint={r.fields.keywordsHint} value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} />
      </div>
      <Select
        label={r.fields.supervisor}
        hint={lecturers && options.length === 0 ? r.fields.noLecturers : r.fields.supervisorHint}
        value={form.supervisor}
        disabled={lecturers === null || options.length === 0}
        onChange={(e) => setForm({ ...form, supervisor: e.target.value })}
      >
        <option value="">{r.fields.noSupervisor}</option>
        {options.map((l) => (
          <option key={l.id} value={l.id}>
            {l.full_name}
          </option>
        ))}
      </Select>
    </Dialog>
  );
}

function ConfirmDialog({
  kind,
  project,
  onClose,
  onDone,
}: {
  kind: "submit" | "withdraw" | "delete" | "unpublish";
  project: Project;
  onClose: () => void;
  onDone: (m: string) => void;
}) {
  const { locale } = useLocale();
  const r = RS_TEXT[locale].research;
  const c = ORG_TEXT[locale].common;
  const d = r.dialog;
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const config = {
    submit: {
      title: d.submitTitle(project.title),
      body: project.supervisor ? d.submitSupervisor(project.supervisor.full_name) : d.submitDirect,
      run: () => researchApi.submit(project.id, text.trim()),
      done: r.done.submitted,
      field: d.note,
    },
    withdraw: { title: d.withdrawTitle, body: d.withdrawBody, run: () => researchApi.withdraw(project.id), done: r.done.withdrawn, field: null },
    delete: { title: d.deleteTitle(project.title), body: d.deleteBody, run: () => researchApi.remove(project.id), done: r.done.deleted, field: null },
    unpublish: {
      title: d.unpublishTitle(project.title),
      body: d.unpublishBody,
      run: () => researchApi.unpublish(project.id, text.trim()),
      done: r.done.unpublished,
      field: d.reason,
    },
  }[kind];

  return (
    <Dialog
      title={config.title}
      body={config.body}
      danger={kind === "delete" || kind === "unpublish"}
      error={error}
      pending={pending}
      confirmLabel={r.actions[kind]}
      cancelLabel={c.cancel}
      pendingLabel={c.saving}
      onClose={onClose}
      onSubmit={async () => {
        setError(null);
        setPending(true);
        try {
          await config.run();
          onDone(config.done);
        } catch (e) {
          setError(errorText(e, c.loadError));
          setPending(false);
        }
      }}
    >
      {config.field && <TextArea label={config.field} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />}
    </Dialog>
  );
}

function DetailsDialog({ project: p, onClose }: { project: Project; onClose: () => void }) {
  const { locale } = useLocale();
  const r = RS_TEXT[locale];
  const c = ORG_TEXT[locale].common;
  const req = p.latest_request;
  return (
    <Dialog
      title={p.title}
      subtitle={p.owner.email || undefined}
      wide
      error={null}
      pending={false}
      confirmLabel={c.confirm}
      cancelLabel={c.cancel}
      pendingLabel={c.saving}
      onSubmit={onClose}
      onClose={onClose}
    >
      <div className="flex flex-wrap gap-2">
        <Badge tone={p.visibility === "published" ? "green" : "gray"}>
          {p.visibility === "published" ? r.research.published : r.research.private}
        </Badge>
        {req && <Badge tone={REQ_TONE[req.status]}>{r.reqStatus[req.status]}</Badge>}
      </div>
      <p className="text-sm text-muted">
        {[r.research.by(p.owner.full_name), p.field, p.institution?.name ?? r.research.independent].filter(Boolean).join(" · ")}
      </p>
      {p.abstract && <p className="whitespace-pre-line text-sm">{p.abstract}</p>}
      {p.keywords.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {p.keywords.map((k) => (
            <Badge key={k} tone="blue">
              {k}
            </Badge>
          ))}
        </div>
      )}
      {req && (req.decision_comment || req.supervisor_comment) && (
        <div className="rounded-lg border border-line bg-soft px-3.5 py-2.5 text-sm">
          <span className="font-medium">{r.research.feedback}: </span>
          {req.decision_comment || req.supervisor_comment}
        </div>
      )}
    </Dialog>
  );
}
