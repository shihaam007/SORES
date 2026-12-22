"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDownIcon } from "@/components/icons";
import { buttonClass } from "@/components/ui";

export type MenuItem<K extends string> = { key: K; label: string; danger?: boolean; separated?: boolean };

/** "Actions" button with a small menu for one table row. Fixed-position so a scrolling table doesn't clip it. */
export function RowMenu<K extends string>({ label, items, onPick }: { label: string; items: MenuItem<K>[]; onPick: (key: K) => void }) {
  const [pos, setPos] = useState<{ top: number; end: number; up: boolean } | null>(null);
  const menuId = useId();
  const menuRef = useRef<HTMLUListElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!pos) return;
    // Focus the first item without scrolling the page.
    menuRef.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus({ preventScroll: true });
    const close = () => setPos(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    // Close on a real scroll only: opening the menu can nudge the page by a few pixels.
    const startY = window.scrollY;
    const onScroll = (e: Event) => {
      const inner = e.target instanceof Element && e.target.contains(buttonRef.current);
      if (inner || Math.abs(window.scrollY - startY) > 24) close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [pos]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!pos}
        aria-controls={pos ? menuId : undefined}
        onClick={(e) => {
          if (pos) return setPos(null);
          const r = e.currentTarget.getBoundingClientRect();
          const rtl = document.documentElement.dir === "rtl";
          const up = r.bottom + 320 > window.innerHeight;
          setPos({ top: up ? r.top - 4 : r.bottom + 4, end: rtl ? r.left : window.innerWidth - r.right, up });
        }}
        className={`${buttonClass("outline", "sm")} gap-1.5`}
      >
        {label}
        <ChevronDownIcon className="size-4" />
      </button>
      {pos && (
        <>
          <button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-40 cursor-default" onClick={() => setPos(null)} />
          <ul
            ref={menuRef}
            id={menuId}
            role="menu"
            style={{ top: pos.top, insetInlineEnd: pos.end }}
            className={`fixed z-50 w-56 rounded-xl border border-line bg-white p-1.5 text-start shadow-lift ${pos.up ? "-translate-y-full" : ""}`}
          >
            {items.map((item) => (
              <li key={item.key} role="none">
                {item.separated && <hr className="my-1 border-line" />}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setPos(null);
                    onPick(item.key);
                  }}
                  className={`flex w-full items-center rounded-lg px-3 py-2 text-start text-sm transition-colors hover:bg-soft focus-visible:bg-soft focus-visible:outline-none ${
                    item.danger ? "text-red-700" : "text-primary"
                  }`}
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
