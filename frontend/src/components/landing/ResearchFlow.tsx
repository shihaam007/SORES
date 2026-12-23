"use client";

import { useEffect, useRef } from "react";
import styles from "./ResearchFlow.module.css";

/** A single scroll-linked ribbon connects the book to the research tools. */
export function ResearchFlow() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const main = canvas.parentElement!;
    const context = canvas.getContext("2d");
    if (!context) return;
    const ctx = context;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0, previous = 0, phase = 0;
    let w = 0, h = 0, origin = 0, bottom = 0, scroll = window.scrollY;
    const tau = 2 * Math.PI;

    function resize() {
      w = document.documentElement.clientWidth;
      h = window.innerHeight;
      const scale = Math.min(devicePixelRatio, 1.25);
      if (motion.matches || document.hidden) return;
      if (canvas.width !== Math.round(w * scale)) canvas.width = Math.round(w * scale);
      if (canvas.height !== Math.round(h * scale)) canvas.height = Math.round(h * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const book = main.querySelector("[data-book]")!.getBoundingClientRect();
      origin = book.top + window.scrollY + book.height * .77;
      bottom = main.getBoundingClientRect().bottom + window.scrollY;
      schedule();
    }

    function schedule() {
      if (!frame && !motion.matches && !document.hidden) frame = requestAnimationFrame(draw);
    }

    function draw(now: number) {
      frame = 0;
      const elapsed = Math.min(now - previous, 40);
      if (elapsed < 22) {
        schedule();
        return;
      }
      previous = now;
      const target = window.scrollY;
      scroll += (target - scroll) * (1 - Math.exp(-elapsed / 48));
      if (Math.abs(target - scroll) > .75) schedule();
      else scroll = target;
      phase = scroll * .001;
      ctx.clearRect(0, 0, w, h);
      const span = Math.max(440, Math.min(h * .86, 820));
      const width = Math.min(136, w * .13);
      const top = origin - scroll;
      const end = Math.min(h + 24, bottom - scroll);
      const count = w < 640 ? 15 : 25;
      // The curves share a spine but twist and converge at different depths.
      function point(y: number, strand: number) {
        const d = (y - top) / span;
        const bend = d * Math.PI + .24 * Math.sin(d * 4 + phase * .48);
        const spread = width * (.16 + .84 * Math.abs(Math.sin(bend * 1.65 + .6)));
        return w * (.5 + .43 * Math.sin(bend)) +
          strand * spread * Math.cos(2.4 * bend + strand * .85 + phase * .32) +
          width * .13 * Math.sin(7 * d + phase + strand);
      }
      // Converging evidence paths in the hero.
      if (top > -30) {
        for (let i = 0; i < count; i++) {
          const n = i / (count - 1);
          ctx.beginPath();
          ctx.moveTo(w * .5, top);
          ctx.bezierCurveTo(w * .78, top - h * (.06 + n * .16),
            w * (.92 - .28 * n), top - h * .37 + Math.sin(phase + n) * 30,
            w * (1.08 + .1 * n), top - h * (.5 + .25 * n));
          ctx.strokeStyle = "rgba(56,119,250,.115)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
      const start = Math.max(-24, top);
      if (start >= end) return;
      for (let i = -2; i < count; i++) {
        const n = i < 0 ? 0 : (i / (count - 1) - .5) * 2;
        ctx.beginPath();
        for (let y = start; y < end + 12; y += 10) ctx.lineTo(point(y,n),y);
        ctx.lineWidth = i === -2 ? width * .7 : i === -1 ? width * .26 : i % 5 === 0 ? 1.6 : .85;
        ctx.strokeStyle = i < 0 ? "rgba(80,152,255,.045)" :
          i % 3 === 0 ? "rgba(5,173,224,.23)" : "rgba(44,100,244,.17)";
        ctx.stroke();
      }
      // Small groups of linked nodes travel along the ribbon like citation links.
      for (let i = 0; i < 36; i++) {
        const y = ((i * .618034 + phase * .08 + scroll / span * .14) % 1) * (h + 80) - 40;
        if (y < start || y > end) continue;
        const x = point(y, Math.sin(i * 71));
        ctx.fillStyle = "#3473ef";
        ctx.globalAlpha = .65;
        if (i % 6 === 0) {
          ctx.beginPath();
          ctx.moveTo(x - 15, y - 14);
          ctx.lineTo(x,y);
          ctx.lineTo(x + 18, y - 7);
          ctx.strokeStyle = "#6ba6f7";
          ctx.lineWidth = 1;
          ctx.stroke();
          for (const [dx,dy] of [[-15,-14],[18,-7],[0,0]]) {
            ctx.beginPath();
            ctx.arc(x+dx,y+dy,dx ? 2 : 3.2,0,tau);
            ctx.fill();
          }
        } else {
          ctx.beginPath();
          ctx.arc(x,y,1.4,0,tau);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }
    function sync() {
      cancelAnimationFrame(frame);
      frame = 0;
      canvas.hidden = motion.matches;
      if (!motion.matches && !document.hidden) {
        scroll = window.scrollY;
        resize();
      }
    }
    const observer = new ResizeObserver(resize);
    observer.observe(main);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize",resize);
    document.addEventListener("visibilitychange",sync);
    motion.addEventListener("change",sync);
    sync();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize",resize);
      document.removeEventListener("visibilitychange",sync);
      motion.removeEventListener("change",sync);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className={styles.flow} />;
}
