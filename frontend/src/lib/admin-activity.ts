// Turns an audit-log entry (backend AuditLog) into one readable sentence.
// Shared by the admin overview ("Recent activities") and the full activity log page.
// Action names and their meta come from log_action() calls across backend/*/views.py.

import type { Activity } from "./admin-api";
import type { AdminText } from "./admin-text";
import type { Role } from "./api";

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v : undefined;
}

/** The most specific "what was acted on" the entry carries: a person, a university, a title, a ticket… */
function targetLabel(act: Activity): string {
  const m = act.meta;
  const ref = str(m.reference);
  return str(m.email) ?? str(m.name) ?? str(m.title) ?? (ref && `#${ref}`) ?? str(m.owner) ?? str(m.ip) ?? "—";
}

export function describeActivity(act: Activity, a: AdminText, roleLabel: (r: Role) => string): string {
  const actor = act.actor?.full_name ?? a.overview.system;
  const target = targetLabel(act);
  const f = a.activity;
  switch (act.action) {
    case "user.registered":
      return f["user.registered"](actor);
    case "user.activated":
      return f["user.activated"](actor, target);
    case "user.deactivated":
      return f["user.deactivated"](actor, target);
    case "user.suspended":
      return f["user.suspended"](actor, target);
    case "user.deleted":
      return f["user.deleted"](actor, target);
    case "user.permanently_deleted":
      return f["user.permanently_deleted"](actor, target);
    case "user.role_changed":
      return f["user.role_changed"](actor, target, roleLabel(act.meta.to as Role));
  }
  // Some actions read differently when people do them to themselves (meta.by = "self" | "admin").
  const by = str(act.meta.by);
  const phrase = (by && a.phrases[`${act.action}.${by}`]) || a.phrases[act.action];
  return phrase ? phrase(actor, target) : f.fallback(actor, act.action);
}
