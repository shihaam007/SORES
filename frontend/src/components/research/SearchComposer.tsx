"use client";

import { useRef, useState } from "react";
import { CloseIcon, FileIcon, SearchIcon, UploadIcon } from "@/components/icons";
import { Button } from "@/components/ui";
import { useLocale } from "@/lib/locale";
import { FILE_ACCEPT } from "@/lib/papers-api";
import { PAPERS_TEXT } from "@/lib/papers-text";

/** One place to start: type a question, or attach / drop a file to find papers on its subject. */
export function SearchComposer({
  value,
  onChange,
  onSearch,
  onFile,
  onRemoveFile,
  fileName,
  reading,
  compact,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  onSearch: () => void;
  onFile: (file: File) => void;
  onRemoveFile: () => void;
  fileName: string | null;
  reading: boolean;
  compact: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const { t, locale } = useLocale();
  const p = PAPERS_TEXT[locale];
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch();
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        const file = e.dataTransfer.files[0];
        setDragging(false);
        if (!file) return;
        e.preventDefault();
        if (!reading) onFile(file);
      }}
      className={`relative rounded-2xl border bg-white transition-colors focus-within:border-primary-hover focus-within:ring-4 focus-within:ring-highlight/60 print:hidden ${
        dragging ? "border-primary-hover ring-4 ring-highlight/60" : "border-line"
      } ${compact ? "p-2" : "p-3 shadow-lift"}`}
    >
      <div className="flex items-center gap-2">
        <SearchIcon className="ms-2 size-5 shrink-0 text-muted" />
        <input
          ref={inputRef}
          value={value}
          maxLength={300}
          onChange={(e) => onChange(e.target.value)}
          aria-label={t.search.inputLabel}
          placeholder={t.search.placeholder}
          dir={value ? "auto" : undefined}
          className={`min-w-0 flex-1 bg-transparent px-1 outline-none placeholder:text-muted ${compact ? "py-2 text-base" : "py-3 text-lg"}`}
        />
        <input
          ref={fileRef}
          type="file"
          accept={FILE_ACCEPT}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // the same file can be chosen again
            if (file) onFile(file);
          }}
        />
        <Button
          variant="ghost"
          size={compact ? "md" : "lg"}
          className="shrink-0 px-3!"
          disabled={reading}
          onClick={() => fileRef.current?.click()}
          aria-label={p.attach}
          title={p.attach}
        >
          <UploadIcon className="size-5" />
          <span className="hidden md:inline">{p.attach}</span>
        </Button>
        <Button type="submit" size={compact ? "md" : "lg"} className="shrink-0" disabled={reading || value.trim().length < 2}>
          {t.search.submit}
        </Button>
      </div>

      {(fileName || !compact) && (
        <div className={`border-t border-line px-2 pt-3 text-sm ${compact ? "mt-2 pb-1" : "mt-3"}`}>
          {fileName ? (
            <span className="inline-flex max-w-full items-center gap-2 rounded-lg bg-soft py-1.5 ps-3 pe-1.5 font-medium">
              <FileIcon className="size-4 shrink-0 text-primary-hover" />
              <span dir="auto" className="truncate">{fileName}</span>
              {reading ? (
                <span role="status" className="shrink-0 pe-2 font-normal text-muted">{p.reading}</span>
              ) : (
                <button type="button" onClick={onRemoveFile} aria-label={p.removeFile} title={p.removeFile}
                  className="grid size-6 shrink-0 place-items-center rounded-md text-muted hover:bg-white hover:text-primary">
                  <CloseIcon className="size-4" />
                </button>
              )}
            </span>
          ) : (
            <p className="text-muted">{p.fileHint}</p>
          )}
        </div>
      )}

      {dragging && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl bg-highlight px-4 text-center font-semibold">
          {p.dropHere}
        </div>
      )}
    </form>
  );
}
