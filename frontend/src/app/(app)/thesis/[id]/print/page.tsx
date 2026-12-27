"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { workError } from "@/components/thesis/work";
import { Button, ErrorNote } from "@/components/ui";
import { useLocale } from "@/lib/locale";
import { thesisWorkApi, type PrintBlock, type PrintDocument, type PrintList, type PrintPage, type PrintRun } from "@/lib/thesis-api";
import { WORK_TEXT } from "@/lib/thesis-text";

/** /thesis/[id]/print?kind=proposal|book: the approved chapters laid out for the browser's "Save as PDF". */
export default function ThesisPrintPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white/60" aria-busy="true" />}>
      <PrintView />
    </Suspense>
  );
}

function PrintView() {
  const { id } = useParams<{ id: string }>();
  const kind = useSearchParams().get("kind") === "book" ? "book" : "proposal";
  const { locale } = useLocale();
  const tx = WORK_TEXT[locale];
  const [doc, setDoc] = useState<PrintDocument | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    thesisWorkApi
      .print(id, kind)
      .then((d) => alive && setDoc(d))
      .catch((e) => alive && setError(workError(e, tx)));
    return () => {
      alive = false;
    };
  }, [id, kind, tx]);

  if (error) return <ErrorNote message={error} />;
  if (!doc) return <div className="h-96 animate-pulse rounded-2xl bg-white/60" aria-busy="true" />;

  const f = doc.format ?? {};
  const font = typeof f.font === "string" && f.font ? f.font : "Times New Roman";
  const size = Number(f.font_size) || 12;
  const line = Number(f.line_spacing) || 1.5;
  const margin = typeof f.margins === "string" && /^\d+(\.\d+)?(cm|mm|in)$/.test(f.margins.trim()) ? f.margins.trim() : "2.54cm";
  const numbered = f.heading_numbering !== false;
  const tables = tableNumbers(doc);
  const lists = doc.lists ? [doc.lists.tables, doc.lists.figures].filter((l) => l.items.length > 0) : [];
  const blockProps = { thesisId: id, missing: tx.book.figureMissing };

  return (
    <div>
      <style>{`
        #thesis-print { font-family: "${font.replace(/["\\<>]/g, "")}", serif; font-size: ${size}pt; line-height: ${line}; }
        #thesis-print .chapter { break-before: page; }
        #thesis-print mark { background: #fff59d; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        @media print {
          @page { size: A4; margin: ${margin}; }
          body * { visibility: hidden; }
          #thesis-print, #thesis-print * { visibility: visible; }
          #thesis-print { position: absolute; inset: 0 auto auto 0; width: 100%; padding: 0; box-shadow: none; border: 0; }
        }
      `}</style>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/thesis/${id}`} className="text-sm font-medium text-muted hover:text-primary">
          ← {tx.proposal.printBack}
        </Link>
        <div className="flex items-center gap-3">
          <p className="hidden max-w-md text-xs text-muted md:block">{tx.proposal.printHint}</p>
          <Button size="sm" onClick={() => window.print()}>
            {tx.proposal.printNow}
          </Button>
        </div>
      </div>

      <article id="thesis-print" dir={doc.language === "ar" ? "rtl" : "ltr"} lang={doc.language} className="mx-auto max-w-[210mm] bg-white px-[18mm] py-[20mm] text-black shadow-soft">
        <header className="flex min-h-[220mm] flex-col items-center justify-center text-center">
          <h1 className="text-[1.5em] font-bold uppercase leading-snug">{doc.title}</h1>
          {doc.front.map((lineText, i) => (
            <p key={i} className="mt-4">
              {lineText}
            </p>
          ))}
        </header>

        {[doc.declaration, doc.approval, doc.abstract].map((page) => page && <FrontPage key={page.title} page={page} />)}

        <nav className="chapter">
          <h2 className="mb-4 text-center text-[1.15em] font-bold">{tx.proposal.toc}</h2>
          <ul className="space-y-1">
            {doc.chapters.map((ch) => (
              <li key={ch.number}>
                <p className="font-semibold">
                  {ch.label}: {ch.title}
                </p>
                <ul className="ps-6">
                  {ch.sections.map((s) => (
                    <li key={s.number}>{numbered ? `${s.number} ${s.title}` : s.title}</li>
                  ))}
                </ul>
              </li>
            ))}
            {doc.references.items.length > 0 && <li className="font-semibold">{doc.references.title}</li>}
            {doc.appendices?.map((a) => (
              <li key={a.label} className="font-semibold">
                {a.label}: {a.title}
              </li>
            ))}
          </ul>
        </nav>

        {lists.map((l) => (
          <ListPage key={l.title} list={l} />
        ))}

        {doc.chapters.map((ch) => (
          <section key={ch.number} className="chapter">
            <h2 className="text-center text-[1.15em] font-bold">{ch.label}</h2>
            <h2 className="mb-6 text-center text-[1.15em] font-bold">{ch.title}</h2>
            {ch.sections.map((s) => (
              <div key={s.number} className="mb-4">
                <h3 className="mb-2 break-after-avoid font-bold">{numbered ? `${s.number} ${s.title}` : s.title}</h3>
                {s.blocks.map((b, i) => (
                  <Block key={i} block={b} table={tables.get(`${s.number}:${i}`) ?? 0} {...blockProps} />
                ))}
              </div>
            ))}
          </section>
        ))}

        {doc.references.items.length > 0 && (
          <section className="chapter">
            <h2 className="mb-6 text-center text-[1.15em] font-bold">{doc.references.title}</h2>
            {doc.references.items.map((r, i) => (
              <p key={i} className="mb-2 ps-[0.5in] -indent-[0.5in]">
                {r}
              </p>
            ))}
          </section>
        )}

        {doc.appendices?.map((a) => (
          <section key={a.label} className="chapter">
            <h2 className="mb-6 text-center text-[1.15em] font-bold">
              {a.label}: {a.title}
            </h2>
            {a.blocks.map((b, i) => (
              <Block key={i} block={b} table={0} {...blockProps} />
            ))}
          </section>
        ))}
      </article>
    </div>
  );
}

/** "1.2:3" (section number : block index) -> the table's number, for documents without labels. */
function tableNumbers(doc: PrintDocument) {
  const out = new Map<string, number>();
  for (const ch of doc.chapters)
    for (const s of ch.sections)
      s.blocks.forEach((b, i) => {
        if (b.type === "table") out.set(`${s.number}:${i}`, out.size + 1);
      });
  return out;
}

function Runs({ runs }: { runs: PrintRun[] }) {
  return (
    <>
      {runs.map(([text, o], i) =>
        o.mark ? <mark key={i}>{text}</mark> : o.bold ? <strong key={i}>{text}</strong> : o.italic ? <em key={i}>{text}</em> : <span key={i}>{text}</span>,
      )}
    </>
  );
}

function FrontPage({ page }: { page: PrintPage }) {
  return (
    <section className="chapter">
      <h2 className="mb-6 text-center text-[1.15em] font-bold">{page.title}</h2>
      <p className="mb-10 text-justify">
        <Runs runs={page.runs} />
      </p>
      {page.lines?.map((l, i) => (
        <p key={i} className="mb-6">
          {l}
        </p>
      ))}
    </section>
  );
}

function ListPage({ list }: { list: PrintList }) {
  return (
    <section className="chapter">
      <h2 className="mb-4 text-center text-[1.15em] font-bold">{list.title}</h2>
      <ul className="space-y-1">
        {list.items.map((item) => (
          <li key={item.label}>
            <strong>{item.label}:</strong> {item.title}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A Chapter Four chart: the SVG from figures/<id>.svg, loaded with the student's session. */
function Figure({ block, thesisId, missing }: { block: Extract<PrintBlock, { type: "figure" }>; thesisId: string; missing: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    thesisWorkApi
      .figure(thesisId, block.id)
      .then((blob) => {
        if (!alive) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [thesisId, block.id]);
  return (
    <figure className="my-4 break-inside-avoid text-center">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a private blob URL, not an optimisable image
        <img src={url} alt={block.title} className="mx-auto w-full max-w-[150mm]" />
      ) : failed ? (
        <mark>{missing}</mark>
      ) : (
        <div className="mx-auto h-40 max-w-[150mm] animate-pulse bg-gray-100 print:hidden" aria-hidden="true" />
      )}
      <figcaption className="mt-1">
        <strong>{block.label}:</strong> {block.title}
      </figcaption>
    </figure>
  );
}

function Block({ block, table, thesisId, missing }: { block: PrintBlock; table: number; thesisId: string; missing: string }) {
  if (block.type === "p")
    return (
      <p className="mb-3 text-justify">
        <Runs runs={block.runs} />
      </p>
    );
  if (block.type === "figure") return <Figure block={block} thesisId={thesisId} missing={missing} />;
  if (block.type === "li")
    return (
      <p className={`mb-1 -indent-5 ${block.level ? "ps-14" : "ps-8"}`}>
        <span className="inline-block w-5">{block.ordered ? `${block.n}.` : "•"}</span>
        <Runs runs={block.runs} />
      </p>
    );
  return (
    <figure className="my-4 break-inside-avoid">
      <figcaption className="mb-1 font-bold">
        {block.label ?? `Table ${table}`}
        {block.title ? `: ${block.title}` : ""}
      </figcaption>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full border-collapse text-[0.92em]">
        <thead>
          <tr>
            {block.columns.map((c, i) => (
              <th key={i} className="border border-gray-500 px-2 py-1 text-start">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((r, ri) => (
            <tr key={ri}>
              {block.columns.map((_, ci) => (
                <td key={ci} className="border border-gray-500 px-2 py-1">
                  {r[ci] ?? ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        </table>
      </div>
      {block.note && <p className="mt-1 text-[0.85em] italic">{block.note}</p>}
    </figure>
  );
}
