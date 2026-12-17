/**
 * Gestor de facturación (Admin). Reglas de negocio del Excel CUMPLIMIENTO (Hoja1)
 * según SPEC-gestor-facturacion.md. Fuente de verdad: el contador de Lizz.
 */
import { supabase } from "@/lib/supabase";
import type { DailyCommunityLog } from "@/lib/types";

export type BlockName = "Montana" | "Casa Luifer" | "TikTok";
export type BrandName = "Montana" | "Casa Luifer";
export type GroupName = "Historias" | "Videos y feed" | "Carruseles y post" | "TikTok";
export type LizzField = keyof DailyCommunityLog;

export const GROUPS: GroupName[] = ["Historias", "Videos y feed", "Carruseles y post", "TikTok"];

export type BillingWeek = {
  id: string; // "S1".."S12" (histórico) o el lunes ISO (semanas en vivo)
  num: number; // 1..n
  label: string;
  dates: string[]; // lunes a viernes (solo semanas en vivo)
  /** Días donde se busca evidencia (piezas publicadas): todo el rango de la semana. */
  evDates: string[];
  historical: boolean;
};

export type RowDef = {
  id: string;
  name: string;
  block: Exclude<BlockName, "TikTok"> | "TikTok";
  brand: BrandName;
  group: GroupName | null;
  meta: number;
  /** Entregado S1..S12 tal como está en el Excel (puede traer texto). */
  hist: (number | string)[];
  /** Formato del contador de Lizz. null = ⚠️ por confirmar (configurable). */
  field: LizzField | null;
  /** Avatares atelier: excluible del veredicto (spec 6.1). */
  avatar?: boolean;
};

/* ======================= 7.1 Semanas históricas ======================= */
const HIST_LABELS = [
  "14 – 26 sep", "27 sep – 3 oct", "4 – 10 oct", "10 – 16 oct", "17 – 23 oct", "24 – 31 oct",
  "1 – 7 nov", "8 – 14 nov", "15 – 21 nov", "22 – 28 nov", "29 nov – 5 dic", "6 – 12 dic",
];
/** Rango real (inicio, fin) de cada semana del Excel, para buscar su evidencia. */
const HIST_RANGES: [string, string][] = [
  ["2026-09-14", "2026-09-26"], ["2026-09-27", "2026-10-03"], ["2026-10-04", "2026-10-10"], ["2026-10-11", "2026-10-16"],
  ["2026-10-17", "2026-10-23"], ["2026-10-24", "2026-10-31"], ["2026-11-01", "2026-11-07"], ["2026-11-08", "2026-11-14"],
  ["2026-11-15", "2026-11-21"], ["2026-11-22", "2026-11-28"], ["2026-11-29", "2026-12-05"], ["2026-12-06", "2026-12-12"],
];
function daysBetween(a: string, b: string): string[] {
  const out: string[] = [];
  const [y, m, d] = a.split("-").map(Number);
  for (const t = new Date(y, m - 1, d, 12); ; t.setDate(t.getDate() + 1)) {
    const s = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
    if (s > b) break;
    out.push(s);
  }
  return out;
}
/** Facturado = "sí" en el Excel (S1 y S2). */
export const HIST_BILLED = ["S1", "S2"];
/** Primera semana que se lee en vivo del contador de Lizz (lunes siguiente al corte del Excel). */
export const LIVE_START = "2026-12-14";

