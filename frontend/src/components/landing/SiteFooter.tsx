"use client";

import Link from "next/link";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";
import { CONTACT_EMAIL } from "@/lib/site";

const linkClass =
  "text-sm text-muted transition-colors duration-150 hover:text-primary-hover hover:underline hover:underline-offset-4";

function Column({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <div>
      <h3 className="text-xs font-semibold tracking-wider text-primary uppercase rtl:tracking-normal">{title}</h3>
      <ul className="mt-4 space-y-3">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className={linkClass}>
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Public site footer: brand + contact, link columns, language and back-to-top. */
export function SiteFooter() {
  const { t } = useLocale();
  const { user, loading } = useAuth();
  const f = t.footer;

  return (
    <footer id="contact" className="scroll-mt-20 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-[1200px] grid-cols-2 gap-x-6 gap-y-10 px-4 py-14 sm:px-6 md:grid-cols-3 lg:grid-cols-[1.6fr_1fr_1fr_1fr] lg:gap-10">
        <div className="col-span-2 max-w-sm md:col-span-3 lg:col-span-1">
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-muted">{f.tagline}</p>
          <h3 className="mt-8 font-display text-lg">{f.contactTitle}</h3>
          <p className="mt-2 text-sm leading-relaxed text-muted">{f.contactBody}</p>
          {CONTACT_EMAIL && (
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              dir="ltr"
              className="mt-3 inline-block text-sm font-medium text-primary-hover underline-offset-4 hover:underline"
            >
              {CONTACT_EMAIL}
            </a>
          )}
        </div>

        <Column
          title={f.product}
          links={[
            { href: "/#how-it-works", label: t.landingNav.howItWorks },
            { href: "/#features", label: t.landingNav.features },
            { href: "/pricing", label: t.landingNav.pricing },
            { href: "/#faq", label: t.landingNav.faq },
          ]}
        />
        <Column
          title={f.account}
          links={
            loading
              ? []
              : user
                ? [{ href: user.role === "super_admin" ? "/admin" : "/dashboard", label: t.notFound.dashboard }]
                : [
                    { href: "/login", label: t.landingNav.signIn },
                    { href: "/register", label: t.landingNav.signUp },
                  ]
          }
        />
        <Column
          title={f.legal}
          links={[
            { href: "/terms", label: f.terms },
            { href: "/privacy", label: f.privacy },
          ]}
        />
      </div>

      <div className="border-t border-line-soft">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6">
          <p className="text-sm text-muted">{f.rights(new Date().getFullYear())}</p>
          <div className="flex items-center gap-3">
            <LanguageSwitcher placement="up" />
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0 })}
              className="group inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-2 text-sm font-medium text-primary transition-colors hover:bg-soft"
            >
              <svg
                aria-hidden
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="size-4 transition-transform duration-200 group-hover:-translate-y-0.5"
              >
                <path d="M12 19V5M6 11l6-6 6 6" />
              </svg>
              {f.backToTop}
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
