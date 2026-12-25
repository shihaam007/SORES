"use client";

import { BroadcastManager } from "@/components/notifications/BroadcastManager";
import { WhatsAppSettings } from "@/components/notifications/WhatsAppSettings";
import { useLocale } from "@/lib/locale";
import { RN_TEXT } from "@/lib/rn-text";

export default function AdminNotificationsPage() {
  const { locale } = useLocale();
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="mb-8 font-display text-[32px] leading-tight">{RN_TEXT[locale].broadcast.title}</h1>
      <WhatsAppSettings />
      <BroadcastManager scope="platform" />
    </div>
  );
}
