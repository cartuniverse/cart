"use client";

import { useRef } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Plus, Trash2 } from "lucide-react";
import type { EvidenceItem } from "@/lib/supabase";

/**
 * Slot de evidencia (capturas de pantalla) para un formato.
 * - `required`: el formato tiene piezas > 0, así que necesita al menos una captura.
 * - `readOnly`: día cerrado; se pueden ver las capturas pero no agregar ni borrar.
 */
export function EvidenceSlot({
  title,
  hint,
  color,
  items,
  required,
  readOnly,
  uploading,
  onFiles,
  onRemove,
  onPreview,
}: {
  title: string;
  hint?: string;
  color: string;
  items: EvidenceItem[];
  required: boolean;
  readOnly: boolean;
  uploading: boolean;
  onFiles: (files: File[]) => void;
  onRemove: (item: EvidenceItem) => void;
  onPreview: (url: string, title: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const missing = required && items.length === 0;

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (readOnly) return;
    const files = Array.from(e.clipboardData.items)
      .filter((i) => i.type.startsWith("image/"))
      .map((i) => i.getAsFile())
      .filter((f): f is File => !!f);
    if (files.length > 0) {
      e.preventDefault();
      onFiles(files);
    }
  };

  return (
    <div
      onPaste={handlePaste}
      tabIndex={readOnly ? -1 : 0}
      className={`rounded-xl p-3 flex flex-col gap-2.5 shadow-2xs border outline-none transition ${
        missing
          ? "border-rose-500/60 bg-rose-500/5"
          : "border-[var(--border)] bg-surface-2/60 focus:border-text-tertiary/50"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[12px] font-bold text-text-primary leading-tight truncate">{title}</div>
          <div className="text-[10px] text-text-tertiary">
            {hint ? `${hint} · ` : ""}
            {items.length} {items.length === 1 ? "captura" : "capturas"}
          </div>
        </div>
        {missing ? (
          <span className="shrink-0 flex items-center gap-1 text-[10px] font-bold text-rose-600 dark:text-rose-400">
            <AlertTriangle className="w-3 h-3" /> Obligatoria
          </span>
        ) : items.length > 0 ? (
          <span className="shrink-0 flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-3 h-3" /> Lista
          </span>
        ) : (
          <span className="w-2 h-2 rounded-full mt-1" style={{ backgroundColor: color }} />
        )}
      </div>

      {items.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-3 p-1">
          {items.map((it, idx) => (
            <div key={it.id} className="relative max-w-[110px]">
              <button
                type="button"
                onClick={() => onPreview(it.url, `${title} #${idx + 1}`)}
                className="block w-full aspect-[9/16] rounded-xl overflow-hidden border border-border bg-surface cursor-zoom-in"
                title="Ver captura en grande"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={it.url} alt={`${title} #${idx + 1}`} loading="lazy" className="w-full h-full object-cover" />
              </button>
              {!readOnly && (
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
        </div>
      )}

      {!readOnly && (
        <>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length > 0) onFiles(files);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            className="w-full h-9 rounded-lg bg-surface hover:bg-surface-2 text-text-secondary hover:text-text-primary flex items-center justify-center gap-1.5 text-[11px] font-semibold transition cursor-pointer border border-dashed border-border disabled:opacity-60"
          >
            {uploading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color }} />
                <span>Subiendo...</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" style={{ color }} />
                <span>{items.length > 0 ? "Adjuntar otra captura" : "Adjuntar o pegar captura"}</span>
              </>
            )}
          </button>
        </>
      )}

      {readOnly && items.length === 0 && (
        <div className="text-[10.5px] text-text-tertiary text-center py-1">Sin capturas registradas</div>
      )}
    </div>
  );
}
