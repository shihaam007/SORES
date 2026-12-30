// AI chat: history is kept in localStorage per user; replies come from /api/v1/chat.

import { clearPlanChoice, readPlanChoice } from "@/lib/plan-choice";
import { api, ApiError, type Role } from "./api";
import type { Paper } from "./papers-api";

/** A paper an answer cites as [n] (backend: assistant/agent.py). Takeaway and quotes come from its abstract. */
export interface ChatPaper extends Paper {
  n: number;
  takeaway: string;
  quotes: string[];
  study_type: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  papers?: ChatPaper[];
  results?: number;
  seconds?: number; // how long the answer took
}

export type ChatErrorCode = "not_configured" | "busy" | "refused" | "plan_feature" | "timeout" | "failed";

/** A reply that takes longer than this is given up (slow connections), so the page never hangs. */
export const CHAT_TIMEOUT_MS = 120_000;

export class ChatError extends Error {
  constructor(public code: ChatErrorCode) {
    super(code);
  }
}

/** One conversation. Chats are kept per user (localStorage), each under its own id. */
export interface ChatSession {
  id: string;
  title: string; // its first question, or the name the user gave it
  /** True once the user renamed it: the first question no longer replaces the title. */
  renamed?: boolean;
  updated: number;
  messages: ChatMessage[];
}

const oldKey = (userId: string) => `sores.chat.${userId}`; // before sessions: one history per user
export const chatsKey = (userId: string) => `sores.chats.${userId}`;
const activeKey = (userId: string) => `sores.chat.active.${userId}`; // this tab's open chat
const MAX_CHATS = 30;

/** Fired (on window) whenever the chat list or the open chat changes, so the sidebar can update. */
export const CHATS_CHANGED = "sores:chats-changed";

function cleanMessages(raw: unknown): ChatMessage[] {
  return Array.isArray(raw)
    ? raw
        .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string")
        .map((m) => ({ ...m, papers: Array.isArray(m.papers) ? m.papers : undefined }))
    : [];
}

const titleOf = (messages: ChatMessage[]) => messages.find((m) => m.role === "user")?.content.trim().slice(0, 120) ?? "";

function writeChats(userId: string, list: ChatSession[]) {
  try {
    localStorage.setItem(chatsKey(userId), JSON.stringify(list));
  } catch {
    try {
      localStorage.setItem(chatsKey(userId), JSON.stringify(list.slice(0, 5))); // storage full: keep the newest
    } catch {
      // Not kept, but the open chat still works.
    }
  }
}

/** Parses a stored chat list (newest first). */
export function parseChats(raw: string | null): ChatSession[] {
  try {
    const list = JSON.parse(raw ?? "[]");
    if (!Array.isArray(list)) return [];
    return list
      .filter((s) => s && typeof s.id === "string")
      .map((s) => ({
        id: s.id,
        title: String(s.title ?? ""),
        ...(s.renamed === true ? { renamed: true } : {}),
        updated: Number(s.updated) || 0,
        messages: cleanMessages(s.messages),
      }))
      .filter((s) => s.messages.length > 0)
      .sort((a, b) => b.updated - a.updated);
  } catch {
    return [];
  }
}

export function listChats(userId: string): ChatSession[] {
  if (typeof window === "undefined") return [];
  try {
    // The single history from before sessions becomes the first saved chat.
    const old = localStorage.getItem(oldKey(userId));
    if (old !== null) {
      localStorage.removeItem(oldKey(userId));
      const messages = cleanMessages(JSON.parse(old));
      const list = parseChats(localStorage.getItem(chatsKey(userId)));
      if (messages.length) writeChats(userId, [{ id: newChatId(), title: titleOf(messages), updated: Date.now(), messages }, ...list]);
    }
    return parseChats(localStorage.getItem(chatsKey(userId)));
  } catch {
    return [];
  }
}

/** The messages of one chat; none for an unknown id or a new chat (null). */
export function loadChat(userId: string, id: string | null): ChatMessage[] {
  if (!id) return [];
  return listChats(userId).find((s) => s.id === id)?.messages ?? [];
}

export function saveChat(userId: string, id: string, messages: ChatMessage[]) {
  if (!messages.length) return;
  const list = listChats(userId);
  const named = list.find((s) => s.id === id && s.renamed);
  const rest = list.filter((s) => s.id !== id);
  const title = named ? { title: named.title, renamed: true } : { title: titleOf(messages) };
  writeChats(userId, [{ id, ...title, updated: Date.now(), messages: messages.slice(-100) }, ...rest].slice(0, MAX_CHATS));
  window.dispatchEvent(new Event(CHATS_CHANGED));
}

