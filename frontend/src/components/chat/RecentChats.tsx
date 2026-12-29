"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { MoreVerticalIcon, PinIcon, TrashIcon } from "@/components/icons";
import { CHATS_CHANGED, activeChat, chatPinsApi, chatsKey, deleteChat, parseChats, setActiveChat } from "@/lib/chat";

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

type Text = {
  title: string;
  options: string;
  del: string;
  empty: string;
  pin: string;
  unpin: string;
  pinned: string;
  error: string;
  retry: string;
};

/**
 * Sidebar "Recent" (always open, scrolls on its own): this account's AI chats, pinned first, then newest
 * activity. Chats are kept in this browser (lib/chat.ts); pins are kept on the account (chat/pins).
 */
export function RecentChats({ userId, text, onNavigate }: { userId: string; text: Text; onNavigate?: () => void }) {
  const pathname = usePathname();
  const [menuFor, setMenuFor] = useState<string | null>(null); // the chat whose ⋮ menu is open
  const [pins, setPins] = useState<string[] | null>(null); // null while loading
  const [pinsFailed, setPinsFailed] = useState(false);
  const raw = useSyncExternalStore(subscribe, () => snapshot(userId), () => "\n");
  const [open, chats] = useMemo(() => {
    const cut = raw.indexOf("\n");
    return [raw.slice(0, cut), parseChats(raw.slice(cut + 1) || null)] as const;
  }, [raw]);

  const loadPins = useCallback(() => {
    chatPinsApi
      .list()
      .then((r) => {
        setPins(r.pinned);
        setPinsFailed(false);
      })
      .catch(() => {
        setPins([]);
        setPinsFailed(true);
      });
  }, []);

  useEffect(() => {
    const id = setTimeout(loadPins, 0);
    return () => clearTimeout(id);
  }, [loadPins, userId]);

  // A click elsewhere or Escape closes the ⋮ menu.
  useEffect(() => {
    if (!menuFor) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e.target instanceof Element && e.target.closest("[data-chat-menu]")) return;
      setMenuFor(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
      document.removeEventListener("keydown", close);
    };
  }, [menuFor]);

  // Pinned chats first (newest pin first), then the rest by latest activity (parseChats' order).
  const sorted = useMemo(() => {
    const order = new Map((pins ?? []).map((id, i) => [id, i]));
    const pinned = chats.filter((c) => order.has(c.id)).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    return [...pinned, ...chats.filter((c) => !order.has(c.id))];
  }, [chats, pins]);

  async function togglePin(id: string, pin: boolean) {
    const before = pins ?? [];
    setPins(pin ? [id, ...before.filter((p) => p !== id)] : before.filter((p) => p !== id)); // shown at once
    try {
      setPins((await chatPinsApi.set(id, pin)).pinned);
      setPinsFailed(false);
    } catch {
      setPins(before);
      setPinsFailed(true);
    }
  }

  function remove(id: string) {
    deleteChat(userId, id);
    if (pins?.includes(id)) void togglePin(id, false);
  }

  return (
    <section aria-labelledby="recent-chats" className="flex min-h-0 flex-1 flex-col">
      <h2 id="recent-chats" className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted rtl:tracking-normal">
        {text.title}
      </h2>
      {pinsFailed && (
        <p role="alert" className="mx-3 mb-1.5 text-xs text-red-700">
          {text.error}{" "}
          <button type="button" onClick={loadPins} className="font-semibold underline underline-offset-2">
            {text.retry}
          </button>
        </p>
      )}
      {pins === null ? (
        <div aria-hidden className="space-y-1.5 px-3 pt-1">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-6 animate-pulse rounded-md bg-soft" />
          ))}
        </div>
      ) : sorted.length === 0 ? (
        <p className="px-3 py-1.5 text-[13px] text-muted">{text.empty}</p>
      ) : (
        <ul className="min-h-0 flex-1 space-y-px overflow-y-auto pb-2">
          {sorted.map((chat) => {
            const current = pathname === "/chat" && chat.id === open;
            const menuOpen = menuFor === chat.id;
            const isPinned = pins.includes(chat.id);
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
                  className={`flex items-center gap-1.5 rounded-md py-1.5 ps-3 pe-8 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                    current ? "bg-highlight/70 font-medium text-accent" : "text-muted hover:bg-highlight/40 hover:text-primary"
                  }`}
                >
                  {isPinned && (
                    <>
                      <PinIcon className="size-3.5 shrink-0 text-accent" />
                      <span className="sr-only">{text.pinned}: </span>
                    </>
                  )}
                  <span dir="auto" className="min-w-0 truncate">
                    {chat.title}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => setMenuFor(menuOpen ? null : chat.id)}
                  aria-label={text.options}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  title={text.options}
                  className={`absolute end-1 top-1 grid size-6 place-items-center rounded text-muted transition-opacity hover:bg-white hover:text-primary focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover [@media(hover:none)]:opacity-100 ${
                    menuOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                  }`}
                >
                  <MoreVerticalIcon className="size-4" />
                </button>
                {menuOpen && (
                  // Inline under the chat, so the scrolling list never cuts it off.
                  <div role="menu" className="mx-1 my-1 rounded-lg border border-line bg-white p-1 shadow-soft">
                    <button
                      type="button"
                      role="menuitem"
                      autoFocus
                      onClick={() => {
                        setMenuFor(null);
                        void togglePin(chat.id, !isPinned);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-start text-sm text-primary hover:bg-soft focus-visible:bg-soft focus-visible:outline-none"
                    >
                      <PinIcon className="size-4" />
                      {isPinned ? text.unpin : text.pin}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuFor(null);
                        remove(chat.id);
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
    </section>
  );
}
