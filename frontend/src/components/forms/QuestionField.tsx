"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CloseIcon, FileIcon, UploadIcon } from "@/components/icons";
import type { AnswerValue, FileAnswer, GpsAnswer, Question } from "@/lib/forms-api";
import { acceptFor } from "@/lib/forms-logic";
import type { FormsText } from "@/lib/forms-text";

const inputClass =
  "w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-[15px] text-primary outline-none transition duration-150 placeholder:text-muted/70 focus:border-[var(--form-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--form-accent)_20%,transparent)] aria-[invalid=true]:border-red-400";

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** One question as the respondent sees it. `disabled` = read-only display (builder preview cards). */
export function QuestionField({
  q,
  value,
  onChange,
  files = [],
  onFiles,
  error,
  t,
  disabled = false,
  number,
}: {
  q: Question;
  value: AnswerValue | undefined;
  onChange: (v: AnswerValue) => void;
  files?: File[];
  onFiles?: (f: File[]) => void;
  error?: string | null;
  t: FormsText;
  disabled?: boolean;
  /** Its number in the whole form (respondent view). */
  number?: number;
}) {
  const id = useId();
  const errId = `${id}-err`;
  const helpId = `${id}-help`;
  const describedBy = [q.help_text ? helpId : "", error ? errId : ""].filter(Boolean).join(" ") || undefined;
  const label = q.label || t.common.untitledQuestion;
  const groupTypes = ["multiple_choice", "checkboxes", "linear_scale", "grid", "file_upload", "gps"];
  const isGroup = groupTypes.includes(q.type);

  const heading = (
    <>
      <span className="text-[16px] font-medium text-primary" dir="auto">
        {number !== undefined && <span className="me-1.5 tabular-nums text-muted">{number}.</span>}
        {label}
      </span>
      {q.required && (
        <span className="ms-1 text-red-600" aria-hidden>
          *
        </span>
      )}
      {q.required && <span className="sr-only"> ({t.public.required})</span>}
    </>
  );

  return (
    <div
      className={`rounded-xl border bg-white p-5 shadow-soft sm:p-6 ${error ? "border-red-300" : "border-line"}`}
      data-question={q.id}
    >
      {isGroup ? (
        <fieldset aria-describedby={describedBy} aria-invalid={error ? true : undefined} disabled={disabled}>
          <legend className="mb-1">{heading}</legend>
          {q.help_text && (
            <p id={helpId} className="mb-3 text-sm whitespace-pre-line text-muted">
              {q.help_text}
            </p>
          )}
          <div className="mt-3">
            <Control q={q} value={value} onChange={onChange} files={files} onFiles={onFiles} t={t} id={id} disabled={disabled} invalid={!!error} describedBy={describedBy} />
          </div>
        </fieldset>
      ) : (
        <div>
          <label htmlFor={id} className="mb-1 block">
            {heading}
          </label>
          {q.help_text && (
            <p id={helpId} className="mb-3 text-sm whitespace-pre-line text-muted">
              {q.help_text}
            </p>
          )}
          <div className="mt-3">
            <Control q={q} value={value} onChange={onChange} files={files} onFiles={onFiles} t={t} id={id} disabled={disabled} invalid={!!error} describedBy={describedBy} />
          </div>
        </div>
      )}
      {error && (
        <p id={errId} role="alert" className="mt-3 flex items-center gap-1.5 text-sm text-red-700">
          <span aria-hidden className="grid size-4 place-items-center rounded-full bg-red-600 text-[10px] font-bold text-white">
            !
          </span>
          {error}
        </p>
      )}
    </div>
  );
}

