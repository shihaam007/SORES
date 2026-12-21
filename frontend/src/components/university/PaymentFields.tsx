"use client";

import { ORG_TEXT } from "@/lib/admin-org-text";
import type { PayMethod } from "@/lib/billing-api";
import { useLocale } from "@/lib/locale";
import { UNI_TEXT } from "@/lib/uni-text";

/** Manual payment: instructions from System settings, the method used and the transaction reference. */
export function PaymentFields({
  methods,
  instructions,
  method,
  reference,
  onMethod,
  onReference,
  idPrefix = "pay",
}: {
  methods: { value: PayMethod; label: string }[];
  instructions: string;
  method: PayMethod | "";
  reference: string;
  onMethod: (m: PayMethod) => void;
  onReference: (r: string) => void;
  idPrefix?: string;
}) {
  const { locale } = useLocale();
  const u = UNI_TEXT[locale].payment;
  const provider = ORG_TEXT[locale].billing.provider;
  return (
    <div className="space-y-5">
      {instructions && (
        <section className="rounded-xl border border-line bg-surface p-4 text-sm">
          <h3 className="font-semibold">{u.instructions}</h3>
          <p className="mt-1 whitespace-pre-line text-muted">{instructions}</p>
        </section>
      )}
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-primary">{u.method}</legend>
        <div className="grid grid-cols-2 gap-2">
          {methods.map((m) => (
            <label
              key={m.value}
              className={`flex cursor-pointer items-center justify-center rounded-lg border px-3 py-3 text-sm font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover ${
                method === m.value ? "border-primary-hover bg-highlight/60" : "border-line bg-white hover:border-primary/30"
              }`}
            >
              <input
                type="radio"
                name={`${idPrefix}-method`}
                value={m.value}
                checked={method === m.value}
                onChange={() => onMethod(m.value)}
                className="sr-only"
              />
              {provider[m.value] ?? m.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor={`${idPrefix}-reference`} className="block">
        <span className="mb-1.5 block text-sm font-medium text-primary">{u.reference}</span>
        <input
          id={`${idPrefix}-reference`}
          value={reference}
          onChange={(e) => onReference(e.target.value)}
          maxLength={120}
          dir="ltr"
          autoComplete="off"
          className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-[15px] outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight"
        />
        <span className="mt-1 block text-xs text-muted">{u.referenceHint}</span>
      </label>
    </div>
  );
}
