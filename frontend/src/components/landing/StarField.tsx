"use client";

import { useEffect, useImperativeHandle, useRef } from "react";

export interface StarFieldHandle {
  /** Send a ripple out from the prompt; the stars it crosses light up and link together. */
  pulse: (strength?: number) => void;
}

interface Star {
  x: number;
  y: number;
  size: number;
  alpha: number;
  glow: number;
}

interface Ripple {
  radius: number;
  strength: number;
}

const SPEED = 620; // px per second
const LINK = 135; // px between linked stars

/**
 * Blue four-point stars behind the hero. It only animates while a ripple or the
 * pointer is lighting stars, so an idle page costs nothing. Static with reduced motion.
 */
export function StarField({ ref }: { ref: React.Ref<StarFieldHandle> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pulseRef = useRef<(strength: number) => void>(() => {});

  useImperativeHandle(ref, () => ({ pulse: (strength = 1) => pulseRef.current(strength) }), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const host = canvas?.parentElement;
    if (!canvas || !ctx || !host) return;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const color = getComputedStyle(canvas).color;
    let w = 0;
    let h = 0;
    let stars: Star[] = [];
    let ripples: Ripple[] = [];
    let frame = 0;
    let last = 0;

    // The element after the canvas holds the text: stars and links stay out of its box.
    const content = canvas.nextElementSibling as HTMLElement | null;
    const behindText = (x: number, y: number) =>
      !!content &&
      x > content.offsetLeft - 16 &&
      x < content.offsetLeft + content.offsetWidth + 16 &&
      y > content.offsetTop - 16 &&
      y < content.offsetTop + content.offsetHeight + 8;

    const layout = () => {
      w = host.clientWidth;
      h = host.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars = Array.from({ length: Math.min(220, Math.round((w * h) / 5000)) }, () => {
        const x = Math.random() * w;
        const y = Math.random() * h;
        return { x, y, size: 2 + Math.random() ** 3 * 9, alpha: 0.2 + Math.random() * 0.35, glow: 0 };
      }).filter((s) => !behindText(s.x, s.y));
      draw();
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      const lit = stars.filter((s) => s.glow > 0.05);
      for (let i = 0; i < lit.length; i++) {
        for (let j = i + 1; j < lit.length; j++) {
          const a = lit[i];
          const b = lit[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d > LINK || behindText((a.x + b.x) / 2, (a.y + b.y) / 2)) continue;
          ctx.globalAlpha = Math.min(a.glow, b.glow) * (1 - d / LINK) * 0.7;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      ctx.fillStyle = color;
      for (const s of stars) {
        const r = s.size * (1 + s.glow * 0.6);
        const c = r * 0.16;
        ctx.globalAlpha = Math.min(1, s.alpha + s.glow * 0.6);
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - r);
        ctx.quadraticCurveTo(s.x + c, s.y - c, s.x + r, s.y);
        ctx.quadraticCurveTo(s.x + c, s.y + c, s.x, s.y + r);
        ctx.quadraticCurveTo(s.x - c, s.y + c, s.x - r, s.y);
        ctx.quadraticCurveTo(s.x - c, s.y - c, s.x, s.y - r);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      for (const s of stars) s.glow = Math.max(0, s.glow - dt * 0.7);
      for (const r of ripples) {
        const before = r.radius;
        r.radius += SPEED * dt;
        for (const s of stars) {
          const d = Math.hypot(s.x - w / 2, s.y - h * 0.58);
          if (d >= before && d < r.radius) s.glow = Math.max(s.glow, r.strength);
        }
      }
      ripples = ripples.filter((r) => r.radius < Math.hypot(w, h));
      draw();
      frame = ripples.length || stars.some((s) => s.glow > 0) ? requestAnimationFrame(tick) : 0;
    };

    const wake = () => {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const onPointer = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      const x = e.clientX - box.left;
      const y = e.clientY - box.top;
      for (const s of stars) {
        const near = 1 - Math.hypot(s.x - x, s.y - y) / 150;
        if (near > s.glow) s.glow = near;
      }
      wake();
    };

    const observer = new ResizeObserver(layout);
    observer.observe(host);
    let intro = 0;
    if (!still) {
      pulseRef.current = (strength) => {
        if (ripples.length < 6) ripples.push({ radius: 0, strength });
        wake();
      };
      host.addEventListener("pointermove", onPointer);
      intro = window.setTimeout(() => pulseRef.current(1), 350);
    }

    return () => {
      observer.disconnect();
      host.removeEventListener("pointermove", onPointer);
      window.clearTimeout(intro);
      cancelAnimationFrame(frame);
      pulseRef.current = () => {};
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 size-full text-accent" />;
}
