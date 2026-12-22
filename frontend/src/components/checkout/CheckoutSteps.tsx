"use client";

import { CheckIcon } from "@/components/icons";
import { CHECKOUT_TEXT } from "@/lib/checkout-text";
import { useLocale } from "@/lib/locale";

type Step = "verify" | "checkout" | "done";

/** Verification (academic prices only) -> Checkout -> Active. */
export function CheckoutSteps({ current, academic }: { current: Step; academic: boolean }) {
  const { locale } = useLocale();
  const t = CHECKOUT_TEXT[locale].steps;
  const steps: Step[] = academic ? ["verify", "checkout", "done"] : ["checkout", "done"];
  const at = steps.indexOf(current);
  return (
    <ol className="mb-6 flex flex-wrap items-center gap-2 text-sm" aria-label="Progress">
      {steps.map((s, i) => {
        const done = i < at;
        const now = i === at;
        return (
          <li key={s} className="flex items-center gap-2" aria-current={now ? "step" : undefined}>
            <span
              className={`grid size-6 place-items-center rounded-full text-xs font-semibold ${
                done ? "bg-accent text-white" : now ? "border-2 border-accent text-accent" : "border border-line text-muted"
              }`}
            >
              {done ? <CheckIcon className="size-3.5" /> : i + 1}
            </span>
            <span className={now ? "font-semibold text-primary" : "text-muted"}>{t[s]}</span>
            {i < steps.length - 1 && <span aria-hidden className="mx-1 h-px w-6 bg-line" />}
          </li>
        );
      })}
    </ol>
  );
}