/** Pinned chats are kept on the account (GET/POST chat/pins), newest pin first. */
export const chatPinsApi = {
  list: () => api<{ pinned: string[] }>("/chat/pins"),
  set: (id: string, pinned: boolean) => api<{ pinned: string[] }>("/chat/pins", { method: "POST", body: JSON.stringify({ id, pinned }) }),
};

/** Gives a chat the user's own name (kept in its place in the list). An empty name changes nothing. */
export function renameChat(userId: string, id: string, title: string) {
  const name = title.trim().slice(0, 120);
  if (!name) return false;
  writeChats(userId, listChats(userId).map((s) => (s.id === id ? { ...s, title: name, renamed: true } : s)));
  window.dispatchEvent(new Event(CHATS_CHANGED));
  return true;
}

/** The name the user gave a chat, or "" when it still has its automatic title. */
export function renamedTitle(userId: string, id: string | null): string {
  if (!id || typeof window === "undefined") return "";
  try {
    const chat = parseChats(localStorage.getItem(chatsKey(userId))).find((s) => s.id === id);
    return chat?.renamed ? chat.title : "";
  } catch {
    return "";
  }
}

/** Removes a chat; when it is the open one, a new, empty chat takes its place. */
export function deleteChat(userId: string, id: string) {
  writeChats(userId, listChats(userId).filter((s) => s.id !== id));
  if (activeChat(userId) === id) setActiveChat(userId, null);
  else window.dispatchEvent(new Event(CHATS_CHANGED));
}

export function newChatId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** The chat open in this tab (null: a new, empty chat). */
export function activeChat(userId: string): string | null {
  try {
    return sessionStorage.getItem(activeKey(userId));
  } catch {
    return null;
  }
}

export function setActiveChat(userId: string, id: string | null) {
  try {
    if (id) sessionStorage.setItem(activeKey(userId), id);
    else sessionStorage.removeItem(activeKey(userId));
  } catch {
    // Storage blocked: the chat page still follows the event below.
  }
  window.dispatchEvent(new CustomEvent(CHATS_CHANGED, { detail: { open: id } }));
}

/** Pending question handed from the dashboard quick-ask box or the landing page to the chat page. */
export const PENDING_QUESTION = "sores.chat.pending";

/** A public form (/f/…) that sent the respondent to sign in; they go back to it afterwards. */
export const RETURN_TO = "sores.returnTo";

/** Where to go after signing in: back to a public form, or the chat when a question is waiting there. */
/** Where to go after signing in or up. People who have not finished /onboarding always go there first. */
export function afterSignIn(user?: { role: Role; onboarding_completed?: boolean }) {
  if (user && user.onboarding_completed === false) return "/onboarding";
  const role = user?.role;
  // A paid plan picked on /pricing goes on to /plan (which starts checkout); Free needs nothing more.
  const picked = readPlanChoice();
  if (picked?.key === "free") clearPlanChoice();
  else if (role && ["student", "researcher", "lecturer"].includes(role) && picked) return "/plan";
  const back = sessionStorage.getItem(RETURN_TO);
  if (back) {
    sessionStorage.removeItem(RETURN_TO);
    if (/^\/f\/[A-Za-z0-9_-]+(\?[^/]*)?$/.test(back)) return back;
    if (/^\/library\/[0-9a-f-]{36}$/.test(back)) return back; // a library study opened before signing in
  }
  if (sessionStorage.getItem(PENDING_QUESTION)) return "/chat";
  return role === "super_admin" ? "/admin" : "/dashboard";
}

/** Ask the assistant. `signal` cancels the request (new chat, a newer question, leaving the page). */
export async function sendChat(messages: ChatMessage[], signal?: AbortSignal) {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), CHAT_TIMEOUT_MS);
  const cancel = () => timeout.abort();
  signal?.addEventListener("abort", cancel);
  try {
    return await api<ChatMessage & { truncated: boolean; papers: ChatPaper[]; results: number }>("/chat", {
      method: "POST",
      // Only the text goes back: papers stay in the browser.
      body: JSON.stringify({ messages: messages.slice(-40).map(({ role, content }) => ({ role, content })) }),
      signal: timeout.signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err; // cancelled on purpose: the caller ignores it
    if (timeout.signal.aborted) throw new ChatError("timeout");
    const code = err instanceof ApiError ? (err.data as { code?: string } | null)?.code : undefined;
    const known: ChatErrorCode[] = ["not_configured", "busy", "refused", "plan_feature"];
    throw new ChatError(known.includes(code as ChatErrorCode) ? (code as ChatErrorCode) : "failed");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
