"use client";

import type { Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";
import type { BootResult, PlsResult } from "@/lib/pls";

/*
 * SmartPLS-style path diagram of a finished PLS-SEM run. Drawing only: every number
 * (loadings, path coefficients, R², p values) comes from the existing run/bootstrap results.
 * Constructs sit in columns by their place in the structural model (sources on the left).
 */

const TEXT: Record<Locale, { title: string; hint: string; empty: string; r2: string }> = {
  en: { title: "SmartPLS Diagram", hint: "Ellipses: constructs (R² inside). Boxes: indicators with outer loadings. Arrows: path coefficients (β).", empty: "No constructs or paths to draw yet.", r2: "R²" },
  so: { title: "Jaantuska SmartPLS", hint: "Wareegyada: constructs (R² gudaha). Sanduuqyada: indicators iyo loadings. Fallaadhaha: path coefficients (β).", empty: "Weli ma jiraan constructs ama paths la sawiro.", r2: "R²" },
  ar: { title: "مخطط SmartPLS", hint: "الأشكال البيضاوية: المتغيرات الكامنة (R² بداخلها). المربعات: المؤشرات مع التحميلات. الأسهم: معاملات المسار (β).", empty: "لا توجد متغيرات أو مسارات للرسم بعد.", r2: "R²" },
};

const RX = 62;
const RY = 34;
const BOX_W = 132;
const BOX_H = 26;
const BOX_GAP = 8;
const COL_W = 330;
const SIDE = 280; // room for indicator boxes beside the first / last column (RX + 70 + BOX_W + margin)
const ROW_GAP = 40;
const TOP = 30;

const fmt = (v: number | null | undefined, d = 3) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toFixed(d));
const short = (s: string, n = 18) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Point on the ellipse edge around (cx, cy) in the direction of (tx, ty). */
function edge(cx: number, cy: number, tx: number, ty: number) {
  const dx = tx - cx;
  const dy = ty - cy;
  const k = 1 / Math.sqrt((dx / RX) ** 2 + (dy / RY) ** 2 || 1);
  return [cx + dx * k, cy + dy * k];
}

