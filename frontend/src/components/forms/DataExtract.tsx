"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronDownIcon, DownloadIcon } from "@/components/icons";
import { Button } from "@/components/ui";
import { exportCsv, exportSpss, exportText, type FormDetail, type FormResults } from "@/lib/forms-api";
import type { FormsText } from "@/lib/forms-text";
import type { Locale } from "@/lib/i18n";
import { frequencyTable } from "./SpssTables";

/*
 * One "Data Extract" menu for every download of a form. Nothing is recalculated here:
 * - Coded data / codebook / responses come from the existing export endpoints.
 * - Frequency tables use frequencyTable() from SpssTables.
 * - PLS-SEM uses the report PlsSem builds for its own run (constructs + structural paths only).
 * The workbook is an Excel XML Spreadsheet (.xls): several sheets, no extra package.
 */

const DX_TEXT = {
  en: {
    button: "Data Extract",
    workbook: "Excel workbook",
    workbookHint: "Summary, responses, coded data, codebook, frequency tables",
    responses: "Responses (CSV)",
    coded: "Coded data (CSV)",
    codebook: "Codebook (JSON)",
    pls: "PLS-SEM (constructs & paths)",
    plsMissing: "Run PLS-SEM in the SmartPLS Diagram tab first",
    sheets: { summary: "Summary", responses: "Responses", coded: "Coded Data", codebook: "Codebook", frequencies: "Frequency Tables" },
    summary: { form: "Form", responses: "Responses", views: "Link opens", generated: "Generated", question: "Question", type: "Type", answered: "Answered", skipped: "Skipped" },
    codebookHead: ["Variable", "Label", "Type", "Measure", "Values", "Missing values"],
    noFrequencies: "No choice questions.",
  },
  so: {
    button: "Soo saar xogta",
    workbook: "Buug Excel ah",
    workbookHint: "Kooban, jawaabaha, xogta koodhka, codebook, jadwallada soo noqnoqoshada",
    responses: "Jawaabaha (CSV)",
    coded: "Xogta koodhka (CSV)",
    codebook: "Codebook (JSON)",
    pls: "PLS-SEM (constructs & paths)",
    plsMissing: "Marka hore PLS-SEM ku orod tab-ka Jaantuska SmartPLS",
    sheets: { summary: "Kooban", responses: "Jawaabaha", coded: "Xogta Koodhka", codebook: "Codebook", frequencies: "Soo noqnoqosho" },
    summary: { form: "Foom", responses: "Jawaabaha", views: "Furitaanka linkiga", generated: "La sameeyay", question: "Su'aal", type: "Nooc", answered: "La jawaabay", skipped: "La booday" },
    codebookHead: ["Doorsoome", "Calaamad", "Nooc", "Cabbir", "Qiimayaal", "Qiimayaal maqan"],
    noFrequencies: "Su'aalo doorasho ah ma jiraan.",
  },
  ar: {
    button: "استخراج البيانات",
    workbook: "مصنف Excel",
    workbookHint: "الملخص، الردود، البيانات المرمّزة، دليل الترميز، جداول التكرار",
    responses: "الردود (CSV)",
    coded: "البيانات المرمّزة (CSV)",
    codebook: "دليل الترميز (JSON)",
    pls: "PLS-SEM (المتغيرات والمسارات)",
    plsMissing: "شغّل PLS-SEM في تبويب مخطط SmartPLS أولاً",
    sheets: { summary: "الملخص", responses: "الردود", coded: "البيانات المرمزة", codebook: "دليل الترميز", frequencies: "جداول التكرار" },
    summary: { form: "النموذج", responses: "الردود", views: "مرات فتح الرابط", generated: "تاريخ الإنشاء", question: "السؤال", type: "النوع", answered: "أجاب", skipped: "تخطّى" },
    codebookHead: ["المتغير", "التسمية", "النوع", "القياس", "القيم", "القيم المفقودة"],
    noFrequencies: "لا توجد أسئلة اختيار.",
  },
} satisfies Record<Locale, unknown>;

// ------------------------------------------------------------------ latest PLS-SEM report (set by PlsSem)

type PlsBuild = () => unknown;
const plsReports = new Map<string, PlsBuild>();
const listeners = new Set<() => void>();

/** Called by PlsSem after each run; the report itself is built only when downloaded. */
export function publishPls(formId: string, build: PlsBuild) {
  const had = plsReports.has(formId);
  plsReports.set(formId, build);
  if (!had) listeners.forEach((l) => l());
}

function usePls(formId: string) {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => plsReports.has(formId),
    () => false,
  );
}

// ------------------------------------------------------------------ workbook helpers

type Cell = string | number | null | undefined;
type Sheet = { name: string; rows: Cell[][]; bold?: Set<number> };

/** CSV text (RFC 4180, optional BOM) into rows. */
function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^\ufeff/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      out.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    out.push(row);
  }
  return out;
}

const xml = (v: string) =>
  v
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function cellXml(v: Cell, bold: boolean) {
  const style = bold ? ' ss:StyleID="h"' : "";
  if (v === null || v === undefined || v === "") return `<Cell${style}/>`;
  const isNum = typeof v === "number" || /^-?\d+(\.\d+)?$/.test(v);
  return `<Cell${style}><Data ss:Type="${isNum ? "Number" : "String"}">${xml(String(v))}</Data></Cell>`;
}

function workbookXml(sheets: Sheet[]) {
  const used = new Set<string>();
  const body = sheets
    .map((sh) => {
      let name = sh.name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31) || "Sheet";
      while (used.has(name)) name = `${name.slice(0, 28)} ${used.size}`;
      used.add(name);
      const rows = sh.rows.map((r, i) => `<Row>${r.map((c) => cellXml(c, !!sh.bold?.has(i))).join("")}</Row>`).join("\n");
      return `<Worksheet ss:Name="${xml(name)}"><Table>\n${rows}\n</Table></Worksheet>`;
    })
    .join("\n");
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n' +
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n' +
    '<Styles><Style ss:ID="h"><Font ss:Bold="1"/></Style></Styles>\n' +
    body +
    "\n</Workbook>"
  );
}

