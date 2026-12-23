"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Builder, type Doc } from "@/components/forms/Builder";
import { StatusBadge, Tabs } from "@/components/forms/parts";
import { ArrowRightIcon, CheckIcon, EyeIcon, LinkIcon } from "@/components/icons";
import { Button, ErrorNote, buttonClass } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { getForm, patchForm, saveContent, type FormDetail } from "@/lib/forms-api";
import { builderProblems } from "@/lib/forms-logic";
import { FORMS_TEXT } from "@/lib/forms-text";
import { useLocale } from "@/lib/locale";

const SettingsPanel = dynamic(() => import("@/components/forms/SettingsPanel").then(m => m.SettingsPanel));

const ResponsesPanel = dynamic(() => import("@/components/forms/ResponsesPanel").then(m => m.ResponsesPanel));

const ShareDialog = dynamic(() => import("@/components/forms/ShareDialog").then(m => m.ShareDialog));

type Tab = "questions" | "responses" | "settings";
type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict" | "invalid";
const TABS: Tab[] = ["questions", "responses", "settings"];
const AUTOSAVE_MS = 900;

export default function FormWorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const { locale } = useLocale();
  const t = FORMS_TEXT[locale];
  const [form, setForm] = useState<FormDetail | null>(null);
  const [doc, setDocState] = useState<Doc | null>(null);
  const [load, setLoad] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [tab, setTab] = useState<Tab>("questions");
  const [save, setSave] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [edits, setEdits] = useState(0); // bumps on every builder change; drives autosave

  const revision = useRef(0);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const docRef = useRef<Doc | null>(null);
  const savedEdits = useRef(0);
  const editsRef = useRef(0);
  useEffect(() => {
    editsRef.current = edits;
  }, [edits]);

  const readOnly = form?.role === "viewer";
  const problems = useMemo(() => (doc ? builderProblems(doc.sections, t) : {}), [doc, t]);
  const blocked = !doc?.title.trim() || Object.keys(problems).length > 0;

  useEffect(() => {
    let cancelled = false;
    getForm(id)
      .then((f) => {
        if (cancelled) return;
        setForm(f);
        const d = { title: f.title, description: f.description, sections: f.sections };
        setDocState(d);
        docRef.current = d;
        revision.current = f.revision;
        setLoad("ready");
        const wanted = new URLSearchParams(window.location.search).get("tab") as Tab | null;
        if (wanted && TABS.includes(wanted)) setTab(wanted);
      })
      .catch((err) => !cancelled && setLoad(err instanceof ApiError && err.status === 404 ? "missing" : "error"));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const setDoc = useCallback((fn: (d: Doc) => Doc) => {
    setDocState((d) => {
      if (!d) return d;
      const next = fn(d);
      docRef.current = next;
      return next;
    });
    setEdits((n) => n + 1);
    setSave((s) => (s === "conflict" ? s : "dirty"));
  }, []);

  /** Save the current document now. Resolves true when everything up to now is stored. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (inFlight.current) await inFlight.current;
    const d = docRef.current;
    if (!d || savedEdits.current === editsRef.current) return true;
    const upTo = editsRef.current;
    const run = (async () => {
      setSave("saving");
      try {
        const res = await saveContent(id, { revision: revision.current, ...d });
        revision.current = res.revision;
        savedEdits.current = upTo;
        // Keep the local document (the user may have typed meanwhile); take server-side fields.
        setForm((f) => (f ? { ...res, sections: f.sections } : res));
        setSave(editsRef.current === upTo ? "saved" : "dirty");
        setSaveError(null);
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) setSave("conflict");
        else {
          setSave("error");
          setSaveError(err instanceof Error ? err.message : t.common.error);
        }
        return false;
      } finally {
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run;
  }, [id, t.common.error]);


  // Autosave: a short pause after the last edit. Documents the server would refuse wait until fixed.
  useEffect(() => {
    if (!edits || readOnly || (save !== "dirty" && save !== "error")) return;
    const timer = setTimeout(() => {
      if (blocked) {
        setSave("invalid");
        return;
      }
      flush();
    }, save === "error" ? 8000 : AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [edits, blocked, readOnly, flush, save]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const dirty = save === "dirty" || save === "saving" || save === "invalid" || save === "error";
    if (!dirty) return;
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [save]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  /** Settings / theme / status changes come back as a full form; keep the local builder document. */
  const onForm = useCallback((f: FormDetail) => {
    setForm((cur) => (cur ? { ...f, sections: cur.sections } : f));
  }, []);

  async function setStatus(status: FormDetail["status"]) {
    setActionError(null);
    if (status === "published" && blocked) {
      setTab("questions");
      setActionError(t.builder.fixBeforePublish);
      return;
    }
    if (!(await flush())) return;
    try {
      onForm(await patchForm(id, { status }));
      if (status === "published") {
        setNotice(t.header.published);
        setSharing(true);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.common.error);
    }
  }

  async function openPreview() {
    await flush();
    if (form) window.open(`/f/${form.share_slug}?preview=1`, "_blank", "noopener");
  }

  if (load === "loading") return <p className="px-8 py-16 text-center text-muted">{t.common.loading}</p>;
  if (load !== "ready" || !form || !doc)
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-muted">{load === "missing" ? t.public.notFoundTitle : t.common.error}</p>
        <Link href="/forms" className={buttonClass("outline", "md", "mt-6")}>
          {t.header.back}
        </Link>
      </div>
    );

  const saveLabel: Record<SaveState, string> = {
    saved: t.header.saved,
    dirty: t.header.unsaved,
    saving: t.header.saving,
    error: t.header.saveFailed,
    conflict: t.header.conflict,
    invalid: t.builder.fixBeforePublish,
  };

  return (
    <div className="min-h-full pb-16">
      <div className="sticky top-0 z-30 border-b border-line bg-white/95 shadow-soft backdrop-blur">
        <div className="mx-auto flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-3 sm:px-8">
          <Link href="/forms" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-primary">
            <ArrowRightIcon className="size-4 rotate-180 rtl:rotate-0" />
            {t.header.back}
          </Link>
          <div className="flex min-w-0 flex-1 basis-36 items-center gap-3">
            <h1 className="truncate font-display text-lg" dir="auto">
              {doc.title || t.common.untitled}
            </h1>
            <StatusBadge status={form.status} t={t} />
          </div>
          {!readOnly && (
            <p
              role="status"
              className={`flex items-center gap-1.5 text-sm ${save === "conflict" || save === "error" || save === "invalid" ? "text-red-700" : "text-muted"}`}
            >
              {save === "saved" && <CheckIcon className="size-4" />}
              <span className={save === "conflict" ? "max-w-sm" : ""}>{saveLabel[save]}</span>
              {save === "conflict" && (
                <button type="button" onClick={() => window.location.reload()} className="font-medium text-accent underline">
                  {t.header.reload}
                </button>
              )}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" onClick={openPreview}>
              <EyeIcon className="size-4" />
              {t.header.preview}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setSharing(true)}>
              <LinkIcon className="size-4" />
              {t.header.share}
            </Button>
            {!readOnly &&
              (form.status === "draft" ? (
                <Button size="sm" onClick={() => setStatus("published")}>
                  {t.header.publish}
                </Button>
              ) : form.status === "published" ? (
                <Button variant="outline" size="sm" onClick={() => setStatus("closed")}>
                  {t.header.stopAccepting}
                </Button>
              ) : (
                <Button size="sm" onClick={() => setStatus("published")}>
                  {t.header.reopen}
                </Button>
              ))}
          </div>
        </div>
        <div className="mx-auto mt-2 max-w-fit px-4 sm:px-8">
          <Tabs
            label={t.list.title}
            value={tab}
            onChange={async (k) => {
              if (k !== "questions") await flush();
              setTab(k);
            }}
            tabs={TABS.map((k) => ({
              key: k,
              label: k === "responses" && form.response_count ? `${t.tabs.responses} (${form.response_count})` : t.tabs[k],
            }))}
          />
        </div>
      </div>

      <div className="mx-auto max-w-[1440px] px-3 pt-3 sm:px-8">
        <div className="mx-auto max-w-[780px] space-y-3 empty:hidden">
          {readOnly && <p className="rounded-lg border border-line bg-white px-4 py-3 text-sm text-muted">{t.header.viewOnly}</p>}
          {notice && (
            <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              {notice}
            </p>
          )}
          {actionError && <ErrorNote message={actionError} />}
          {save === "error" && saveError && <ErrorNote message={saveError} />}
        </div>
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="mt-4">
          {tab === "questions" && <Builder form={form} doc={doc} setDoc={setDoc} onForm={onForm} readOnly={readOnly} problems={problems} t={t} />}
          {tab === "responses" && <ResponsesPanel form={{ ...form, sections: doc.sections }} t={t} locale={locale} />}
          {tab === "settings" && <SettingsPanel form={form} onForm={onForm} t={t} />}
        </div>
      </div>
      {sharing && <ShareDialog open={sharing} onClose={() => setSharing(false)} form={form} t={t} />}
    </div>
  );
}
