"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { popIn, staggerContainer } from "@/lib/motion-variants";
import { DayHero, PieceCard, WeekPanel, type BrandKey, type DayStatus, type WeekPill } from "@/components/views/designer-plan-ui";
import { AlarmClock, Check, ChevronLeft, ChevronRight, FilePlus2, Loader2, Lock } from "lucide-react";
import {
  getCanonicalDesignerId,
  getDailyDesignLog,
  getMonthlyDesignLogs,
  getWeeklyDesignLogs,
  saveDailyDesignLog,
} from "@/lib/supabase";
import type { DailyDesignLog } from "@/lib/types";
import { EvidenceRequiredModal } from "@/components/evidence-required-modal";
import { ExtraContentButton } from "@/components/extra-content-button";
import { CUTOFF_LABEL, PUBLISH_WINDOW_LABEL, designerDayClosedMessage, designerDayState, isCutoffExempt, minutesToCutoff, missingEvidenceKeys, todayIsoBogota } from "@/lib/evidence";
import { DesignerLateContent } from "@/components/views/designer-late-content";

// ─── Tipos internos ───────────────────────────────────────────────────────────
type FormatKey = "clHistorias" | "clMovimiento" | "clPost" | "clHistoriaProducto" | "clHistoriaInteractiva" | "mtHistorias" | "mtCarruseles";
type CountsState = Record<FormatKey, number>;
type NotesState = Record<FormatKey, string>;

// ─── Plan semanal: información capturada de la imagen ─────────────────────────
// Distribución según la asignación: Samuel vs Miguel
type DayPlan = {
  label: string;
  shortLabel: string;
  clTheme: string;
  isCreativo: boolean;
  creativoTag?: string;
  dayColor: string;
  cl: { key: FormatKey; title: string; hint: string }[];
  mt: { key: FormatKey; title: string; hint: string }[];
};

// Cronograma de SAMUEL — CL alterna: Lun/Mié/Vie = Historia producto · Mar/Jue = Historia interactiva
export const SAMUEL_WEEK_PLAN: Record<number, DayPlan> = {
  1: {
    label: "Lunes", shortLabel: "L",
    clTheme: "Traje hombre",
    isCreativo: false,
    dayColor: "#4a6fa5",
    cl: [
      { key: "clHistorias", title: "Orgánico traje", hint: "Traje hombre · story flat lay" },
      { key: "clMovimiento", title: "Carrusel", hint: "5–7 slides de producto" },
      { key: "clPost", title: "Testimonio", hint: "Review de cliente en feed" },
      { key: "clHistoriaProducto", title: "Historia producto", hint: "Historia de producto CL · story" },
    ],
    mt: [
      { key: "mtHistorias", title: "Orgánico producto", hint: "Catálogo editorial MT" },
      { key: "mtCarruseles", title: "Imagen producto (historia)", hint: "Imagen de producto story" },
    ],
  },
  2: {
    label: "Martes", shortLabel: "M",
    clTheme: "Novias",
    isCreativo: true,
    creativoTag: "Creativo 1/2",
    dayColor: "#a04e6a",
    cl: [
      { key: "clHistorias", title: "Orgánico novias", hint: "Novias · story editorial" },
      { key: "clMovimiento", title: "Creativo (Disney)", hint: "Video creativo Disney CL" },
      { key: "clPost", title: "Post", hint: "Publicación cuadrada/portrait" },
      { key: "clHistoriaInteractiva", title: "Historia interactiva", hint: "Encuesta o trivia CL · story" },
    ],
    mt: [
      { key: "mtHistorias", title: "Imagen interactiva (historia)", hint: "Trivia o encuesta MT" },
      { key: "mtCarruseles", title: "Carrusel", hint: "5–7 slides editorial MT" },
    ],
  },
  3: {
    label: "Miércoles", shortLabel: "Mi",
    clTheme: "Quinces",
    isCreativo: false,
    dayColor: "#6a5a9e",
    cl: [
      { key: "clHistorias", title: "Orgánico quince", hint: "Quinces · story flat lay" },
      { key: "clMovimiento", title: "Carrusel", hint: "5–7 slides de producto" },
      { key: "clPost", title: "Testimonio", hint: "Review de cliente en feed" },
      { key: "clHistoriaProducto", title: "Historia producto", hint: "Historia de producto CL · story" },
    ],
    mt: [
      { key: "mtHistorias", title: "Orgánico producto", hint: "Catálogo editorial MT" },
      { key: "mtCarruseles", title: "Imagen producto (historia)", hint: "Imagen de producto story" },
    ],
  },
  4: {
    label: "Jueves", shortLabel: "J",
    clTheme: "Primera comunión",
    isCreativo: true,
    creativoTag: "Creativo 2/2",
    dayColor: "#3d7a60",
    cl: [
      { key: "clHistorias", title: "Orgánico comunión", hint: "Primera comunión · story" },
      { key: "clMovimiento", title: "Creativo (Disney)", hint: "Video creativo Disney CL" },
      { key: "clPost", title: "Post", hint: "Publicación cuadrada/portrait" },
      { key: "clHistoriaInteractiva", title: "Historia interactiva", hint: "Encuesta o trivia CL · story" },
    ],
    mt: [
      { key: "mtHistorias", title: "Imagen interactiva (historia)", hint: "Trivia o encuesta MT" },
      { key: "mtCarruseles", title: "Carrusel", hint: "5–7 slides editorial MT" },
    ],
  },
  5: {
    label: "Viernes", shortLabel: "V",
    clTheme: "Gala",
    isCreativo: false,
    dayColor: "#b07a3c",
    cl: [
      { key: "clHistorias", title: "Orgánico gala", hint: "Gala · story editorial" },
      { key: "clMovimiento", title: "Carrusel", hint: "5–7 slides de producto" },
      { key: "clPost", title: "Testimonio", hint: "Review de cliente en feed" },
      { key: "clHistoriaProducto", title: "Historia producto", hint: "Historia de producto CL · story" },
    ],
    mt: [
      { key: "mtHistorias", title: "Orgánico producto", hint: "Catálogo editorial MT" },
      { key: "mtCarruseles", title: "Imagen producto (historia)", hint: "Imagen de producto story" },
    ],
  },
};

