"use client";

import { useState } from "react";
import { Input } from "@/components/ui";
import {
  USSD_CODES,
  USSD_RECEIVER,
  WALLET_NAMES,
  dialHref,
  ussdCode,
  type PlanCategory,
  type UssdText,
  type UssdWallet,
} from "@/lib/ussd-text";

/** The wallets that have a dial code, in the order shown. */
export const USSD_WALLETS = (Object.keys(WALLET_NAMES) as UssdWallet[]).filter((w) => USSD_CODES[w]);

/**
 * Direct USSD on /checkout: "Pay now" opens the phone dialer with the code ready (*712*number*amount#);
 * on a computer the code is shown to copy. The PIN is typed on the phone only, never here.
 */
export function UssdPay({
  x,
  plan,
  category,
  annual,
  amount,
  total,
  wallet,
  onWallet,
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
  /** The total as money ("$5"). */
  amount: string;
  /** The same total as a number, for the code. */
  total: number;
  wallet: UssdWallet | null;
  onWallet: (w: UssdWallet) => void;
  /** The admin's payment instructions (System settings), shown when no code is set up. */
  instructions: string;
  sender: string;
  reference: string;
  onSender: (v: string) => void;
  onReference: (v: string) => void;
  senderError?: string | null;
  disabled: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const template = wallet ? USSD_CODES[wallet] : undefined;
  const code = template ? ussdCode(template, total) : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked: the code is still on screen to copy by hand.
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

      {USSD_WALLETS.length === 0 ? (
        <p className="whitespace-pre-line rounded-xl border border-line px-4 py-3 text-sm text-primary">{instructions || x.noCode}</p>
      ) : (
        <>
          {USSD_WALLETS.length > 1 && (
            <div role="radiogroup" aria-label={x.wallet} className="flex flex-wrap gap-2">
              {USSD_WALLETS.map((w) => (
                <button
                  key={w}
                  type="button"
                  role="radio"
                  aria-checked={wallet === w}
                  disabled={disabled}
                  onClick={() => onWallet(w)}
                  className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                    wallet === w ? "border-primary-hover bg-tint text-primary-hover" : "border-line text-primary hover:border-primary/30"
                  }`}
                >
                  {WALLET_NAMES[w]}
                </button>
              ))}
            </div>
          )}

          {code && (
            <div className="rounded-xl border border-line px-4 py-4">
              <p className="text-xs text-muted">
                {x.code} · {wallet && WALLET_NAMES[wallet]}
                {USSD_RECEIVER.number ? ` · ${USSD_RECEIVER.name}` : ""}
              </p>
              <p className="mt-1 font-display text-2xl tabular-nums tracking-wide text-primary" dir="ltr">
                {code}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a
                  href={dialHref(code)}
                  aria-disabled={disabled}
                  className={`inline-flex items-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                    disabled ? "pointer-events-none opacity-50" : ""
                  }`}
                >
                  {x.payNow(amount)}
                </a>
                <button
                  type="button"
                  onClick={copy}
                  className="rounded-lg border border-line px-3 py-2 text-sm font-medium hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
                >
                  {copied ? x.copied : x.copyCode}
                </button>
              </div>
              <p className="mt-2 hidden text-xs text-muted md:block">{x.desktopHint}</p>
            </div>
          )}

          <ol className="list-decimal space-y-1 ps-5 text-sm text-primary">
            {x.dialSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </>
      )}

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
