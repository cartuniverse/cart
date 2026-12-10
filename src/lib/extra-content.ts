// Contenido ADICIONAL (extraordinario): constantes y utilidades puras (sin Supabase).
import { currentWeekBogota } from "./evidence";

export type ExtraRole = "disenador_ai" | "community_manager";
export type ExtraStatus = "registrado" | "anulado";

export const EXTRA_PROJECTS = ["Casa Luifer", "Montana"] as const;

export const EXTRA_FORMATS: Record<ExtraRole, { key: string; label: string }[]> = {
  disenador_ai: [
    { key: "historia_organica", label: "Historia orgánica" },
    { key: "historia_producto", label: "Historia de producto" },
    { key: "historia_interactiva", label: "Historia interactiva" },
    { key: "carrusel", label: "Carrusel" },
    { key: "post", label: "Post (imagen)" },
    { key: "testimonio", label: "Testimonio" },
    { key: "video_creativo", label: "Video creativo / movimiento" },
    { key: "otro", label: "Otro formato" },
  ],
  community_manager: [
    { key: "historia_organica", label: "Historia orgánica (video)" },
    { key: "historia_producto", label: "Historia de producto (foto)" },
    { key: "historia_interactiva", label: "Historia interactiva" },
    { key: "feed_organico", label: "Video orgánico (feed)" },
    { key: "feed_creativo", label: "Video creativo (feed)" },
    { key: "video_testimonio", label: "Testimonio (video)" },
    { key: "carrusel", label: "Carrusel" },
    { key: "post", label: "Post imagen" },
    { key: "tiktok", label: "Video TikTok" },
    { key: "otro", label: "Otro formato" },
  ],
};

export const ROLE_LABEL: Record<ExtraRole, string> = {
  disenador_ai: "Diseñador AI",
  community_manager: "Community Manager",
};

// Colores neutros a propósito: el contenido adicional no debe resaltar visualmente.
export const EXTRA_STATUS_META: Record<ExtraStatus, { label: string; cls: string }> = {
  registrado: { label: "Registrado", cls: "bg-surface-2 text-text-secondary border-[var(--border)]" },
  anulado: { label: "Anulado", cls: "bg-surface-2 text-text-tertiary border-[var(--border)] line-through" },
};

export const MIN_DESCRIPTION = 10;
export const MAX_QUANTITY = 100;

/** Días en los que se puede registrar contenido adicional: lunes de la semana actual hasta hoy (máx. viernes). */
export function registrableDays(): string[] {
  const { monday, friday, today } = currentWeekBogota();
  const out: string[] = [];
  const [y, m, d] = monday.split("-").map(Number);
  for (let i = 0; i < 5; i++) {
    const iso = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
    if (iso <= today && iso <= friday) out.push(iso);
  }
  return out;
}

/** Los 5 días (lunes a viernes) de la semana actual. */
export function currentWeekDays(): string[] {
  const { monday } = currentWeekBogota();
  const [y, m, d] = monday.split("-").map(Number);
  return [0, 1, 2, 3, 4].map((i) => new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10));
}

const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
export function formatDayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAY_NAMES[dow]} ${d}/${String(m).padStart(2, "0")}`;
}

/** Escapa un valor para CSV (separador ;, compatible con Excel en español). */
function csvCell(v: unknown): string {
  const s = String(v ?? "").replace(/\r?\n/g, " ").trim();
  return /[";]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number)[][]): string {
  // BOM para que Excel respete tildes
  return "﻿" + rows.map((r) => r.map(csvCell).join(";")).join("\r\n");
}

/** Últimos `n` días (hasta hoy, orden cronológico): historial del diseñador, que puede cargar días anteriores. */
export function recentDays(n = 60): string[] {
  const { today } = currentWeekBogota();
  const [y, m, d] = today.split("-").map(Number);
  return Array.from({ length: n }, (_, i) =>
    new Date(Date.UTC(y, m - 1, d - (n - 1 - i))).toISOString().slice(0, 10)
  );
}
