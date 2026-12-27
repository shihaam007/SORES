"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import { ChevronDownIcon, MoreVerticalIcon, TrashIcon } from "@/components/icons";
import { CHATS_CHANGED, activeChat, chatsKey, deleteChat, parseChats, setActiveChat } from "@/lib/chat";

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

type Text = { title: string; options: string; del: string };

/** Sidebar "Chat History" under "+ New" (closed at first): this account's saved chats; a click opens one on /chat. */
export function RecentChats({ userId, text, onNavigate }: { userId: string; text: Text; onNavigate?: () => void }) {
  const pathname = usePathname();
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null); // the chat whose ⋮ menu is open
  const raw = useSyncExternalStore(subscribe, () => snapshot(userId), () => "\n");
  const [open, chats] = useMemo(() => {
    const cut = raw.indexOf("\n");
    return [raw.slice(0, cut), parseChats(raw.slice(cut + 1) || null)] as const;
  }, [raw]);

  // A click elsewhere or Escape closes the ⋮ menu.
  useEffect(() => {
    if (!menuFor) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e.target instanceof Element && e.target.closest("[data-chat-menu]")) return;
      setMenuFor(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menuFor]);

  if (!chats.length) return null;
  return (
    <div className="mt-1 mb-1">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-controls={listId}
        className="flex h-8 w-full items-center gap-2 rounded-md px-3 text-start text-[11px] font-semibold uppercase tracking-wider text-muted transition-colors hover:bg-highlight/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover rtl:tracking-normal"
      >
        <span className="flex-1 truncate">{text.title}</span>
        <ChevronDownIcon className={`size-3.5 shrink-0 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
      </button>
      {expanded && (
        <ul id={listId} className="mt-0.5 space-y-px">
          {chats.map((chat) => {
            const current = pathname === "/chat" && chat.id === open;
            const menuOpen = menuFor === chat.id;
            return (
              <li key={chat.id} className="group relative" data-chat-menu={menuOpen ? "" : undefined}>
                <Link
                  href="/chat"
                  onClick={() => {
                    setActiveChat(userId, chat.id);
                    onNavigate?.();
                  }}
                  aria-current={current ? "page" : undefined}
                  title={chat.title}
                  className={`block truncate rounded-md py-1.5 ps-3 pe-8 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                    current ? "bg-highlight/70 font-medium text-accent" : "text-muted hover:bg-highlight/40 hover:text-primary"
                  }`}
                >
                  <span dir="auto">{chat.title}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setMenuFor(menuOpen ? null : chat.id)}
                  aria-label={text.options}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  title={text.options}
                  className={`absolute inset-y-0 end-1 my-auto grid size-6 place-items-center rounded text-muted transition-opacity hover:bg-white hover:text-primary focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                    menuOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                  }`}
                >
                  <MoreVerticalIcon className="size-4" />
                </button>
                {menuOpen && (
                  <div role="menu" className="absolute end-1 top-full z-20 mt-1 w-32 rounded-lg border border-line bg-white p-1 shadow-lift">
                    <button
                      type="button"
                      role="menuitem"
                      autoFocus
                      onClick={() => {
                        setMenuFor(null);
                        deleteChat(userId, chat.id);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-start text-sm text-red-700 hover:bg-red-50 focus-visible:bg-red-50 focus-visible:outline-none"
                    >
                      <TrashIcon className="size-4" />
                      {text.del}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
