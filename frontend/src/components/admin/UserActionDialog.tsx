"use client";

import { useEffect, useRef, useState } from "react";
import { Button, ErrorNote } from "@/components/ui";
import { userActions, type AdminUser } from "@/lib/admin-api";
import { ADMIN_TEXT } from "@/lib/admin-text";
import type { Role } from "@/lib/api";
import { useLocale } from "@/lib/locale";

export type UserAction = "activate" | "restore" | "deactivate" | "suspend" | "role" | "delete" | "purge";

const ROLES: Role[] = ["student", "researcher", "lecturer", "inst_admin", "super_admin"];
const NEEDS_REASON: UserAction[] = ["suspend", "delete", "purge"];
const OPTIONAL_REASON: UserAction[] = ["activate", "restore", "deactivate", "role"];

export function UserActionDialog({
  user,
  action,
  onClose,
  onDone,
}: {
  user: AdminUser;
  action: UserAction;
  onClose: () => void;
  onDone: (updated: AdminUser, message: string) => void;
}) {
  const { locale, t } = useLocale();
  const a = ADMIN_TEXT[locale];
  const [reason, setReason] = useState("");
  const [role, setRole] = useState<Role>(user.role);
  const [typedEmail, setTypedEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const firstField = useRef<HTMLTextAreaElement | HTMLSelectElement>(null);

  useEffect(() => {
    firstField.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, pending]);

  const d = a.dialog;
  const name = user.full_name;
  const title = {
    activate: d.activateTitle(name),
    restore: d.restoreTitle(name),
    deactivate: d.deactivateTitle(name),
    suspend: d.suspendTitle(name),
    delete: d.deleteTitle(name),
    purge: a.purge.title(name),
    role: d.roleTitle(name),
  }[action];
  const body = {
    activate: d.activateBody,
    restore: d.activateBody,
    deactivate: d.deactivateBody,
    suspend: d.suspendBody,
    delete: d.deleteBody,
    purge: a.purge.body,
    role: "",
  }[action];
  const needsReason = NEEDS_REASON.includes(action);
  const showReason = needsReason || OPTIONAL_REASON.includes(action);
  const danger = action === "suspend" || action === "delete" || action === "purge";
  // Permanent deletion cannot be undone: the admin types the account's email to confirm.
  const emailOk = action !== "purge" || typedEmail.trim().toLowerCase() === user.email.toLowerCase();

  // Another Super Admin gets full control: the admin confirms with their own password.
  const needsPassword = action === "role" && role === "super_admin" && role !== user.role;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = reason.trim();
    if (needsReason && text.length < 3) {
      setError(d.reasonRequired);
      return;
    }
    if (!emailOk) {
      setError(a.purge.mismatch);
      return;
    }
    setError(null);
    setPending(true);
    try {
      let updated: AdminUser;
      let message: string;
      switch (action) {
        case "activate":
          updated = await userActions.activate(user.id, text);
          message = a.done.activated;
          break;
        case "restore":
          updated = await userActions.activate(user.id, text);
          message = a.done.restored;
          break;
        case "deactivate":
          updated = await userActions.deactivate(user.id, text);
          message = a.done.deactivated;
          break;
        case "suspend":
          updated = await userActions.suspend(user.id, text);
          message = a.done.suspended;
          break;
        case "delete":
          updated = await userActions.remove(user.id, text);
          message = a.done.deleted;
          break;
        case "purge":
          // The account is removed completely (204): the list reloads without it.
          await userActions.deletePermanently(user.id, text);
          updated = user;
          message = a.purge.done;
          break;
        case "role":
          updated = await userActions.changeRole(user.id, role, text, needsPassword ? password : "");
          message = a.done.role;
          break;
      }
      onDone(updated, message);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
      setPending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <button
        type="button"
        aria-label={d.cancel}
        onClick={() => !pending && onClose()}
        className="absolute inset-0 bg-primary/40"
      />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-action-title"
        onSubmit={submit}
        className="relative w-full max-w-md rounded-xl border border-line bg-white p-6 shadow-soft"
      >
        <h2 id="user-action-title" className="font-display text-xl">
          {title}
        </h2>
        <p className="mt-1 text-sm text-muted" dir="ltr">
          {user.email}
        </p>
        {body && <p className="mt-4 text-sm">{body}</p>}

        {action === "role" && (
          <label className="mt-4 block">
            <span className="mb-1.5 block text-sm font-medium text-primary">{d.newRole}</span>
            <select
              ref={firstField as React.RefObject<HTMLSelectElement>}
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-[15px] outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t.roles[r]}
                </option>
              ))}
            </select>
          </label>
        )}

        {showReason && (
          <label className="mt-4 block">
            <span className="mb-1.5 block text-sm font-medium text-primary">
              {needsReason ? d.reason : d.reasonOptional}
            </span>
            <textarea
              ref={action === "role" ? undefined : (firstField as React.RefObject<HTMLTextAreaElement>)}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={500}
              required={needsReason}
              className="w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-[15px] outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight"
            />
          </label>
        )}

        {needsPassword && (
          <label className="mt-4 block">
            <span className="mb-1.5 block text-sm font-medium text-primary">{d.ownPassword}</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              dir="ltr"
              autoComplete="current-password"
              className="w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-[15px] outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight"
            />
          </label>
        )}

        {action === "purge" && (
          <label className="mt-4 block">
            <span className="mb-1.5 block text-sm font-medium text-primary">{a.purge.typeEmail}</span>
            <input
              value={typedEmail}
              onChange={(e) => setTypedEmail(e.target.value)}
              dir="ltr"
              autoComplete="off"
              spellCheck={false}
              placeholder={user.email}
              className="w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-[15px] outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight"
            />
          </label>
        )}

        <div className="mt-4">
          <ErrorNote message={error} />
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={pending}>
            {d.cancel}
          </Button>
          <Button
            type="submit"
            disabled={pending || (action === "role" && role === user.role) || !emailOk || (needsPassword && !password)}
            className={danger ? "bg-red-700! hover:bg-red-800!" : ""}
          >
            {pending ? d.saving : d.confirm}
          </Button>
        </div>
      </form>
    </div>
  );
}
