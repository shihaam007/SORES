import { CheckIcon } from "@/components/icons";
import type { WorkText } from "@/lib/thesis-text";
import { STAGE_ORDER, stageIndex } from "./work";

/** The thesis stages, top to bottom: done, current, and still to come. */
export function Stepper({ stage, tx }: { stage: string; tx: WorkText }) {
  const current = stageIndex(stage);
  const steps = STAGE_ORDER.filter((s) => s !== "intake");
  return (
    <ol className="space-y-1" aria-label={tx.work.stage}>
      {steps.map((s) => {
        const i = stageIndex(s);
        const done = i < current;
        const now = i === current;
        return (
          <li
            key={s}
            aria-current={now ? "step" : undefined}
            className={`flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm ${now ? "bg-highlight font-semibold text-primary" : done ? "text-primary" : "text-muted"}`}
          >
            <span
              className={`grid size-5 shrink-0 place-items-center rounded-full border text-[11px] ${done ? "border-accent bg-accent text-on-accent" : now ? "border-accent text-accent" : "border-line"}`}
            >
              {done ? <CheckIcon className="size-3" /> : null}
            </span>
            {tx.stages[s]}
          </li>
        );
      })}
    </ol>
  );
}
