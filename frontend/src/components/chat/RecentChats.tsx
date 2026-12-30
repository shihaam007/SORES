"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Dialog } from "@/components/admin/AdminKit";
import { ChevronDownIcon, MoreVerticalIcon, PencilIcon, PinIcon, TrashIcon } from "@/components/icons";
import { CHATS_CHANGED, activeChat, chatPinsApi, chatsKey, deleteChat, parseChats, renameChat, setActiveChat, type ChatSession } from "@/lib/chat";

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

const PINNED_OPEN = "sores.chats.pinnedOpen"; // this browser: is the Pinned section open ("0" = closed)

function readPinnedOpen() {
  try {
    return localStorage.getItem(PINNED_OPEN) !== "0";
  } catch {
    return true;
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
  rename: string;
  name: string;
  deleteTitle: string;
  deleteBody: string;
  cancel: string;
  togglePinned: string;
};

const ITEM = "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-start text-sm focus-visible:outline-none";

/** The ⋮ menu, drawn above the page (not inside the scrolling list) so it is never cut off. */
function ChatMenu({ anchor, children }: { anchor: HTMLElement; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const r = anchor.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = menu;
    const rtl = document.documentElement.dir === "rtl";
    const left = Math.min(Math.max(8, rtl ? r.left : r.right - w), window.innerWidth - w - 8);
    const below = r.bottom + 4;
    const top = below + h + 8 <= window.innerHeight ? below : Math.max(8, r.top - h - 4);
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.style.visibility = "visible";
  }, [anchor]);
  return createPortal(
    <div ref={ref} role="menu" data-chat-menu="" style={{ visibility: "hidden" }} className="fixed z-[60] w-44 rounded-lg border border-line bg-white p-1 shadow-lift">
      {children}
    </div>,
    document.body,
  );
}

/**
 * Sidebar chats: "Pinned" (opens and closes, hidden when empty) above "Recent" (always open). Chats are kept in
 * this browser (lib/chat.ts); pins are kept on the account (chat/pins). Each section scrolls on its own.
 */