/* ======================= 7.2 – 7.4 Filas ======================= */
export const ROWS: RowDef[] = [
  // Montana
  { id: "mt_vprod", name: "Videos de producto", block: "Montana", brand: "Montana", group: "Videos y feed", meta: 3, hist: [6, 4, 6, 0, 1, 2, 1, 0, 2, 3, 4, 13], field: null },
  { id: "mt_avatar", name: "Video avatar asesor", block: "Montana", brand: "Montana", group: "Videos y feed", meta: 1, hist: [0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1], field: null },
  { id: "mt_horg", name: "Historias video orgánico", block: "Montana", brand: "Montana", group: "Historias", meta: 4, hist: [0, 0, 7, 0, 0, 2, 1, 0, 2, 3, 4, 13], field: "formatHistoriaOrganica" },
  { id: "mt_hprod", name: "Historias de producto", block: "Montana", brand: "Montana", group: "Historias", meta: 3, hist: [0, 0, 7, 0, 0, 6, 3, 1, 2, 2, 8, 3], field: "formatHistoriaProducto" },
  { id: "mt_hint", name: "Historias interactivas", block: "Montana", brand: "Montana", group: "Historias", meta: 4, hist: [0, 0, 7, 0, 0, 6, 2, 2, 2, 3, 4, 2], field: "formatHistoriaInteractiva" },
  { id: "mt_carr", name: "Carruseles", block: "Montana", brand: "Montana", group: "Carruseles y post", meta: 3, hist: [0, 0, 7, 0, 0, 3, 1, 1, 1, 2, 4, 2], field: "formatCarrusel" },
  { id: "mt_post", name: "Post", block: "Montana", brand: "Montana", group: "Carruseles y post", meta: 4, hist: [0, 0, 4, 0, 0, 2, "o", 0, 9, 0, 0, 0], field: "formatPost" },
  // Casa Luifer
  { id: "cl_horg", name: "Historias video orgánico", block: "Casa Luifer", brand: "Casa Luifer", group: "Historias", meta: 7, hist: [0, 0, 7, 4, 0, 1, 4, 2, 7, 8, 23, 20], field: "formatHistoriaOrganica" },
  { id: "cl_hprod", name: "Historias de producto", block: "Casa Luifer", brand: "Casa Luifer", group: "Historias", meta: 7, hist: [2, 2, 11, 0, 0, 1, 1, 1, 3, 5, 7, 3], field: "formatHistoriaProducto" },
  { id: "cl_hint", name: "Historias interactivas", block: "Casa Luifer", brand: "Casa Luifer", group: "Historias", meta: 7, hist: [1, 0, 6, 0, 0, 1, 7, 1, 3, 3, 8, 1], field: "formatHistoriaInteractiva" },
  { id: "cl_forg", name: "Feed videos orgánicos", block: "Casa Luifer", brand: "Casa Luifer", group: "Videos y feed", meta: 12, hist: [19, 10, 6, 6, 14, 1, 2, 2, 7, 8, 30, 10], field: "formatFeedOrganico" },
  { id: "cl_fcre", name: "Feed videos creativos", block: "Casa Luifer", brand: "Casa Luifer", group: "Videos y feed", meta: 9, hist: [9, 4, 1, 2, 0, 1, 1, 1, 3, 5, 8, 4], field: "formatFeedCreativo" },
  { id: "cl_test", name: "Videos testimonios", block: "Casa Luifer", brand: "Casa Luifer", group: "Videos y feed", meta: 7, hist: [10, 5, 2, 1, 0, 0, 1, 0, 3, 4, 7, 6], field: "formatVideoTestimonio" },
  { id: "cl_carr", name: "Carruseles", block: "Casa Luifer", brand: "Casa Luifer", group: "Carruseles y post", meta: 4, hist: [12, 6, 2, 2, 0, 0, 1, 0, 3, 4, 6, 12], field: "formatCarrusel" },
  { id: "cl_post", name: "Post", block: "Casa Luifer", brand: "Casa Luifer", group: "Carruseles y post", meta: 3, hist: [10, 4, 3, 2, 0, 2, 1, 1, 5, 3, 5, 5], field: "formatPost" },
  { id: "cl_avat", name: "Avatares atelier página web", block: "Casa Luifer", brand: "Casa Luifer", group: null, meta: 15, hist: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9], field: null, avatar: true },
  // TikTok
  { id: "tk_cl", name: "TikTok Casa Luifer", block: "TikTok", brand: "Casa Luifer", group: "TikTok", meta: 7, hist: [0, 0, 7, 5, 11, 6, 0, 7, 4, 3, 4, 4], field: "formatTiktok" },
  { id: "tk_mt", name: "TikTok Montana", block: "TikTok", brand: "Montana", group: "TikTok", meta: 7, hist: [0, 0, 7, 0, 0, 2, 0, 1, 2, 9, 4, 11], field: "formatTiktok" },
];

/** Filas ⚠️ cuyo formato en el contador de Lizz está por confirmar (spec 2.3 / 6.4). */
export const PENDING_MAP_ROWS = ROWS.filter((r) => r.field === null).map((r) => r.id);

/** 7.5 Metas mensuales: se evalúan aparte, nunca entran al cálculo semanal. */
export const MONTHLY = [
  { name: "Creación videos orgánicos", meta: 50, done: 50, detail: "50 en 10 – 16 oct" },
  { name: "Creación videos creativos", meta: 40, done: 23, detail: "20 en 10 – 16 oct + 3 en 24 – 31 oct" },
];

