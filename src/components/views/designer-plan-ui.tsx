"use client";

// UI del "Diario" del Diseñador AI (Samuel, Miguel y futuros).
// Solo presentación: toda la lógica (conteos, guardado, ventanas de fecha, evidencia) vive en designer-daily-view.tsx.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { AlertCircle, CheckCircle2, ClipboardPaste, Clapperboard, ImageIcon, Loader2, Lock, Minus, Plus, Trash2, Upload, X } from "lucide-react";
import { uploadDesignCapture } from "@/lib/supabase";
import { isValidEvidenceUrl, validateEvidenceFile } from "@/lib/evidence";

// ─── Marcas ──────────────────────────────────────────────────────────────────
const BRAND = {
  CL: { name: "Casa Luifer", chipBg: "#FDE7F3", chipFg: "#BE185D", solid: "#F472B6", bar: "#F472B6" },
  MT: { name: "Montana", chipBg: "#DBEAFE", chipFg: "#1D4ED8", solid: "#3B82F6", bar: "#3B82F6" },
} as const;
export type BrandKey = keyof typeof BRAND;

// ─── Temáticas del día ───────────────────────────────────────────────────────
const THEMES: Record<string, { img: string; bg: string; fg: string }> = {
  "Traje hombre": { img: "/plan-themes/traje-hombre.jpg", bg: "#E0F2FE", fg: "#075985" },
  Novias: { img: "/plan-themes/novias.jpg", bg: "#FDE7F3", fg: "#9D174D" },
  Quinces: { img: "/plan-themes/quinces.jpg", bg: "#EDE9FE", fg: "#5B21B6" },
  "Primera comunión": { img: "/plan-themes/primera-comunion.jpg", bg: "#FEF9C3", fg: "#854D0E" },
  Gala: { img: "/plan-themes/gala.jpg", bg: "#1F1B2E", fg: "#FDE68A" },
};
const FALLBACK_THEME = { img: "", bg: "#EEF0FF", fg: "#3730A3" };

const WEEKDAY_UP = ["DOMINGO", "LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO"];

export type PlanItem = { key: string; title: string; hint: string };

export function isVideoTitle(title: string) {
  const t = title.toLowerCase();
  return t.includes("video") || t.includes("creativo") || t.includes("yapping") || t.includes("disney");
}

// ─── Hero del día ────────────────────────────────────────────────────────────
export type DayStatus =
  | { kind: "future" }
  | { kind: "closed" }
  | { kind: "missing"; n: number }
  | { kind: "unsaved" }
  | { kind: "saved"; at?: string }
  | { kind: "empty" };

