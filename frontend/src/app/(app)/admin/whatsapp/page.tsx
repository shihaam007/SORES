"use client";

import { WhatsAppConnect } from "@/components/notifications/WhatsAppConnect";
import { WhatsAppReplies } from "@/components/notifications/WhatsAppReplies";
import { WhatsAppSettings } from "@/components/notifications/WhatsAppSettings";

/** Super Admin: WhatsApp notices on/off (sidebar: WhatsApp). */
export default function AdminWhatsAppPage() {
  return (
    <div className="mx-auto max-w-[780px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="mb-8 font-display text-[32px] leading-tight">WhatsApp</h1>
      <WhatsAppSettings page />
      <WhatsAppConnect />
      <WhatsAppReplies />
    </div>
  );
}