function save(text: string, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const baseName = (title: string) => title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "form";

interface CodebookVar {
  name?: string;
  label?: string;
  type?: string;
  measure?: string;
  values?: Record<string, string>;
  missing_values?: unknown[];
}

// ------------------------------------------------------------------ menu

type Kind = "workbook" | "responses" | "coded" | "codebook" | "pls";

export function DataExtract({ form, results, t, locale, onError }: { form: FormDetail; results: FormResults; t: FormsText; locale: Locale; onError: (message: string) => void }) {
  const x = DX_TEXT[locale];
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<Kind | null>(null);
  const hasPls = usePls(form.id);
  const box = useRef<HTMLDivElement>(null);
  const noData = !results.total;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  async function workbook() {
    // Same plan rule as the server Excel export, then the data from the existing exports.
    await exportText(form.id, "excel");
    const [responsesCsv, codedCsv, codebookJson] = await Promise.all([exportText(form.id, "csv"), exportText(form.id, "spss"), exportText(form.id, "codebook")]);

    const sm = x.summary;
    const summary: Sheet = { name: x.sheets.summary, rows: [], bold: new Set() };
    summary.rows.push([sm.form, form.title], [sm.responses, results.total], [sm.views, results.views ?? 0], [sm.generated, new Date().toLocaleString()], []);
    summary.bold!.add(summary.rows.length);
    summary.rows.push([sm.question, sm.type, sm.answered, sm.skipped]);
    for (const q of results.questions) summary.rows.push([q.label || t.common.untitledQuestion, q.type, q.answered, Math.max(0, results.total - q.answered)]);

    let vars: CodebookVar[] = [];
    try {
      const parsed = JSON.parse(codebookJson);
      vars = Array.isArray(parsed?.variables) ? parsed.variables : [];
    } catch {
      /* an unreadable codebook leaves that sheet with its header only */
    }
    const codebook: Sheet = {
      name: x.sheets.codebook,
      bold: new Set([0]),
      rows: [
        x.codebookHead,
        ...vars.map((v) => [
          v.name,
          v.label,
          v.type,
          v.measure,
          v.values ? Object.entries(v.values).map(([k, l]) => `${k} = ${l}`).join("; ") : "",
          (v.missing_values ?? []).join(", "),
        ]),
      ],
    };

    const freq: Sheet = { name: x.sheets.frequencies, rows: [], bold: new Set() };
    const choiceQs = results.questions.filter((q) => q.choices && q.choices.length);
    if (!choiceQs.length) freq.rows.push([x.noFrequencies]);
    for (const q of choiceQs) {
      const f = frequencyTable(q, results.total, t);
      freq.bold!.add(freq.rows.length);
      freq.rows.push([q.label || t.common.untitledQuestion]);
      freq.bold!.add(freq.rows.length);
      freq.rows.push(f.head, ...f.body);
      freq.bold!.add(freq.rows.length);
      freq.rows.push(f.foot, []);
    }

    const sheets: Sheet[] = [
      summary,
      { name: x.sheets.responses, rows: parseCsv(responsesCsv), bold: new Set([0]) },
      { name: x.sheets.coded, rows: parseCsv(codedCsv), bold: new Set([0]) },
      codebook,
      freq,
    ];
    save(workbookXml(sheets), "application/vnd.ms-excel", `${baseName(form.title)} - data.xls`);
  }

  function pls() {
    const build = plsReports.get(form.id);
    if (!build) return;
    save(JSON.stringify(build(), null, 2), "application/json", `${baseName(form.title)} - pls-sem.json`);
  }

  async function run(kind: Kind) {
    setBusy(kind);
    try {
      if (kind === "workbook") await workbook();
      else if (kind === "responses") await exportCsv(form.id, form.title);
      else if (kind === "coded") await exportSpss(form.id, form.title, "csv");
      else if (kind === "codebook") await exportSpss(form.id, form.title, "codebook");
      else pls();
      setOpen(false);
    } catch (e) {
      onError(e instanceof Error ? e.message : t.common.error);
    } finally {
      setBusy(null);
    }
  }

  const items: { kind: Kind; label: string; hint?: string; off?: boolean }[] = [
    { kind: "workbook", label: x.workbook, hint: x.workbookHint },
    { kind: "responses", label: x.responses },
    { kind: "coded", label: x.coded },
    { kind: "codebook", label: x.codebook },
    { kind: "pls", label: x.pls, hint: hasPls ? undefined : x.plsMissing, off: !hasPls },
  ];

  return (
    <div ref={box} className="relative">
      <Button onClick={() => setOpen((o) => !o)} disabled={noData || busy !== null} aria-haspopup="menu" aria-expanded={open}>
        <DownloadIcon className="size-4" />
        {busy ? t.common.loading : x.button}
        <ChevronDownIcon className="size-4" />
      </Button>
      {open && (
        <div role="menu" className="absolute end-0 top-full z-20 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-white p-1.5 shadow-soft">
          {items.map((it) => (
            <button
              key={it.kind}
              type="button"
              role="menuitem"
              disabled={it.off || busy !== null}
              onClick={() => run(it.kind)}
              className="block w-full rounded-lg px-3 py-2 text-start text-sm hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
            >
              <span className="block font-medium text-primary">{busy === it.kind ? t.common.loading : it.label}</span>
              {it.hint && <span className="block text-xs text-muted">{it.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