function Control({
  q,
  value,
  onChange,
  files,
  onFiles,
  t,
  id,
  disabled,
  invalid,
  describedBy,
}: {
  q: Question;
  value: AnswerValue | undefined;
  onChange: (v: AnswerValue) => void;
  files: File[];
  onFiles?: (f: File[]) => void;
  t: FormsText;
  id: string;
  disabled: boolean;
  invalid: boolean;
  describedBy?: string;
}) {
  const aria = { "aria-invalid": invalid || undefined, "aria-describedby": describedBy, "aria-required": q.required || undefined };
  const choices = q.options.choices ?? [];
  const optClass =
    "flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-[15px] text-primary transition-colors hover:bg-soft has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--form-accent)]";

  switch (q.type) {
    case "short_text": {
      const kind = q.validation.kind;
      return (
        <input
          id={id}
          type={kind === "email" ? "email" : kind === "url" ? "url" : "text"}
          inputMode={kind === "number" ? "decimal" : undefined}
          dir={kind === "email" || kind === "url" ? "ltr" : "auto"}
          className={`${inputClass} sm:max-w-md`}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t.builder.shortPreview}
          disabled={disabled}
          maxLength={1000}
          {...aria}
        />
      );
    }
    case "paragraph":
      return (
        <textarea
          id={id}
          dir="auto"
          rows={4}
          className={`${inputClass} field-sizing-content min-h-24 resize-y`}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t.builder.paragraphPreview}
          disabled={disabled}
          maxLength={10000}
          {...aria}
        />
      );
    case "multiple_choice":
      return (
        <div className="space-y-1">
          {choices.map((c) => (
            <label key={c.id} className={optClass}>
              <input
                type="radio"
                name={id}
                className="size-[18px] shrink-0 accent-[var(--form-accent)]"
                checked={value === c.id}
                onChange={() => onChange(c.id)}
              />
              <span dir="auto">{c.label}</span>
            </label>
          ))}
          {!q.required && typeof value === "string" && value && !disabled && (
            <button type="button" onClick={() => onChange(null)} className="ms-2 mt-1 text-sm font-medium text-[var(--form-accent)] hover:underline">
              {t.public.clearSelection}
            </button>
          )}
        </div>
      );
    case "checkboxes": {
      const picked = Array.isArray(value) ? (value as string[]) : [];
      return (
        <div className="space-y-1">
          {choices.map((c) => (
            <label key={c.id} className={optClass}>
              <input
                type="checkbox"
                className="size-[18px] shrink-0 rounded accent-[var(--form-accent)]"
                checked={picked.includes(c.id)}
                onChange={(e) => onChange(e.target.checked ? [...picked, c.id] : picked.filter((p) => p !== c.id))}
              />
              <span dir="auto">{c.label}</span>
            </label>
          ))}
        </div>
      );
    }
    case "dropdown":
      return (
        <select
          id={id}
          className={`${inputClass} sm:max-w-xs`}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value || null)}
          disabled={disabled}
          {...aria}
        >
          <option value="">{t.public.choose}</option>
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      );
    case "linear_scale": {
      const lo = q.options.min ?? 1;
      const hi = q.options.max ?? 5;
      const steps = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
      return (
        <div className="flex items-end gap-2 overflow-x-auto pb-1">
          {q.options.min_label && <span className="hidden max-w-28 shrink-0 pb-2 text-sm text-muted sm:block">{q.options.min_label}</span>}
          <div className="flex flex-1 justify-between gap-1 sm:justify-center sm:gap-3">
            {steps.map((n) => (
              <label key={n} className="flex min-w-9 cursor-pointer flex-col items-center gap-1.5 rounded-lg px-1 py-1.5 hover:bg-soft has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--form-accent)]">
                <span className="text-sm text-muted">{n}</span>
                <input type="radio" name={id} className="size-5 accent-[var(--form-accent)]" checked={value === n} onChange={() => onChange(n)} />
              </label>
            ))}
          </div>
          {q.options.max_label && <span className="hidden max-w-28 shrink-0 pb-2 text-end text-sm text-muted sm:block">{q.options.max_label}</span>}
          {(q.options.min_label || q.options.max_label) && (
            <span className="sr-only">
              {lo}: {q.options.min_label} · {hi}: {q.options.max_label}
            </span>
          )}
        </div>
      );
    }
    case "grid": {
      const rows = q.options.rows ?? [];
      const cols = q.options.columns ?? [];
      const multiple = q.options.multiple;
      const grid = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, string | string[]>) : {};
      const set = (rowId: string, colId: string, on: boolean) => {
        const next = { ...grid };
        if (multiple) {
          const cur = Array.isArray(next[rowId]) ? (next[rowId] as string[]) : [];
          const upd = on ? [...cur, colId] : cur.filter((c) => c !== colId);
          if (upd.length) next[rowId] = upd;
          else delete next[rowId];
        } else next[rowId] = colId;
        onChange(next);
      };
      return (
        <div className="overflow-x-auto">
          <table className="w-full min-w-max border-separate border-spacing-y-1 text-sm">
            <thead>
              <tr>
                <th className="p-2" />
                {cols.map((c) => (
                  <th key={c.id} scope="col" className="p-2 text-center font-normal text-muted" dir="auto">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="bg-soft/60">
                  <th scope="row" className="rounded-s-lg p-3 text-start font-normal text-primary" dir="auto">
                    {r.label}
                  </th>
                  {cols.map((c, ci) => {
                    const cell = grid[r.id];
                    const checked = multiple ? Array.isArray(cell) && cell.includes(c.id) : cell === c.id;
                    return (
                      <td key={c.id} className={`p-2 text-center ${ci === cols.length - 1 ? "rounded-e-lg" : ""}`}>
                        <input
                          type={multiple ? "checkbox" : "radio"}
                          name={`${id}-${r.id}`}
                          aria-label={`${r.label}: ${c.label}`}
                          className="size-[18px] accent-[var(--form-accent)]"
                          checked={checked}
                          onChange={(e) => set(r.id, c.id, e.target.checked)}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case "date":
      return (
        <input id={id} type="date" dir="ltr" className={`${inputClass} w-auto`} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} {...aria} />
      );
    case "time":
      return (
        <input id={id} type="time" dir="ltr" className={`${inputClass} w-auto`} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} {...aria} />
      );
    case "file_upload":
      return <FilePicker q={q} kept={Array.isArray(value) ? (value as FileAnswer[]) : []} onKept={(k) => onChange(k)} files={files} onFiles={onFiles} t={t} disabled={disabled} describedBy={describedBy} />;
    case "gps":
      return <GpsCapture value={value} onChange={onChange} t={t} disabled={disabled} describedBy={describedBy} />;
  }
}

export function gpsPoint(value: AnswerValue | undefined): GpsAnswer | null {
  return value && typeof value === "object" && !Array.isArray(value) && typeof (value as GpsAnswer).lat === "number"
    ? (value as GpsAnswer)
    : null;
}

export const mapLink = (p: GpsAnswer) =>
  `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=17/${p.lat}/${p.lng}`;

type GpsProblem = "denied" | "unavailable" | "timeout" | "unsupported" | "insecure";

/** Location answer: asks the browser for the position only when the respondent presses the button. */
function GpsCapture({
  value,
  onChange,
  t,
  disabled,
  describedBy,
}: {
  value: AnswerValue | undefined;
  onChange: (v: AnswerValue) => void;
  t: FormsText;
  disabled: boolean;
  describedBy?: string;
}) {
  const g = t.gps;
  const point = gpsPoint(value);
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<GpsProblem | null>(null);

  // Tell the respondent up front when the browser already blocks location for this site.
  useEffect(() => {
    if (disabled || typeof navigator === "undefined" || !navigator.permissions?.query) return;
    let status: PermissionStatus | null = null;
    const onChangeState = () => setProblem((p) => (status?.state === "denied" ? "denied" : p === "denied" ? null : p));
    navigator.permissions
      .query({ name: "geolocation" })
      .then((s) => {
        status = s;
        onChangeState();
        s.addEventListener("change", onChangeState);
      })
      .catch(() => {});
    return () => status?.removeEventListener("change", onChangeState);
  }, [disabled]);

  function capture() {
    setProblem(null);
    if (!window.isSecureContext) return setProblem("insecure");
    if (!("geolocation" in navigator)) return setProblem("unsupported");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onChange({
          lat: Number(pos.coords.latitude.toFixed(7)),
          lng: Number(pos.coords.longitude.toFixed(7)),
          accuracy: Math.round(pos.coords.accuracy * 10) / 10,
          captured_at: new Date(pos.timestamp || Date.now()).toISOString(),
        });
      },
      (err) => {
        setLocating(false);
        setProblem(err.code === err.PERMISSION_DENIED ? "denied" : err.code === err.TIMEOUT ? "timeout" : "unavailable");
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  }

  const btn =
    "inline-flex items-center gap-2 rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium text-[var(--form-accent)] transition-colors hover:bg-soft disabled:cursor-not-allowed disabled:opacity-60";

  return (
    <div className="space-y-3" aria-describedby={describedBy}>
      {point ? (
        <div className="rounded-lg border border-line bg-soft/60 px-4 py-3 text-sm">
          <p className="font-medium tabular-nums" dir="ltr">
            {point.lat.toFixed(6)}, {point.lng.toFixed(6)}
          </p>
          <p className="mt-0.5 text-muted">
            {point.accuracy !== undefined && <span>{g.accuracy(Math.round(point.accuracy))}</span>}
            {point.captured_at && <span> · {g.captured(new Date(point.captured_at).toLocaleString())}</span>}
          </p>
          <a href={mapLink(point)} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[var(--form-accent)] underline-offset-2 hover:underline">
            {g.map}
          </a>
        </div>
      ) : (
        <p className="text-sm text-muted">{g.privacy}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={capture} disabled={disabled || locating} className={btn}>
          <span aria-hidden>📍</span>
          {locating ? g.locating : point ? g.recapture : problem ? g.retry : g.capture}
        </button>
        {point && !disabled && (
          <button type="button" onClick={() => onChange(null)} className="rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-soft">
            {g.clear}
          </button>
        )}
      </div>
      {locating && (
        <p role="status" className="text-sm text-muted">
          {g.locatingHint}
        </p>
      )}
      {problem && (
        <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          {g.problems[problem]}
        </p>
      )}
    </div>
  );
}

function FilePicker({
  q,
  kept,
  onKept,
  files,
  onFiles,
  t,
  disabled,
  describedBy,
}: {
  q: Question;
  kept: FileAnswer[];
  onKept: (k: FileAnswer[]) => void;
  files: File[];
  onFiles?: (f: File[]) => void;
  t: FormsText;
  disabled: boolean;
  describedBy?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const max = q.options.max_files ?? 1;
  const mb = q.options.max_size_mb ?? 10;
  const kinds = q.options.types?.length ? q.options.types.map((k) => t.builder.kinds[k]).join(", ") : t.public.anyFile;
  const room = max - kept.length - files.length;

  const row = (name: string, size: number, onRemove: () => void, key: string) => (
    <li key={key} className="flex items-center gap-3 rounded-lg border border-line bg-soft/50 px-3 py-2 text-sm">
      <FileIcon className="size-4 shrink-0 text-muted" />
      <span className="min-w-0 flex-1 truncate" dir="auto">
        {name}
      </span>
      <span className="shrink-0 text-muted" dir="ltr">
        {formatBytes(size)}
      </span>
      {!disabled && (
        <button type="button" onClick={onRemove} aria-label={`${t.builder.remove}: ${name}`} className="grid size-7 place-items-center rounded-md text-muted hover:bg-white hover:text-primary">
          <CloseIcon className="size-4" />
        </button>
      )}
    </li>
  );

  return (
    <div>
      {(kept.length > 0 || files.length > 0) && (
        <ul className="mb-3 space-y-2">
          {kept.map((f) => row(f.name, f.size, () => onKept(kept.filter((k) => k.id !== f.id)), f.id))}
          {files.map((f, i) => row(f.name, f.size, () => onFiles?.(files.filter((_, j) => j !== i)), `new-${i}-${f.name}`))}
        </ul>
      )}
      {room > 0 && (
        <>
          <button
            type="button"
            disabled={disabled}
            onClick={() => input.current?.click()}
            aria-describedby={describedBy}
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium text-[var(--form-accent)] transition-colors hover:bg-soft disabled:opacity-60"
          >
            <UploadIcon className="size-4" />
            {t.public.chooseFiles}
          </button>
          <input
            ref={input}
            type="file"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            multiple={room > 1}
            accept={acceptFor(q.options.types)}
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []).slice(0, room);
              e.target.value = "";
              if (picked.length) onFiles?.([...files, ...picked]);
            }}
          />
        </>
      )}
      <p className="mt-2 text-xs text-muted">{t.public.filesHint(kinds, max, mb)}</p>
    </div>
  );
}
