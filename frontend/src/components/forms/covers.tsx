"use client";

import { useId, useState } from "react";
// AI header image is hidden for now (Gemini image billing not enabled yet).
// To re-enable: restore SparkIcon, ApiError and generateBanner below, and
// uncomment the state, generate() and the "Generate header image" box in CoverPicker.
import { ImageIcon /* , SparkIcon */ } from "@/components/icons";
// import { ApiError } from "@/lib/api";
import { Button, ErrorNote } from "@/components/ui";
import { assetUrl, /* generateBanner, */ patchForm, removeThemeImage, uploadThemeImage, type CoverName, type FormDetail, type Theme } from "@/lib/forms-api";
import type { FormsText } from "@/lib/forms-text";
import { Dialog } from "./parts";

/**
 * Ready-made form covers, drawn as small inline SVGs: nothing to download, sharp at any
 * width, and they follow the page direction. An uploaded banner always wins over a cover.
 */
export const COVERS: Exclude<CoverName, "">[] = ["accent", "waves", "dots", "lines", "sunrise", "hills", "ocean", "geo"];

const ACCENT = "var(--form-accent, #1a49e0)";

/** The cover art itself; fills its box (use an aspect-ratio wrapper). */
export function CoverArt({ name, className = "" }: { name: Exclude<CoverName, "">; className?: string }) {
  const id = useId().replace(/:/g, "");
  const common = { viewBox: "0 0 800 200", preserveAspectRatio: "xMidYMid slice", className: `block size-full ${className}`, "aria-hidden": true } as const;
  switch (name) {
    case "accent":
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" style={{ stopColor: ACCENT }} />
              <stop offset="1" style={{ stopColor: ACCENT, stopOpacity: 0.55 }} />
            </linearGradient>
          </defs>
          <rect width="800" height="200" fill="#fff" />
          <rect width="800" height="200" fill={`url(#${id}a)`} />
          <circle cx="690" cy="40" r="120" fill="#fff" opacity=".12" />
          <circle cx="600" cy="190" r="70" fill="#fff" opacity=".1" />
          <circle cx="90" cy="170" r="90" fill="#fff" opacity=".08" />
        </svg>
      );
    case "waves":
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={`${id}w`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#1a49e0" />
              <stop offset="1" stopColor="#4e7ff6" />
            </linearGradient>
          </defs>
          <rect width="800" height="200" fill={`url(#${id}w)`} />
          <path d="M0 120 C150 80 250 160 400 120 S650 80 800 110 V200 H0Z" fill="#fff" opacity=".12" />
          <path d="M0 150 C120 120 260 190 420 150 S680 120 800 150 V200 H0Z" fill="#fff" opacity=".16" />
          <path d="M0 180 C160 160 300 205 460 180 S700 165 800 182 V200 H0Z" fill="#fff" opacity=".22" />
        </svg>
      );
    case "dots":
      return (
        <svg {...common}>
          <defs>
            <pattern id={`${id}d`} width="18" height="18" patternUnits="userSpaceOnUse">
              <circle cx="3" cy="3" r="1.6" fill="#1a49e0" opacity=".28" />
            </pattern>
          </defs>
          <rect width="800" height="200" fill="#eef3fe" />
          <rect width="800" height="200" fill={`url(#${id}d)`} />
          <circle cx="700" cy="60" r="110" fill="#1a49e0" opacity=".12" />
          <circle cx="620" cy="150" r="55" fill="#4e7ff6" opacity=".18" />
        </svg>
      );
    case "lines":
      return (
        <svg {...common}>
          <defs>
            <pattern id={`${id}l`} width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
              <rect width="2" height="22" fill="#4e7ff6" opacity=".35" />
            </pattern>
          </defs>
          <rect width="800" height="200" fill="#0b1f4d" />
          <rect width="800" height="200" fill={`url(#${id}l)`} />
          <rect x="0" y="150" width="800" height="50" fill="#0b1f4d" opacity=".55" />
        </svg>
      );
    case "sunrise":
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#dbe7ff" />
              <stop offset="1" stopColor="#fff4e2" />
            </linearGradient>
          </defs>
          <rect width="800" height="200" fill={`url(#${id}s)`} />
          <circle cx="560" cy="112" r="42" fill="#ffc46b" />
          <circle cx="560" cy="112" r="62" fill="#ffc46b" opacity=".18" />
          <path d="M0 160 C140 120 260 150 380 140 S620 110 800 150 V200 H0Z" fill="#a9c1fa" />
          <path d="M0 180 C180 150 330 190 520 170 S720 160 800 175 V200 H0Z" fill="#1a49e0" opacity=".8" />
        </svg>
      );
    case "hills":
      return (
        <svg {...common}>
          <rect width="800" height="200" fill="#e3f4ee" />
          <circle cx="140" cy="60" r="28" fill="#fff" opacity=".9" />
          <path d="M0 130 C120 90 220 110 330 120 S560 80 800 115 V200 H0Z" fill="#9fd9c4" />
          <path d="M0 160 C150 130 300 165 450 145 S680 125 800 150 V200 H0Z" fill="#4fae8f" />
          <path d="M0 185 C200 165 380 195 560 178 S740 172 800 180 V200 H0Z" fill="#1f7a66" />
        </svg>
      );
    case "ocean":
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={`${id}o`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#0e7490" />
              <stop offset="1" stopColor="#22b8cf" />
            </linearGradient>
          </defs>
          <rect width="800" height="200" fill={`url(#${id}o)`} />
          <path d="M0 95 Q50 80 100 95 T200 95 T300 95 T400 95 T500 95 T600 95 T700 95 T800 95" stroke="#fff" strokeWidth="3" fill="none" opacity=".25" />
          <path d="M0 125 Q50 110 100 125 T200 125 T300 125 T400 125 T500 125 T600 125 T700 125 T800 125" stroke="#fff" strokeWidth="3" fill="none" opacity=".2" />
          <path d="M0 170 C160 150 320 175 480 160 S720 150 800 160 V200 H0Z" fill="#f3e3c3" />
        </svg>
      );
    case "geo":
      return (
        <svg {...common}>
          <rect width="800" height="200" fill="#1a49e0" />
          <polygon points="0,0 220,0 90,200 0,200" fill="#163fc4" />
          <polygon points="220,0 430,0 300,200 90,200" fill="#2a59ea" />
          <polygon points="430,0 620,0 520,200 300,200" fill="#1d4fe6" />
          <polygon points="620,0 800,0 800,200 520,200" fill="#3567f0" />
          <polygon points="300,200 400,60 520,200" fill="#4e7ff6" opacity=".6" />
        </svg>
      );
  }
}

