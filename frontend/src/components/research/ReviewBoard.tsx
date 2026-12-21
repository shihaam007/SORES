"use client";

// Publication requests for reviewers: supervisors, university admins (/reviews) and super admins (/admin/research).
// The list is already limited by the backend to what this user may see; actions are re-checked there too.

import { useCallback, useEffect, useState } from "react";
import { Badge, Dialog, Field, Notice, Pager, Select, TextArea, errorText, type Tone } from "@/components/admin/AdminKit";
import { Button, Card, ErrorNote } from "@/components/ui";
import { PAGE_SIZE } from "@/lib/admin-api";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";
import {
  REQ_STATUSES,
  researchApi,
  reviewActions,
  type ReqStatus,
  type Review,
  type ReviewAction,
} from "@/lib/research-api";
import { RS_TEXT } from "@/lib/rs-text";

export const REQ_TONE: Record<ReqStatus, Tone> = {
  pending_supervisor: "amber",
  pending_approval: "blue",
  approved: "green",
  rejected: "red",
  changes_requested: "amber",
  withdrawn: "gray",
};

export type View = "to_review" | "all";

/** `view` fixes the list (and hides the switch) when a parent page shows its own tabs. */
export function ReviewBoard({ view: fixedView }: { view?: View } = {}) {
  const { locale } = useLocale();
  const { user } = useAuth();
  const r = RS_TEXT[locale];
  const c = ORG_TEXT[locale].common;
  const [chosenView, setView] = useState<View>("to_review");
  const view = fixedView ?? chosenView;
  const [filters, setFilters] = useState({ status: "", search: "", page: 1 });
  const [rows, setRows] = useState<Review[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<Review | null>(null);
  const [version, setVersion] = useState(0);

  const load = useCallback(() => {
    setLoading(true);
    researchApi
      .reviews({
        scope: view === "to_review" ? "to_review" : undefined,
        status: view === "all" ? filters.status : undefined,
        search: filters.search.trim(),
        page: filters.page,
        page_size: PAGE_SIZE,
      })
      .then((d) => {
        setRows(d.results);
        setCount(d.count);
        setError(null);
      })
      .catch((e) => setError(errorText(e, c.loadError)))
      .finally(() => setLoading(false));
  }, [view, filters, c.loadError]);

  useEffect(() => {
    const id = setTimeout(load, filters.search ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, filters.search, version]);

  const set = (patch: Partial<typeof filters>) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }));
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  return (
    <>
      <div role="tablist" className={`flex flex-wrap gap-2 ${fixedView ? "hidden" : ""}`}>
        {(Object.keys(r.reviews.views) as View[]).map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            onClick={() => {
              setView(v);
              set({ status: "" });
            }}
            className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${
              view === v ? "border-primary bg-primary text-white" : "border-line bg-white hover:bg-soft"
            }`}
          >
            {r.reviews.views[v]}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label={c.search} value={filters.search} placeholder={r.reviews.searchPlaceholder} onChange={(e) => set({ search: e.target.value })} />
        {view === "all" && (
          <Select label={r.reviews.cols.status} value={filters.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">{r.reviews.allStatuses}</option>
            {REQ_STATUSES.map((s) => (
              <option key={s} value={s}>
                {r.reqStatus[s]}
              </option>
            ))}
          </Select>
        )}
      </div>

      <div className="mt-4 space-y-3" aria-live="polite">
        <Notice message={notice} />
        <ErrorNote message={error} />
      </div>

      <Card className={`mt-4 overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`}>
        <table className="w-full text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              {[r.reviews.cols.research, r.reviews.cols.author, r.reviews.cols.university, r.reviews.cols.status, r.reviews.cols.submitted, ""].map(
                (h, i) => (
                  <th key={i} className="px-4 py-3 text-start font-medium">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-line-soft align-top last:border-0">
                <td className="max-w-[22rem] px-4 py-3">
                  <p className="font-medium">{row.project.title}</p>
                  {row.project.field && <p className="text-xs text-muted">{row.project.field}</p>}
                </td>
                <td className="px-4 py-3">
                  <p>{row.project.owner.full_name}</p>
                  <p className="text-xs text-muted" dir="ltr">
                    {row.project.owner.email}
                  </p>
                </td>
                <td className="px-4 py-3">{row.institution?.name ?? r.research.independent}</td>
                <td className="px-4 py-3">
                  <Badge tone={REQ_TONE[row.status]}>{r.reqStatus[row.status]}</Badge>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-muted">{fmt.format(new Date(row.created_at))}</td>
                <td className="px-4 py-3">
                  <Button size="sm" variant="outline" onClick={() => setOpen(row)}>
                    {r.reviews.review}
                  </Button>
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted">
                  {r.reviews.empty[view]}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      <Pager page={filters.page} count={count} pageSize={PAGE_SIZE} onPage={(page) => set({ page })} labels={c} />

      {open && user && (
        <ReviewDialog
          key={open.id}
          review={open}
          actions={reviewActions(open, user)}
          onClose={() => setOpen(null)}
          onDone={(message) => {
            setOpen(null);
            setNotice(message);
            setVersion((v) => v + 1);
          }}
        />
      )}
    </>
  );
}

function ReviewDialog({
  review,
  actions,
  onClose,
  onDone,
}: {
  review: Review;
  actions: ReviewAction[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { locale } = useLocale();
  const r = RS_TEXT[locale];
  const c = ORG_TEXT[locale].common;
  const d = r.reviews.dialog;
  const [action, setAction] = useState<ReviewAction | "">(actions[0] ?? "");
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const needsComment = action === "reject" || action === "request-changes";
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const p = review.project;

  async function submit() {
    if (!action) return onClose();
    if (needsComment && comment.trim().length < 3) {
      setError(c.reasonRequired);
      return;
    }
    setError(null);
    setPending(true);
    try {
      await researchApi.act(review.id, action, comment.trim());
      onDone(r.reviews.done[action]);
    } catch (e) {
      setError(errorText(e, c.loadError));
      setPending(false);
    }
  }

  return (
    <Dialog
      title={p.title}
      subtitle={`${p.owner.full_name} · ${p.owner.email}`}
      wide
      error={error}
      pending={pending}
      danger={action === "reject"}
      confirmLabel={action ? r.reviews.actions[action] : c.confirm}
      cancelLabel={c.cancel}
      pendingLabel={c.saving}
      confirmDisabled={!action}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={REQ_TONE[review.status]}>{r.reqStatus[review.status]}</Badge>
        <span className="text-muted">{review.institution?.name ?? r.research.independent}</span>
        {p.field && <span className="text-muted">· {p.field}</span>}
      </div>

      <Section title={d.abstract}>{p.abstract}</Section>
      {review.note && <Section title={d.note}>{review.note}</Section>}
      {p.supervisor && (
        <Section title={d.supervisor}>
          {p.supervisor.full_name}
          {review.supervisor_by && review.supervisor_at && (
            <span className="block text-xs text-muted">{d.history(review.supervisor_by.full_name, fmt.format(new Date(review.supervisor_at)))}</span>
          )}
        </Section>
      )}
      {review.supervisor_comment && <Section title={d.supervisorComment}>{review.supervisor_comment}</Section>}
      {review.decision_comment && (
        <Section title={d.decision}>
          {review.decision_comment}
          {review.decided_by && review.decided_at && (
            <span className="block text-xs text-muted">{d.history(review.decided_by.full_name, fmt.format(new Date(review.decided_at)))}</span>
          )}
        </Section>
      )}

      {actions.length > 0 ? (
        <div className="space-y-4 border-t border-line pt-4">
          <Select label={d.decision} value={action} onChange={(e) => setAction(e.target.value as ReviewAction)}>
            {actions.map((a) => (
              <option key={a} value={a}>
                {r.reviews.actions[a]}
              </option>
            ))}
          </Select>
          <TextArea
            label={needsComment ? d.commentRequired : d.comment}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            required={needsComment}
            maxLength={2000}
          />
        </div>
      ) : (
        <p className="rounded-lg bg-soft px-3.5 py-2.5 text-sm text-muted">{d.noActions}</p>
      )}
    </Dialog>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{title}</p>
      <div className="mt-1 whitespace-pre-line text-sm">{children}</div>
    </div>
  );
}
