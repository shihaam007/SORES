"use client";

import { CheckIcon } from "@/components/icons";

/** Numbered progress: done steps get a check, the current one is highlighted. */
export function StepProgress({ steps, current, caption }: { steps: string[]; current: number; caption: string }) {
  return (
    <nav aria-label={caption} className="mx-auto w-full max-w-xl">
      <p className="mb-3 text-center text-xs font-medium text-muted">{caption}</p>
      <ol className="flex items-center">
        {steps.map((label, i) => {
          const done = i < current;
          const active = i === current;
          return (
            <li key={label} className={`flex items-center ${i < steps.length - 1 ? "flex-1" : ""}`}>
              <div className="flex flex-col items-center gap-1.5" aria-current={active ? "step" : undefined}>
                <span
                  className={`grid size-8 place-items-center rounded-full border-2 text-sm font-semibold transition-colors duration-300 ${
                    done
                      ? "border-primary-hover bg-primary-hover text-white"
                      : active
                        ? "border-primary-hover bg-white text-primary-hover"
                        : "border-line bg-white text-muted"
                  }`}
                >
                  {done ? <CheckIcon className="size-4" /> : i + 1}
                </span>
                <span className={`whitespace-nowrap text-xs ${active ? "font-semibold text-primary" : "text-muted"}`}>{label}</span>
              </div>
              {i < steps.length - 1 && (
                <span aria-hidden className="mx-2 mb-5 h-0.5 flex-1 rounded-full bg-line">
                  <span
                    className={`block h-full rounded-full bg-primary-hover transition-[width] duration-500 ${done ? "w-full" : "w-0"}`}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
