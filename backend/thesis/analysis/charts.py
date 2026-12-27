"""
Charts for Chapter Four (research.md R8): SVG for the web and a small pure-Python PNG (zlib + struct)
for the Word file. No native libraries.

* Frequencies with more than four answers: a horizontal bar chart in one colour, each bar labelled
  with its count and percent (one series needs no legend).
* Four answers or fewer: a pie in the reference categorical colours, in fixed order, with a 2px white
  gap between slices and a legend that names every slice with its percent.
* The PNG cannot draw letters without a font, so it numbers the categories (1, 2, 3 ...) and shows the
  values; the caption and the table next to the chart give the names. The SVG shows the names.
"""

import math
import struct
import zlib
from xml.sax.saxutils import escape

SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]
BAR = SERIES[0]
TEXT, MUTED, GRID, SURFACE = "#191919", "#666666", "#e5e5e5", "#ffffff"


def _x(text):
    return escape(str(text))


def _value(item):
    return f"{item['value']} ({item.get('percent', 0):.1f}%)"


# ------------------------------------------------------------------ SVG
def svg(fig, width=640):
    if fig["kind"] == "pie":
        return _svg_pie(fig, width)
    return _svg_bar(fig, width)


def _svg_bar(fig, width):
    series = fig["series"]
    label_w, value_w, row, top = 190, 110, 34, 12
    plot_w = width - label_w - value_w - 16
    height = top * 2 + row * len(series)
    peak = max((s["value"] for s in series), default=1) or 1
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" '
             f'role="img" aria-label="{_x(fig["title"])}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" '
             f'font-size="13"><rect width="100%" height="100%" fill="{SURFACE}"/>',
             f'<line x1="{label_w}" y1="{top - 4}" x2="{label_w}" y2="{height - top + 4}" stroke="{GRID}"/>']
    for i, s in enumerate(series):
        y = top + i * row
        w = max(2.0, plot_w * s["value"] / peak)
        label = str(s["label"])
        short = label if len(label) <= 28 else label[:27] + "…"
        parts.append(f'<text x="{label_w - 8}" y="{y + row / 2 + 4:.1f}" text-anchor="end" fill="{TEXT}">'
                     f'<title>{_x(label)}</title>{_x(short)}</text>')
        parts.append(f'<path d="M{label_w} {y + 8} h{w - 4:.1f} a4 4 0 0 1 4 4 v{row - 24} a4 4 0 0 1 -4 4 h-{w - 4:.1f} z" '
                     f'fill="{BAR}"><title>{_x(label)}: {_x(_value(s))}</title></path>')
        parts.append(f'<text x="{label_w + w + 6:.1f}" y="{y + row / 2 + 4:.1f}" fill="{MUTED}">{_x(_value(s))}</text>')
    parts.append("</svg>")
    return "".join(parts)


def _slices(series):
    total = sum(s["value"] for s in series) or 1
    start = -math.pi / 2
    for i, s in enumerate(series):
        sweep = 2 * math.pi * s["value"] / total
        yield i, s, start, start + sweep
        start += sweep


def _svg_pie(fig, width):
    series = fig["series"]
    r, cx, cy = 110, 130, 130
    height = max(260, 40 + 28 * len(series))
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" '
             f'role="img" aria-label="{_x(fig["title"])}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" '
             f'font-size="13"><rect width="100%" height="100%" fill="{SURFACE}"/>']
    for i, s, a0, a1 in _slices(series):
        color = SERIES[i % len(SERIES)]
        tip = f"<title>{_x(s['label'])}: {_x(_value(s))}</title>"
        if a1 - a0 >= 2 * math.pi - 1e-9:
            parts.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{color}">{tip}</circle>')
            continue
        if a1 - a0 <= 0:
            continue
        x0, y0 = cx + r * math.cos(a0), cy + r * math.sin(a0)
        x1, y1 = cx + r * math.cos(a1), cy + r * math.sin(a1)
        large = 1 if a1 - a0 > math.pi else 0
        parts.append(f'<path d="M{cx} {cy} L{x0:.2f} {y0:.2f} A{r} {r} 0 {large} 1 {x1:.2f} {y1:.2f} Z" fill="{color}" '
                     f'stroke="{SURFACE}" stroke-width="2" stroke-linejoin="round">{tip}</path>')
    lx = cx + r + 40
    for i, s in enumerate(series):
        y = 30 + i * 28
        label = str(s["label"])
        short = label if len(label) <= 34 else label[:33] + "…"
        parts.append(f'<rect x="{lx}" y="{y - 11}" width="14" height="14" rx="3" fill="{SERIES[i % len(SERIES)]}"/>')
        parts.append(f'<text x="{lx + 22}" y="{y + 1}" fill="{TEXT}"><title>{_x(label)}</title>{_x(short)}</text>')
        parts.append(f'<text x="{width - 12}" y="{y + 1}" text-anchor="end" fill="{MUTED}">{_x(_value(s))}</text>')
    parts.append("</svg>")
    return "".join(parts)


