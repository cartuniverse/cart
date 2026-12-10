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

/** Editable para el diseñador = hoy o cualquier día pasado (nunca futuro), zona Bogotá. */
export function isDesignerEditableDay(iso: string): boolean {
  return iso <= todayIsoBogota();
}
