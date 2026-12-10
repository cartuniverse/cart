// Gestor de novedades: tipos, constantes y reglas PURAS (sin Supabase ni React),
// para poder usarse y probarse desde cualquier vista.

import { todayIsoBogota } from "./evidence";

// ─── Tipos ────────────────────────────────────────────────────────────────────

export type NovedadType = "permiso" | "incapacidad" | "vacaciones" | "otro";
export type NovedadStatus = "borrador" | "pendiente" | "aprobado" | "rechazado" | "anulado";
export type NovedadImpact = "alto" | "medio" | "bajo";

/** Una pieza del plan diario que la persona no alcanzará a hacer por su ausencia (y que se delega al backup). */
export type PlanTask = {
  date: string; // YYYY-MM-DD
  brand: "Casa Luifer" | "Montana";
  key: string;
  title: string;
  hint: string;
  qty: number;
};

export type ContingencyStep = { label: string; detail: string; done: boolean };
export type StatusEntry = { status: NovedadStatus; by: string; at: string; note: string };

export type Novedad = {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerRole: string;
  createdBy: string;
  type: NovedadType;
  allDay: boolean;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  startTime: string | null; // HH:MM
  endTime: string | null;
  reasonCategory: string;
  reason: string;
  backupId: string | null;
  backupName: string | null;
  /** Piezas del plan diario que se delegan al backup (o quedan por asignar si no hay backup). */
  affectedTasks: PlanTask[];
  impact: NovedadImpact;
  contingency: ContingencyStep[];
  status: NovedadStatus;
  statusBy: string | null;
  statusNote: string | null;
  statusHistory: StatusEntry[];
  createdAt: string;
  updatedAt: string;
};

/** Datos que el formulario envía al crear o actualizar un reporte. */
export type NovedadInput = {
  type: NovedadType;
  allDay: boolean;
  startDate: string;
  endDate: string;
  startTime: string | null;
  endTime: string | null;
  reasonCategory: string;
  reason: string;
  backupId: string | null;
  backupName: string | null;
  affectedTasks: PlanTask[];
};

export const MAX_REASON = 500;
export const MIN_REASON = 10;
/** Jornada laboral de referencia para convertir horas en fracción de día. */
export const WORKDAY_HOURS = 8;

// ─── Metadatos de presentación ───────────────────────────────────────────────

export const TYPE_META: Record<
  NovedadType,
  { label: string; hint: string; color: string; soft: string; text: string; icon: "clock" | "heart" | "sun" | "help" }
> = {
  permiso: {
    label: "Permiso",
    hint: "Horas o medio día",
    color: "#f59e0b",
    soft: "bg-amber-500/15 border-amber-500/40",
    text: "text-amber-700 dark:text-amber-300",
    icon: "clock",
  },
  incapacidad: {
    label: "Incapacidad",
    hint: "Médica o EPS",
    color: "#ef4444",
    soft: "bg-red-500/15 border-red-500/40",
    text: "text-red-700 dark:text-red-300",
    icon: "heart",
  },
  vacaciones: {
    label: "Vacaciones",
    hint: "Días completos",
    color: "#8b5cf6",
    soft: "bg-violet-500/15 border-violet-500/40",
    text: "text-violet-700 dark:text-violet-300",
    icon: "sun",
  },
  otro: {
    label: "Otro",
    hint: "Capacitación, etc.",
    color: "#3b82f6",
    soft: "bg-blue-500/15 border-blue-500/40",
    text: "text-blue-700 dark:text-blue-300",
    icon: "help",
  },
};

export const TYPE_ORDER: NovedadType[] = ["permiso", "incapacidad", "vacaciones", "otro"];

export const REASON_CATEGORIES: Record<NovedadType, string[]> = {
  permiso: ["Cita médica", "Trámite personal", "Familiar", "Estudios", "Otro"],
  incapacidad: ["Enfermedad general", "Accidente", "Procedimiento", "Otro"],
  vacaciones: ["Descanso", "Viaje", "Familiar", "Otro"],
  otro: ["Capacitación", "Evento", "Calamidad", "Otro"],
};

