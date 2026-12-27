"use client";

import { useState } from "react";
import { Input } from "@/components/ui";
import { USSD_RECEIVER, telHref, type PlanCategory, type UssdText } from "@/lib/ussd-text";

/** Direct USSD on /checkout: what is bought, where to send the money, and the payer's details. */
export function UssdPay({
  x,
  plan,
  category,
  annual,
  amount,
  instructions,
  sender,
  reference,
  onSender,
  onReference,
  senderError,
  disabled,
}: {
  x: UssdText;
  plan: string;
  category: PlanCategory;
  annual: boolean;
  amount: string;
  /** The admin's payment instructions (System settings), shown when no receiver number is set. */
  instructions: string;
  sender: string;
  reference: string;
  onSender: (v: string) => void;
  onReference: (v: string) => void;
  senderError?: string | null;
  disabled: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const { number, name } = USSD_RECEIVER;
  const to = number ? `${number} (${name})` : name;

  async function copy() {
    try {
      await navigator.clipboard.writeText(number);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked: the number is still on screen to copy by hand.
    }
  }

  return (
    <div className="mt-5 space-y-4">
      <h3 className="text-base font-semibold text-primary">{x.title}</h3>
      <dl className="grid grid-cols-2 gap-3 rounded-xl bg-page px-4 py-3 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-muted">{x.plan}</dt>
          <dd className="font-semibold text-primary">{plan}</dd>
        </div>
        <div>
          <dt className="text-muted">{x.category}</dt>
          <dd className="font-semibold text-primary">{x.categories[category]}</dd>
        </div>
        <div>
          <dt className="text-muted">{x.cycle}</dt>
          <dd className="font-semibold text-primary">{annual ? x.annual : x.monthly}</dd>
        </div>
        <div>
          <dt className="text-muted">{x.price}</dt>
          <dd className="font-semibold tabular-nums text-primary">{amount}</dd>
        </div>
      </dl>

      {number ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted">{x.sendTo}</p>
            <p className="font-display text-xl tabular-nums text-primary" dir="ltr">{number}</p>
            <p className="text-xs text-muted">{name}</p>
          </div>
          <button
            type="button"
            onClick={copy}
            className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
          >
            {copied ? x.copied : x.copy}
          </button>
          <a
            href={telHref(number)}
            className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover sm:hidden"
          >
            {x.dial}
          </a>
        </div>
      ) : (
        <p className="whitespace-pre-line rounded-xl border border-line px-4 py-3 text-sm text-primary">{instructions || x.noReceiver}</p>
      )}

      <ol className="list-decimal space-y-1 ps-5 text-sm text-primary">
        {x.steps(amount, to).map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>

      <div className="grid max-w-xl gap-4 sm:grid-cols-2">
        <div>
          <Input
            id="ussd-sender"
            label={x.sender}
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            placeholder="61 234 5678"
            value={sender}
            disabled={disabled}
            onChange={(e) => onSender(e.target.value)}
            aria-invalid={!!senderError}
          />
          {senderError && <p className="mt-1.5 text-xs text-red-700">{senderError}</p>}
        </div>
        <Input id="ussd-reference" label={x.reference} value={reference} disabled={disabled} maxLength={60} onChange={(e) => onReference(e.target.value)} />
      </div>
      <p className="text-xs text-muted">{x.locked}</p>
    </div>
  );
}
