"use client";

import { useCallback, useEffect, useState } from "react";
import { Dialog, Field, Notice, errorText } from "@/components/admin/AdminKit";
import { Button, Card, ErrorNote } from "@/components/ui";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { KINDS_TEXT } from "@/lib/kinds-text";
import { useLocale } from "@/lib/locale";
import { membersApi, type Department } from "@/lib/members-api";

/** Institution admin: the institution's departments (names unique per institution; the server checks). */
export default function DepartmentsPage() {
  const { locale } = useLocale();
  const t = KINDS_TEXT[locale].admin;
  const c = ORG_TEXT[locale].common;
  const [rows, setRows] = useState<Department[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ kind: "rename" | "delete"; dep: Department } | null>(null);
  const [dialogName, setDialogName] = useState("");
  const [dialogError, setDialogError] = useState<string | null>(null);

  const load = useCallback(() => {
    membersApi
      .departments()
      .then((d) => {
        setRows(d);
        setError(null);
      })
      .catch((e) => setError(errorText(e, c.loadError)));
  }, [c.loadError]);

  useEffect(() => {
    const id = setTimeout(load, 0);
    return () => clearTimeout(id);
  }, [load]);

  async function add() {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await membersApi.addDepartment(name.trim());
      setName("");
      setNotice(t.saved);
      load();
    } catch (e) {
      setError(errorText(e, c.loadError));
    } finally {
      setBusy(false);
    }
  }

  async function confirmDialog() {
    if (!dialog) return;
    setBusy(true);
    setDialogError(null);
    try {
      if (dialog.kind === "rename") await membersApi.renameDepartment(dialog.dep.id, dialogName.trim());
      else await membersApi.removeDepartment(dialog.dep.id);
      setDialog(null);
      setNotice(t.saved);
      load();
    } catch (e) {
      setDialogError(errorText(e, c.loadError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl">{t.depTitle}</h2>
        <p className="mt-1 text-sm text-muted">{t.depText}</p>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <div className="w-full sm:max-w-sm">
          <Field label={t.depName} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </div>
        <Button type="submit" disabled={busy || !name.trim()}>
          {t.depAdd}
        </Button>
      </form>

      <div aria-live="polite" className="space-y-3">
        <Notice message={notice} />
        <ErrorNote message={error} />
      </div>

      <Card>
        {rows === null && <p className="px-4 py-8 text-center text-sm text-muted">…</p>}
        {rows?.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">{t.depEmpty}</p>}
        <ul>
          {rows?.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 last:border-0">
              <div>
                <p className="font-medium">{d.name}</p>
                <p className="text-xs text-muted">{t.depMembers(d.members_count)}</p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setDialog({ kind: "rename", dep: d });
                    setDialogName(d.name);
                    setDialogError(null);
                  }}
                >
                  {t.depRename}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setDialog({ kind: "delete", dep: d });
                    setDialogError(null);
                  }}
                >
                  {t.depDelete}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      {dialog && (
        <Dialog
          title={dialog.kind === "rename" ? t.depRename : t.depDelete}
          subtitle={dialog.dep.name}
          body={dialog.kind === "delete" ? t.depDeleteText : undefined}
          error={dialogError}
          pending={busy}
          danger={dialog.kind === "delete"}
          confirmLabel={dialog.kind === "rename" ? t.save : t.depDelete}
          cancelLabel={t.cancel}
          pendingLabel={t.saving}
          confirmDisabled={dialog.kind === "rename" && !dialogName.trim()}
          onClose={() => setDialog(null)}
          onSubmit={confirmDialog}
        >
          {dialog.kind === "rename" && (
            <Field label={t.depName} value={dialogName} onChange={(e) => setDialogName(e.target.value)} maxLength={120} />
          )}
        </Dialog>
      )}
    </div>
  );
}