/* ======================= Configuración (decisiones abiertas, spec 6) ======================= */
export type BillingConfig = {
  includeAvatares: boolean; // 6.1
  tiktokMode: "propio" | "suma"; // 6.2
  billingMode: "conjunta" | "marca"; // 6.3
  mapping: Record<string, LizzField | "none">; // 6.4
};
export const DEFAULT_CONFIG: BillingConfig = {
  includeAvatares: false,
  tiktokMode: "propio",
  billingMode: "conjunta",
  mapping: Object.fromEntries(PENDING_MAP_ROWS.map((id) => [id, "none"])),
};
const CONFIG_KEY = "billing_config_v1";
export function loadConfig(): BillingConfig {
  if (typeof window === "undefined") return DEFAULT_CONFIG;
  try {
    const raw = JSON.parse(localStorage.getItem(CONFIG_KEY) || "null");
    return raw ? { ...DEFAULT_CONFIG, ...raw, mapping: { ...DEFAULT_CONFIG.mapping, ...(raw.mapping ?? {}) } } : DEFAULT_CONFIG;
  } catch {
    return DEFAULT_CONFIG;
  }
}
export function saveConfig(c: BillingConfig) {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(c));
  } catch {
    /* sin almacenamiento: queda en memoria */
  }
}

/* ======================= Semanas ======================= */
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
export function mondayIso(d: Date): string {
  const m = new Date(d);
  m.setHours(12, 0, 0, 0);
  const day = m.getDay();
  m.setDate(m.getDate() + (day === 0 ? -6 : 1 - day));
  return isoOf(m);
}

/** Semanas del periodo: S1–S12 del Excel + una por cada semana (lun–vie) desde LIVE_START hasta hoy. */
export function buildWeeks(today = new Date()): BillingWeek[] {
  const weeks: BillingWeek[] = HIST_LABELS.map((label, i) => ({ id: `S${i + 1}`, num: i + 1, label, dates: [], evDates: daysBetween(...HIST_RANGES[i]), historical: true }));
  const last = mondayIso(today);
  for (let m = parse(LIVE_START); isoOf(m) <= last; m.setDate(m.getDate() + 7)) {
    const dates = Array.from({ length: 5 }, (_, i) => {
      const d = new Date(m);
      d.setDate(m.getDate() + i);
      return isoOf(d);
    });
    const a = parse(dates[0]), b = parse(dates[4]);
    const label = a.getMonth() === b.getMonth()
      ? `${a.getDate()} – ${b.getDate()} ${MONTHS[b.getMonth()]}`
      : `${a.getDate()} ${MONTHS[a.getMonth()]} – ${b.getDate()} ${MONTHS[b.getMonth()]}`;
    weeks.push({ id: dates[0], num: weeks.length + 1, label, dates, evDates: dates, historical: false });
  }
  return weeks;
}

/* ======================= Valores por fila ======================= */
export type LiveLogs = Record<string /* weekId */, Record<BrandName, Record<string, DailyCommunityLog>>>;
export type RowValues = { w: number[]; alerts: string[] };

export function rowValues(row: RowDef, weeks: BillingWeek[], live: LiveLogs, cfg: BillingConfig): RowValues {
  const alerts: string[] = [];
  const field = row.field ?? (cfg.mapping[row.id] && cfg.mapping[row.id] !== "none" ? (cfg.mapping[row.id] as LizzField) : null);
  const w = weeks.map((wk, i) => {
    if (wk.historical) {
      const v = row.hist[i];
      const n = typeof v === "number" ? v : Number(v);
      if (!Number.isFinite(n)) {
        alerts.push(`Dato inválido «${v}» en ${wk.label}, tomado como 0`);
        return 0;
      }
      return n;
    }
    if (!field) return 0; // ⚠️ sin mapear: solo histórico
    const logs = live[wk.id]?.[row.brand] ?? {};
    return wk.dates.reduce((n, d) => n + (Number(logs[d]?.[field] ?? 0) || 0), 0);
  });
  return { w, alerts };
}

export type CalcRow = RowDef & RowValues & { total: number; ratio: number | null; counted: boolean };

export function calcRows(weeks: BillingWeek[], live: LiveLogs, cfg: BillingConfig): CalcRow[] {
  return ROWS.map((r) => {
    const v = rowValues(r, weeks, live, cfg);
    const total = v.w.reduce((a, b) => a + b, 0);
    const ratio = r.meta > 0 ? total / r.meta : null; // meta vacía/0 = "sin meta"
    const counted = ratio !== null && (!r.avatar || cfg.includeAvatares);
    return { ...r, ...v, total, ratio, counted };
  });
}

