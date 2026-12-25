// Reference files for Zotero, Mendeley, EndNote and LaTeX.

import type { SavedPaper } from "@/lib/saved-papers";

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const tex = (s: string) => oneLine(s).replace(/\\/g, "\\textbackslash ").replace(/[{}]/g, "").replace(/([&%$#_])/g, "\\$1");

export function toBibtex(papers: SavedPaper[]) {
  return papers
    .map((p) => {
      const fields: [string, string][] = [
        ["title", `{${tex(p.title)}}`], // inner braces keep the capitals
        ["author", p.all_authors.map(tex).join(" and ")],
        ["year", p.year ? String(p.year) : ""],
        ["journal", tex(p.venue)],
        ["doi", oneLine(p.doi).replace(/[{}]/g, "")],
        ["url", oneLine(p.url).replace(/[{}]/g, "")],
      ];
      const body = fields.filter(([, v]) => v).map(([k, v]) => `  ${k} = {${v}}`).join(",\n");
      return `@${p.venue ? "article" : "misc"}{${p.id},\n${body}\n}`;
    })
    .join("\n\n");
}

export function toRis(papers: SavedPaper[]) {
  return papers
    .map((p) =>
      [
        ["TY", p.venue ? "JOUR" : "GEN"],
        ["TI", p.title],
        ...p.all_authors.map((a) => ["AU", a]),
        ["PY", p.year ? String(p.year) : ""],
        ["JO", p.venue],
        ["DO", p.doi],
        ["UR", p.url],
        ["AB", p.abstract],
      ]
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}  - ${oneLine(v)}`)
        .concat("ER  - ")
        .join("\r\n"),
    )
    .join("\r\n\r\n");
}
