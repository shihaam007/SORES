"use client";

import { useState } from "react";
import { CopyIcon } from "@/components/icons";
import type { FormsText } from "@/lib/forms-text";

/**
 * Summary-card charts: a multi-colour pie for single-choice questions, and "Copy chart",
 * which draws the card's chart as a PNG and puts it on the clipboard.
 *
 * Colour order is blue, red, yellow, green, purple, orange. Red and green never sit next to
 * each other (they look alike with red-green colour blindness), and every slice also has a
 * % label and a legend row, so colour is never the only cue. Colour follows the option, not
 * its rank, so an option keeps its colour as counts change.
 */
export const PIE_COLORS = ["#4285F4", "#DB4437", "#F4B400", "#0F9D58", "#AB47BC", "#FF7043"];
const ACCENT = "#1a49e0";

type Item = { label: string; count: number };

/** Dark text on light slices (yellow), white text on the others. */
function inkOn(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#202124" : "#ffffff";
}

const pctOf = (n: number, base: number) => (base ? Math.round((n / base) * 100) : 0);

/** Angles (radians, from 12 o'clock, clockwise) of each non-empty slice. */
function slices(items: Item[]) {
  const total = items.reduce((n, i) => n + i.count, 0) || 1;
  let a = 0;
  return items.map((it, i) => {
    const start = a;
    a += (it.count / total) * Math.PI * 2;
    return { ...it, index: i, start, end: a };
  });
}

