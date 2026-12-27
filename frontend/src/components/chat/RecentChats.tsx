"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";
import { CHATS_CHANGED, activeChat, chatsKey, parseChats, setActiveChat } from "@/lib/chat";

const SHOWN = 8;

function subscribe(onChange: () => void) {
  window.addEventListener(CHATS_CHANGED, onChange);
  window.addEventListener("storage", onChange); // other tabs
  return () => {
    window.removeEventListener(CHATS_CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** The open chat's id, then the stored list: one string, so React sees a change only when one happens. */
function snapshot(userId: string) {
  try {
    return `${activeChat(userId) ?? ""}\n${localStorage.getItem(chatsKey(userId)) ?? ""}`;
  } catch {
    return "\n";
  }
}

/** Sidebar list under "+ New": past chats of this account; one click opens it on /chat. */
export function RecentChats({ userId, label, onNavigate }: { userId: string; label: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  const raw = useSyncExternalStore(subscribe, () => snapshot(userId), () => "\n");
  const [open, chats] = useMemo(() => {
    const cut = raw.indexOf("\n");
    return [raw.slice(0, cut), parseChats(raw.slice(cut + 1) || null).slice(0, SHOWN)] as const;
  }, [raw]);

  if (!chats.length) return null;
  return (
    <div className="mt-2 mb-1">
      <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted rtl:tracking-normal">{label}</p>
      <ul className="space-y-px">
        {chats.map((chat) => {
          const current = pathname === "/chat" && chat.id === open;
          return (
            <li key={chat.id}>
              <Link
                href="/chat"
                onClick={() => {
                  setActiveChat(userId, chat.id);
                  onNavigate?.();
                }}
                aria-current={current ? "page" : undefined}
                title={chat.title}
                dir="auto"
                className={`block truncate rounded-md px-3 py-1.5 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                  current ? "bg-highlight/70 font-medium text-accent" : "text-muted hover:bg-highlight/40 hover:text-primary"
                }`}
              >
                {chat.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