// Cronograma de MIGUEL — CL alterna: Lun/Mié/Vie = Historia producto · Mar/Jue = Historia interactiva
export const MIGUEL_WEEK_PLAN: Record<number, DayPlan> = {
  1: {
    label: "Lunes", shortLabel: "L",
    clTheme: "Traje hombre",
    isCreativo: true,
    creativoTag: "Creativo 1/3",
    dayColor: "#4a6fa5",
    cl: [
      { key: "clHistorias", title: "Orgánico traje", hint: "Traje hombre · story flat lay" },
      { key: "clMovimiento", title: "Creativo (yapping)", hint: "Video creativo Yapping CL" },
      { key: "clPost", title: "Post", hint: "Publicación en feed" },
      { key: "clHistoriaProducto", title: "Historia producto", hint: "Historia de producto CL · story" },
    ],
    mt: [
      { key: "mtHistorias", title: "Imagen interactiva (historia)", hint: "Trivia o encuesta MT" },
      { key: "mtCarruseles", title: "Carrusel", hint: "5–7 slides editorial MT" },
    ],
  },
  2: {
    label: "Martes", shortLabel: "M",
    clTheme: "Novias",
    isCreativo: false,
    dayColor: "#a04e6a",
    cl: [
      { key: "clHistorias", title: "Orgánico novias", hint: "Novias · story editorial" },
      { key: "clMovimiento", title: "Carrusel", hint: "5–7 slides de novias" },
      { key: "clPost", title: "Testimonio", hint: "Review de cliente en feed" },
      { key: "clHistoriaInteractiva", title: "Historia interactiva", hint: "Encuesta o trivia CL · story" },
    ],
    mt: [
      { key: "mtHistorias", title: "Orgánico producto", hint: "Catálogo editorial MT" },
      { key: "mtCarruseles", title: "Imagen producto (historia)", hint: "Imagen de producto story" },
    ],
  },
  3: {
    label: "Miércoles", shortLabel: "Mi",
    clTheme: "Quinces",
    isCreativo: true,
    creativoTag: "Creativo 2/3",
    dayColor: "#6a5a9e",
    cl: [
      { key: "clHistorias", title: "Orgánico quince", hint: "Quinces · story flat lay" },
      { key: "clMovimiento", title: "Creativo (yapping)", hint: "Video creativo Yapping CL" },
      { key: "clPost", title: "Post", hint: "Publicación en feed" },
      { key: "clHistoriaProducto", title: "Historia producto", hint: "Historia de producto CL · story" },
    ],
    mt: [
      { key: "mtHistorias", title: "Creativo (yapping)", hint: "Video creativo Yapping MT" },
      { key: "mtCarruseles", title: "Imagen interactiva (historia)", hint: "Trivia o encuesta MT" },
    ],
  },
  4: {
    label: "Jueves", shortLabel: "J",
    clTheme: "Primera comunión",
    isCreativo: false,
    dayColor: "#3d7a60",
    cl: [
      { key: "clHistorias", title: "Orgánico comunión", hint: "Primera comunión · story" },
      { key: "clMovimiento", title: "Carrusel", hint: "5–7 slides de comunión" },
      { key: "clPost", title: "Testimonio", hint: "Review de cliente en feed" },
      { key: "clHistoriaInteractiva", title: "Historia interactiva", hint: "Encuesta o trivia CL · story" },
    ],
    mt: [
      { key: "mtHistorias", title: "Orgánico producto", hint: "Catálogo editorial MT" },
      { key: "mtCarruseles", title: "Imagen producto (historia)", hint: "Imagen de producto story" },
    ],
  },
  5: {
    label: "Viernes", shortLabel: "V",
    clTheme: "Gala",
    isCreativo: true,
    creativoTag: "Creativo 3/3",
    dayColor: "#b07a3c",
    cl: [
      { key: "clHistorias", title: "Orgánico gala", hint: "Gala · story editorial" },
      { key: "clMovimiento", title: "Creativo", hint: "Video creativo de gala CL" },
      { key: "clPost", title: "Post", hint: "Publicación en feed" },
      { key: "clHistoriaProducto", title: "Historia producto", hint: "Historia de producto CL · story" },
    ],
    mt: [
      { key: "mtHistorias", title: "Imagen interactiva (historia)", hint: "Trivia o encuesta MT" },
    ],
  },
};

