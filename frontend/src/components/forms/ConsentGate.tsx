"use client";

import { useState } from "react";
import type { PublicForm, Screening } from "@/lib/forms-api";
import { clearScreening, saveScreening } from "@/lib/forms-offline";
import type { FormsText } from "@/lib/forms-text";
import { FormHeader } from "./FormRenderer";

/**
 * Before the questions: 1) consent to take part (No ends here, nothing is sent); 2) background in
 * the topic (either answer continues; both answers are stored with the response).
 */
export function ConsentGate({
  slug,
  form,
  t,
  onDone,
}: {
  slug: string;
  form: PublicForm;
  t: FormsText;
  onDone: (s: Screening) => void;
}) {
  const r = t.respond;
  const [step, setStep] = useState<"consent" | "background" | "declined">("consent");

  if (step === "declined")
    return (
      <FormHeader form={form}>
        <div role="status" className="mt-4">
          <h2 className="text-lg font-semibold">{r.declinedTitle}</h2>
          <p className="mt-1.5 text-muted">{r.declinedBody}</p>
          <button type="button" onClick={() => setStep("consent")} className="mt-5 text-sm font-medium text-[var(--form-accent)] hover:underline">
            {r.changeMind}
          </button>
        </div>
      </FormHeader>
    );

  const isConsent = step === "consent";
  return (
    <div className="space-y-3">
      <FormHeader form={form}>
        <h2 className="mt-4 text-xs font-semibold tracking-wide text-muted uppercase">{r.about}</h2>
        <p className="mt-1 whitespace-pre-line text-primary" dir="auto">
          {form.description?.trim() || r.noSummary}
        </p>
      </FormHeader>

      <div className="rounded-xl border border-line bg-white p-5 shadow-soft sm:p-7">
        <p className="text-xs font-medium text-muted">{r.step(isConsent ? 1 : 2, 2)}</p>
        <fieldset className="mt-2" key={step}>
          <legend className="text-[17px] leading-snug font-semibold text-primary">
            {isConsent ? r.consentQ : r.backgroundQ}
            <span className="ms-1 text-red-600" aria-hidden>
              *
            </span>
          </legend>
          <p className="mt-1.5 text-sm text-muted">{isConsent ? r.consentHint : r.backgroundHint}</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {(["yes", "no"] as const).map((v) => (
              <button
                key={v}
                type="button"
                autoFocus={v === "yes"}
                onClick={() => {
                  if (isConsent) {
                    if (v === "no") {
                      clearScreening(slug);
                      setStep("declined");
                    } else setStep("background");
                    return;
                  }
                  const s: Screening = { consent: "yes", background: v };
                  saveScreening(slug, s);
                  onDone(s);
                }}
                className="flex items-center gap-3 rounded-xl border-2 border-line bg-white px-5 py-4 text-start text-[16px] font-medium transition-colors hover:border-[var(--form-accent)] hover:bg-[color-mix(in_srgb,var(--form-accent)_6%,white)] focus-visible:border-[var(--form-accent)]"
              >
                <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full border-2 border-current text-muted" />
                {v === "yes" ? r.yes : r.no}
              </button>
            ))}
          </div>
        </fieldset>
        {!isConsent && (
          <button type="button" onClick={() => setStep("consent")} className="mt-5 text-sm font-medium text-[var(--form-accent)] hover:underline">
            {t.public.back}
          </button>
        )}
      </div>
    </div>
  );
}