/** The cover shown above the title: the uploaded banner, else the chosen cover, else nothing. */
export function FormCover({ theme, className = "" }: { theme: Pick<Theme, "banner_url" | "cover">; className?: string }) {
  const banner = assetUrl(theme.banner_url);
  if (banner) {
    // eslint-disable-next-line @next/next/no-img-element -- user-uploaded image served by the API
    return <img src={banner} alt="" className={`aspect-[4/1] w-full object-cover ${className}`} />;
  }
  if (theme.cover) {
    return (
      <div className={`aspect-[4/1] w-full overflow-hidden ${className}`}>
        <CoverArt name={theme.cover} />
      </div>
    );
  }
  return null;
}

/** Choose a ready-made cover, upload an image, or remove the cover. */
export function CoverPicker({ open, onClose, form, onForm, t }: { open: boolean; onClose: () => void; form: FormDetail; onForm: (f: FormDetail) => void; t: FormsText }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // AI header image (hidden for now, see the note at the top of this file).
  // const [style, setStyle] = useState("");
  // const [making, setMaking] = useState(false);
  // const styleId = useId();
  const current = form.theme.banner_url ? "upload" : form.theme.cover;

  // Only when the button is clicked: never made automatically.
  // async function generate() {
  //   setMaking(true);
  //   setBusy(true);
  //   setError(null);
  //   try {
  //     onForm(await generateBanner(form.id, style.trim()));
  //     onClose();
  //   } catch (e) {
  //     const code = e instanceof ApiError ? (e.data as { code?: string } | null)?.code : undefined;
  //     setError(code === "image_limit" ? t.cover.aiLimit : code === "plan_feature" ? t.cover.aiPlan : code === "image_unavailable" ? t.cover.aiUnavailable : e instanceof Error ? e.message : t.common.error);
  //   } finally {
  //     setMaking(false);
  //     setBusy(false);
  //   }
  // }

  async function run(task: () => Promise<FormDetail>) {
    setBusy(true);
    setError(null);
    try {
      onForm(await task());
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : t.common.error);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function choose(cover: CoverName) {
    const ok = await run(async () => {
      // One cover at a time: a ready-made cover replaces an uploaded banner.
      if (form.theme.banner_url) await removeThemeImage(form.id, "banner");
      return patchForm(form.id, { settings: { theme: { cover } } });
    });
    if (ok) onClose();
  }

  return (
    <Dialog open={open} onClose={onClose} title={t.cover.title} wide>
      <p className="-mt-3 mb-4 text-sm text-muted">{t.cover.intro}</p>
      <div role="radiogroup" aria-label={t.cover.gallery} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {COVERS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={current === c}
            disabled={busy}
            onClick={() => choose(c)}
            className={`group overflow-hidden rounded-lg border text-start transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover disabled:opacity-60 ${current === c ? "border-accent ring-2 ring-accent" : "border-line hover:border-accent/60"}`}
          >
            <span className="block aspect-[4/1.4] overflow-hidden">
              <CoverArt name={c} className="transition group-hover:scale-[1.03]" />
            </span>
            <span className="block px-2 py-1.5 text-xs font-medium">{t.cover.names[c]}</span>
          </button>
        ))}
      </div>
      {/* AI header image box (hidden for now, see the note at the top of this file).
      <div className="mt-5 rounded-lg border border-line bg-soft/40 p-3">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <SparkIcon className="size-4 text-accent" />
          {t.cover.ai}
        </p>
        <p className="mt-1 text-xs text-muted">{t.cover.aiIntro}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label htmlFor={styleId} className="sr-only">
            {t.cover.aiStyle}
          </label>
          <input
            id={styleId}
            value={style}
            maxLength={300}
            disabled={busy}
            onChange={(e) => setStyle(e.target.value)}
            placeholder={t.cover.aiStyle}
            className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
          />
          <Button size="sm" onClick={generate} disabled={busy}>
            {making ? t.cover.generating : t.cover.generate}
          </Button>
        </div>
      </div>
      */}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-white px-3.5 py-2 text-sm font-medium hover:bg-soft has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover">
          <ImageIcon className="size-4 text-accent" />
          {busy ? t.common.loading : t.cover.upload}
          <input
            type="file"
            accept=".png,.jpg,.jpeg,.gif,.webp"
            className="sr-only"
            disabled={busy}
            onChange={async (e) => {
              const f = e.target.files?.[0] ?? null;
              e.target.value = "";
              if (f && (await run(() => uploadThemeImage(form.id, "banner", f)))) onClose();
            }}
          />
        </label>
        {current && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              const ok = await run(async () => (form.theme.banner_url ? removeThemeImage(form.id, "banner") : patchForm(form.id, { settings: { theme: { cover: "" } } })));
              if (ok) onClose();
            }}
            className="rounded-lg px-3.5 py-2 text-sm text-muted hover:bg-soft"
          >
            {t.cover.remove}
          </button>
        )}
        <Button variant="outline" size="sm" onClick={onClose} className="ms-auto">
          {t.common.close}
        </Button>
      </div>
      <p className="mt-3 text-xs text-muted">{t.cover.hint}</p>
      <ErrorNote message={error} />
    </Dialog>
  );
}
