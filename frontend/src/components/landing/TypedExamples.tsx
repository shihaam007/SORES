"use client";

import { useEffect, useState } from "react";

/** Types example questions one after another, as a moving placeholder. Still with reduced motion. */
export function TypedExamples({ examples, onDone }: { examples: string[]; onDone?: () => void }) {
  // Starts on a finished sentence, so the first paint already shows a full example.
  const [{ index, length }, setPos] = useState({ index: 0, length: examples[0].length });

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const finished = length >= examples[index].length;
    const timer = setTimeout(
      () => {
        if (finished) {
          setPos({ index: (index + 1) % examples.length, length: 1 });
          return;
        }
        if (length + 1 === examples[index].length) onDone?.();
        setPos({ index, length: length + 1 });
      },
      finished ? 3200 : 34,
    );
    return () => clearTimeout(timer);
  }, [examples, index, length, onDone]);

  return (
    <span aria-hidden dir="auto" className="pointer-events-none absolute inset-x-0 top-2 line-clamp-3 text-muted/80 sm:line-clamp-1">
      {examples[index].slice(0, length)}
    </span>
  );
}
