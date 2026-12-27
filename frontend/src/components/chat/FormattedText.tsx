// Renders the small subset of Markdown the assistant uses (paragraphs, headings,
// bullet/numbered lists, **bold**, `code`) as React elements — no raw HTML.
// With `cite`, citations such as [1] become whatever `cite(n)` renders (the chat's clickable chips),
// and '## ' / '### ' headings get their own sizes.

import { Fragment, type ReactNode } from "react";

type Cite = (n: number) => ReactNode;

function inline(text: string, cite?: Cite) {
  const pattern = cite ? /(\*\*[^*]+\*\*|`[^`]+`|\[\d{1,3}\])/g : /(\*\*[^*]+\*\*|`[^`]+`)/g;
  return text.split(pattern).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={i}>{inline(part.slice(2, -2), cite)}</strong>;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2)
      return (
        <code key={i} className="rounded bg-soft px-1 py-0.5 text-[0.9em]">
          {part.slice(1, -1)}
        </code>
      );
    if (cite && /^\[\d{1,3}\]$/.test(part)) return <Fragment key={i}>{cite(Number(part.slice(1, -1)))}</Fragment>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

export function FormattedText({ text, cite }: { text: string; cite?: Cite }) {
  const blocks = text.trim().split(/\n{2,}/);
  return (
    <div className="space-y-3">
      {blocks.map((block, i) => {
        const lines = block.split("\n");
        if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
          return (
            <ul key={i} className="list-disc space-y-1 ps-5">
              {lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*[-*•]\s+/, ""), cite)}</li>)}
            </ul>
          );
        }
        if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
          return (
            <ol key={i} className="list-decimal space-y-1 ps-5">
              {lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*\d+[.)]\s+/, ""), cite)}</li>)}
            </ol>
          );
        }
        const heading = /^(#{1,4})\s+(?:#{1,4}\s+)*(.*)$/.exec(lines[0]);
        if (heading && (lines.length === 1 || cite)) {
          const size = !cite ? "" : heading[1].length <= 2 ? "text-xl leading-snug" : "text-base";
          const rest = lines.slice(1).join("\n");
          return (
            <Fragment key={i}>
              <p className={`font-display font-semibold ${size} ${cite && i > 0 ? "pt-2" : ""}`}>{inline(heading[2], cite)}</p>
              {rest && <FormattedText text={rest} cite={cite} />}
            </Fragment>
          );
        }
        return (
          <p key={i} className="whitespace-pre-wrap">
            {inline(block, cite)}
          </p>
        );
      })}
    </div>
  );
}
