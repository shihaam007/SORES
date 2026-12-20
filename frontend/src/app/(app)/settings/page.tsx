"use client";

import { useRouter } from "next/navigation";
import { LogoutIcon } from "@/components/icons";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Button, Card } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const s = t.settingsPage;
  if (!user) return null;

  const rows = [
    { label: s.name, value: user.full_name },
    { label: s.email, value: user.email, ltr: true },
    { label: s.role, value: t.roles[user.role] },
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-[1.1]">{s.title}</h1>

      <Card className="mt-8 p-6">
        <h2 className="font-display text-xl">{s.profile}</h2>
        <dl className="mt-4 divide-y divide-line">
          {rows.map((r) => (
            <div key={r.label} className="grid gap-1 py-3 sm:grid-cols-3">
              <dt className="text-sm text-muted">{r.label}</dt>
              <dd className="text-sm sm:col-span-2">
                <span dir={r.ltr ? "ltr" : undefined}>{r.value}</span>
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card className="mt-6 p-6">
        <h2 className="font-display text-xl">{s.language}</h2>
        <p className="mt-1 text-sm text-muted">{s.languageHint}</p>
        <div className="mt-4">
          <LanguageSwitcher />
        </div>
      </Card>

      <Card className="mt-6 p-6">
        <h2 className="font-display text-xl">{s.account}</h2>
        <Button
          variant="secondary"
          className="mt-4"
          onClick={() => {
            logout();
            router.replace("/login");
          }}
        >
          <LogoutIcon className="size-4 rtl:-scale-x-100" />
          {t.appNav.logout}
        </Button>
      </Card>
    </div>
  );
}
