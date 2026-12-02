"use client";

import { useRef, useState } from "react";
import { ChevronDown, Info, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import type { EvidenceItem } from "@/lib/supabase";
import { isEditableDay } from "@/lib/evidence";

/** Botón rosado "¿Hay contenido adicional?" para la esquina superior derecha de cada componente. */
export function ExtraCapturesButton({
  allowed,
  count,
  open,
  onToggle,
}: {
  allowed: number;
  count: number;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="h-8 px-3 rounded-xl bg-surface-2/70 hover:bg-surface-2 border border-[var(--border)] text-text-secondary hover:text-text-primary text-[11.5px] font-semibold flex items-center gap-1.5 cursor-pointer transition shrink-0"
    >
      <Sparkles className="w-3.5 h-3.5" />
      ¿Hay contenido adicional?
      {allowed > 0 && <span className="h-4.5 min-w-5 px-1.5 rounded-md bg-surface text-text-secondary text-[10px] font-bold flex items-center justify-center tabular-nums">{count}/{allowed}</span>}
      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
    </button>
  );
}

/**
 * Panel de capturas adicionales (9:16). Solo se habilita si esa semana hay contenido adicional
 * registrado para esa sección y marca, y no deja adjuntar más capturas que piezas documentadas.
 */
export function ExtraCapturesPanel({
  open,
  title,
  project,
  allowed,
  items,
  canEdit,
  uploading,
  onFiles,
  onRemove,
  onPreview,
}: {
  open: boolean;
  title: string;
  project: string;
  /** Piezas adicionales registradas esta semana (de Lizz, Samuel o Miguel) para esta sección y marca */
  allowed: number;
  /** Capturas adicionales ya adjuntas esta semana */
  items: EvidenceItem[];
  canEdit: boolean;
  uploading: boolean;
  onFiles: (files: File[]) => void;
  onRemove: (item: EvidenceItem) => void;
  onPreview: (url: string, title: string) => void;
}) {
  const [note, setNote] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const remaining = Math.max(0, allowed - items.length);

  const handle = (files: File[]) => {
    if (files.length === 0) return;
    if (remaining === 0) {
      setNote(`Ya adjuntaste ${items.length} de ${allowed} capturas. Coincide con lo documentado.`);
      return;
    }
    if (files.length > remaining) setNote(`Solo caben ${remaining} más (hay ${allowed} piezas adicionales documentadas). Se adjuntaron las primeras ${remaining}.`);
    else setNote(null);
    onFiles(files.slice(0, remaining));
  };

  if (!open) return null;

  return (
    <div className="pt-3 border-t border-[var(--border)] flex flex-col gap-3">

      {open &&
        (allowed === 0 ? (
          <div className="rounded-xl bg-surface-2/60 px-3.5 py-3 text-[12px] text-text-secondary flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-px text-text-tertiary" />
            <span>
              Esta semana no hay contenido adicional registrado en <strong>{title}</strong> · {project}. Esta opción se habilita cuando tú, Samuel o Miguel lo
              registren con «Registrar contenido adicional».
            </span>
          </div>
        ) : (
          <div className="rounded-2xl bg-surface-2/40 p-3 flex flex-col gap-3">
            <p className="text-[12px] text-text-secondary leading-snug">
              Hay <strong className="text-text-primary">{allowed}</strong> {allowed === 1 ? "pieza adicional documentada" : "piezas adicionales documentadas"} esta semana en{" "}
              {title} · {project}. Adjunta la captura de cada una que publicaste ({items.length}/{allowed}).
            </p>

            <div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-3">
              {items.map((it, idx) => (
                <div key={it.id} className="relative max-w-[110px]">
                  <button
                    type="button"
                    onClick={() => onPreview(it.url, `Adicional ${title} #${idx + 1}`)}
                    className="block w-full aspect-[9/16] rounded-xl overflow-hidden border border-[var(--border)] bg-surface cursor-zoom-in"
                    title="Ver captura en grande"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={it.url} alt={`Adicional ${idx + 1}`} loading="lazy" className="w-full h-full object-cover" />
                  </button>
                  {canEdit && isEditableDay(it.date) && (
                    <button
                      type="button"
                      onClick={() => onRemove(it)}
                      title="Eliminar captura"
                      className="absolute top-1 right-1 w-6 h-6 rounded-md bg-black/65 text-white hover:bg-rose-600 flex items-center justify-center transition cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}

              {canEdit && remaining > 0 && (
                <>
                  <input
                    ref={inputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      handle(Array.from(e.target.files ?? []));
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    disabled={uploading}
                    className="max-w-[110px] w-full aspect-[9/16] rounded-xl border-2 border-dashed border-[var(--border)] bg-surface text-text-secondary hover:text-text-primary hover:bg-surface-2 flex flex-col items-center justify-center gap-1.5 text-[10.5px] font-semibold cursor-pointer disabled:opacity-60 transition"
                  >
                    {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    {uploading ? "Subiendo..." : "Adjuntar captura"}
                  </button>
                </>
              )}
            </div>

            {!canEdit && <p className="text-[11px] text-text-tertiary">Día cerrado: solo se pueden adjuntar capturas en los días de la semana actual (hasta hoy).</p>}
            {note && <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">{note}</p>}
            {canEdit && remaining === 0 && <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">Listo: las capturas coinciden con las piezas documentadas.</p>}
          </div>
        ))}
    </div>
  );
}