// ─── Helpers de fecha ─────────────────────────────────────────────────────────
function formatDateDisplay(d: Date): string {
  const days = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getWeekDays(d: Date): Date[] {
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const mon = new Date(d);
  mon.setDate(d.getDate() + diff);
  return Array.from({ length: 5 }, (_, i) => { const nd = new Date(mon); nd.setDate(mon.getDate() + i); return nd; });
}

const emptyCounts = (): CountsState => ({ clHistorias: 0, clMovimiento: 0, clPost: 0, clHistoriaProducto: 0, clHistoriaInteractiva: 0, mtHistorias: 0, mtCarruseles: 0 });
const emptyNotes = (): NotesState => ({ clHistorias: "", clMovimiento: "", clPost: "", clHistoriaProducto: "", clHistoriaInteractiva: "", mtHistorias: "", mtCarruseles: "" });

// ─── Componente principal ─────────────────────────────────────────────────────
export function DesignerDailyView({
  designerId = "designer",
  designerName = "Diseñador",
  designerEmail,
  initialDate,
}: {
  designerId?: string;
  designerName?: string;
  designerEmail?: string;
  /** YYYY-MM-DD: día con el que se abre la vista (por ejemplo, desde el dashboard). */
  initialDate?: string;
}) {
  // Determinar si es Miguel o Samuel según email, id o nombre
  const isMiguel = useMemo(() => {
    const s = `${designerEmail ?? ""} ${designerId} ${designerName}`.toLowerCase();
    return s.includes("miguel") || s.includes("bolivar");
  }, [designerEmail, designerId, designerName]);

  const activeWeekPlan = isMiguel ? MIGUEL_WEEK_PLAN : SAMUEL_WEEK_PLAN;
  const CL_PLAN_WEEK = 20; // 4 formatos CL/día × 5 días (alternando hist. producto / hist. interactiva)
  const MT_PLAN_WEEK = isMiguel ? 9 : 10;
  const TOTAL_PLAN_WEEK = isMiguel ? 29 : 30; // 20 CL + 9/10 MT

  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    if (initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate)) {
      const [y, m, d] = initialDate.split("-").map(Number);
      return new Date(y, m - 1, d, 12, 0, 0);
    }
    // Usar fecha actual local sin hardcodear
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  });
  const [counts, setCounts] = useState<CountsState>(emptyCounts);
  const [notes, setNotes] = useState<NotesState>(emptyNotes);
  const [isSaving, setIsSaving] = useState(false);
  const [showSaved, setShowSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [dayLoaded, setDayLoaded] = useState(false);
  const [hadLog, setHadLog] = useState(false); // el día ya tenía un registro guardado
  // El aviso y el rojo SOLO aparecen después de pulsar "Guardar día" (no al pulsar "+")
  const [attemptedSave, setAttemptedSave] = useState(false);
  const [showEvidenceModal, setShowEvidenceModal] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [weeklyLogs, setWeeklyLogs] = useState<Record<string, DailyDesignLog>>({});
  const [monthLogs, setMonthLogs] = useState<Record<string, DailyDesignLog>>({});

  // Mes visible en el calendario mensual
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));

  const weekDays = useMemo(() => getWeekDays(selectedDate), [selectedDate]);
  const weekISOs = useMemo(() => weekDays.map(toISO), [weekDays]);
  const currentISO = toISO(selectedDate);
  const dow = selectedDate.getDay(); // 0=dom … 6=sab
  const todayPlan: DayPlan = activeWeekPlan[dow] ?? activeWeekPlan[1];
  const clTodayTarget = todayPlan.cl.length;
  const mtTodayTarget = todayPlan.mt.length;
  const planDiaTotal = clTodayTarget + mtTodayTarget;

  // Cargar registro del día y semana actual
  useEffect(() => {
    let active = true;
    // Mientras carga (o si falla) NO se puede guardar: evita pisar datos reales con ceros.
    setDayLoaded(false);
    setAttemptedSave(false);
    setShowEvidenceModal(false);
    setSaveError(null);
    getDailyDesignLog(currentISO, designerId, true).then((log) => {
      if (!active) return;
      setHadLog(!!log);
      if (log) {
        setCounts({
          clHistorias: log.formatClHistorias,
          clMovimiento: log.formatClMovimiento,
          clPost: log.formatClPost ?? 0,
          clHistoriaProducto: log.formatClHistoriaProducto ?? 0,
          clHistoriaInteractiva: log.formatClHistoriaInteractiva ?? 0,
          mtHistorias: log.formatMtHistorias,
          mtCarruseles: log.formatMtCarruseles,
        });
        setNotes({
          clHistorias: log.notesClHistorias,
          clMovimiento: log.notesClMovimiento,
          clPost: log.notesClPost ?? "",
          clHistoriaProducto: log.notesClHistoriaProducto ?? "",
          clHistoriaInteractiva: log.notesClHistoriaInteractiva ?? "",
          mtHistorias: log.notesMtHistorias,
          mtCarruseles: log.notesMtCarruseles,
        });
      } else {
        setCounts(emptyCounts());
        setNotes(emptyNotes());
      }
      setHasUnsavedChanges(false);
      setDayLoaded(true);
    }).catch((e) => {
      if (!active) return;
      console.error(e);
      setSaveError(e instanceof Error ? e.message : "No se pudo cargar el día. Recarga la página.");
    });
    getWeeklyDesignLogs(weekISOs, designerId).then((w) => { if (active) setWeeklyLogs(w); });
    return () => { active = false; };
  }, [currentISO, designerId, weekISOs]);

  // Sincronizar mes visible si se cambia de fecha a otro mes
  useEffect(() => {
    if (calendarMonth.getFullYear() !== selectedDate.getFullYear() || calendarMonth.getMonth() !== selectedDate.getMonth()) {
      setCalendarMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
    }
  }, [selectedDate]);

  // Cargar registros mensuales para pintar el calendario
  useEffect(() => {
    getMonthlyDesignLogs(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, designerId).then(setMonthLogs);
  }, [calendarMonth, designerId]);

  // Regla de cierre: solo HOY y antes de las 6:00 p. m. (Bogotá). El reloj se refresca para cerrar en vivo.
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const cutoffExempt = isCutoffExempt(designerId);
  const rawDayState = designerDayState(currentISO, new Date(nowTick));
  // Exentos de la regla de las 6 p. m.: cualquier día no futuro queda abierto.
  const dayState = cutoffExempt && rawDayState === "closed" ? "open" : rawDayState;
  const isEditable = dayState === "open";
  const minsLeft = minutesToCutoff(new Date(nowTick));

  const updateCount = (key: FormatKey, delta: number) => {
    if (!isEditable) return;
    setCounts((p) => ({ ...p, [key]: Math.max(0, p[key] + delta) }));
    setHasUnsavedChanges(true);
  };

  const updateNote = (key: FormatKey, value: string) => {
    if (!isEditable) return;
    setNotes((p) => ({ ...p, [key]: value }));
    setHasUnsavedChanges(true);
  };

  // Formatos con piezas > 0 que no tienen captura válida (URL en el servidor)
  const missingFormats = useMemo(
    () => missingEvidenceKeys(counts, Object.fromEntries(Object.entries(notes).map(([k, v]) => [k, v ? [v] : []])) as Partial<Record<FormatKey, string[]>>),
    [counts, notes]
  );

  const handleSave = async () => {
    if (!dayLoaded) return;
    if (!isEditable) {
      setSaveError(designerDayClosedMessage(currentISO));
      return;
    }
    if (missingFormats.length > 0) {
      // Recién aquí (al guardar) se marcan en rojo las tarjetas y se muestra el modal
      setAttemptedSave(true);
      setSaveError(null);
      setShowEvidenceModal(true);
      return;
    }
    // Un día nuevo sin ninguna pieza no se puede guardar (no habría evidencia que respalde nada)
    if (!hadLog && Object.values(counts).every((n) => n === 0)) {
      setSaveError("No hay piezas registradas. Suma al menos una pieza y adjunta su captura de pantalla para guardar el día.");
      return;
    }
    setIsSaving(true);
    setSaveError(null);
    try {
      const saved = await saveDailyDesignLog({
        date: currentISO, designerId, designerName,
        formatClHistorias: counts.clHistorias, formatClMovimiento: counts.clMovimiento, formatClPost: counts.clPost,
        formatClHistoriaProducto: counts.clHistoriaProducto, formatClHistoriaInteractiva: counts.clHistoriaInteractiva,
        formatMtHistorias: counts.mtHistorias, formatMtCarruseles: counts.mtCarruseles,
        notesClHistorias: notes.clHistorias, notesClMovimiento: notes.clMovimiento, notesClPost: notes.clPost,
        notesClHistoriaProducto: notes.clHistoriaProducto, notesClHistoriaInteractiva: notes.clHistoriaInteractiva,
        notesMtHistorias: notes.mtHistorias, notesMtCarruseles: notes.mtCarruseles,
      });
      setHadLog(true);
      setAttemptedSave(false);
      setWeeklyLogs((p) => ({ ...p, [currentISO]: saved }));
      setMonthLogs((p) => ({ ...p, [currentISO]: saved }));
      setHasUnsavedChanges(false);
      setShowSaved(true);
      if (typeof window !== "undefined") window.dispatchEvent(new Event("daily_log_updated"));
      setTimeout(() => setShowSaved(false), 2500);
    } catch (e) {
      console.error(e);
      // Los datos NO llegaron al servidor: se mantiene "sin guardar" y se avisa.
      setHasUnsavedChanges(true);
      setSaveError(e instanceof Error ? e.message : "No se pudo guardar. Intenta de nuevo.");
    } finally {
      setIsSaving(false);
    }
  };

  // Navegar semana anterior / siguiente
  const handlePrevWeek = () => {
    setSelectedDate((p) => {
      const n = new Date(p);
      n.setDate(p.getDate() - 7);
      return n;
    });
  };

  const handleNextWeek = () => {
    setSelectedDate((p) => {
      const n = new Date(p);
      n.setDate(p.getDate() + 7);
      return n;
    });
  };

  const totalHoy = counts.clHistorias + counts.clMovimiento + counts.clPost + counts.clHistoriaProducto + counts.clHistoriaInteractiva + counts.mtHistorias + counts.mtCarruseles;
  const clHoy = counts.clHistorias + counts.clMovimiento + counts.clPost + counts.clHistoriaProducto + counts.clHistoriaInteractiva;
  const mtHoy = counts.mtHistorias + counts.mtCarruseles;

  const weeklyAgg = useMemo(() => {
    let clSem = 0, mtSem = 0;
    weekISOs.forEach((d) => {
      // El día abierto usa los conteos en pantalla solo cuando ya cargaron; mientras carga (o al cambiar de día) se usa lo guardado
      if (d === currentISO && dayLoaded) { clSem += clHoy; mtSem += mtHoy; }
      else {
        const l = weeklyLogs[d];
        if (l) {
          clSem += l.formatClHistorias + l.formatClMovimiento + (l.formatClPost ?? 0) + (l.formatClHistoriaProducto ?? 0) + (l.formatClHistoriaInteractiva ?? 0);
          mtSem += l.formatMtHistorias + l.formatMtCarruseles;
        }
      }
    });
    return {
      clSem, mtSem,
      clPct: Math.min(100, Math.round((clSem / CL_PLAN_WEEK) * 100)),
      mtPct: Math.min(100, Math.round((mtSem / MT_PLAN_WEEK) * 100)),
    };
  }, [weekISOs, currentISO, dayLoaded, clHoy, mtHoy, weeklyLogs]);

  // ─── Datos derivados para la UI ─────────────────────────────────────────────
  const todayISO = todayIsoBogota();
  const when: "today" | "future" | "past" = currentISO === todayISO ? "today" : currentISO > todayISO ? "future" : "past";
  const doneFormats = [...todayPlan.cl, ...todayPlan.mt].filter((f) => counts[f.key] >= 1).length;
  const savedAt = weeklyLogs[currentISO]?.updatedAt
    ? new Date(weeklyLogs[currentISO].updatedAt as string).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "America/Bogota" })
    : undefined;
  const dayStatus: DayStatus = !isEditable
    ? dayState === "future" ? { kind: "future" } : { kind: "closed" }
    : attemptedSave && missingFormats.length > 0
    ? { kind: "missing", n: missingFormats.length }
    : hasUnsavedChanges
    ? { kind: "unsaved" }
    : hadLog
    ? { kind: "saved", at: savedAt }
    : { kind: "empty" };

  // Piezas del día abierto por marca: en pantalla si ya cargó; si no, lo guardado
  const dl = weeklyLogs[currentISO];
  const dayCl = dayLoaded ? clHoy : (dl ? dl.formatClHistorias + dl.formatClMovimiento + (dl.formatClPost ?? 0) + (dl.formatClHistoriaProducto ?? 0) + (dl.formatClHistoriaInteractiva ?? 0) : 0);
  const dayMt = dayLoaded ? mtHoy : (dl ? dl.formatMtHistorias + dl.formatMtCarruseles : 0);

  const LOG_FIELD: Record<FormatKey, keyof DailyDesignLog> = {
    clHistorias: "formatClHistorias", clMovimiento: "formatClMovimiento", clPost: "formatClPost",
    clHistoriaProducto: "formatClHistoriaProducto", clHistoriaInteractiva: "formatClHistoriaInteractiva",
    mtHistorias: "formatMtHistorias", mtCarruseles: "formatMtCarruseles",
  };
  const pills: WeekPill[] = weekDays.map((d, idx) => {
    const iso = toISO(d);
    const plan = activeWeekPlan[idx + 1];
    const items = plan ? [...plan.cl, ...plan.mt] : [];
    const log = weeklyLogs[iso];
    const done = iso === currentISO && dayLoaded ? doneFormats : items.filter((f) => Number(log?.[LOG_FIELD[f.key]] ?? 0) >= 1).length;
    return { iso, letter: ["L", "M", "X", "J", "V"][idx] ?? "", selected: iso === currentISO, future: designerDayState(iso, new Date(nowTick)) === "future", done, total: items.length };
  });
  const mon = (d: Date) => d.toLocaleDateString("es-ES", { month: "short" }).replace(".", "");
  const first = weekDays[0], last = weekDays[weekDays.length - 1];
  const rangeLabel = first && last ? (mon(first) === mon(last) ? `${first.getDate()} – ${last.getDate()} ${mon(last)}` : `${first.getDate()} ${mon(first)} – ${last.getDate()} ${mon(last)}`) : "";
  const longDate = selectedDate.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "short", year: "numeric" }).replace(".", "");
  const headerDate = longDate.charAt(0).toUpperCase() + longDate.slice(1);
  const goToday = () => { const now = new Date(); setSelectedDate(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0)); };

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="flex-1 h-full flex flex-col min-w-0 bg-bg overflow-hidden">
      {/* ── Encabezado ── */}
      <header className="shrink-0 px-5 sm:px-8 pt-6 pb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[26px] sm:text-[30px] leading-tight font-bold text-text-primary">Mi plan del día</h1>
          <p className="text-[13px] text-text-secondary">{headerDate} · hora Bogotá</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {saveError && (
            <span role="alert" title={saveError} className="max-w-[420px] text-right leading-tight text-[11px] font-semibold text-red-600 dark:text-red-400">
              ⚠ No se guardó en el servidor: {saveError}
            </span>
          )}
          <button type="button" onClick={handlePrevWeek} title="Semana anterior" aria-label="Semana anterior" className="h-10 w-14 rounded-full bg-surface border border-[var(--border)] flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-surface-2 transition cursor-pointer">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button type="button" onClick={handleNextWeek} title="Semana siguiente" aria-label="Semana siguiente" className="h-10 w-14 rounded-full bg-surface border border-[var(--border)] flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-surface-2 transition cursor-pointer">
            <ChevronRight className="w-4 h-4" />
          </button>
          {when !== "today" && (
            <button type="button" onClick={goToday} className="h-10 px-4 rounded-full bg-surface border border-[var(--border)] text-[12.5px] font-semibold text-text-primary hover:bg-surface-2 transition cursor-pointer">
              Hoy
            </button>
          )}

          <motion.button
            onClick={handleSave}
            disabled={isSaving || !dayLoaded || !isEditable}
            whileHover={isEditable ? { scale: 1.03 } : undefined}
            whileTap={isEditable ? { scale: 0.96 } : undefined}
            animate={hasUnsavedChanges ? { boxShadow: ["0 0 0 0 rgba(16,185,129,0)", "0 0 0 6px rgba(16,185,129,0.25)", "0 0 0 0 rgba(16,185,129,0)"] } : {}}
            transition={hasUnsavedChanges ? { repeat: Infinity, duration: 2 } : { duration: 0.3 }}
            className={`h-10 px-5 rounded-full text-[13px] font-bold flex items-center gap-2 transition cursor-pointer disabled:cursor-default ${
              !isEditable || (hadLog && !hasUnsavedChanges && !showSaved)
                ? "bg-surface border border-[var(--border)] text-text-primary disabled:opacity-100"
                : "bg-[#111113] text-white dark:bg-white dark:text-[#111113] shadow-md disabled:opacity-50"
            }`}
          >
            <AnimatePresence mode="wait" initial={false}>
              {isSaving ? (
                <motion.span key="s" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5">
                  <Loader2 className="w-4 h-4 animate-spin" /> Guardando...
                </motion.span>
              ) : !isEditable ? (
                <motion.span key="r" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className={`flex items-center gap-1.5 ${dayState === "closed" ? "text-red-600 dark:text-red-400" : ""}`}>
                  <Lock className="w-4 h-4" /> {dayState === "closed" ? `Cerrado ${CUTOFF_LABEL}` : "Solo lectura"}
                </motion.span>
              ) : showSaved || (hadLog && !hasUnsavedChanges) ? (
                <motion.span key="d" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5">
                  <Check className="w-4 h-4 text-emerald-500" /> {showSaved ? "¡Día guardado!" : "Guardado"}
                </motion.span>
              ) : (
                <motion.span key="i" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5">
                  <Check className="w-4 h-4" /> Guardar día
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>
        </div>
      </header>

      <EvidenceRequiredModal
        open={showEvidenceModal}
        missing={[
          ...todayPlan.cl.map((f) => ({ ...f, brand: "Casa Luifer" })),
          ...todayPlan.mt.map((f) => ({ ...f, brand: "Montana" })),
        ]
          .filter((f) => missingFormats.includes(f.key))
          .map((f) => `${f.title} · ${f.brand}`)}
        onClose={() => setShowEvidenceModal(false)}
      />

      {/* ── Cuerpo ── */}
      <div className="flex-1 overflow-y-auto px-5 sm:px-8 pb-8">
        <div className="max-w-[1680px] mx-auto flex flex-col xl:flex-row gap-5 items-start">
          {/* Columna principal */}
          <div className="@container flex-1 min-w-0 w-full flex flex-col gap-4">
            <motion.div key={`hero-${currentISO}`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
              <DayHero
                theme={todayPlan.clTheme}
                weekday={dow}
                when={when}
                isCreativo={todayPlan.isCreativo}
                creativoTag={todayPlan.creativoTag}
                cl={todayPlan.cl}
                mt={todayPlan.mt}
                done={doneFormats}
                total={planDiaTotal}
                status={dayStatus}
              />
            </motion.div>

            <motion.div key={currentISO} variants={staggerContainer} initial="hidden" animate="show" className="grid grid-cols-1 @lg:grid-cols-2 @3xl:grid-cols-3 gap-4">
              {([
                ...todayPlan.cl.map((f) => ({ f, brand: "CL" as BrandKey })),
                ...todayPlan.mt.map((f) => ({ f, brand: "MT" as BrandKey })),
              ]).map(({ f, brand }) => (
                <motion.div key={f.key} variants={popIn} className="flex">
                  <PieceCard
                    formatKey={f.key}
                    brand={brand}
                    title={f.title}
                    hint={f.hint}
                    count={counts[f.key]}
                    note={notes[f.key]}
                    designerId={designerId}
                    date={currentISO}
                    readOnly={!isEditable}
                    locked={dayState === "closed"}
                    showMissing={attemptedSave}
                    onDelta={(d) => updateCount(f.key, d)}
                    onNote={(v) => updateNote(f.key, v)}
                  />
                </motion.div>
              ))}
            </motion.div>

            {/* Contenido atrasado del día hábil anterior (se entrega y publica hoy) */}
            {!cutoffExempt && dow >= 1 && dow <= 5 && dayState !== "future" && (
              <DesignerLateContent
                key={`late-${currentISO}`}
                designerId={designerId}
                designerName={designerName}
                deliveredISO={currentISO}
                planFor={(d) => activeWeekPlan[d]}
                editable
                closedReason={
                  currentISO < todayIsoBogota()
                    ? "Este día ya pasó: el contenido atrasado solo se entrega el siguiente día hábil, antes de las 6:00 p. m."
                    : "Ya son más de las 6:00 p. m.: el plazo para entregar contenido atrasado hoy cerró."
                }
              />
            )}
          </div>

          {/* Columna derecha */}
          <div className="w-full xl:w-[300px] 2xl:w-[320px] shrink-0">
            <WeekPanel
              rangeLabel={rangeLabel}
              pills={pills}
              onPick={(iso) => { const [y, m, d] = iso.split("-").map(Number); setSelectedDate(new Date(y, m - 1, d, 12, 0, 0)); }}
              cl={{ day: dayCl, dayGoal: clTodayTarget, week: weeklyAgg.clSem, weekGoal: CL_PLAN_WEEK }}
              mt={{ day: dayMt, dayGoal: mtTodayTarget, week: weeklyAgg.mtSem, weekGoal: MT_PLAN_WEEK }}
              weekGoal={TOTAL_PLAN_WEEK}
            >
              <div className="rounded-3xl bg-surface p-5 shadow-[0_4px_20px_#1111130A] flex flex-col gap-2.5">
                <div className="flex items-center gap-2">
                  <FilePlus2 className="w-4 h-4 text-indigo-500" />
                  <h3 className="text-[14px] font-bold text-text-primary">¿Hiciste algo fuera del plan?</h3>
                </div>
                <p className="text-[12.5px] leading-snug text-text-secondary">Regístralo como contenido adicional. No suma a la meta.</p>
                <ExtraContentButton
                  role="disenador_ai"
                  ownerId={getCanonicalDesignerId(designerId)}
                  ownerName={designerName}
                  className="h-10 w-full rounded-2xl bg-[#EEF0FF] hover:bg-[#E2E6FF] dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 text-[#4F46E5] dark:text-indigo-300 text-[12.5px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                />
              </div>
              {/* Regla de las 6:00 p. m. */}
                {!cutoffExempt && <AnimatePresence mode="wait" initial={false}>
                  {dayState === "closed" ? (
                    <motion.div
                      key="closed"
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      className="flex flex-col gap-2.5 rounded-3xl bg-surface p-5 shadow-[0_4px_20px_#1111130A]"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="w-9 h-9 shrink-0 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-400 grid place-items-center">
                          <Lock className="w-4 h-4" />
                        </span>
                        <h3 className="text-[14px] font-bold text-text-primary leading-tight">Día cerrado a las {CUTOFF_LABEL}</h3>
                      </div>
                      <p className="text-[12.5px] leading-snug text-text-secondary">
                        Lizz publica de {PUBLISH_WINDOW_LABEL}, por eso el contenido se recibe hasta las 6.
                      </p>
                      <div className="rounded-2xl bg-amber-50 dark:bg-amber-500/10 px-3 py-2.5 text-[12px] leading-snug font-semibold text-amber-800 dark:text-amber-300">
                        ¿Te faltó algo? Súbelo el siguiente día hábil en «Contenido atrasado».
                      </div>
                    </motion.div>
                  ) : dayState === "open" ? (
                    <motion.div
                      key="open"
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      className={`flex flex-wrap items-center gap-2 rounded-3xl p-4 text-[12.5px] font-semibold ${
                        minsLeft <= 60
                          ? "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300 border border-red-200 dark:border-red-500/30"
                          : "bg-surface text-text-secondary border border-[var(--border)]"
                      }`}
                    >
                      <AlarmClock className={`w-4 h-4 ${minsLeft <= 60 ? "animate-pulse" : ""}`} />
                      <span>
                        Puedes adjuntar hasta las <b>{CUTOFF_LABEL}</b> · faltan{" "}
                        <b className="tabular-nums">{minsLeft >= 60 ? `${Math.floor(minsLeft / 60)} h ${minsLeft % 60} min` : `${minsLeft} min`}</b>
                      </span>
                      <span className="text-text-tertiary font-medium">Lizz publica de {PUBLISH_WINDOW_LABEL}.</span>
                    </motion.div>
                  ) : null}
                </AnimatePresence>}
            </WeekPanel>
          </div>
        </div>
      </div>
    </div>
  );
}