export function PlsDiagram({ result, boot, labelOf }: { result: PlsResult | null | undefined; boot: BootResult | null; labelOf: (id: string) => string }) {
  const { locale } = useLocale();
  const x = TEXT[locale] ?? TEXT.en;
  const constructs = result?.constructs ?? [];
  const paths = result?.paths ?? [];

  if (!constructs.length) {
    return (
      <section className="rounded-xl border border-dashed border-line bg-white p-8 text-center text-sm text-muted">
        <p className="font-medium text-primary">{x.title}</p>
        <p className="mt-1">{x.empty}</p>
      </section>
    );
  }

  // Layer = longest chain of arrows leading into a construct (capped, so a bad model cannot loop).
  const layer = new Map(constructs.map((c) => [c.id, 0]));
  for (let pass = 0; pass < constructs.length; pass++) {
    let moved = false;
    for (const p of paths) {
      const next = (layer.get(p.from) ?? 0) + 1;
      if (layer.has(p.to) && next > (layer.get(p.to) ?? 0) && next < constructs.length) {
        layer.set(p.to, next);
        moved = true;
      }
    }
    if (!moved) break;
  }
  const last = Math.max(0, ...layer.values());
  const side = (l: number) => (l === 0 ? "left" : l === last ? "right" : "top");

  // Height each construct needs for its indicators.
  const rowH = (n: number, s: string) =>
    s === "top" ? Math.ceil(n / 2) * (BOX_H + BOX_GAP) + RY * 2 + 30 : Math.max(RY * 2 + 20, n * (BOX_H + BOX_GAP));

  const columns: (typeof constructs)[] = Array.from({ length: last + 1 }, () => []);
  constructs.forEach((c) => columns[layer.get(c.id) ?? 0].push(c));
  const heights = columns.map((col) => col.reduce((h, c) => h + rowH(c.indicators.length, side(layer.get(c.id) ?? 0)) + ROW_GAP, -ROW_GAP));
  const H = Math.max(...heights, 120) + TOP * 2;
  const W = SIDE * 2 + Math.max(1, last) * COL_W;

  type Pos = { cx: number; cy: number; top: number; h: number };
  const pos = new Map<string, Pos>();
  columns.forEach((col, l) => {
    let y = TOP + (H - TOP * 2 - heights[l]) / 2;
    const cx = last === 0 ? W / 2 : SIDE + l * COL_W;
    for (const c of col) {
      const s = side(l);
      const h = rowH(c.indicators.length, s);
      pos.set(c.id, { cx, cy: s === "top" ? y + h - RY - 4 : y + h / 2, top: y, h });
      y += h + ROW_GAP;
    }
  });

  const bootIndex = new Map(paths.map((p, k) => [p, boot?.paths[k] ?? null]));

  return (
    <section aria-labelledby="pls-diagram-title" className="rounded-xl border border-line bg-white p-4 shadow-soft sm:p-5">
      <h4 id="pls-diagram-title" className="font-display text-lg">
        {x.title}
      </h4>
      <p className="mb-3 text-xs text-muted">{x.hint}</p>
      <div className="max-w-full overflow-x-auto rounded-lg border border-line bg-[#fbfcfe]" dir="ltr">
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="mx-auto block min-w-[560px] max-w-none" role="img" aria-label={x.title}>
          <defs>
            <marker id="pls-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="#475569" />
            </marker>
          </defs>

          {/* indicators (reflective: arrows point from the construct to its indicators) */}
          {constructs.map((c, j) => {
            const p = pos.get(c.id)!;
            const s = side(layer.get(c.id) ?? 0);
            return c.indicators.map((ind, k) => {
              let bx: number;
              let by: number;
              if (s === "top") {
                const perRow = 2;
                const row = Math.floor(k / perRow);
                const inRow = Math.min(perRow, c.indicators.length - row * perRow);
                const col = k % perRow;
                bx = p.cx - (inRow * BOX_W + (inRow - 1) * BOX_GAP) / 2 + col * (BOX_W + BOX_GAP);
                by = p.top + row * (BOX_H + BOX_GAP);
              } else {
                const total = c.indicators.length * (BOX_H + BOX_GAP) - BOX_GAP;
                by = p.cy - total / 2 + k * (BOX_H + BOX_GAP);
                bx = s === "left" ? p.cx - RX - 70 - BOX_W : p.cx + RX + 70;
              }
              const anchorX = s === "top" ? bx + BOX_W / 2 : s === "left" ? bx + BOX_W : bx;
              const anchorY = s === "top" ? by + BOX_H : by + BOX_H / 2;
              const [ex, ey] = edge(p.cx, p.cy, anchorX, anchorY);
              const label = labelOf(ind.id);
              const t = boot?.loadings[j]?.[k];
              return (
                <g key={`${c.id}-${ind.id}`}>
                  <line x1={ex} y1={ey} x2={anchorX} y2={anchorY} stroke="#94a3b8" strokeWidth={1.25} markerEnd="url(#pls-arrow)" />
                  <text x={(ex + anchorX) / 2} y={(ey + anchorY) / 2 - 3} textAnchor="middle" fontSize={10} fill="#334155" paintOrder="stroke" stroke="#fbfcfe" strokeWidth={3}>
                    {fmt(ind.loading)}
                  </text>
                  <rect x={bx} y={by} width={BOX_W} height={BOX_H} rx={4} fill="#fef9c3" stroke="#ca8a04" strokeWidth={1}>
                    <title>{`${label}: ${fmt(ind.loading)}${t?.p != null ? ` (p ${fmt(t.p)})` : ""}`}</title>
                  </rect>
                  <text x={bx + BOX_W / 2} y={by + BOX_H / 2 + 4} textAnchor="middle" fontSize={11} fill="#422006">
                    {short(label)}
                  </text>
                </g>
              );
            });
          })}

          {/* structural paths */}
          {paths.map((pth, k) => {
            const a = pos.get(pth.from);
            const b = pos.get(pth.to);
            if (!a || !b) return null;
            const [x1, y1] = edge(a.cx, a.cy, b.cx, b.cy);
            const [x2, y2] = edge(b.cx, b.cy, a.cx, a.cy);
            const st = bootIndex.get(pth);
            const text = `β ${fmt(pth.beta)}${st?.p != null ? ` (p ${fmt(st.p)})` : ""}`;
            return (
              <g key={k}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#475569" strokeWidth={1.75} markerEnd="url(#pls-arrow)" />
                <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 6} textAnchor="middle" fontSize={11} fontWeight={600} fill="#0f172a" paintOrder="stroke" stroke="#fbfcfe" strokeWidth={4}>
                  {text}
                </text>
              </g>
            );
          })}

          {/* constructs */}
          {constructs.map((c) => {
            const p = pos.get(c.id)!;
            return (
              <g key={c.id}>
                <ellipse cx={p.cx} cy={p.cy} rx={RX} ry={RY} fill="#dbeafe" stroke="#2563eb" strokeWidth={1.5}>
                  <title>{`${c.name}${c.r2 !== null ? ` · ${x.r2} ${fmt(c.r2)}` : ""}`}</title>
                </ellipse>
                <text x={p.cx} y={c.r2 !== null ? p.cy - 2 : p.cy + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill="#1e3a8a">
                  {short(c.name, 16)}
                </text>
                {c.r2 !== null && (
                  <text x={p.cx} y={p.cy + 14} textAnchor="middle" fontSize={10} fill="#1e40af">
                    {`${x.r2} ${fmt(c.r2)}`}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
