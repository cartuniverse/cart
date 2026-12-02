"use client";

import { AlertTriangle, CheckCircle2, X } from "lucide-react";

/**
 * Modal que aparece SOLO al pulsar "Guardar día" cuando hay formatos con piezas
 * pero sin su captura. Explica qué se debe adjuntar (y qué no).
 */
export function EvidenceRequiredModal({
  open,
  missing,
  onClose,
}: {
  open: boolean;
  missing: string[];
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="evidence-modal-title"
    >
      <div
        className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto bg-surface rounded-3xl p-6 shadow-2xl border border-[var(--border)]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-surface-2 flex items-center justify-center text-text-secondary hover:text-text-primary cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-start gap-3 pr-8">
          <div className="w-10 h-10 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h2 id="evidence-modal-title" className="text-[16px] font-bold text-text-primary leading-tight">
              No puedes guardar el día todavía
            </h2>
            <p className="text-[12.5px] text-text-secondary mt-1 leading-snug">
              Es <strong className="text-text-primary">obligatorio</strong> adjuntar la imagen de cada pieza registrada,
              de un día de la semana actual (lunes a viernes), para poder guardar.
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-rose-500/5 border border-rose-500/30 p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wide text-rose-600 dark:text-rose-400 mb-1.5">
            Falta la captura de
          </div>
          <ul className="flex flex-col gap-1">
            {missing.map((name) => (
              <li key={name} className="text-[13px] font-semibold text-text-primary flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                {name}
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-4 flex flex-col gap-2.5">
          <div className="rounded-2xl bg-emerald-500/5 border border-emerald-500/30 p-3.5 flex gap-2.5">
            <CheckCircle2 className="w-4.5 h-4.5 text-emerald-500 shrink-0 mt-0.5" />
            <div className="text-[12.5px] text-text-primary leading-snug">
              <strong>Sí adjuntar:</strong> únicamente la <strong>imagen de la pieza</strong>. Si la pieza es un video,
              una captura del video (fotograma o portada) recortada solo a la pieza.
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full h-11 rounded-xl bg-[#111113] text-white dark:bg-white dark:text-[#111113] text-[13px] font-bold hover:opacity-90 active:scale-[0.99] transition cursor-pointer"
        >
          Entendido, adjuntar ahora
        </button>
      </div>
    </div>
  );
}
