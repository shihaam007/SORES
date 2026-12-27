"use client";

import { useState } from "react";
import { FormattedText } from "@/components/chat/FormattedText";
import { RefreshIcon } from "@/components/icons";
import { Button, Card } from "@/components/ui";
import type { ChapterSection } from "@/lib/thesis-api";
import type { WorkText } from "@/lib/thesis-text";
import { fieldClass } from "./fields";

/** One section of a chapter: read, edit by hand, or ask the agent to rewrite it. */
export function SectionCard({
  section,
  tx,
  editable,
  busy,
  onSave,
  onRegenerate,
  cite,
  extra,
}: {
  section: ChapterSection;
  tx: WorkText;
  editable: boolean;
  busy: boolean;
  onSave: (body: string) => Promise<boolean>;
  onRegenerate: (instruction: string) => Promise<boolean>;
  cite?: (n: number) => React.ReactNode;
  /** Shown under the text (Chapter Four: the computed tables and charts of this section). */
  extra?: React.ReactNode;
}) {
  const [mode, setMode] = useState<"read" | "edit" | "regenerate">("read");
  const [body, setBody] = useState(section.body_markdown);
  const [instruction, setInstruction] = useState("");
  const id = `sec-${section.key}`;

  return (
    <Card className="p-5 sm:p-6" aria-labelledby={`${id}-h`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id={`${id}-h`} className="font-display text-lg leading-snug text-primary">
          {section.title}
        </h2>
        {editable && mode === "read" && (
          <div className="flex gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                setBody(section.body_markdown);
                setMode("edit");
              }}
            >
              {tx.editor.edit}
            </Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setMode("regenerate")}>
              <RefreshIcon className="size-4" />
              {tx.editor.regenerate}
            </Button>
          </div>
        )}
      </div>

      {mode === "edit" ? (
        <div className="mt-3 space-y-3">
          <textarea
            id={`${id}-body`}
            aria-label={section.title}
            value={body}
            maxLength={30000}
            rows={Math.min(24, Math.max(8, Math.ceil(body.length / 90)))}
            onChange={(e) => setBody(e.target.value)}
            className={`${fieldClass} resize-y font-[inherit] leading-relaxed`}
          />
          <div className="flex gap-2">
            <Button size="sm" disabled={busy} onClick={() => onSave(body).then((ok) => ok && setMode("read"))}>
              {busy ? tx.editor.saving : tx.editor.save}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setMode("read")}>
              {tx.editor.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-3 text-[15px] leading-relaxed text-primary">
          <FormattedText text={section.body_markdown} cite={cite} />
        </div>
      )}
      {extra && <div className="mt-5">{extra}</div>}

      {mode === "regenerate" && (
        <div className="mt-4 space-y-3 rounded-lg border border-line bg-soft p-4">
          <label htmlFor={`${id}-instr`} className="block text-sm font-medium text-primary">
            {tx.editor.instruction}
          </label>
          <textarea
            id={`${id}-instr`}
            value={instruction}
            maxLength={2000}
            rows={2}
            placeholder={tx.editor.instructionPlaceholder}
            onChange={(e) => setInstruction(e.target.value)}
            className={`${fieldClass} resize-y`}
          />
          <div className="flex gap-2">
            <Button size="sm" disabled={busy} onClick={() => onRegenerate(instruction.trim()).then((ok) => ok && (setMode("read"), setInstruction("")))}>
              <RefreshIcon className="size-4" />
              {tx.editor.run}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setMode("read")}>
              {tx.editor.cancel}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
