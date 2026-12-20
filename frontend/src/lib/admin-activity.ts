// Turns an audit-log entry (backend AuditLog) into one readable sentence.
// Shared by the admin overview ("Recent activities") and the full activity log page.

import type { Activity } from "./admin-api";
import type { AdminText } from "./admin-text";
import type { Role } from "./api";

export function describeActivity(act: Activity, a: AdminText, roleLabel: (r: Role) => string): string {
  const actor = act.actor?.full_name ?? a.overview.system;
  const target = act.meta.email ?? "—";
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
    case "user.role_changed":
      return f["user.role_changed"](actor, target, roleLabel(act.meta.to as Role));
    default:
      return f.fallback(actor, act.action);
  }
}