export function DayHero({
  theme, weekday, when, isCreativo, creativoTag, cl, mt, done, total, status,
}: {
  theme: string;
  weekday: number; // 0=dom
  when: "today" | "future" | "past";
  isCreativo: boolean;
  creativoTag?: string;
  cl: PlanItem[];
  mt: PlanItem[];
  done: number;
  total: number;
  status: DayStatus;
}) {
  const t = THEMES[theme] ?? FALLBACK_THEME;
  const eyebrow =
    when === "today" ? `HOY ES ${WEEKDAY_UP[weekday]} DE` : when === "future" ? `EL ${WEEKDAY_UP[weekday]} DE` : `EL ${WEEKDAY_UP[weekday]} FUE DE`;
  const pill =
    status.kind === "future"
      ? { text: "Día futuro · solo lectura", cls: "bg-white/90 text-slate-600" }
      : status.kind === "closed"
      ? { text: "Cerrado a las 6:00 p. m. · tardanza", cls: "bg-red-100 text-red-700" }
      : status.kind === "missing"
      ? { text: `Faltan ${status.n} ${status.n === 1 ? "captura" : "capturas"} · no se guardó`, cls: "bg-rose-100 text-rose-700" }
      : status.kind === "unsaved"
      ? { text: "Cambios sin guardar", cls: "bg-amber-100 text-amber-700" }
      : status.kind === "saved"
      ? { text: status.at ? `Guardado ${status.at}` : "Guardado", cls: "bg-emerald-100 text-emerald-700" }
      : { text: "Sin guardar", cls: "bg-white/90 text-slate-600" };

  return (
    <div className="relative w-full min-h-[200px] rounded-[28px] overflow-hidden flex flex-col @xl:flex-row" style={{ backgroundColor: t.bg }}>
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-2.5 p-6 @xl:p-7" style={{ color: t.fg }}>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-[12px] font-bold tracking-[0.18em]">{eyebrow}</span>
          {isCreativo && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#111113] px-2.5 py-1 text-[11px] font-bold text-white">
              <Clapperboard className="w-3 h-3" />
              Día creativo · {creativoTag?.replace(/^Creativo\s*/i, "") || ""}
            </span>
          )}
        </div>
        <h2 className={`font-extrabold tracking-tight leading-none ${theme.length > 12 ? "text-[36px] @md:text-[40px] @xl:text-[48px]" : "text-[42px] @md:text-[50px] @xl:text-[60px]"}`}>{theme}</h2>
        <p className="max-w-[460px] text-[13px] font-medium leading-snug opacity-80">
          Hoy tienes {cl.length + mt.length} {cl.length + mt.length === 1 ? "pieza" : "piezas"} en tu plan. Súmalas a medida que las terminas y adjunta la captura de cada una.
        </p>
      </div>

      <div className="relative h-[170px] @xl:h-auto @xl:w-[34%] @xl:max-w-[320px] shrink-0">
        {t.img && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={t.img} alt="" className="absolute inset-0 w-full h-full object-cover" />
        )}
        <div className="absolute left-4 top-4 flex flex-wrap items-center gap-2.5 rounded-[20px] bg-white/90 px-3 py-2 shadow-sm backdrop-blur">
          <span className="text-[18px] font-extrabold leading-none text-slate-800 tabular-nums">{done}/{total}</span>
          <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${pill.cls}`}>{pill.text}</span>
        </div>
      </div>
    </div>
  );
}

// ─── Tarjeta de pieza ────────────────────────────────────────────────────────
export function PieceCard({
  formatKey, brand, title, hint, count, note, designerId, date, readOnly, showMissing, onDelta, onNote, locked = false, lockedHint, tone,
}: {
  /** Cerrado por la regla de las 6:00 p. m.: candado rojo en lo que no se entregó. */
  locked?: boolean;
  /** Texto bajo el candado (por defecto: entrégalo mañana como atrasado). */
  lockedHint?: string;
  /** "late" = tarjeta de contenido atrasado. */
  tone?: "late";
  formatKey: string;
  brand: BrandKey;
  title: string;
  hint: string;
  count: number;
  note: string;
  designerId: string;
  date: string;
  readOnly: boolean;
  showMissing: boolean;
  onDelta: (d: number) => void;
  onNote: (v: string) => void;
}) {
  const b = BRAND[brand];
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    if (!zoom) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setZoom(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoom]);

  const hasImage = isValidEvidenceUrl(note); // solo cuenta una URL guardada en el servidor (req. 4.4)
  const missing = showMissing && count > 0 && !hasImage;
  const done = count >= 1 && hasImage;
  const futureEmpty = readOnly && !locked && !hasImage && count === 0;
  const lockedEmpty = locked && !hasImage;

  async function upload(file: File) {
    if (readOnly) return;
    const err = validateEvidenceFile(file);
    if (err) return setUploadError(err);
    setUploading(true);
    setUploadError(null);
    const url = await uploadDesignCapture(file, designerId, date, formatKey);
    if (url) onNote(url);
    else setUploadError("No se pudo subir la captura. Revisa tu conexión e inténtalo de nuevo; sin captura no se puede guardar el día.");
    setUploading(false);
  }

  async function pasteFromClipboard() {
    setUploadError(null);
    try {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const type = it.types.find((x) => x.startsWith("image/"));
        if (type) return upload(new File([await it.getType(type)], `captura.${type.split("/")[1] || "png"}`, { type }));
      }
      setUploadError("No hay ninguna imagen en el portapapeles.");
    } catch {
      setUploadError("El navegador no permitió leer el portapapeles. Haz clic en la tarjeta y pulsa Ctrl+V.");
    }
  }

  function onPaste(e: React.ClipboardEvent) {
    const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith("image/"));
    const file = item?.getAsFile();
    if (!file || readOnly) return;
    e.preventDefault();
    upload(file);
  }

  const pillBtn = "inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-sm hover:bg-slate-50 cursor-pointer";

  return (
    <div
      tabIndex={readOnly ? -1 : 0}
      onPaste={onPaste}
      className={`sd-kpi plan-card flex w-full flex-col gap-3 rounded-[24px] p-[18px] shadow-[0_4px_20px_#1111130A] outline-none transition hover:-translate-y-0.5 hover:shadow-[0_10px_28px_#11111314] ${
        tone === "late" ? "bg-amber-50/60 dark:bg-amber-500/5" : "bg-surface"
      } ${
        missing ? "border-2 border-[#F87171]" : lockedEmpty ? "border-2 border-red-200 dark:border-red-500/30" : tone === "late" ? "border-2 border-amber-200 dark:border-amber-500/30" : "border-2 border-transparent focus-visible:border-indigo-300"
      } ${futureEmpty ? "opacity-70" : ""}`}
    >
      <div className="flex items-center gap-2">
        <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold" style={{ backgroundColor: b.chipBg, color: b.chipFg }}>
          {brand}
        </span>
        {isVideoTitle(title) && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#111113] px-2.5 py-0.5 text-[11px] font-bold text-white">
            <Clapperboard className="w-3 h-3" /> Video
          </span>
        )}
        <span className="ml-auto">
          {done ? <CheckCircle2 className="w-[18px] h-[18px] text-emerald-500" /> : missing ? <AlertCircle className="w-[18px] h-[18px] text-rose-500" /> : null}
        </span>
      </div>

      <div className="min-w-0">
        <div className="text-[15px] font-bold text-text-primary leading-tight truncate">{title}</div>
        <div className="text-[11.5px] text-text-tertiary truncate">{hint}</div>
      </div>

      {/* Contador */}
      <div className="flex items-center justify-between rounded-2xl bg-surface-2 p-1.5">
        <motion.button
          type="button"
          aria-label="Restar pieza"
          onClick={() => onDelta(-1)}
          disabled={count <= 0 || readOnly}
          whileTap={{ scale: 0.88 }}
          className="w-[30px] h-[30px] rounded-full bg-surface text-text-secondary flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </motion.button>
        <motion.span key={count} initial={{ scale: 1.35, opacity: 0.6 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 450, damping: 22 }} className={`text-[20px] font-bold tabular-nums ${count === 0 ? "text-text-tertiary" : "text-text-primary"}`}>
          {count}
        </motion.span>
        <motion.button
          type="button"
          aria-label="Sumar pieza"
          onClick={() => onDelta(1)}
          disabled={readOnly}
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.88 }}
          className="w-[30px] h-[30px] rounded-full bg-[#111113] text-white dark:bg-white dark:text-[#111113] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </motion.button>
      </div>

      {/* Zona de captura */}
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
      <div className="relative aspect-square w-[75%] mx-auto min-h-0 shrink-0 flex overflow-hidden rounded-2xl">
        {uploading ? (
          <div className="flex-1 rounded-2xl border border-dashed border-[var(--border)] bg-surface-2 flex items-center justify-center gap-2 text-[12px] text-text-tertiary">
            <Loader2 className="w-4 h-4 animate-spin" /> Subiendo captura...
          </div>
        ) : hasImage ? (
          <div className="group absolute inset-0 overflow-hidden rounded-2xl">
            <button type="button" onClick={() => setZoom(true)} title="Ver captura completa" className="absolute inset-0 block cursor-zoom-in">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={note} alt="Captura de la pieza" className="absolute inset-0 h-full w-full object-cover object-center" />
            </button>
            {!readOnly && (
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-gradient-to-t from-black/70 to-transparent px-2 pb-2 pt-8 text-white">
                <button type="button" onClick={() => fileRef.current?.click()} className="rounded-xl bg-white/25 px-2.5 py-1 text-[11px] font-semibold backdrop-blur hover:bg-white/40 cursor-pointer">
                  Reemplazar
                </button>
                <button type="button" onClick={() => { onNote(""); setUploadError(null); }} title="Quitar captura" className="rounded-xl bg-white/25 p-1.5 backdrop-blur hover:bg-rose-500 cursor-pointer">
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        ) : lockedEmpty ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex-1 rounded-2xl border border-dashed border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-500/10 flex flex-col items-center justify-center gap-1.5 p-3 text-center"
            title="Después de las 6:00 p. m. no se puede adjuntar contenido del día"
          >
            <motion.span
              initial={{ rotate: -12 }}
              animate={{ rotate: [-12, 10, -6, 0] }}
              transition={{ duration: 0.6 }}
              className="w-10 h-10 rounded-full bg-red-500 text-white grid place-items-center shadow-md shadow-red-500/30"
            >
              <Lock className="w-[18px] h-[18px]" />
            </motion.span>
            <span className="text-[12px] font-bold text-red-700 dark:text-red-300 leading-tight">No se puede adjuntar por tardanza</span>
            <span className="text-[10.5px] text-red-600/80 dark:text-red-300/80 leading-tight">{lockedHint ?? "Cerró a las 6:00 p. m. · entrégalo el siguiente día hábil como atrasado"}</span>
          </motion.div>
        ) : futureEmpty ? (
          <div className="flex-1 rounded-2xl border border-dashed border-[var(--border)] flex flex-col items-center justify-center gap-1 text-text-tertiary text-[11.5px]">
            <Lock className="w-4 h-4" /> Día futuro
          </div>
        ) : readOnly ? (
          <div className="flex-1 rounded-2xl border border-dashed border-[var(--border)] bg-surface-2 flex items-center justify-center text-[11.5px] text-text-tertiary">Sin captura registrada</div>
        ) : count === 0 ? (
          <div className="flex-1 rounded-2xl border border-dashed border-[var(--border)] flex items-center justify-center px-3 text-center text-[11.5px] text-text-tertiary">
            Suma una pieza para adjuntar
          </div>
        ) : (
          <div
            className={`flex-1 rounded-2xl border border-dashed flex flex-col items-center justify-center gap-2 p-2.5 text-center ${
              missing ? "border-[#F87171] bg-[#FEE2E2] text-rose-700" : "border-[var(--border)] bg-surface-2 text-text-secondary"
            }`}
          >
            <ImageIcon className="w-5 h-5" />
            <span className="text-[12px] font-semibold">{missing ? "Falta la captura" : "Adjuntar captura"}</span>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => fileRef.current?.click()} className={pillBtn}>
                <Upload className="w-3 h-3" /> Subir
              </button>
              <button type="button" onClick={pasteFromClipboard} className={pillBtn}>
                <ClipboardPaste className="w-3 h-3" /> Pegar
              </button>
            </div>
          </div>
        )}
      </div>

      {zoom && hasImage && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[200] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8" onClick={() => setZoom(false)} role="dialog" aria-label="Captura de la pieza">
          <button type="button" onClick={() => setZoom(false)} aria-label="Cerrar" className="absolute right-4 top-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer">
            <X className="w-5 h-5" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={note} alt="Captura de la pieza" onClick={(e) => e.stopPropagation()} className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl" />
        </div>,
        document.body,
      )}

      {uploadError && <p className="text-[10.5px] leading-tight text-rose-600 dark:text-rose-400">{uploadError}</p>}
    </div>
  );
}

// ─── Panel de semana ─────────────────────────────────────────────────────────
export type WeekPill = { iso: string; letter: string; selected: boolean; future: boolean; done: number; total: number };

export function WeekPanel({
  rangeLabel, pills, onPick, cl, mt, weekGoal, children,
}: {
  rangeLabel: string;
  pills: WeekPill[];
  onPick: (iso: string) => void;
  /** day = piezas del día seleccionado; week = acumulado de la semana */
  cl: { day: number; dayGoal: number; week: number; weekGoal: number };
  mt: { day: number; dayGoal: number; week: number; weekGoal: number };
  weekGoal: number;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 w-full">
      <div className="rounded-3xl bg-surface p-5 shadow-[0_4px_20px_#1111130A] flex flex-col gap-3.5">
        <h3 className="text-[15px] font-bold text-text-primary">Semana {rangeLabel}</h3>
        <div className="flex gap-1.5">
          {pills.map((p) => {
            const full = !p.future && p.total > 0 && p.done >= p.total;
            const cls = p.future
              ? "bg-surface-2 text-text-tertiary"
              : full
              ? "bg-[#DFF7EC] text-[#047857] dark:bg-emerald-500/15 dark:text-emerald-300"
              : p.done > 0
              ? "bg-[#EEF0FF] text-[#4F46E5] dark:bg-indigo-500/15 dark:text-indigo-300"
              : "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300";
            return (
              <button
                key={p.iso}
                type="button"
                onClick={() => onPick(p.iso)}
                title={p.iso}
                className={`flex-1 min-w-0 flex flex-col items-center gap-0.5 rounded-[14px] py-2 transition hover:-translate-y-0.5 hover:shadow-md active:scale-95 cursor-pointer ${cls} ${p.selected ? "border-2 border-[#6366F1]" : "border-2 border-transparent"}`}
              >
                <span className="text-[11px] font-bold">{p.letter}</span>
                {p.future ? (
                  p.selected ? <span className="text-[12px] font-bold">—</span> : <Lock className="w-3 h-3" />
                ) : (
                  <span className="text-[12px] font-bold tabular-nums">{p.done}/{p.total}</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="h-px bg-[var(--border)]" />
        <span className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary">Piezas del día seleccionado</span>
        {([["CL", cl], ["MT", mt]] as [BrandKey, { day: number; dayGoal: number; week: number; weekGoal: number }][]).map(([k, v]) => (
          <div key={k} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[12.5px]">
              <span className="font-semibold text-text-primary">{BRAND[k].name}</span>
              <span className="font-bold text-text-primary tabular-nums">{v.day}/{v.dayGoal}</span>
            </div>
            <div className="h-2 rounded-full bg-surface-2 overflow-hidden">
              <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, v.dayGoal ? (v.day / v.dayGoal) * 100 : 0)}%`, backgroundColor: BRAND[k].bar }} />
            </div>
            <span className="text-[11px] text-text-tertiary tabular-nums">Semana: {v.week}/{v.weekGoal}</span>
          </div>
        ))}
        <span className="text-[11px] text-text-tertiary">Meta semanal: {weekGoal} piezas</span>
      </div>
      {children}
    </div>
  );
}