export function RecentChats({ userId, text, onNavigate }: { userId: string; text: Text; onNavigate?: () => void }) {
  const pathname = usePathname();
  const [menu, setMenu] = useState<{ id: string; anchor: HTMLElement } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; draft: string } | null>(null);
  const renameDone = useRef(false);
  const [confirmDelete, setConfirmDelete] = useState<ChatSession | null>(null);
  const [pinnedOpen, setPinnedOpen] = useState(readPinnedOpen);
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

  // A click elsewhere, Escape, scrolling or resizing closes the ⋮ menu.
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e.type !== "scroll" && e.type !== "resize" && e.target instanceof Element && e.target.closest("[data-chat-menu]")) return;
      setMenu(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    document.addEventListener("keydown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
      document.removeEventListener("keydown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [menu]);

  // Pinned chats (newest pin first) only in Pinned; the rest in Recent by latest activity (parseChats' order).
  const [pinnedChats, recentChats] = useMemo(() => {
    const order = new Map((pins ?? []).map((id, i) => [id, i]));
    const pinned = chats.filter((c) => order.has(c.id)).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    return [pinned, chats.filter((c) => !order.has(c.id))];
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
    deleteChat(userId, id); // an open chat is replaced by a new one
    if (pins?.includes(id)) void togglePin(id, false);
  }

  function startRename(chat: ChatSession) {
    renameDone.current = false;
    setRenaming({ id: chat.id, draft: chat.title });
  }

  function finishRename(save: boolean) {
    if (renameDone.current || !renaming) return;
    renameDone.current = true;
    if (save) renameChat(userId, renaming.id, renaming.draft); // an empty name is not saved
    setRenaming(null);
  }

  function togglePinnedOpen() {
    const next = !pinnedOpen;
    setPinnedOpen(next);
    try {
      localStorage.setItem(PINNED_OPEN, next ? "1" : "0");
    } catch {
      // Not remembered; still works.
    }
  }

  function row(chat: ChatSession, isPinned: boolean) {
    const current = pathname === "/chat" && chat.id === open;
    const menuOpen = menu?.id === chat.id;
    if (renaming?.id === chat.id) {
      return (
        <li key={chat.id} className="px-1 py-0.5">
          <input
            autoFocus
            dir="auto"
            aria-label={text.name}
            value={renaming.draft}
            maxLength={120}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setRenaming({ id: chat.id, draft: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                finishRename(true);
              } else if (e.key === "Escape") {
                e.preventDefault();
                finishRename(false);
              }
            }}
            onBlur={() => finishRename(true)}
            className="w-full rounded-md border border-primary-hover bg-white px-2 py-1 text-[13px] text-primary outline-none ring-2 ring-highlight"
          />
        </li>
      );
    }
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
          {isPinned && <span className="sr-only">{text.pinned}: </span>}
          <span dir="auto" className="min-w-0 truncate">
            {chat.title}
          </span>
        </Link>
        <button
          type="button"
          onClick={(e) => setMenu(menuOpen ? null : { id: chat.id, anchor: e.currentTarget })}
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
        {menuOpen && menu && (
          <ChatMenu anchor={menu.anchor}>
            <button
              type="button"
              role="menuitem"
              autoFocus
              onClick={() => {
                setMenu(null);
                void togglePin(chat.id, !isPinned);
              }}
              className={`${ITEM} text-primary hover:bg-soft focus-visible:bg-soft`}
            >
              <PinIcon className="size-4" />
              {isPinned ? text.unpin : text.pin}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(null);
                startRename(chat);
              }}
              className={`${ITEM} text-primary hover:bg-soft focus-visible:bg-soft`}
            >
              <PencilIcon className="size-4" />
              {text.rename}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(null);
                setConfirmDelete(chat);
              }}
              className={`${ITEM} text-red-700 hover:bg-red-50 focus-visible:bg-red-50`}
            >
              <TrashIcon className="size-4" />
              {text.del}
            </button>
          </ChatMenu>
        )}
      </li>
    );
  }

  const heading = "px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted rtl:tracking-normal";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {pinsFailed && (
        <p role="alert" className="mx-3 mb-1.5 text-xs text-red-700">
          {text.error}{" "}
          <button type="button" onClick={loadPins} className="font-semibold underline underline-offset-2">
            {text.retry}
          </button>
        </p>
      )}

      {pinnedChats.length > 0 && (
        <section aria-labelledby="pinned-chats" className="mb-3 flex max-h-[45%] min-h-0 shrink-0 flex-col">
          <h2 id="pinned-chats" className="flex">
            <button
              type="button"
              onClick={togglePinnedOpen}
              aria-expanded={pinnedOpen}
              aria-controls="pinned-chats-list"
              title={text.togglePinned}
              className={`${heading} flex flex-1 items-center gap-1 rounded-md pt-0.5 text-start hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover`}
            >
              {text.pinned}
              <ChevronDownIcon className={`size-3.5 transition-transform ${pinnedOpen ? "" : "-rotate-90 rtl:rotate-90"}`} />
            </button>
          </h2>
          {pinnedOpen && (
            <ul id="pinned-chats-list" className="min-h-0 space-y-px overflow-y-auto">
              {pinnedChats.map((c) => row(c, true))}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="recent-chats" className="flex min-h-0 flex-1 flex-col">
        <h2 id="recent-chats" className={heading}>
          {text.title}
        </h2>
        {pins === null ? (
          <div aria-hidden className="space-y-1.5 px-3 pt-1">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-6 animate-pulse rounded-md bg-soft" />
            ))}
          </div>
        ) : chats.length === 0 ? (
          <p className="px-3 py-1.5 text-[13px] text-muted">{text.empty}</p>
        ) : (
          <ul className="min-h-0 flex-1 space-y-px overflow-y-auto pb-2">{recentChats.map((c) => row(c, false))}</ul>
        )}
      </section>

      {confirmDelete &&
        createPortal(
          <Dialog
            title={text.deleteTitle}
            body={text.deleteBody}
            danger
            error={null}
            pending={false}
            confirmLabel={text.del}
            cancelLabel={text.cancel}
            pendingLabel={text.del}
            onSubmit={() => {
              remove(confirmDelete.id);
              setConfirmDelete(null);
            }}
            onClose={() => setConfirmDelete(null)}
          />,
          document.body,
        )}
    </div>
  );
}
