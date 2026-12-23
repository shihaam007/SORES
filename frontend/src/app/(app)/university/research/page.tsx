"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Field, Pager, errorText } from "@/components/admin/AdminKit";
import { REQ_TONE } from "@/components/research/ReviewBoard";
import { Card, ErrorNote } from "@/components/ui";
import { PAGE_SIZE } from "@/lib/admin-api";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { KINDS_TEXT } from "@/lib/kinds-text";
import { useLocale } from "@/lib/locale";
import { researchApi, type Project } from "@/lib/research-api";
import { RS_TEXT } from "@/lib/rs-text";

/** Institution admin: every research project of the institution's members (scope=institution, own institution only). */
export default function InstitutionResearchPage() {
  const { locale } = useLocale();
  const t = KINDS_TEXT[locale].admin;
  const c = ORG_TEXT[locale].common;
  const rs = RS_TEXT[locale];
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Project[] | null>(null);
  const [count, setCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const id = setTimeout(
      () => {
        researchApi
          .projects({ scope: "institution", search: search.trim(), page, page_size: PAGE_SIZE })
          .then((d) => {
            if (cancelled) return;
            setRows(d.results);
            setCount(d.count);
            setError(null);
          })
          .catch((e) => !cancelled && setError(errorText(e, c.loadError)));
      },
      search ? 250 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [search, page, c.loadError]);

  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-xl">{t.researchTitle}</h2>
        <div className="w-full sm:w-72">
          <Field
            label={t.search}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>
      <ErrorNote message={error} />
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              <th className="px-4 py-3 text-start font-medium">{rs.research.fields.title}</th>
              <th className="px-4 py-3 text-start font-medium">{t.owner}</th>
              <th className="px-4 py-3 text-start font-medium">{t.supervisor}</th>
              <th className="px-4 py-3 text-start font-medium">{t.status}</th>
              <th className="px-4 py-3 text-start font-medium">{t.cols.date}</th>
            </tr>
          </thead>
          <tbody>
            {rows === null && !error && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  …
                </td>
              </tr>
            )}
            {rows?.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  {t.researchEmpty}
                </td>
              </tr>
            )}
            {rows?.map((p) => {
              const published = p.visibility === "published";
              const req = p.latest_request;
              return (
                <tr key={p.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">
                    <Link href={`/research?open=${p.id}`} className="font-medium hover:underline" dir="auto">
                      {p.title}
                    </Link>
                    {p.field && <p className="text-xs text-muted">{p.field}</p>}
                  </td>
                  <td className="px-4 py-3">{p.owner.full_name}</td>
                  <td className="px-4 py-3">{p.supervisor?.full_name ?? <span className="text-muted">—</span>}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone={published ? "green" : "gray"}>{published ? rs.research.published : rs.research.private}</Badge>
                      {req && !published && <Badge tone={REQ_TONE[req.status]}>{rs.reqStatus[req.status]}</Badge>}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted">{fmt.format(new Date(p.updated_at))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <Pager page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} labels={c} />
    </div>
  );
}
