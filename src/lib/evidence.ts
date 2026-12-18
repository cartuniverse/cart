// Reglas de evidencia (requisito 4.4): capturas obligatorias, dentro de la semana de producción actual (lun-vie).
// Este módulo es puro (sin Supabase) para poder usarse desde cualquier vista.

export const BUSINESS_TIMEZONE = "America/Bogota";

/** Fecha de hoy (YYYY-MM-DD) en la zona horaria del negocio. */
export function todayIsoBogota(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Lunes y viernes de la semana ACTUAL (zona Bogotá), más la fecha de hoy. */
export function currentWeekBogota(): { monday: string; friday: string; today: string } {
  const today = todayIsoBogota();
  const [y, m, d] = today.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=domingo … 6=sábado
  const monday = addDaysIso(today, dow === 0 ? -6 : 1 - dow);
  return { monday, friday: addDaysIso(monday, 4), today };
}

/**
 * Editable = lunes a viernes de la semana actual, hasta hoy (no días futuros).
 * Semanas anteriores quedan de solo lectura: no se registra ni se adjunta nada.
 */
export function isEditableDay(iso: string): boolean {
  const { monday, friday, today } = currentWeekBogota();
  return iso >= monday && iso <= friday && iso <= today;
}

/** Una captura es válida solo si vive en el servidor (URL pública), no como base64 local. */
export function isValidEvidenceUrl(url?: string | null): boolean {
  return !!url && /^https?:\/\//i.test(url);
}

export const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024; // límite del bucket design-captures

export function validateEvidenceFile(file: File): string | null {
  if (!file.type.startsWith("image/")) return "Solo se permiten imágenes (captura de pantalla).";
  if (file.size > MAX_EVIDENCE_BYTES) return "La imagen supera el máximo de 10 MB.";
  return null;
}

/**
 * Formatos con piezas > 0 que NO tienen al menos una captura válida.
 * `evidence[key]` = lista de URLs adjuntas para ese formato.
 */
export function missingEvidenceKeys<K extends string>(
  counts: Record<K, number>,
  evidence: Partial<Record<K, string[]>>
): K[] {
  return (Object.keys(counts) as K[]).filter(
    (k) => (counts[k] ?? 0) > 0 && !(evidence[k] ?? []).some(isValidEvidenceUrl)
  );
}

export const CLOSED_DAY_MESSAGE =
  "Solo se puede registrar y adjuntar evidencia de los días de la semana actual (lunes a viernes, hasta hoy). Semanas anteriores y días futuros son de solo lectura.";

// ---------------------------------------------------------------------------
// Diseñador AI (Miguel / Samuel): puede registrar y adjuntar evidencia de HOY y de
// CUALQUIER día o semana anterior (carga retroactiva). Lo único prohibido es el futuro.
// ---------------------------------------------------------------------------

export const FUTURE_DAY_MESSAGE =
  "No se puede registrar ni adjuntar evidencia en fechas futuras. Solo puedes cargar contenido de hoy o de días anteriores.";

// ---------------------------------------------------------------------------
// Regla de cierre (community management): el contenido del día se publica de 6:30 a 7:30 p. m.,
// así que el diseñador solo puede registrar y adjuntar el contenido de HOY hasta las 6:00 p. m.
// Lo que no alcanzó se entrega el siguiente día hábil en "Contenido atrasado", con la estructura
// del día original, y Lizz lo publica ese día (su contador y las capturas quedan en el mismo día).
// ---------------------------------------------------------------------------

export const DESIGNER_CUTOFF_HOUR = 18; // 6:00 p. m. hora Bogotá
export const CUTOFF_LABEL = "6:00 p. m.";
export const PUBLISH_WINDOW_LABEL = "6:30 a 7:30 p. m.";

export const CLOSED_LATE_MESSAGE =
  "El día se cerró a las 6:00 p. m.: ya no se puede registrar ni adjuntar contenido por tardanza. Súbelo el siguiente día hábil en «Contenido atrasado».";

/** Hora y minutos actuales en Bogotá. */
export function nowBogota(now = new Date()): { iso: string; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const g = (t: string) => parts.find((x) => x.type === t)?.value ?? "0";
  return { iso: `${g("year")}-${g("month")}-${g("day")}`, hour: Number(g("hour")), minute: Number(g("minute")) };
}

/** Minutos que faltan para el cierre de hoy (negativo si ya pasó). */
export function minutesToCutoff(now = new Date()): number {
  const n = nowBogota(now);
  return DESIGNER_CUTOFF_HOUR * 60 - (n.hour * 60 + n.minute);
}

export type DesignerDayState = "open" | "closed" | "future";

/** open = hoy antes de las 6 p. m.; closed = pasó el cierre (hoy después de las 6 o días anteriores); future = aún no llega. */
export function designerDayState(iso: string, now = new Date()): DesignerDayState {
  const n = nowBogota(now);
  if (iso > n.iso) return "future";
  if (iso < n.iso) return "closed";
  return n.hour < DESIGNER_CUTOFF_HOUR ? "open" : "closed";
}

/**
 * Diseñadores SIN regla de cierre de las 6 p. m. ni contenido atrasado
 * (pueden registrar cualquier día que no sea futuro). Hoy: Miguel.
 */
const CUTOFF_EXEMPT = ["7ac48bdf-277f-4324-b9e0-934756830dff", "miguel", "bolivar"];
export function isCutoffExempt(designerId?: string | null): boolean {
  const id = (designerId ?? "").toLowerCase();
  return !!id && CUTOFF_EXEMPT.some((x) => id.includes(x));
}

/** El diseñador puede registrar/adjuntar en este día (solo hoy antes de las 6 p. m.). */
export function isDesignerEditableDay(iso: string, now = new Date()): boolean {
  return designerDayState(iso, now) === "open";
}

/** Día hábil anterior (para "Contenido atrasado": el lunes recibe lo del viernes). */
export function prevBusinessDay(iso: string): string {
  let d = addDaysIso(iso, -1);
  for (;;) {
    const [y, m, dd] = d.split("-").map(Number);
    const dow = new Date(Date.UTC(y, m - 1, dd)).getUTCDay();
    if (dow !== 0 && dow !== 6) return d;
    d = addDaysIso(d, -1);
  }
}

/** Mensaje de error al guardar un día que no está abierto. */
export function designerDayClosedMessage(iso: string): string {
  return designerDayState(iso) === "future" ? FUTURE_DAY_MESSAGE : CLOSED_LATE_MESSAGE;
}
