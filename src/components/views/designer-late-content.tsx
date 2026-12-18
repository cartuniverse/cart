"use client";

/**
 * "Contenido atrasado" del diseñador.
 * Regla: el contenido del día solo se adjunta hasta las 6:00 p. m. (Lizz publica de 6:30 a 7:30 p. m.).
 * Lo que no alcanzó se entrega el siguiente día hábil aquí, con la MISMA estructura del plan del día original,
 * y cuenta el día en que se entrega: así el contador de Lizz y las capturas quedan en el mismo día.
 */
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, Check, CheckCircle2, Clock, History, Loader2, Lock, PartyPopper } from "lucide-react";
import { popIn, staggerContainer } from "@/lib/motion-variants";
import { getDailyDesignLog, getLateDesignLogs, saveLateDesignLog } from "@/lib/supabase";
import { isValidEvidenceUrl, missingEvidenceKeys, prevBusinessDay } from "@/lib/evidence";
import type { DailyDesignLog } from "@/lib/types";
import { PieceCard, type BrandKey, type PlanItem } from "@/components/views/designer-plan-ui";

type FormatKey = "clHistorias" | "clMovimiento" | "clPost" | "clHistoriaProducto" | "clHistoriaInteractiva" | "mtHistorias" | "mtCarruseles";
const KEYS: FormatKey[] = ["clHistorias", "clMovimiento", "clPost", "clHistoriaProducto", "clHistoriaInteractiva", "mtHistorias", "mtCarruseles"];
const COUNT_FIELD: Record<FormatKey, keyof DailyDesignLog> = {
  clHistorias: "formatClHistorias", clMovimiento: "formatClMovimiento", clPost: "formatClPost",
  clHistoriaProducto: "formatClHistoriaProducto", clHistoriaInteractiva: "formatClHistoriaInteractiva",
  mtHistorias: "formatMtHistorias", mtCarruseles: "formatMtCarruseles",
};
const NOTE_FIELD: Record<FormatKey, keyof DailyDesignLog> = {
  clHistorias: "notesClHistorias", clMovimiento: "notesClMovimiento", clPost: "notesClPost",
  clHistoriaProducto: "notesClHistoriaProducto", clHistoriaInteractiva: "notesClHistoriaInteractiva",
  mtHistorias: "notesMtHistorias", mtCarruseles: "notesMtCarruseles",
};
const zero = () => Object.fromEntries(KEYS.map((k) => [k, 0])) as Record<FormatKey, number>;
const blank = () => Object.fromEntries(KEYS.map((k) => [k, ""])) as Record<FormatKey, string>;

export type LatePlan = { label: string; clTheme: string; cl: PlanItem[]; mt: PlanItem[] };

const longDay = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d, 12).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "short" }).replace(".", "");
};