# ------------------------------------------------------------------ PNG
GLYPHS = {  # 3x5 pixel digits and signs
    "0": "111101101101111", "1": "010110010010111", "2": "111001111100111", "3": "111001111001111",
    "4": "101101111001001", "5": "111100111001111", "6": "111100111101111", "7": "111001001001001",
    "8": "111101111101111", "9": "111101111001111", ".": "000000000000010", "%": "101001010100101",
    "(": "010100100100010", ")": "010001001001010", " ": "000000000000000", "=": "000111000111000",
}


def _rgb(hexcolor):
    h = hexcolor.lstrip("#")
    return bytes(int(h[i:i + 2], 16) for i in (0, 2, 4))


class Canvas:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.px = bytearray(_rgb(SURFACE) * (w * h))

    def rect(self, x0, y0, x1, y1, color):
        c = _rgb(color)
        x0, x1 = max(0, int(x0)), min(self.w, int(x1))
        for y in range(max(0, int(y0)), min(self.h, int(y1))):
            i = (y * self.w + x0) * 3
            self.px[i:i + (x1 - x0) * 3] = c * (x1 - x0)

    def text(self, x, y, text, color=TEXT, scale=3):
        c = _rgb(color)
        for ch in str(text):
            glyph = GLYPHS.get(ch)
            if glyph is None:
                x += 4 * scale
                continue
            for gy in range(5):
                for gx in range(3):
                    if glyph[gy * 3 + gx] == "1":
                        for sy in range(scale):
                            for sx in range(scale):
                                px, py = x + gx * scale + sx, y + gy * scale + sy
                                if 0 <= px < self.w and 0 <= py < self.h:
                                    i = (py * self.w + px) * 3
                                    self.px[i:i + 3] = c
            x += 4 * scale
        return x

    def png(self):
        raw = b"".join(b"\x00" + bytes(self.px[y * self.w * 3:(y + 1) * self.w * 3]) for y in range(self.h))

        def chunk(kind, payload):
            return struct.pack(">I", len(payload)) + kind + payload + struct.pack(">I", zlib.crc32(kind + payload) & 0xffffffff)

        return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", self.w, self.h, 8, 2, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def png(fig):
    if fig["kind"] == "pie":
        return _png_pie(fig)
    return _png_bar(fig)


def _png_bar(fig):
    series = fig["series"]
    width, row, top, left, right = 900, 46, 20, 70, 260
    height = top * 2 + row * len(series)
    c = Canvas(width, height)
    peak = max((s["value"] for s in series), default=1) or 1
    plot = width - left - right
    c.rect(left - 2, top - 6, left, height - top + 6, GRID)
    for i, s in enumerate(series):
        y = top + i * row
        c.text(18, y + 15, str(i + 1), MUTED)
        w = max(3, int(plot * s["value"] / peak))
        c.rect(left, y + 8, left + w, y + row - 8, BAR)
        c.text(left + w + 12, y + 15, _value(s), TEXT)
    return c.png()


def _png_pie(fig):
    series = fig["series"]
    width, height, r = 900, max(420, 60 + 50 * len(series)), 180
    cx, cy = 220, height // 2
    c = Canvas(width, height)
    slices = list(_slices(series))
    colors = [_rgb(SERIES[i % len(SERIES)]) for i in range(len(series))]
    gap = _rgb(SURFACE)
    for y in range(cy - r, cy + r + 1):
        for x in range(cx - r, cx + r + 1):
            dx, dy = x - cx, y - cy
            d2 = dx * dx + dy * dy
            if d2 > r * r:
                continue
            a = math.atan2(dy, dx)
            if a < -math.pi / 2:
                a += 2 * math.pi
            color = None
            for i, _, a0, a1 in slices:
                if a0 <= a < a1:
                    dist = math.sqrt(d2)
                    near = min(abs(a - a0), abs(a1 - a)) * dist
                    color = gap if (near < 1.5 and len([s for s in slices if s[3] > s[2]]) > 1) else colors[i]
                    break
            if color is not None:
                p = (y * width + x) * 3
                c.px[p:p + 3] = color
    lx = cx + r + 80
    for i, s in enumerate(series):
        y = 60 + i * 50
        c.rect(lx, y, lx + 26, y + 26, SERIES[i % len(SERIES)])
        c.text(lx + 42, y + 5, f"{i + 1} = {_value(s)}", TEXT)
    return c.png()