/** Bloques del veredicto según la decisión de TikTok (6.2). */
export function blocksOf(rows: CalcRow[], cfg: BillingConfig): Record<string, CalcRow[]> {
  if (cfg.tiktokMode === "suma") {
    return {
      Montana: rows.filter((r) => r.brand === "Montana"),
      "Casa Luifer": rows.filter((r) => r.brand === "Casa Luifer"),
    };
  }
  return {
    Montana: rows.filter((r) => r.block === "Montana"),
    "Casa Luifer": rows.filter((r) => r.block === "Casa Luifer"),
    TikTok: rows.filter((r) => r.block === "TikTok"),
  };
}

export type Verdict = {
  fact: number; // semanas facturables
  low: CalcRow | null; // la fila que manda
  next: number;
  faltantes: { row: CalcRow; f: number }[];
};

/** 3.4 + 3.6: la fila más baja manda; faltante para desbloquear k + 1. */
export function verdictOf(rows: CalcRow[]): Verdict {
  const counted = rows.filter((r) => r.counted);
  if (!counted.length) return { fact: 0, low: null, next: 1, faltantes: [] };
  const low = counted.reduce((m, r) => ((r.ratio ?? 0) < (m.ratio ?? 0) ? r : m), counted[0]);
  const fact = Math.max(0, Math.floor(low.ratio ?? 0));
  const next = fact + 1;
  const faltantes = counted
    .map((row) => ({ row, f: Math.max(0, next * row.meta - row.total) }))
    .filter((x) => x.f > 0)
    .sort((a, b) => b.f - a.f);
  return { fact, low, next, faltantes };
}

export const fmtRatio = (v: number | null) => (v === null ? "—" : v.toFixed(2).replace(".", ","));

/* ======================= Decisiones de facturación (reemplaza la fila FACTURADO) ======================= */
export type BillingDecision = {
  id: string;
  weekId: string;
  scope: string; // "conjunta" o el nombre del bloque
  decision: "facturar" | "no_facturar";
  decidedBy: string;
  decidedAt: string;
  note?: string | null;
};

/** S1 y S2 vienen facturadas del Excel. */
export const HIST_DECISIONS: BillingDecision[] = HIST_BILLED.map((w) => ({
  id: `hist-${w}`,
  weekId: w,
  scope: "conjunta",
  decision: "facturar",
  decidedBy: "Excel CUMPLIMIENTO (histórico)",
  decidedAt: "",
}));

const LOCAL_KEY = "billing_decisions_local_v1";
type Row = { id: string; week_id: string; scope: string; decision: string; decided_by: string; decided_at: string; note: string | null };
const fromRow = (r: Row): BillingDecision => ({
  id: r.id,
  weekId: r.week_id,
  scope: r.scope,
  decision: r.decision === "facturar" ? "facturar" : "no_facturar",
  decidedBy: r.decided_by,
  decidedAt: r.decided_at,
  note: r.note,
});

function readLocal(): BillingDecision[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]");
  } catch {
    return [];
  }
}

/** true si la tabla billing_decisions no existe todavía (falta correr el SQL). */
const isMissingTable = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /billing_decisions/.test(e.message ?? ""));

export async function getBillingDecisions(): Promise<{ items: BillingDecision[]; local: boolean }> {
  if (!supabase) return { items: readLocal(), local: true };
  const { data, error } = await supabase.from("billing_decisions").select("*").order("decided_at", { ascending: true });
  if (error) {
    if (isMissingTable(error)) return { items: readLocal(), local: true };
    throw new Error(error.message);
  }
  return { items: (data as Row[]).map(fromRow), local: false };
}

export async function saveBillingDecision(
  d: Omit<BillingDecision, "id" | "decidedAt">,
  local: boolean
): Promise<BillingDecision> {
  const decidedAt = new Date().toISOString();
  if (local || !supabase) {
    const items = readLocal();
    if (d.decision === "facturar" && items.some((x) => x.decision === "facturar" && x.weekId === d.weekId && x.scope === d.scope)) {
      throw new Error("Esa semana ya está facturada.");
    }
    const item: BillingDecision = { ...d, id: `local-${Date.now()}`, decidedAt };
    localStorage.setItem(LOCAL_KEY, JSON.stringify([...items, item]));
    return item;
  }
  const { data, error } = await supabase
    .from("billing_decisions")
    .insert({ week_id: d.weekId, scope: d.scope, decision: d.decision, decided_by: d.decidedBy, decided_at: decidedAt, note: d.note ?? null })
    .select()
    .single();
  if (error) {
    // índice único parcial: no se puede facturar dos veces la misma semana
    if (error.code === "23505") throw new Error("Esa semana ya está facturada.");
    throw new Error(error.message);
  }
  return fromRow(data as Row);
}
