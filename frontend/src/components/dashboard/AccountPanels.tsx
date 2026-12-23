"use client";

// Dashboard panels by account kind (university link, supervision, institution admin) and the Upgrade card
// every dashboard ends with. What each person may do is decided by the backend; these only link to it.

import Link from "next/link";
import { Badge } from "@/components/admin/AdminKit";
import { buttonClass } from "@/components/ui";
import type { User } from "@/lib/api";
import { choosesOwnPlan } from "@/lib/billing-api";
import { KINDS_TEXT } from "@/lib/kinds-text";
import { useLocale } from "@/lib/locale";
import { canReview } from "@/lib/research-api";

const PANEL = "flex flex-col items-start rounded-2xl border border-line bg-white p-5";

export function RolePanels({ user }: { user: User }) {
  const { locale } = useLocale();
  const d = KINDS_TEXT[locale].dashboard;
  const uni = user.university;
  const aff = user.affiliation ?? null;
  const academic = user.signup_type === "student" || user.signup_type === "lecturer" || !!aff;
  const panels: React.ReactNode[] = [];

  if (user.role === "inst_admin" && uni) {
    const kind = uni.kind ?? "university";
    panels.push(
      <div key="admin" className={PANEL}>
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{d.adminTitle(kind)}</h2>
          {uni.status === "pending" && <Badge tone="amber">{d.underReview}</Badge>}
        </div>
        <p className="mt-1 text-sm text-muted">
          {uni.name} · {d.adminText}
        </p>
        <Link href={uni.entitled ? "/university" : "/university/billing"} className={buttonClass("outline", "sm", "mt-4")}>
          {d.adminOpen}
        </Link>
      </div>,
    );
  }

  if (user.role !== "inst_admin" && academic) {
    const name = aff?.institution.name ?? "";
    const text = !aff || aff.status === "removed"
      ? d.linkText
      : aff.status === "pending"
        ? d.pending(name)
        : aff.status === "active"
          ? d.linked(name)
          : d.rejected(name);
    panels.push(
      <div key="aff" className={PANEL}>
        <h2 className="font-semibold">{d.affiliationTitle}</h2>
        <p className="mt-1 text-sm text-muted">{text}</p>
        <Link href="/affiliation" className={buttonClass(!aff ? "primary" : "outline", "sm", "mt-4")}>
          {!aff || aff.status === "removed" ? d.linkNow : d.open}
        </Link>
      </div>,
    );
  }

  if (user.role === "lecturer" && canReview(user.permissions)) {
    panels.push(
      <div key="sup" className={PANEL}>
        <h2 className="font-semibold">{d.supervising}</h2>
        <p className="mt-1 text-sm text-muted">{d.supervisingText}</p>
        <Link href="/reviews" className={buttonClass("outline", "sm", "mt-4")}>
          {d.reviews}
        </Link>
      </div>,
    );
  }

  if (!panels.length) return null;
  return <div className={`mt-6 grid gap-3 ${panels.length > 1 ? "sm:grid-cols-2" : ""}`}>{panels}</div>;
}

/** The last card on every dashboard: upgrade (or manage) the person's own plan, or the institution's. */
export function UpgradeCard({ user }: { user: User }) {
  const { locale } = useLocale();
  const d = KINDS_TEXT[locale].dashboard;
  let href: string;
  let text: string;
  let free: boolean;
  if (user.role === "inst_admin" && user.university) {
    const plan = user.university.plan;
    free = !plan || plan.is_free;
    href = "/university/billing";
    text = d.upgradeOrgText(plan?.name ?? d.freePlan);
  } else if (choosesOwnPlan(user)) {
    const sub = user.subscription;
    free = !sub || sub.plan.is_free || sub.status !== "active";
    href = "/plan";
    text = d.upgradeText(sub && !sub.plan.is_free && sub.status === "active" ? sub.plan.name : d.freePlan);
  } else {
    return null;
  }
  return (
    <section
      aria-label={d.upgradeTitle}
      className="mt-6 flex flex-col gap-3 rounded-2xl border border-accent/40 bg-highlight/30 p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div>
        <h2 className="font-semibold">{d.upgradeTitle}</h2>
        <p className="mt-1 text-sm text-muted">{text}</p>
      </div>
      <Link href={href} className={buttonClass(free ? "primary" : "outline", "md", "shrink-0")}>
        {free ? d.upgrade : d.manage}
      </Link>
    </section>
  );
}
