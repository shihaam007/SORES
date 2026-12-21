"use client";

import { useEffect, useRef, useState } from "react";

const DURATION = 1400;

/**
 * Shows a stat such as "75%" or "500+" and counts the number up from 0 the first
 * time it scrolls into view. The final value is rendered on the server, so the
 * number is always correct without JS; people who prefer reduced motion see it static.
 */
export function CountUp({ value }: { value: string }) {
  const match = /^(\D*)(\d+)(.*)$/.exec(value);
  const target = match ? Number(match[2]) : null;
  const ref = useRef<HTMLSpanElement>(null);
  const [current, setCurrent] = useState<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (target === null || !el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Still below the fold: park it at 0 so it doesn't jump from the final value when it appears.
    let frame = el.getBoundingClientRect().top > innerHeight ? requestAnimationFrame(() => setCurrent(0)) : 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        cancelAnimationFrame(frame);
        const start = performance.now();
        const tick = (now: number) => {
          const p = Math.min(1, (now - start) / DURATION);
          const eased = 1 - Math.pow(1 - p, 3);
          setCurrent(Math.round(target * eased));
          if (p < 1) frame = requestAnimationFrame(tick);
          else setCurrent(null);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.6 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [target]);

  if (!match) return <span>{value}</span>;
  return (
    <span ref={ref}>
      <span className="sr-only">{value}</span>
      <span aria-hidden className="tabular-nums">
        {current === null ? value : `${match[1]}${current}${match[3]}`}
      </span>
    </span>
  );
}