export function PieChart({ items, base }: { items: Item[]; base: number }) {
  const R = 96;
  const C = 100;
  const parts = slices(items).filter((s) => s.count > 0);
  const point = (angle: number, r: number) => [C + r * Math.sin(angle), C - r * Math.cos(angle)];
  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
      <svg
        viewBox="0 0 200 200"
        className="size-48 shrink-0 sm:size-52"
        role="img"
        aria-label={items.map((i) => `${i.label}: ${i.count} (${pctOf(i.count, base)}%)`).join(", ")}
      >
        {parts.length === 1 ? (
          <circle cx={C} cy={C} r={R} fill={PIE_COLORS[parts[0].index]}>
            <title>{`${parts[0].label}: ${parts[0].count} (100%)`}</title>
          </circle>
        ) : (
          parts.map((s) => {
            const [x1, y1] = point(s.start, R);
            const [x2, y2] = point(s.end, R);
            const large = s.end - s.start > Math.PI ? 1 : 0;
            return (
              <path
                key={s.index}
                d={`M${C} ${C} L${x1} ${y1} A${R} ${R} 0 ${large} 1 ${x2} ${y2} Z`}
                fill={PIE_COLORS[s.index]}
                stroke="#fff"
                strokeWidth={2}
                strokeLinejoin="round"
                className="transition-opacity hover:opacity-85"
              >
                <title>{`${s.label}: ${s.count} (${pctOf(s.count, base)}%)`}</title>
              </path>
            );
          })
        )}
        {parts.map((s) => {
          const p = pctOf(s.count, base);
          if (p < 5) return null; // too thin for a label; the legend carries it
          const [x, y] = parts.length === 1 ? [C, C] : point((s.start + s.end) / 2, R * 0.62);
          return (
            <text key={s.index} x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="600" fill={inkOn(PIE_COLORS[s.index])} pointerEvents="none">
              {p}%
            </text>
          );
        })}
      </svg>
      <ul className="w-full min-w-0 space-y-2.5 text-sm sm:flex-1">
        {items.map((it, i) => (
          <li key={i} className="flex items-start gap-2.5">
            <span className="mt-1 size-3 shrink-0 rounded-full" style={{ background: PIE_COLORS[i] }} aria-hidden />
            <span className="min-w-0 flex-1 break-words whitespace-pre-line" dir="auto">
              {it.label}
            </span>
            <span className="shrink-0 tabular-nums text-primary">
              {it.count}
              <span className="ms-1.5 text-muted">({pctOf(it.count, base)}%)</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------- copy as image

export type ChartSpec = {
  title: string;
  subtitle: string;
  base: number;
} & (
  | { kind: "pie" | "bars" | "columns"; items: Item[] }
  | { kind: "grid"; columns: string[]; rows: { label: string; counts: number[] }[] }
);

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  for (const para of (text || " ").split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      // A single word longer than the width is broken by characters.
      let piece = "";
      for (const ch of word) {
        if (ctx.measureText(piece + ch).width > width && piece) {
          lines.push(piece);
          piece = "";
        }
        piece += ch;
      }
      line = piece;
    }
    lines.push(line);
  }
  return lines;
}

function mix(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => Math.round(255 + (((n >> shift) & 255) - 255) * amount);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

/** Draws the chart on a white PNG (2x for sharp text) and returns it. */
export async function chartImage(spec: ChartSpec): Promise<Blob> {
  const W = 760;
  const PAD = 28;
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = 4000 * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  const family = getComputedStyle(document.body).fontFamily || "sans-serif";
  const font = (size: number, weight = 400) => (ctx.font = `${weight} ${size}px ${family}`);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, 4000);
  ctx.textBaseline = "top";

  let y = PAD;
  font(18, 600);
  ctx.fillStyle = "#202124";
  for (const l of wrap(ctx, spec.title, W - PAD * 2)) {
    ctx.fillText(l, PAD, y);
    y += 24;
  }
  font(13);
  ctx.fillStyle = "#5f6368";
  ctx.fillText(spec.subtitle, PAD, y + 2);
  y += 34;

  const pct = (n: number) => `${pctOf(n, spec.base)}%`;

  if (spec.kind === "pie") {
    const R = 110;
    const cx = PAD + R;
    const cy = y + R + 4;
    const parts = slices(spec.items).filter((s) => s.count > 0);
    for (const s of parts) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R, s.start - Math.PI / 2, s.end - Math.PI / 2);
      ctx.closePath();
      ctx.fillStyle = PIE_COLORS[s.index];
      ctx.fill();
      if (parts.length > 1) {
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    font(13, 600);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const s of parts) {
      if (pctOf(s.count, spec.base) < 5) continue;
      const mid = (s.start + s.end) / 2;
      const [x, yy] = parts.length === 1 ? [cx, cy] : [cx + R * 0.62 * Math.sin(mid), cy - R * 0.62 * Math.cos(mid)];
      ctx.fillStyle = inkOn(PIE_COLORS[s.index]);
      ctx.fillText(pct(s.count), x, yy);
    }
    ctx.textAlign = "start";
    ctx.textBaseline = "top";
    // legend on the right, full labels wrapped
    const lx = PAD + R * 2 + 36;
    const valueW = 90;
    let ly = y + 6;
    font(14);
    spec.items.forEach((it, i) => {
      ctx.fillStyle = PIE_COLORS[i];
      ctx.beginPath();
      ctx.arc(lx + 6, ly + 8, 6, 0, Math.PI * 2);
      ctx.fill();
      const lines = wrap(ctx, it.label, W - PAD - lx - 22 - valueW);
      ctx.fillStyle = "#202124";
      lines.forEach((l, k) => ctx.fillText(l, lx + 22, ly + k * 19));
      ctx.textAlign = "end";
      ctx.fillText(`${it.count} (${pct(it.count)})`, W - PAD, ly);
      ctx.textAlign = "start";
      ly += lines.length * 19 + 10;
    });
    y = Math.max(cy + R, ly) + PAD;
  } else if (spec.kind === "bars") {
    const labelW = 230;
    const barX = PAD + labelW + 16;
    const barMax = W - PAD - barX - 80;
    const max = Math.max(1, ...spec.items.map((i) => i.count));
    font(14);
    for (const it of spec.items) {
      const lines = wrap(ctx, it.label, labelW);
      const h = Math.max(24, lines.length * 19);
      ctx.fillStyle = "#202124";
      lines.forEach((l, k) => ctx.fillText(l, PAD, y + k * 19 + 2));
      const bw = it.count ? Math.max(3, (it.count / max) * barMax) : 0;
      ctx.fillStyle = ACCENT;
      ctx.beginPath();
      ctx.roundRect(barX, y, bw, 22, [0, 4, 4, 0]);
      ctx.fill();
      ctx.fillStyle = "#202124";
      ctx.fillText(`${it.count} (${pct(it.count)})`, barX + bw + 8, y + 3);
      y += h + 10;
    }
    y += PAD - 10;
  } else if (spec.kind === "columns") {
    const H = 180;
    const max = Math.max(1, ...spec.items.map((i) => i.count));
    const slot = (W - PAD * 2) / spec.items.length;
    const bw = Math.min(40, slot * 0.6);
    const base = y + H + 20;
    font(13);
    ctx.textAlign = "center";
    spec.items.forEach((it, i) => {
      const x = PAD + slot * i + slot / 2;
      const h = (it.count / max) * H;
      ctx.fillStyle = ACCENT;
      ctx.beginPath();
      ctx.roundRect(x - bw / 2, base - h, bw, h, [4, 4, 0, 0]);
      ctx.fill();
      ctx.fillStyle = "#202124";
      ctx.fillText(`${it.count}`, x, base - h - 18);
      ctx.fillStyle = "#5f6368";
      ctx.fillText(it.label, x, base + 8);
    });
    ctx.textAlign = "start";
    ctx.strokeStyle = "#dadce0";
    ctx.beginPath();
    ctx.moveTo(PAD, base + 0.5);
    ctx.lineTo(W - PAD, base + 0.5);
    ctx.stroke();
    y = base + 30 + PAD;
  } else if (spec.kind === "grid") {
    const rowW = 200;
    const colW = (W - PAD * 2 - rowW) / Math.max(1, spec.columns.length);
    const max = Math.max(1, ...spec.rows.flatMap((r) => r.counts));
    font(13);
    const heads = spec.columns.map((c) => wrap(ctx, c, colW - 8));
    const headH = Math.max(...heads.map((h) => h.length)) * 17 + 8;
    ctx.fillStyle = "#5f6368";
    ctx.textAlign = "center";
    heads.forEach((lines, i) => lines.forEach((l, k) => ctx.fillText(l, PAD + rowW + colW * i + colW / 2, y + k * 17)));
    y += headH;
    for (const r of spec.rows) {
      ctx.textAlign = "start";
      const lines = wrap(ctx, r.label, rowW - 12);
      const h = Math.max(32, lines.length * 17 + 10);
      ctx.fillStyle = "#202124";
      lines.forEach((l, k) => ctx.fillText(l, PAD, y + 8 + k * 17));
      ctx.textAlign = "center";
      r.counts.forEach((n, i) => {
        const share = n / max;
        ctx.fillStyle = mix(ACCENT, 0.08 + share * 0.82);
        ctx.fillRect(PAD + rowW + colW * i + 1, y + 1, colW - 2, h - 2);
        ctx.fillStyle = share > 0.55 ? "#fff" : "#202124";
        ctx.fillText(String(n), PAD + rowW + colW * i + colW / 2, y + h / 2 - 7);
      });
      y += h;
    }
    ctx.textAlign = "start";
    y += PAD;
  }

  const out = document.createElement("canvas");
  out.width = W * scale;
  out.height = Math.ceil(y * scale);
  out.getContext("2d")!.drawImage(canvas, 0, 0);
  return new Promise((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/png"));
}

/** "Copy chart": PNG to the clipboard, or a PNG download where the browser can't copy images. */
export function CopyChartButton({ spec, t }: { spec: ChartSpec; t: FormsText }) {
  const [state, setState] = useState<"idle" | "copied" | "saved" | "error">("idle");

  async function copy() {
    const image = chartImage(spec); // started inside the click, as Safari requires
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error("no clipboard");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": image })]);
      setState("copied");
    } catch {
      try {
        const url = URL.createObjectURL(await image);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${spec.title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "chart"}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setState("saved");
      } catch {
        setState("error");
      }
    }
    setTimeout(() => setState("idle"), 2500);
  }

  const label = state === "copied" ? t.results.copied : state === "saved" ? t.results.savedImage : state === "error" ? t.common.error : t.results.copyChart;
  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
    >
      <CopyIcon className="size-3.5" />
      <span aria-live="polite">{label}</span>
    </button>
  );
}
