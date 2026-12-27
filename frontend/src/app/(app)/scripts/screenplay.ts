import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

// A4, with room in the outer margin for scene numbers.
const width = 595,
  height = 842;
const columns = [
  [70, 455],
  [70, 455],
  [100, 395],
  [155, 285],
  [181, 233],
  [240, 285],
];
const ink = rgb(0.085, 0.12, 0.2),
  blue = rgb(0.14, 0.29, 0.78),
  muted = rgb(0.32, 0.38, 0.48),
  rule = rgb(0.82, 0.85, 0.91);
function wrap(text: string, limit: number) {
  const rows: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    if (line && Array.from(line + " " + word).length > limit) {
      rows.push(line);
      line = "";
    }
    const chars = Array.from(word);
    for (let i = 0; i < chars.length; i += limit) {
      if (i) {
        rows.push(line);
        line = "";
      }
      line += (line ? " " : "") + chars.slice(i, i + limit).join("");
    }
  }
  return [...rows, line];
}

export async function downloadScreenplay(
  title: string,
  author: string,
  lines: { kind: number; text: string }[],
  locale: "en" | "so" | "ar",
) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setAuthor(author);
  pdf.setCreator("SORES Script Studio");
  const font = await pdf.embedFont(StandardFonts.Courier);
  const bold = await pdf.embedFont(StandardFonts.CourierBold);
  const supported = new Set(font.getCharacterSet());
  let page = pdf.addPage([width, height]);
  async function draw(
    text: string,
    x: number,
    y: number,
    w: number,
    align: "left" | "right" | "center" = "left",
    size = 12,
    strong = false,
    color = ink,
  ) {
    if (!text) return;
    const face = strong ? bold : font;
    const offset = (length: number) =>
      x + (w - length) * (align === "center" ? 0.5 : align === "right" ? 1 : 0);
    if (Array.from(text).every((ch) => supported.has(ch.codePointAt(0)!))) {
      page.drawText(text, {
        font: face,
        color,
        size,
        x: offset(face.widthOfTextAtSize(text, size)),
        y,
      });
      return;
    }
    // Browser shaping preserves connected Arabic letters and other non-WinAnsi glyphs.
    const canvas = document.createElement("canvas");
    canvas.width = w * 4;
    canvas.height = size * 6;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(4, 4);
    ctx.font = (strong ? "bold " : "") + size + "px monospace";
    ctx.direction = /[\u0600-\u06ff]/.test(text) ? "rtl" : "ltr";
    ctx.textAlign =
      align === "center" ? "center" : ctx.direction === "rtl" ? "right" : align;
    ctx.fillText(
      text,
      ctx.textAlign === "center" ? w / 2 : ctx.textAlign === "right" ? w : 0,
      size,
      w,
    );
    const image = await pdf.embedPng(canvas.toDataURL());
    page.drawImage(image, { x, y: y - size / 2, width: w, height: size * 1.5 });
  }

  const sans = await pdf.embedFont(StandardFonts.HelveticaBold);
  function line(at: number) {
    page.drawLine({
      start: { x: 70, y: at },
      end: { x: 525, y: at },
      thickness: 0.7,
      color: rule,
    });
  }
  let y = height - 65;
  for (const row of wrap(title.trim().toUpperCase(), 35)) {
    await draw(row, 55, y, 485, "center", 22, true);
    y -= 26;
  }
  if (author.trim()) {
    const by = { so: "Waxaa qoray", en: "Written by", ar: "تأليف" }[locale];
    for (const row of wrap(by + " " + author.trim(), 62)) {
      await draw(row, 70, y, 455, "center", 11, false, muted);
      y -= 15;
    }
  }
  y += 3;
  line(y);
  page.drawRectangle({
    x: width / 2 - 19,
    y: y - 1.3,
    width: 38,
    height: 2.6,
    color: blue,
  });
  y -= 30;
  const blocks = lines
    .filter((l) => l.text.trim())
    .map(({ kind, text }) => {
      const [x, w] = columns[kind];
      const value =
        kind === 4
          ? "(" + text + ")"
          : [0, 2, 5].includes(kind)
            ? text.toUpperCase()
            : text;
      return { kind, x, w, rows: wrap(value, Math.floor(w / 7.2)) };
    });
  const bottom = 62,
    top = 778;
  const gap = (kind: number) => [20, 10, 14, 2, 2, 12][kind];
  const needed = blocks.reduce(
    (total, b, i) => total + b.rows.length * 15 + (i ? gap(b.kind) : 0),
    0,
  );
  // Tighten only drafts that are just over a single page.
  const scale = needed > 0 ? Math.min(1, (y - bottom + 14) / needed) : 1;
  const spacing = scale >= 0.86 ? scale : 1;
  const step = 15 * spacing;
  let scene = 0;
  function newPage() {
    page = pdf.addPage([width, height]);
    y = top;
  }
  for (const [i, { kind, x, w, rows }] of blocks.entries()) {
    const before = i ? gap(kind) * spacing : 0;
    let reserve = 0;
    if (kind === 0 || kind === 2 || kind === 4) {
      for (const next of blocks.slice(i + 1, i + 4)) {
        const cue = next.kind === 2 || next.kind === 4;
        reserve +=
          gap(next.kind) * spacing +
          step * (cue ? next.rows.length : Math.min(2, next.rows.length));
        if (!cue) break;
      }
    }
    const blockHeight = (rows.length - 1) * step + reserve;
    const keep = blockHeight <= top - bottom ? blockHeight : step;
    if (
      i &&
      y - before - keep < bottom &&
      (kind !== 3 || (blocks[i - 1].kind !== 2 && blocks[i - 1].kind !== 4))
    )
      newPage();
    else y -= before;
    if (y < bottom) newPage();
    if (kind === 0) {
      page.drawText(String(++scene).padStart(2, "0"), {
        x: 43,
        y: y + 1,
        size: 9,
        font: sans,
        color: blue,
      });
    }
    for (const row of rows) {
      if (y < bottom) newPage();
      await draw(
        row,
        x,
        y,
        w,
        kind === 5 ? "right" : kind === 2 || kind === 4 ? "center" : "left",
        12,
        kind === 0 || kind === 2,
        kind === 4 ? muted : ink,
      );
      y -= step;
    }
  }
  const pages = pdf.getPages();
  for (const [idx, sheet] of pages.entries()) {
    page = sheet;
    line(44);
    page.drawText("SORES   /   SCRIPT STUDIO", {
      x: 70,
      y: 27,
      font: sans,
      size: 8,
      color: muted,
    });
    await draw(
      idx + 1 + " / " + pages.length,
      440,
      27,
      85,
      "right",
      9,
      true,
      muted,
    );
  }
  const bytes = await pdf.save();
  const url = URL.createObjectURL(
    new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download =
    (title
      .trim()
      .replace(/[\\/:*?"<>|]/g, "-")
      .slice(0, 100) || "Script") + ".pdf";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
