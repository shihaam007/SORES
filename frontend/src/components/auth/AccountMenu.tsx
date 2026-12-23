"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LogoutIcon, UserIcon, UsersIcon } from "@/components/icons";
import { ACCOUNT_TEXT } from "@/lib/account-text";
import { API_URL } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

/**
 * Round avatar: the profile photo from /account when there is one, else the initials
 * (also when the photo fails to load). `className` sets size, colours and text.
 */
export function UserAvatar({ user, className }: { user: { full_name: string; avatar_url?: string | null }; className: string }) {
  const src = user.avatar_url ? `${API_URL}/${user.avatar_url}` : null;
  const [failed, setFailed] = useState<string | null>(null);
  if (src && failed !== src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small photo served by the API
      <img src={src} alt="" aria-hidden onError={() => setFailed(src)} className={`${className} object-cover`} />
    );
  }
  return (
    <span aria-hidden className={`grid place-items-center ${className}`}>
      {initials(user.full_name)}
    </span>
  );
}

/** Header account menu: profile, switch account, log out. */
export function AccountMenu() {
  const { user, logout } = useAuth();
  const { t, locale } = useLocale();
  const a = ACCOUNT_TEXT[locale];
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const firstItem = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!open) return;
    firstItem.current?.focus();
    const onDown = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!user) return null;

  // The app shell navigates (with replace) once the session is gone.
  const signOutTo = (href: string) => {
    setOpen(false);
    logout(href);
  };

  const item =
    "flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-start text-sm transition-colors hover:bg-soft focus-visible:bg-soft focus-visible:outline-none";

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`${a.menu}: ${user.full_name}`}
        className="flex items-center gap-2 rounded-full border border-line bg-white p-1 pe-3 transition-colors hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
      >
        <UserAvatar user={user} className="size-8 rounded-full bg-accent font-display text-xs font-bold text-on-accent" />
        <span className="hidden max-w-[10rem] truncate text-sm font-medium sm:block">{user.full_name}</span>
      </button>

      {open && (
        <div role="menu" aria-label={a.menu} className="absolute end-0 top-12 z-40 w-72 overflow-hidden rounded-xl border border-line bg-white p-1.5 shadow-lift">
          <div className="px-3 pb-3 pt-2">
            <p className="text-xs text-muted">{a.signedInAs}</p>
            <p className="truncate font-medium">{user.full_name}</p>
            <p className="truncate text-sm text-muted" dir="ltr">
              {user.email}
            </p>
            <p className="mt-1 text-xs text-muted">{t.roles[user.role]}</p>
          </div>
          <div className="border-t border-line-soft pt-1.5">
            <Link ref={firstItem} role="menuitem" href="/account" onClick={() => setOpen(false)} className={item}>
              <UserIcon className="mt-0.5 size-[18px] shrink-0" />
              {a.profile}
            </Link>
            <button type="button" role="menuitem" onClick={() => signOutTo("/login")} className={item}>
              <UsersIcon className="mt-0.5 size-[18px] shrink-0" />
              <span>
                <span className="block">{a.switch}</span>
                <span className="block text-xs text-muted">{a.switchHint}</span>
              </span>
            </button>
          </div>
          <div className="mt-1.5 border-t border-line-soft pt-1.5">
            <button type="button" role="menuitem" onClick={() => signOutTo("/")} className={`${item} text-red-700`}>
              <LogoutIcon className="mt-0.5 size-[18px] shrink-0 rtl:-scale-x-100" />
              {a.logout}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
