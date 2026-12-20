"use client";

import type { Tone } from "@/components/admin/AdminKit";
import { useLocale } from "@/lib/locale";
import { RS_TEXT } from "@/lib/rs-text";
import type { TicketMessage, TicketPriority, TicketStatus } from "@/lib/support-api";

export const TICKET_TONE: Record<TicketStatus, Tone> = {
  open: "blue",
  in_progress: "amber",
  waiting_user: "amber",
  resolved: "green",
  closed: "gray",
};

export const PRIORITY_TONE: Record<TicketPriority, Tone> = { low: "gray", normal: "blue", high: "amber", urgent: "red" };

/** Ticket thread. `staff` shows internal notes and real staff names (the backend already hides them otherwise). */
export function Conversation({ messages, staff = false }: { messages: TicketMessage[]; staff?: boolean }) {
  const { locale } = useLocale();
  const t = RS_TEXT[locale];
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  return (
    <ol className="space-y-3">
      {messages.map((m) => {
        // Requester's own messages sit at the end; support replies at the start.
        const ownSide = staff ? m.from_staff : !m.from_staff;
        const name = !staff && !m.from_staff ? t.support.you : (m.author?.full_name ?? "—");
        return (
          <li key={m.id} className={`flex ${ownSide ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] rounded-xl border px-4 py-3 text-sm ${
                m.internal
                  ? "border-dashed border-amber-300 bg-amber-50"
                  : ownSide
                    ? "border-accent/30 bg-tint"
                    : "border-line bg-white"
              }`}
            >
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                <span className="font-medium text-primary">{name}</span>
                {m.internal && <span className="font-medium text-amber-800">· {t.adminSupport.internalBadge}</span>}
                <span>· {fmt.format(new Date(m.created_at))}</span>
              </p>
              <p className="mt-1.5 whitespace-pre-line break-words">{m.body}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