export function DesignerLateContent({
  designerId,
  designerName,
  deliveredISO,
  planFor,
  editable,
  closedReason,
}: {
  designerId: string;
  designerName: string;
  /** Día en que se entrega lo atrasado (el día abierto en la vista). */
  deliveredISO: string;
  /** Plan del diseñador para un día de la semana (1 = lunes … 5 = viernes). */
  planFor: (dow: number) => LatePlan | undefined;
  /** Hoy y antes de las 6:00 p. m. */
  editable: boolean;
  /** Texto cuando no es editable (día pasado o ya cerró). */
  closedReason: string;
}) {
  const sourceISO = useMemo(() => prevBusinessDay(deliveredISO), [deliveredISO]);
  const sourceDow = useMemo(() => {
    const [y, m, d] = sourceISO.split("-").map(Number);
    return new Date(y, m - 1, d, 12).getDay();
  }, [sourceISO]);
  const plan = planFor(sourceDow);

  const [onTime, setOnTime] = useState<DailyDesignLog | null>(null);
  const [counts, setCounts] = useState(zero);
  const [notes, setNotes] = useState(blank);
  const [hadLate, setHadLate] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoaded(false);
    setDirty(false);
    setAttempted(false);
    setError(null);
    Promise.all([getDailyDesignLog(sourceISO, designerId, true).catch(() => null), getLateDesignLogs([deliveredISO], designerId)])
      .then(([orig, late]) => {
        if (!alive) return;
        setOnTime(orig);
        const l = late.find((x) => x.lateFrom === sourceISO) ?? null;
        setHadLate(!!l);
        setCounts(Object.fromEntries(KEYS.map((k) => [k, Number(l?.[COUNT_FIELD[k]] ?? 0)])) as Record<FormatKey, number>);
        setNotes(Object.fromEntries(KEYS.map((k) => [k, String(l?.[NOTE_FIELD[k]] ?? "")])) as Record<FormatKey, string>);
        setLoaded(true);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "No se pudo cargar el contenido atrasado."));
    return () => {
      alive = false;
    };
  }, [sourceISO, deliveredISO, designerId]);

  if (!plan) return null;
  const items = [
    ...plan.cl.map((f) => ({ f, brand: "CL" as BrandKey })),
    ...plan.mt.map((f) => ({ f, brand: "MT" as BrandKey })),
  ];
  /** Entregado a tiempo el día original (pieza + captura antes de las 6 p. m.). */
  const deliveredOnTime = (k: string) =>
    !!onTime && Number(onTime[COUNT_FIELD[k as FormatKey]] ?? 0) >= 1 && isValidEvidenceUrl(String(onTime[NOTE_FIELD[k as FormatKey]] ?? ""));
  const pending = items.filter(({ f }) => !deliveredOnTime(f.key));
  const lateDone = pending.filter(({ f }) => counts[f.key as FormatKey] >= 1 && isValidEvidenceUrl(notes[f.key as FormatKey])).length;
  const missing = missingEvidenceKeys(
    counts,
    Object.fromEntries(KEYS.map((k) => [k, notes[k] ? [notes[k]] : []])) as Partial<Record<FormatKey, string[]>>
  );

  const save = async () => {
    if (!editable) return setError(closedReason);
    if (missing.length) {
      setAttempted(true);
      return setError("Cada pieza atrasada necesita su captura para guardar.");
    }
    if (!hadLate && Object.values(counts).every((n) => n === 0)) return setError("Suma al menos una pieza atrasada y adjunta su captura.");
    setSaving(true);
    setError(null);
    try {
      await saveLateDesignLog({
        date: deliveredISO,
        lateFrom: sourceISO,
        designerId,
        designerName,
        formatClHistorias: counts.clHistorias, formatClMovimiento: counts.clMovimiento, formatClPost: counts.clPost,
        formatClHistoriaProducto: counts.clHistoriaProducto, formatClHistoriaInteractiva: counts.clHistoriaInteractiva,
        formatMtHistorias: counts.mtHistorias, formatMtCarruseles: counts.mtCarruseles,
        notesClHistorias: notes.clHistorias, notesClMovimiento: notes.clMovimiento, notesClPost: notes.clPost,
        notesClHistoriaProducto: notes.clHistoriaProducto, notesClHistoriaInteractiva: notes.clHistoriaInteractiva,
        notesMtHistorias: notes.mtHistorias, notesMtCarruseles: notes.mtCarruseles,
      });
      setHadLate(true);
      setDirty(false);
      setAttempted(false);
      setSaved(true);
      window.dispatchEvent(new Event("daily_log_updated"));
      setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el contenido atrasado.");
    } finally {
      setSaving(false);
    }
  };

  const nothingPending = loaded && pending.length === 0;
  // Si todo el día anterior se entregó a tiempo, no hay nada atrasado que mostrar.
  if (nothingPending && !hadLate) return null;

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: 0.1 }}
      className="rounded-[28px] border-2 border-amber-200 dark:border-amber-500/30 bg-gradient-to-br from-amber-50 to-orange-50/60 dark:from-amber-500/10 dark:to-orange-500/5 p-5 sm:p-6 flex flex-col gap-4"
    >
      {/* Encabezado */}
      <div className="flex flex-wrap items-start gap-3">
        <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white grid place-items-center shadow-md shadow-amber-500/30 shrink-0">
          <History className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-[220px]">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[17px] font-extrabold text-amber-900 dark:text-amber-200">Contenido atrasado</h3>
            <span className="rounded-full bg-white/80 dark:bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300 capitalize">
              Del {longDay(sourceISO)} · {plan.clTheme}
            </span>
          </div>
          <p className="text-[12.5px] text-amber-800/80 dark:text-amber-200/80 mt-1 leading-snug">
            Lo que no alcanzaste a adjuntar antes de las 6:00 p. m. del {longDay(sourceISO)} se entrega aquí, con la misma estructura de ese día.
            Lizz lo publica hoy junto con el contenido de hoy.
          </p>
        </div>
        {!nothingPending && (
          <div className="flex items-center gap-2">
            <span className="rounded-2xl bg-white/80 dark:bg-white/10 px-3 py-2 text-[12px] font-bold text-amber-900 dark:text-amber-200 tabular-nums" title="Piezas atrasadas con captura / pendientes del día original">
              {lateDone}/{pending.length} entregadas
            </span>
            <motion.button
              type="button"
              onClick={save}
              disabled={saving || !loaded || !editable || (!dirty && !attempted)}
              whileHover={editable ? { scale: 1.03 } : undefined}
              whileTap={editable ? { scale: 0.96 } : undefined}
              className="h-10 px-4 rounded-full bg-amber-500 hover:bg-amber-600 text-white text-[13px] font-bold flex items-center gap-1.5 shadow-md shadow-amber-500/25 disabled:bg-amber-300/70 dark:disabled:bg-amber-500/30 disabled:shadow-none disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <AnimatePresence mode="wait" initial={false}>
                {saving ? (
                  <motion.span key="s" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5">
                    <Loader2 className="w-4 h-4 animate-spin" /> Guardando…
                  </motion.span>
                ) : !editable ? (
                  <motion.span key="l" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5">
                    <Lock className="w-4 h-4" /> Cerrado
                  </motion.span>
                ) : saved ? (
                  <motion.span key="ok" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> ¡Atrasado guardado!
                  </motion.span>
                ) : (
                  <motion.span key="g" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5">
                    <Check className="w-4 h-4" /> {hadLate && !dirty ? "Guardado" : "Guardar atrasado"}
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>
          </div>
        )}
      </div>

      {!editable && !nothingPending && (
        <div className="flex items-center gap-2 rounded-2xl bg-white/70 dark:bg-white/5 px-3.5 py-2.5 text-[12px] font-semibold text-amber-900 dark:text-amber-200">
          <Clock className="w-4 h-4 shrink-0" /> {closedReason}
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-2xl bg-red-50 dark:bg-red-500/10 px-3.5 py-2.5 text-[12px] font-semibold text-red-700 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {!loaded ? (
        <div className="flex items-center justify-center gap-2 py-6 text-[12.5px] text-amber-800/70">
          <Loader2 className="w-4 h-4 animate-spin" /> Revisando el {longDay(sourceISO)}…
        </div>
      ) : nothingPending ? (
        <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex items-center gap-3 rounded-2xl bg-white/80 dark:bg-white/5 px-4 py-3.5">
          <PartyPopper className="w-5 h-5 text-emerald-600" />
          <span className="text-[13px] font-semibold text-emerald-800 dark:text-emerald-300">
            Todo el {longDay(sourceISO)} se entregó a tiempo. No hay contenido atrasado.
          </span>
        </motion.div>
      ) : (
        <motion.div key={sourceISO} variants={staggerContainer} initial="hidden" animate="show" className="grid grid-cols-1 @lg:grid-cols-2 @3xl:grid-cols-3 gap-4">
          {pending.map(({ f, brand }) => {
            const k = f.key as FormatKey;
            if (deliveredOnTime(k)) {
              // Ya entregado el día original: se muestra para conservar la estructura, sin poder tocarlo
              return (
                <motion.div key={k} variants={popIn} className="flex">
                  <div className="w-full rounded-[24px] bg-white/60 dark:bg-white/5 border-2 border-emerald-200 dark:border-emerald-500/30 p-[18px] flex flex-col gap-2 opacity-90">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-bold text-text-secondary">{brand}</span>
                      <CheckCircle2 className="ml-auto w-[18px] h-[18px] text-emerald-500" />
                    </div>
                    <div className="text-[15px] font-bold text-text-primary leading-tight truncate">{f.title}</div>
                    <div className="text-[11.5px] text-text-tertiary truncate">{f.hint}</div>
                    {(() => {
                      const img = String(onTime?.[NOTE_FIELD[k]] ?? "");
                      return isValidEvidenceUrl(img) ? (
                        <div className="relative block aspect-square w-[75%] mx-auto overflow-hidden rounded-2xl bg-surface-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={img} alt={`Captura de ${f.title}`} className="absolute inset-0 h-full w-full object-cover" />
                        </div>
                      ) : null;
                    })()}
                    <div className="mt-auto rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2.5 text-[12px] font-semibold text-emerald-700 dark:text-emerald-300 text-center">
                      Entregada a tiempo el {longDay(sourceISO).split(" ")[0]}
                    </div>
                  </div>
                </motion.div>
              );
            }
            return (
              <motion.div key={k} variants={popIn} className="flex">
                <PieceCard
                  formatKey={`late-${k}`}
                  brand={brand}
                  title={f.title}
                  hint={`Atrasado · ${f.hint}`}
                  count={counts[k]}
                  note={notes[k]}
                  designerId={designerId}
                  date={deliveredISO}
                  readOnly={!editable}
                  locked={!editable}
                  lockedHint="El plazo para entregar este atrasado ya cerró"
                  tone="late"
                  showMissing={attempted}
                  onDelta={(d) => {
                    if (!editable) return;
                    setCounts((p) => ({ ...p, [k]: Math.max(0, p[k] + d) }));
                    setDirty(true);
                  }}
                  onNote={(v) => {
                    if (!editable) return;
                    setNotes((p) => ({ ...p, [k]: v }));
                    setDirty(true);
                  }}
                />
              </motion.div>
            );
          })}
        </motion.div>
      )}
    </motion.section>
  );
}