export const STATUS_META: Record<NovedadStatus, { label: string; cls: string }> = {
  borrador: { label: "Borrador", cls: "bg-surface-2 text-text-secondary border-[var(--border)]" },
  pendiente: { label: "Pendiente", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40" },
  aprobado: { label: "Aprobado", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40" },
  rechazado: { label: "Rechazado", cls: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40" },
  anulado: { label: "Anulado", cls: "bg-surface-2 text-text-tertiary border-[var(--border)] line-through" },
};

export const IMPACT_META: Record<NovedadImpact, { label: string; dot: string; cls: string; rank: number }> = {
  alto: { label: "Impacto alto", dot: "bg-red-500", cls: "text-red-600 dark:text-red-400", rank: 3 },
  medio: { label: "Impacto medio", dot: "bg-violet-500", cls: "text-violet-600 dark:text-violet-400", rank: 2 },
  bajo: { label: "Impacto bajo", dot: "bg-amber-500", cls: "text-amber-600 dark:text-amber-400", rank: 1 },
};

/** Estados que ocupan al integrante (cuentan para disponibilidad y cobertura). */
export function isActiveStatus(s: NovedadStatus): boolean {
  return s === "pendiente" || s === "aprobado";
}

export const TIME_PRESETS: { label: string; start: string; end: string | null }[] = [
  { label: "Mañana (8–12)", start: "08:00", end: "12:00" },
  { label: "½ día (9–13)", start: "09:00", end: "13:00" },
  { label: "Tarde (14–18)", start: "14:00", end: "18:00" },
  { label: "Todo el día", start: "", end: null },
];

// ─── Equipo (roster) ─────────────────────────────────────────────────────────

export type TeamMember = {
  id: string;
  name: string;
  short: string;
  initials: string;
  roleLabel: string;
  area: "Diseño" | "Community" | "Audiovisual" | "Dirección" | "Otros";
  role: string; // valor de profiles.role
  color: string;
};

export const SAMUEL_ID = "25e540fa-8e36-4dad-a547-4184c305578d";
export const MIGUEL_ID = "7ac48bdf-277f-4324-b9e0-934756830dff";
export const LIZZ_ID = "f52aec50-d3ac-41c5-900d-e82bae796f71";

export const TEAM: TeamMember[] = [
  { id: SAMUEL_ID, name: "Samuel Marín", short: "Samuel M.", initials: "SM", roleLabel: "Diseñador AI", area: "Diseño", role: "disenador_ai", color: "#8b5cf6" },
  { id: MIGUEL_ID, name: "Miguel Bolívar", short: "Miguel B.", initials: "MB", roleLabel: "Diseñador AI", area: "Diseño", role: "disenador_ai", color: "#3b82f6" },
  { id: LIZZ_ID, name: "Lizz", short: "Lizz", initials: "LZ", roleLabel: "Community Manager", area: "Community", role: "community_manager", color: "#ec4899" },
  { id: "andres-m", name: "Andrés M.", short: "Andrés M.", initials: "AM", roleLabel: "Creador Audiovisual", area: "Audiovisual", role: "creador_audiovisual", color: "#6366f1" },
  { id: "david-s", name: "David Sánchez", short: "David S.", initials: "DS", roleLabel: "Director de área", area: "Dirección", role: "director_area", color: "#10b981" },
];

export const AREAS = ["Diseño", "Community", "Audiovisual", "Dirección"] as const;

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?"
  );
}

/**
 * Resuelve a qué integrante del equipo pertenece un reporte, aunque el id de perfil no
 * coincida con el del roster: primero por id, luego por rol, y si no, crea uno dinámico.
 */
export function resolveMember(ownerId: string, ownerRole: string, ownerName: string): TeamMember {
  const lower = (ownerId || "").toLowerCase();
  const byId = TEAM.find((m) => m.id === ownerId);
  if (byId) return byId;
  if (lower.includes("samuel") || lower.includes("gaviria")) return TEAM[0];
  if (lower.includes("miguel") || lower.includes("bolivar")) return TEAM[1];
  const byName = TEAM.find((m) => ownerName && m.name.toLowerCase() === ownerName.trim().toLowerCase());
  if (byName) return byName;
  if (ownerRole && ownerRole !== "disenador_ai") {
    const byRole = TEAM.find((m) => m.role === ownerRole);
    if (byRole) return byRole;
  }
  return {
    id: ownerId,
    name: ownerName || "Integrante",
    short: ownerName || "Integrante",
    initials: initialsOf(ownerName || "?"),
    roleLabel: ownerRole || "Equipo",
    area: "Otros",
    role: ownerRole,
    color: "#64748b",
  };
}

// ─── Fechas (ISO YYYY-MM-DD, sin depender de la zona horaria del navegador) ───

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const DAYS_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export const monthName = (m0: number) => MONTHS[m0];
export const monthShort = (m0: number) => MONTHS_SHORT[m0];
export const dayName = (dow: number) => DAYS[dow];
export const dayShort = (dow: number) => DAYS_SHORT[dow];

export function parseIso(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
}

export function toIso(y: number, m: number, d: number): string {
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
}

export function addDays(iso: string, n: number): string {
  const { y, m, d } = parseIso(iso);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 0 = domingo … 6 = sábado */
export function dowOf(iso: string): number {
  const { y, m, d } = parseIso(iso);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function isWeekend(iso: string): boolean {
  const d = dowOf(iso);
  return d === 0 || d === 6;
}

/** Lunes de la semana que contiene `iso`. */
export function mondayOf(iso: string): string {
  const dow = dowOf(iso);
  return addDays(iso, dow === 0 ? -6 : 1 - dow);
}

export function daysBetween(a: string, b: string): number {
  const pa = parseIso(a);
  const pb = parseIso(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
}

export function eachDay(start: string, end: string): string[] {
  const n = daysBetween(start, end);
  return n < 0 ? [] : Array.from({ length: n + 1 }, (_, i) => addDays(start, i));
}

/** Días laborales (lun–vie) del rango, inclusive. */
export function businessDays(start: string, end: string): string[] {
  return eachDay(start, end).filter((d) => !isWeekend(d));
}

/** "Jue 04 dic 2026" */
export function fmtDateLong(iso: string): string {
  const { y, m, d } = parseIso(iso);
  return `${DAYS_SHORT[dowOf(iso)]} ${String(d).padStart(2, "0")} ${MONTHS_SHORT[m - 1]} ${y}`;
}

/** "Jueves" */
export function fmtWeekday(iso: string): string {
  return DAYS[dowOf(iso)];
}

/** "04 dic" */
export function fmtDayMonth(iso: string): string {
  const { m, d } = parseIso(iso);
  return `${String(d).padStart(2, "0")} ${MONTHS_SHORT[m - 1]}`;
}

/** "29 nov – 5 dic" */
export function fmtRange(start: string, end: string): string {
  if (start === end) return fmtDayMonth(start);
  const a = parseIso(start);
  const b = parseIso(end);
  return `${a.d} ${MONTHS_SHORT[a.m - 1]} – ${b.d} ${MONTHS_SHORT[b.m - 1]}`;
}

/** "09:00" → "09:00 AM" */
export function fmtTime12(t: string | null): string {
  if (!t) return "";
  const [hh, mm] = t.split(":").map(Number);
  const suffix = hh >= 12 ? "PM" : "AM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${String(h12).padStart(2, "0")}:${String(mm).padStart(2, "0")} ${suffix}`;
}

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
}

/** Horas (decimal) entre dos horas HH:MM; 0 si el rango no es válido. */
export function hoursBetween(start: string | null, end: string | null): number {
  if (!start || !end) return 0;
  const diff = timeToMinutes(end) - timeToMinutes(start);
  return diff > 0 ? diff / 60 : 0;
}

export function fmtHours(h: number): string {
  const rounded = Math.round(h * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}h`;
}

// ─── Duración e impacto ──────────────────────────────────────────────────────

type Span = Pick<NovedadInput, "allDay" | "startDate" | "endDate" | "startTime" | "endTime">;

/** Fracción de jornada que ocupa una novedad por día (1 = día completo). */
export function dayFraction(n: Span): number {
  if (n.allDay) return 1;
  return Math.min(1, hoursBetween(n.startTime, n.endTime) / WORKDAY_HOURS);
}

/** Días laborales equivalentes que dura la novedad (puede ser fraccionario). */
export function durationDays(n: Span): number {
  const days = businessDays(n.startDate, n.endDate).length;
  // Una novedad solo en fin de semana no consume días laborales
  return days * dayFraction(n);
}

export function durationLabel(n: Span): string {
  if (!n.allDay) {
    const h = hoursBetween(n.startTime, n.endTime);
    return h > 0 ? fmtHours(h) : "—";
  }
  const days = businessDays(n.startDate, n.endDate).length;
  if (days === 0) return "Fin de semana";
  return days === 1 ? "1 día" : `${days} días`;
}

/** "3 días", "½ día", "4h": lectura corta para listas. */
export function durationShort(n: Span): string {
  if (!n.allDay) {
    const frac = dayFraction(n);
    if (frac > 0.4 && frac <= 0.6) return "½ día";
    return durationLabel(n);
  }
  return durationLabel(n);
}

/**
 * ¿Se dibuja la novedad en este día del calendario? Cubre el día y, si es fin de semana,
 * solo cuando el evento empieza o termina justo ese día (las vacaciones largas no se pintan en sábados y domingos).
 */
export function showsOnDay(n: Pick<Novedad, "startDate" | "endDate">, iso: string): boolean {
  if (iso < n.startDate || iso > n.endDate) return false;
  return !isWeekend(iso) || iso === n.startDate || iso === n.endDate;
}

/** ¿La novedad ocupa este día? */
export function coversDay(n: Pick<Novedad, "startDate" | "endDate">, iso: string): boolean {
  return iso >= n.startDate && iso <= n.endDate;
}

/**
 * Impacto estimado sobre la operación (regla determinista, no depende de datos externos):
 *  - Incapacidad: alto (es imprevista y sin fecha de regreso segura).
 *  - Vacaciones: medio; alto desde 10 días laborales.
 *  - Permiso / otro: bajo hasta 1 día; medio si pasa de un día.
 *  - Sin backup asignado sube un nivel (excepto si ya es alto o es un permiso corto de horas).
 */
export function computeImpact(n: Span & { type: NovedadType; backupId: string | null }): NovedadImpact {
  const days = durationDays(n);
  let level: NovedadImpact;
  if (n.type === "incapacidad") level = "alto";
  else if (n.type === "vacaciones") level = days >= 10 ? "alto" : "medio";
  else level = days > 1 ? "medio" : "bajo";

  const shortPermission = !n.allDay && days <= 0.5;
  if (!n.backupId && !shortPermission) {
    if (level === "bajo") level = "medio";
    else if (level === "medio" && days >= 3) level = "alto";
  }
  return level;
}

// ─── Validación ──────────────────────────────────────────────────────────────

export type NovedadErrors = Partial<Record<"dates" | "times" | "reason" | "reasonCategory", string>>;

/** Errores por campo; objeto vacío = válido para enviar. */
export function validateNovedad(n: NovedadInput): NovedadErrors {
  const e: NovedadErrors = {};
  if (!n.startDate || !n.endDate) e.dates = "Indica la fecha de inicio y de fin.";
  else if (n.endDate < n.startDate) e.dates = "La fecha final no puede ser anterior a la inicial.";
  else if (!n.allDay && n.startDate !== n.endDate) e.dates = "Un permiso por horas debe ser de un solo día.";

  if (!n.allDay) {
    if (!n.startTime || !n.endTime) e.times = "Indica la hora de inicio y de fin.";
    else if (hoursBetween(n.startTime, n.endTime) <= 0) e.times = "La hora final debe ser posterior a la inicial.";
  }

  if (!n.reasonCategory) e.reasonCategory = "Elige un tipo de motivo.";
  const len = n.reason.trim().length;
  if (len < MIN_REASON) e.reason = `Explica el motivo (mínimo ${MIN_REASON} caracteres).`;
  else if (len > MAX_REASON) e.reason = `El motivo no puede superar ${MAX_REASON} caracteres.`;
  return e;
}

/**
 * Avisos de política (no bloquean el envío):
 *  - Permisos/vacaciones planificados: mínimo 24 h de anticipación.
 */
export function policyWarnings(n: Span & { type: NovedadType }, now: Date = new Date()): string[] {
  const out: string[] = [];
  if (n.type === "incapacidad") return out; // las incapacidades son imprevistas y pueden reportarse después
  const today = todayIsoBogota();
  if (n.startDate < today) {
    out.push("La fecha de inicio ya pasó: se enviará como reporte retroactivo y el admin deberá validarlo.");
    return out;
  }
  const startTime = n.allDay || !n.startTime ? "00:00" : n.startTime;
  // Bogotá = UTC-5 sin horario de verano
  const startUtc = new Date(`${n.startDate}T${startTime}:00-05:00`).getTime();
  const hoursAhead = (startUtc - now.getTime()) / 3600000;
  if (hoursAhead < 24) out.push("Menos de 24 h de anticipación: el admin puede pedirte más contexto antes de aprobarlo.");
  return out;
}

// ─── Plan de contingencia por defecto ────────────────────────────────────────

export function defaultContingency(n: { backupName: string | null; impact: NovedadImpact; type: NovedadType }): ContingencyStep[] {
  const steps: ContingencyStep[] = [
    {
      label: n.backupName ? "Reasignar a backup identificado" : "Identificar un backup",
      detail: n.backupName ? `${n.backupName} toma las entregas del periodo` : "Asigna quién cubre las entregas mientras dure la ausencia",
      done: false,
    },
    { label: "Posponer entregas no críticas", detail: "Reprograma lo que no afecte a clientes ni a publicaciones del día", done: false },
  ];
  if (n.impact === "alto") {
    steps.push({ label: "Activar apoyo externo", detail: "Contacta a la red de aliados si el backup no alcanza", done: false });
  }
  return steps;
}

// ─── Utilidades de consulta sobre listas ─────────────────────────────────────

export function overlapsRange(n: Pick<Novedad, "startDate" | "endDate">, from: string, to: string): boolean {
  return n.startDate <= to && n.endDate >= from;
}

/** Orden: la más próxima primero (por inicio, luego por creación). */
export function sortByStart<T extends Pick<Novedad, "startDate" | "createdAt">>(list: T[]): T[] {
  return [...list].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.createdAt.localeCompare(b.createdAt));
}

/** Etiqueta corta del tipo + motivo, p. ej. "Permiso médico" (para listas). */
export function eventTitle(n: Pick<Novedad, "type" | "reasonCategory">): string {
  const base = TYPE_META[n.type].label;
  if (n.type === "permiso" && n.reasonCategory === "Cita médica") return "Permiso médico";
  if (n.type === "permiso" && n.reasonCategory && n.reasonCategory !== "Otro") return `Permiso · ${n.reasonCategory.toLowerCase()}`;
  if (n.type === "otro" && n.reasonCategory && n.reasonCategory !== "Otro") return n.reasonCategory;
  return base;
}

/** "09:00 AM – 01:00 PM" o "" si es todo el día. */
export function fmtTimeRange(n: Pick<Novedad, "allDay" | "startTime" | "endTime">): string {
  if (n.allDay || !n.startTime || !n.endTime) return "";
  return `${fmtTime12(n.startTime)} – ${fmtTime12(n.endTime)}`;
}

// ─── Estadísticas de disponibilidad y cobertura ──────────────────────────────

/** Días laborales equivalentes (con fracción) que una novedad ocupa dentro de [from, to]. */
export function overlapDays(n: Span, from: string, to: string): number {
  const a = n.startDate > from ? n.startDate : from;
  const b = n.endDate < to ? n.endDate : to;
  if (b < a) return 0;
  return businessDays(a, b).length * dayFraction(n);
}

/** Integrante de la novedad (por id, rol o nombre). */
export function memberOf(n: Pick<Novedad, "ownerId" | "ownerRole" | "ownerName">): TeamMember {
  return resolveMember(n.ownerId, n.ownerRole, n.ownerName);
}

/**
 * Ausencia por integrante y día laboral dentro de [from, to] (máximo 1 por persona-día,
 * aunque se solapen varias novedades). Solo cuentan novedades activas (pendiente/aprobado).
 */
export function absenceMap(events: Novedad[], from: string, to: string): Map<string, number> {
  const map = new Map<string, number>();
  for (const n of events) {
    if (!isActiveStatus(n.status)) continue;
    const memberId = memberOf(n).id;
    for (const d of businessDays(n.startDate > from ? n.startDate : from, n.endDate < to ? n.endDate : to)) {
      const key = `${memberId}|${d}`;
      map.set(key, Math.min(1, Math.max(map.get(key) ?? 0, dayFraction(n))));
    }
  }
  return map;
}

/** Cobertura (0–100) del equipo en [from, to]: 100 = nadie ausente. */
export function coveragePercent(events: Novedad[], from: string, to: string, teamSize: number = TEAM.length): number {
  const days = businessDays(from, to).length;
  if (days === 0 || teamSize === 0) return 100;
  let absent = 0;
  for (const v of absenceMap(events, from, to).values()) absent += v;
  return Math.max(0, Math.round((1 - absent / (days * teamSize)) * 100));
}
