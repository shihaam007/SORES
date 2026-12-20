"use client";

import Link from "next/link";
import { buttonClass } from "@/components/ui";

export function EmptyState({
  title,
  heading,
  body,
  cta,
  icon,
}: {
  title: string;
  heading: string;
  body: string;
  cta: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-[1.1]">{title}</h1>
      <div className="mt-8 rounded-xl border border-dashed border-line bg-surface px-6 py-16 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-xl bg-highlight/60 text-primary">{icon}</span>
        <h2 className="mt-5 font-display text-2xl">{heading}</h2>
        <p className="mx-auto mt-2 max-w-md text-muted">{body}</p>
        <Link href="/dashboard" className={buttonClass("primary", "md", "mt-6")}>
          {cta}
        </Link>
      </div>
    </div>
  );
}
