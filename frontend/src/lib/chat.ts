// AI chat: history is kept in localStorage per user; replies come from /api/v1/chat.

import { clearPlanChoice, readPlanChoice } from "@/lib/plan-choice";
import { api, ApiError, type Role } from "./api";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export type ChatErrorCode = "not_configured" | "busy" | "refused" | "plan_feature" | "failed";

export class ChatError extends Error {
  constructor(public code: ChatErrorCode) {
    super(code);
  }
}

const key = (userId: string) => `sores.chat.${userId}`;

export function loadHistory(userId: string): ChatMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(localStorage.getItem(key(userId)) ?? "[]");
    return Array.isArray(raw)
      ? raw.filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string")
      : [];
  } catch {
    return [];
  }
}

export function saveHistory(userId: string, messages: ChatMessage[]) {
  localStorage.setItem(key(userId), JSON.stringify(messages.slice(-100)));
}

export function clearHistory(userId: string) {
  localStorage.removeItem(key(userId));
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

export async function sendChat(messages: ChatMessage[]) {
  try {
    return await api<ChatMessage & { truncated: boolean }>("/chat", {
      method: "POST",
      body: JSON.stringify({ messages: messages.slice(-40) }),
    });
  } catch (err) {
    const code = err instanceof ApiError ? (err.data as { code?: string } | null)?.code : undefined;
    const known: ChatErrorCode[] = ["not_configured", "busy", "refused", "plan_feature"];
    throw new ChatError(known.includes(code as ChatErrorCode) ? (code as ChatErrorCode) : "failed");
  }
}
