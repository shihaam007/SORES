// Typed client for notifications: the user's inbox and admin broadcasts.
// Matches backend/notifications/views.py.

import type { Paginated } from "./admin-api";
import { api } from "./api";

export type NotificationKind = "announcement" | "research" | "support" | "account" | "system";
export type Audience = "all" | "role" | "institution" | "users";

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface Broadcast {
  id: string;
  title: string;
  body: string;
  link: string;
  audience: Audience;
  role: string;
  institution: { id: string; name: string } | null;
  sent_by: { id: string; full_name: string } | null;
  recipients_count: number;
  read_count: number;
  retracted_at: string | null;
  created_at: string;
}

export interface BroadcastInput {
  title: string;
  body: string;
  link: string;
  audience: Audience;
  role: string;
  institution?: string | null;
  user_ids: string[];
}

/** "platform" = super admin (anyone); "institution" = a university admin (own members only). */
export type BroadcastScope = "platform" | "institution";

const base = (scope: BroadcastScope) =>
  scope === "platform" ? "/admin/notifications/broadcasts" : "/institution/notifications/broadcasts";

const post = <T>(path: string, body: unknown = {}) => api<T>(path, { method: "POST", body: JSON.stringify(body) });

export const inboxApi = {
  list: (p: { unread?: boolean; page?: number; page_size?: number }) => {
    const qs = new URLSearchParams();
    if (p.unread) qs.set("unread", "true");
    if (p.page) qs.set("page", String(p.page));
    if (p.page_size) qs.set("page_size", String(p.page_size));
    return api<Paginated<AppNotification>>(`/notifications?${qs}`);
  },
  unreadCount: () => api<{ unread: number }>("/notifications/unread-count"),
  read: (id: string) => post<AppNotification>(`/notifications/${id}/read`),
  readAll: () => post<{ updated: number }>("/notifications/read-all"),
  remove: (id: string) => api<null>(`/notifications/${id}`, { method: "DELETE" }),
};

export const broadcastApi = {
  list: (scope: BroadcastScope, page: number, page_size: number) =>
    api<Paginated<Broadcast>>(`${base(scope)}?page=${page}&page_size=${page_size}`),
  send: (scope: BroadcastScope, body: BroadcastInput) => post<Broadcast>(base(scope), body),
  retract: (scope: BroadcastScope, id: string) => post<Broadcast>(`${base(scope)}/${id}/retract`),
};

/** Only follow links inside SORES (the backend also refuses others). */
export function safeLink(link: string) {
  return link.startsWith("/") && !link.startsWith("//") ? link : null;
}

/** Fired after the inbox changes so the header bell refreshes its count. */
export const INBOX_CHANGED = "sores:inbox-changed";
