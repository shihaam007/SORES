"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";
import { CONTACT_ADDRESS, CONTACT_EMAIL, CONTACT_PHONE, CONTACT_WHATSAPP, SOCIAL_LINKS } from "@/lib/site";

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

// Brand marks (Simple Icons, CC0), drawn in the current text colour.
const SOCIAL: { key: keyof typeof SOCIAL_LINKS; name: string; path: string }[] = [
  {
    key: "facebook",
    name: "Facebook",
    path: "M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z",
  },
  {
    key: "linkedin",
    name: "LinkedIn",
    path: "M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zM7.119 20.452H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z",
  },
  {
    key: "tiktok",
    name: "TikTok",
    path: "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z",
  },
  {
    key: "x",
    name: "X",
    path: "M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z",
  },
];

function Stroke({ children }: { children: ReactNode }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="size-4">
      {children}
    </svg>
  );
}

function ContactItem({ icon, label, value, href }: { icon: ReactNode; label: string; value: string; href?: string }) {
  const body = (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-highlight text-accent transition-colors group-hover:bg-accent group-hover:text-white">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-xs text-muted">{label}</span>
        <span dir={href ? "ltr" : undefined} className="block truncate text-sm font-medium text-primary">
          {value}
        </span>
      </span>
    </>
  );
  return (
    <li>
      {href ? (
        <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" className="group flex items-center gap-3 rounded-xl p-1 -m-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover">
          {body}
        </a>
      ) : (
        <div className="flex items-center gap-3">{body}</div>
      )}
    </li>
  );
}

/** Public site footer: brand, social links and contact details, link columns, language and back-to-top. */
export function SiteFooter() {
  const { t } = useLocale();
  const { user, loading } = useAuth();
  const f = t.footer;
  const digits = (n: string) => n.replace(/[^\d+]/g, "");

  return (
    <footer id="contact" className="relative scroll-mt-20 overflow-hidden border-t border-line bg-linear-to-b from-surface to-soft/60">
      <div aria-hidden className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-[#376aff] via-accent to-[#1039cf]" />
      <div className="mx-auto grid max-w-[1200px] grid-cols-2 gap-x-6 gap-y-10 px-4 pt-16 pb-12 sm:px-6 md:grid-cols-3 lg:grid-cols-[1.3fr_1.2fr_0.8fr_0.8fr_0.8fr] lg:gap-10">
        <div className="col-span-2 max-w-sm md:col-span-3 lg:col-span-1">
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-muted">{f.tagline}</p>
          <div className="mt-6">
              <h3 className="text-xs font-semibold tracking-wider text-primary uppercase rtl:tracking-normal">{f.follow}</h3>
              <ul className="mt-3 flex flex-wrap gap-2.5">
                {SOCIAL.map((s) => {
                  const icon = (
                    <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className="size-[18px]">
                      <path d={s.path} />
                    </svg>
                  );
                  const base = "grid size-10 place-items-center rounded-full border border-line bg-white text-primary shadow-sm";
                  return (
                    <li key={s.key}>
                      {SOCIAL_LINKS[s.key] ? (
                        <a
                          href={SOCIAL_LINKS[s.key]}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={s.name}
                          title={s.name}
                          className={`${base} transition-all duration-150 hover:-translate-y-0.5 hover:border-accent hover:bg-accent hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover motion-reduce:hover:translate-y-0`}
                        >
                          {icon}
                        </a>
                      ) : (
                        // No page yet: the icon shows, but there is nothing to open.
                        <span role="img" aria-label={s.name} title={s.name} className={base}>
                          {icon}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
          </div>
        </div>

        <div className="col-span-2 md:col-span-3 lg:col-span-1">
          <h3 className="font-display text-lg text-primary">{f.contactTitle}</h3>
          <p className="mt-2 text-sm leading-relaxed text-muted">{f.contactBody}</p>
          <ul className="mt-5 space-y-3.5">
            {CONTACT_EMAIL && (
              <ContactItem label={f.email} value={CONTACT_EMAIL} href={`mailto:${CONTACT_EMAIL}`}
                icon={<Stroke><path d="M4 6.5h16v11H4z" /><path d="m4.5 7 7.5 6 7.5-6" /></Stroke>} />
            )}
            {CONTACT_PHONE && (
              <ContactItem label={f.phone} value={CONTACT_PHONE} href={`tel:${digits(CONTACT_PHONE)}`}
                icon={<Stroke><path d="M6.5 4h3l1.5 4-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 6a2 2 0 0 1 2-2Z" /></Stroke>} />
            )}
            {CONTACT_WHATSAPP && (
              <ContactItem label={f.whatsapp} value={CONTACT_WHATSAPP} href={`https://wa.me/${digits(CONTACT_WHATSAPP).replace("+", "")}`}
                icon={<Stroke><path d="M4.5 19.5 5.6 16A8 8 0 1 1 8.4 18.6Z" /><path d="M9.5 9.5c.3 2 2 3.8 4 4.5l1-1 1.5.7" /></Stroke>} />
            )}
            {CONTACT_ADDRESS && (
              <ContactItem label={f.address} value={CONTACT_ADDRESS}
                icon={<Stroke><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" /><circle cx="12" cy="10" r="2.3" /></Stroke>} />
            )}
          </ul>
        </div>

        <Column
          title={f.product}
          links={[
            { href: "/#how-it-works", label: t.landingNav.howItWorks },
            { href: "/#features", label: t.landingNav.features },
            { href: "/pricing", label: t.landingNav.pricing },
          ]}
        />
        <Column
          title={f.account}
          links={
            loading
              ? []
              : user
                ? [{ href: user.role === "super_admin" ? "/admin" : "/dashboard", label: t.landingNav.dashboard }]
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

      <div className="border-t border-line-soft bg-white/60">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <p className="text-sm text-muted">{f.rights(new Date().getFullYear())}</p>
          <div className="flex items-center gap-3">
            <LanguageSwitcher placement="up" flagOnly />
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
