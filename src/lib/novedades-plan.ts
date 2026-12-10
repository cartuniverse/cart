// Estimación de cuántas piezas del plan diario quedan sin producir durante una novedad.
// Vive aparte de novedades-core para no arrastrar la vista del diseñador a la lógica pura.

import { MIGUEL_WEEK_PLAN, SAMUEL_WEEK_PLAN } from "@/components/views/designer-daily-view";
import { LIZZ_ID, MIGUEL_ID, SAMUEL_ID, businessDays, dayFraction, dowOf, type NovedadInput, type PlanTask } from "./novedades-core";

export type PiecesAtRisk = { total: number; casaLuifer: number; montana: number };

/** Metas diarias del Community Manager por marca (mismo criterio que el sidebar). */
const CM_DAILY = { casaLuifer: 11, montana: 8 };

/** null si no hay un plan diario conocido para ese integrante. */
export function piecesAtRisk(
  memberId: string,
  span: Pick<NovedadInput, "allDay" | "startDate" | "endDate" | "startTime" | "endTime">
): PiecesAtRisk | null {
  const plan = memberId === SAMUEL_ID ? SAMUEL_WEEK_PLAN : memberId === MIGUEL_ID ? MIGUEL_WEEK_PLAN : null;
  if (!plan && memberId !== LIZZ_ID) return null;

  const frac = dayFraction(span);
  let cl = 0;
  let mt = 0;
  for (const day of businessDays(span.startDate, span.endDate)) {
    if (plan) {
      const p = plan[dowOf(day)];
      if (!p) continue;
      cl += p.cl.length * frac;
      mt += p.mt.length * frac;
    } else {
      cl += CM_DAILY.casaLuifer * frac;
      mt += CM_DAILY.montana * frac;
    }
  }
  const casaLuifer = Math.ceil(cl);
  const montana = Math.ceil(mt);
  return { total: casaLuifer + montana, casaLuifer, montana };
}

export function describePiecesAtRisk(p: PiecesAtRisk | null): string {
  if (!p) return "Este integrante no tiene un plan diario configurado: evalúa sus entregas manualmente.";
  if (p.total === 0) return "No hay piezas del plan diario afectadas en estas fechas.";
  const parts = [];
  if (p.casaLuifer) parts.push(`${p.casaLuifer} de Casa Luifer`);
  if (p.montana) parts.push(`${p.montana} de Montana`);
  return `${p.total} ${p.total === 1 ? "pieza" : "piezas"} del plan diario (${parts.join(" · ")}) quedarían sin producir.`;
}

// ─── Qué le toca hacer a la persona cada día (para delegar al backup) ────────

export const BRAND_COLOR: Record<PlanTask["brand"], string> = {
  "Casa Luifer": "#ec4899",
  Montana: "#14b8a6",
};

export type DayPlanView = {
  date: string;
  /** Temática del día (p. ej. "Traje hombre"); solo diseñadores. */
  theme: string | null;
  /** "Creativo 1/2" si es día creativo. */
  tag: string | null;
  color: string | null;
  /** Aviso cuando no hay plan por formato (p. ej. Community Manager: solo meta diaria por marca). */
  note: string | null;
  tasks: PlanTask[];
};

export const taskKey = (t: Pick<PlanTask, "date" | "brand" | "key">) => `${t.date}|${t.brand}|${t.key}`;

/**
 * Plan diario del integrante para cada día laborable del rango.
 *  - Samuel y Miguel: una pieza por formato del plan continuo del día.
 *  - Lizz: meta diaria por marca (su plan es semanal por formato, no diario).
 *  - Otros: sin plan configurado → lista vacía.
 */
export function planForDays(memberId: string, startDate: string, endDate: string): DayPlanView[] {
  const days = businessDays(startDate, endDate);

  if (memberId === SAMUEL_ID || memberId === MIGUEL_ID) {
    const plan = memberId === SAMUEL_ID ? SAMUEL_WEEK_PLAN : MIGUEL_WEEK_PLAN;
    return days.flatMap((date): DayPlanView[] => {
      const p = plan[dowOf(date)];
      if (!p) return [];
      const mk = (brand: PlanTask["brand"], list: typeof p.cl): PlanTask[] =>
        list.map((f) => ({ date, brand, key: f.key, title: f.title, hint: f.hint, qty: 1 }));
      return [
        {
          date,
          theme: p.clTheme,
          tag: p.isCreativo ? p.creativoTag ?? "Creativo" : null,
          color: p.dayColor,
          note: null,
          tasks: [...mk("Casa Luifer", p.cl), ...mk("Montana", p.mt)],
        },
      ];
    });
  }

  if (memberId === LIZZ_ID) {
    return days.map((date) => ({
      date,
      theme: null,
      tag: null,
      color: null,
      note: "Tu plan es semanal por formato; aquí se delega tu meta diaria por marca.",
      tasks: [
        { date, brand: "Casa Luifer", key: "meta_diaria_cl", title: "Meta diaria · Casa Luifer", hint: "Historias, feed y carruseles del día", qty: CM_DAILY.casaLuifer },
        { date, brand: "Montana", key: "meta_diaria_mt", title: "Meta diaria · Montana", hint: "Historias, feed y carruseles del día", qty: CM_DAILY.montana },
      ],
    }));
  }

  return [];
}

/**
 * Piezas que se marcan por defecto como "no las haré yo":
 *  - Ausencia de día completo → todas las del día.
 *  - Permiso por horas → la parte proporcional del día (las últimas), ajustable por el usuario.
 */
export function defaultSelection(days: DayPlanView[], span: Pick<NovedadInput, "allDay" | "startTime" | "endTime">): Set<string> {
  const frac = dayFraction({ ...span, startDate: "", endDate: "" });
  const out = new Set<string>();
  for (const d of days) {
    const n = Math.ceil(d.tasks.length * frac);
    d.tasks.slice(d.tasks.length - n).forEach((t) => out.add(taskKey(t)));
  }
  return out;
}

/** Piezas afectadas por defecto para un rango (lo usa el registro del admin). */
export function defaultAffectedTasks(
  memberId: string,
  span: Pick<NovedadInput, "allDay" | "startDate" | "endDate" | "startTime" | "endTime">
): PlanTask[] {
  const days = planForDays(memberId, span.startDate, span.endDate);
  const sel = defaultSelection(days, span);
  return days.flatMap((d) => d.tasks).filter((t) => sel.has(taskKey(t)));
}

/** Agrupa piezas por día para mostrarlas: [{ date, brand → piezas }]. */
export function groupTasksByDay(tasks: PlanTask[]): { date: string; tasks: PlanTask[] }[] {
  const map = new Map<string, PlanTask[]>();
  for (const t of tasks) map.set(t.date, [...(map.get(t.date) ?? []), t]);
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, list]) => ({ date, tasks: list }));
}

export function countTasks(tasks: PlanTask[]): { total: number; casaLuifer: number; montana: number } {
  let casaLuifer = 0;
  let montana = 0;
  for (const t of tasks) (t.brand === "Casa Luifer" ? (casaLuifer += t.qty) : (montana += t.qty));
  return { total: casaLuifer + montana, casaLuifer, montana };
}
