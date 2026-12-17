"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, ChevronLeft, ChevronRight, ImageOff, LayoutGrid, Loader2, Maximize2, RefreshCw, Send, Smartphone, X } from "lucide-react";
import {
  MIGUEL_UUID,
  SAMUEL_UUID,
  extraItemKey,
  getCanonicalDesignerId,
  getExtraContent,
  getPublishChecks,
  getWeeklyAllDesignLogs,
  planItemKey,
  setPublishCheck,
  type ExtraContentItem,
  type PublishCheck,
} from "@/lib/supabase";
import type { DailyDesignLog } from "@/lib/types";
import { MIGUEL_WEEK_PLAN, SAMUEL_WEEK_PLAN } from "@/components/views/designer-daily-view";
import { formatDayLabel } from "@/lib/extra-content";
import { isValidEvidenceUrl } from "@/lib/evidence";

export type Brand = "CL" | "MT";
export type PieceCategory = "historias" | "feed";
export type Piece = {
  key: string; // item_key
  type: "plan" | "extra";
  date: string;
  brand: Brand;
  category: PieceCategory;
  ownerId: string;
  ownerName: string;
  label: string;
  count: number;
  urls: string[];
  extra: boolean;
  /** Contenido atrasado: día original del plan (date = día en que se entregó). */
  lateFrom?: string;
};

const BRAND_NAME: Record<Brand, string> = { CL: "Casa Luifer", MT: "Montana" };

// formato del plan -> campo del log (cantidad / nota con la URL de la captura)
const PLAN_FORMATS: {
  key: string;
  brand: Brand;
  category: PieceCategory;
  count: keyof DailyDesignLog;
  note: keyof DailyDesignLog;
  fallback: string;
}[] = [
  { key: "clHistorias", brand: "CL", category: "historias", count: "formatClHistorias", note: "notesClHistorias", fallback: "Historia de diseño" },
  { key: "clHistoriaProducto", brand: "CL", category: "historias", count: "formatClHistoriaProducto", note: "notesClHistoriaProducto", fallback: "Historia de producto" },
  { key: "clHistoriaInteractiva", brand: "CL", category: "historias", count: "formatClHistoriaInteractiva", note: "notesClHistoriaInteractiva", fallback: "Historia interactiva" },
  { key: "clMovimiento", brand: "CL", category: "feed", count: "formatClMovimiento", note: "notesClMovimiento", fallback: "Carrusel" },
  { key: "clPost", brand: "CL", category: "feed", count: "formatClPost", note: "notesClPost", fallback: "Testimonio" },
  { key: "mtHistorias", brand: "MT", category: "historias", count: "formatMtHistorias", note: "notesMtHistorias", fallback: "Orgánico producto" },
  { key: "mtCarruseles", brand: "MT", category: "feed", count: "formatMtCarruseles", note: "notesMtCarruseles", fallback: "Carrusel" },
];

function planLabel(ownerId: string, date: string, key: string, fallback: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const plan = (ownerId === MIGUEL_UUID ? MIGUEL_WEEK_PLAN : SAMUEL_WEEK_PLAN)[dow];
  const f = plan ? [...plan.cl, ...plan.mt].find((x) => x.key === key) : undefined;
  return f?.title ?? fallback;
}

/** Sección de la vista de Lizz a la que corresponde un contenido adicional. */
export function extraCategory(formatKey: string, formatLabel: string): "historias" | "feed" | "tiktok" {
  if (/tiktok/i.test(`${formatKey} ${formatLabel}`)) return "tiktok";
  return /historia/i.test(`${formatKey} ${formatLabel}`) ? "historias" : "feed";
}

const brandOf = (projectName: string): Brand => (/montana/i.test(projectName) ? "MT" : "CL");

function lateDayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${["dom", "lun", "mar", "mié", "jue", "vie", "sáb"][dt.getUTCDay()]} ${d}`;
}

/** Piezas (plan + adicional + atrasado) de Samuel y Miguel a partir de sus registros. */
export function buildPieces(logs: DailyDesignLog[], extras: ExtraContentItem[]): Piece[] {
  const out: Piece[] = [];
  for (const log of logs) {
    // Ids antiguos ("samuel", "samuel-marin"…) se normalizan al UUID para no perder piezas
    const canon = getCanonicalDesignerId(log.designerId);
    const ownerId = canon === SAMUEL_UUID || canon === MIGUEL_UUID ? canon : null;
    if (!ownerId) continue;
    for (const f of PLAN_FORMATS) {
      const count = Number(log[f.count] ?? 0);
      if (count <= 0) continue;
      const url = String(log[f.note] ?? "");
      // Contenido atrasado: se titula con el plan del día original y se entrega (y publica) el día de entrega
      const planDay = log.lateFrom ?? log.date;
      const label = planLabel(ownerId, planDay, f.key, f.fallback) + (log.lateFrom ? ` · atrasado del ${lateDayLabel(log.lateFrom)}` : "");
      out.push({
        key: log.lateFrom ? `late|${log.date}|${ownerId}|${f.key}` : planItemKey(log.date, ownerId, f.key),
        type: "plan",
        date: log.date,
        brand: f.brand,
        // un formato "Imagen ... (historia)" del plan de Montana también es una historia
        category: f.category === "feed" && /historia/i.test(label) ? "historias" : f.category,
        ownerId,
        ownerName: log.designerName,
        label,
        count,
        urls: isValidEvidenceUrl(url) ? [url] : [],
        extra: false,
        lateFrom: log.lateFrom,
      });
    }
  }
  for (const x of extras) {
    if (x.role !== "disenador_ai" || x.status === "anulado") continue;
    out.push({
      key: extraItemKey(x.id),
      type: "extra",
      date: x.date,
      brand: brandOf(x.projectName),
      category: /historia/i.test(`${x.formatKey} ${x.formatLabel}`) ? "historias" : "feed",
      ownerId: x.ownerId,
      ownerName: x.ownerName,
      label: x.formatLabel,
      count: x.quantity,
      urls: x.evidenceUrls.filter(isValidEvidenceUrl),
      extra: true,
    });
  }
  return out;
}

const PEOPLE: { id: string; name: string }[] = [
  { id: SAMUEL_UUID, name: "Samuel" },
  { id: MIGUEL_UUID, name: "Miguel" },
];

/**
 * Contenido de Samuel (izquierda) y Miguel (derecha) del día elegido en el filtro del header,
 * para una marca y una categoría (historias / feed). La captura es la protagonista (9:16) y
 * Lizz marca con un check cada pieza que ya subió a redes.
 */
export function DesignerPieces({
  date,
  brand,
  category,
  checkerName,
}: {
  date: string;
  brand: Brand;
  category: PieceCategory;
  checkerName: string;
}) {
  const [logs, setLogs] = useState<DailyDesignLog[]>([]);
  const [extras, setExtras] = useState<ExtraContentItem[]>([]);
  const [checks, setChecks] = useState<Record<string, PublishCheck>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ piece: Piece; index: number } | null>(null);

  const reqId = useRef(0);
  const load = useCallback(async () => {
    const id = ++reqId.current; // descarta respuestas de una fecha anterior
    setLoading(true);
    setLoadError(null);
    try {
      const [l, e, c] = await Promise.all([getWeeklyAllDesignLogs([date], { includeLate: true }), getExtraContent({ dates: [date] }), getPublishChecks([date])]);
      if (id !== reqId.current) return;
      setLogs(l);
      setExtras(e);
      setChecks(c);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "No se pudo cargar el contenido.");
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  const pieces = useMemo(
    () => buildPieces(logs, extras).filter((p) => p.date === date && p.brand === brand && p.category === category),
    [logs, extras, date, brand, category]
  );
  const isDone = (p: Piece) => !!checks[p.key]?.published;
  const doneCount = pieces.filter(isDone).length;

  const toggle = async (p: Piece) => {
    const next = !isDone(p);
    const prev = checks[p.key];
    const base = {
      itemKey: p.key, itemType: p.type, date: p.date, brand: p.brand, ownerId: p.ownerId, ownerName: p.ownerName,
      formatLabel: p.label, published: next, checkedBy: checkerName,
    };
    setBusyKey(p.key);
    setActionError(null);
    setChecks((c) => ({ ...c, [p.key]: { ...base, checkedAt: new Date().toISOString() } }));
    try {
      const saved = await setPublishCheck(base);
      setChecks((c) => ({ ...c, [p.key]: saved }));
      window.dispatchEvent(new Event("publish_checks_updated"));
    } catch (e) {
      setChecks((c) => {
        const n = { ...c };
        if (prev) n[p.key] = prev;
        else delete n[p.key];
        return n;
      });
      setActionError(e instanceof Error ? e.message : "No se pudo guardar el check. Intenta de nuevo.");
    } finally {
      setBusyKey(null);
    }
  };

  const step = (d: number) => setPreview((v) => (v ? { ...v, index: (v.index + d + v.piece.urls.length) % v.piece.urls.length } : v));

  return (
    <div className="pt-3 border-t border-[var(--border)] flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-bold text-text-primary">
          Recibido de diseño · {BRAND_NAME[brand]} · {formatDayLabel(date)}
        </span>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-text-tertiary">
            {doneCount}/{pieces.length} subidas
          </span>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            aria-label="Actualizar"
            title="Actualizar"
            className="w-7 h-7 rounded-lg bg-surface-2 text-text-secondary flex items-center justify-center cursor-pointer hover:bg-border/60 disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {(loadError || actionError) && (
        <div role="alert" className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-3.5 py-2.5 text-[12px] font-semibold text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-px" /> {loadError ?? actionError}
        </div>
      )}

      {/* Samuel a la izquierda, Miguel a la derecha */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {PEOPLE.map((person) => {
          const list = pieces.filter((p) => p.ownerId === person.id).sort((a, b) => Number(a.extra) - Number(b.extra));
          const done = list.filter(isDone).length;
          return (
            <div key={person.id} className="rounded-2xl bg-surface-2/40 p-3 flex flex-col gap-3 min-h-[120px]">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-bold text-text-primary">{person.name}</span>
                {list.length > 0 && (
                  <span className="text-[10.5px] font-semibold text-text-tertiary">
                    {done}/{list.length} subidas
                  </span>
                )}
              </div>
              {loading && list.length === 0 ? (
                <div className="py-6 flex justify-center">
                  <Loader2 className="w-4 h-4 animate-spin text-text-tertiary" />
                </div>
              ) : list.length === 0 ? (
                <p className="text-[11.5px] text-text-tertiary py-4 text-center">Sin piezas registradas este día.</p>
              ) : (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-3">
                  {list.map((p) => {
                    const ok = isDone(p);
                    const first = p.urls[0];
                    return (
                      <div key={p.key} className="flex flex-col gap-1.5 max-w-[150px]">
                        {first ? (
                          <button
                            type="button"
                            onClick={() => setPreview({ piece: p, index: 0 })}
                            className={`relative w-full aspect-[9/16] rounded-xl overflow-hidden bg-surface-2 cursor-zoom-in border-2 ${ok ? "border-emerald-500" : "border-black/10 dark:border-white/15"}`}
                            title="Ver captura en grande"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={first} alt={`${p.label} de ${p.ownerName}`} loading="lazy" className="w-full h-full object-cover" />
                            {p.urls.length > 1 && (
                              <span className="absolute bottom-1 right-1 h-5 px-1.5 rounded-md bg-black/70 text-white text-[10px] font-bold flex items-center">+{p.urls.length - 1}</span>
                            )}
                            {p.extra && (
                              <span className="absolute top-1 left-1 h-4 px-1.5 rounded bg-black/70 text-white text-[9px] font-bold tracking-wide flex items-center">ADICIONAL</span>
                            )}
                          </button>
                        ) : (
                          <div className="w-full aspect-[9/16] rounded-xl border-2 border-dashed border-[var(--border)] flex flex-col items-center justify-center gap-1 text-text-tertiary">
                            <ImageOff className="w-5 h-5" />
                            <span className="text-[10.5px] font-semibold">Sin captura</span>
                          </div>
                        )}
                        <div className="px-0.5 leading-tight">
                          <div className="text-[11.5px] font-bold text-text-primary truncate" title={p.label}>
                            {p.label} <span className="text-text-tertiary">×{p.count}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggle(p)}
                          disabled={busyKey === p.key}
                          aria-pressed={ok}
                          className={`h-8 rounded-xl text-[11.5px] font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors ${
                            ok ? "bg-emerald-500 text-white hover:bg-emerald-600" : "bg-surface text-text-secondary border border-[var(--border)] hover:bg-surface-2"
                          }`}
                        >
                          {busyKey === p.key ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                          {ok ? "Subido" : "Marcar subido"}
                        </button>
                        {ok && checks[p.key]?.checkedAt && (
                          <div className="text-[9.5px] text-text-tertiary px-0.5">
                            {new Date(checks[p.key].checkedAt).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {preview && (
        <div className="fixed inset-0 z-[110] bg-black/85 flex flex-col items-center justify-center gap-3 p-4" onClick={() => setPreview(null)}>
          <button type="button" aria-label="Cerrar" className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer">
            <X className="w-4 h-4" />
          </button>
          <div className="text-white text-[13px] font-semibold text-center">
            {preview.piece.ownerName} · {preview.piece.label} ×{preview.piece.count} · {BRAND_NAME[preview.piece.brand]}
          </div>
          <div className="flex items-center gap-3 max-w-full">
            {preview.piece.urls.length > 1 && (
              <button
                type="button"
                aria-label="Anterior"
                onClick={(e) => {
                  e.stopPropagation();
                  step(-1);
                }}
                className="w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview.piece.urls[preview.index]} alt="Captura" className="max-h-[82vh] max-w-full rounded-2xl object-contain" onClick={(e) => e.stopPropagation()} />
            {preview.piece.urls.length > 1 && (
              <button
                type="button"
                aria-label="Siguiente"
                onClick={(e) => {
                  e.stopPropagation();
                  step(1);
                }}
                className="w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export type BrandCounts = Record<Brand, { done: number; total: number }>;

/**
 * Bandeja "Por publicar" de Lizz (vista Hoy): piezas de Samuel y Miguel del día para la marca
 * elegida, con pestañas Todo / Historias / Feed, filtro "Solo pendientes" y check de publicada.
 * Reporta el conteo publicadas/total de ambas marcas para el selector de marca del header.
 */
export function LizzInbox({
  date,
  brand,
  checkerName,
  onCounts,
}: {
  date: string;
  brand: Brand;
  checkerName: string;
  onCounts?: (c: BrandCounts) => void;
}) {
  const [logs, setLogs] = useState<DailyDesignLog[]>([]);
  const [extras, setExtras] = useState<ExtraContentItem[]>([]);
  const [checks, setChecks] = useState<Record<string, PublishCheck>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ piece: Piece; index: number } | null>(null);
  const [tab, setTab] = useState<"todo" | PieceCategory>("todo");
  const [onlyPending, setOnlyPending] = useState(false);

  const reqId = useRef(0);
  const load = useCallback(async () => {
    const id = ++reqId.current; // descarta respuestas de una fecha anterior
    setLoading(true);
    setError(null);
    try {
      const [l, e, c] = await Promise.all([getWeeklyAllDesignLogs([date], { includeLate: true }), getExtraContent({ dates: [date] }), getPublishChecks([date])]);
      if (id !== reqId.current) return;
      setLogs(l);
      setExtras(e);
      setChecks(c);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el contenido.");
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  const dayPieces = useMemo(() => buildPieces(logs, extras).filter((p) => p.date === date), [logs, extras, date]);
  const isDone = (p: Piece) => !!checks[p.key]?.published;

  useEffect(() => {
    if (!onCounts) return;
    const c: BrandCounts = { CL: { done: 0, total: 0 }, MT: { done: 0, total: 0 } };
    for (const p of dayPieces) {
      c[p.brand].total++;
      if (checks[p.key]?.published) c[p.brand].done++;
    }
    onCounts(c);
  }, [dayPieces, checks, onCounts]);

  const brandPieces = dayPieces.filter((p) => p.brand === brand);
  const doneCount = brandPieces.filter(isDone).length;
  const pct = brandPieces.length ? Math.round((doneCount / brandPieces.length) * 100) : 0;
  const nHist = brandPieces.filter((p) => p.category === "historias").length;
  const nFeed = brandPieces.length - nHist;
  const visible = brandPieces.filter((p) => (tab === "todo" || p.category === tab) && (!onlyPending || !isDone(p)));

  const toggle = async (p: Piece) => {
    const next = !isDone(p);
    const prev = checks[p.key];
    const base = {
      itemKey: p.key, itemType: p.type, date: p.date, brand: p.brand, ownerId: p.ownerId, ownerName: p.ownerName,
      formatLabel: p.label, published: next, checkedBy: checkerName,
    };
    setBusyKey(p.key);
    setError(null);
    setChecks((c) => ({ ...c, [p.key]: { ...base, checkedAt: new Date().toISOString() } }));
    try {
      const saved = await setPublishCheck(base);
      setChecks((c) => ({ ...c, [p.key]: saved }));
      window.dispatchEvent(new Event("publish_checks_updated"));
    } catch (e) {
      setChecks((c) => {
        const n = { ...c };
        if (prev) n[p.key] = prev;
        else delete n[p.key];
        return n;
      });
      setError(e instanceof Error ? e.message : "No se pudo guardar. Intenta de nuevo.");
    } finally {
      setBusyKey(null);
    }
  };

  const step = (d: number) => setPreview((v) => (v ? { ...v, index: (v.index + d + v.piece.urls.length) % v.piece.urls.length } : v));
  const THUMB_BG = ["#CDBDF5", "#E2D8F8", "#C084FC", "#A5B4FC", "#93C5FD", "#FDE68A", "#6EE7B7"];

  const tabBtn = (id: "todo" | PieceCategory, label: string, n: number) => {
    const on = tab === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => setTab(id)}
        className={`flex items-center gap-1.5 px-3.5 py-2 rounded-[20px] text-[13px] font-semibold cursor-pointer transition ${
          on ? "bg-[#EFEAFB] text-[#7C5CD6]" : "bg-surface-2 text-text-secondary hover:bg-[#EFEAFB]/60"
        }`}
      >
        {label}
        <span className={`px-[7px] py-px rounded-[10px] text-[11px] font-bold ${on ? "bg-[#D9CCF7] text-[#3F2A88]" : "bg-surface text-text-secondary"}`}>{n}</span>
      </button>
    );
  };

  return (
    <div className="flex-1 min-w-0 bg-surface rounded-[24px] p-[22px] flex flex-col gap-4 shadow-[0_4px_20px_rgba(17,17,19,0.04)]">
      {/* Encabezado + progreso */}
      <div className="flex items-center gap-3.5">
        <h2 className="text-[20px] font-extrabold text-text-primary whitespace-nowrap">Por publicar</h2>
        <div className="flex-1 flex flex-col gap-1.5">
          <div className="flex items-center justify-end gap-1.5">
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-text-tertiary" />}
            <span className="text-[16px] font-extrabold text-[#3B5BCC]">{doneCount}</span>
            <span className="text-[12px] text-text-secondary">de {brandPieces.length} subidas</span>
            <button type="button" onClick={load} disabled={loading} aria-label="Actualizar" title="Actualizar" className="ml-1 w-6 h-6 rounded-lg text-text-tertiary hover:bg-surface-2 flex items-center justify-center cursor-pointer disabled:opacity-50">
              <RefreshCw className="w-3 h-3" />
            </button>
          </div>
          <div className="h-2.5 rounded-[5px] bg-surface-2 overflow-hidden">
            <div className="h-full rounded-[5px] bg-[#4F7BE8] transition-all duration-500" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>

      {/* Pestañas */}
      <div className="flex items-center gap-2 flex-wrap">
        {tabBtn("todo", "Todo", brandPieces.length)}
        {tabBtn("historias", "Historias", nHist)}
        {tabBtn("feed", "Feed", nFeed)}
        <div className="flex-1" />
        <button
          type="button"
          role="switch"
          aria-checked={onlyPending}
          onClick={() => setOnlyPending((v) => !v)}
          className="flex items-center gap-2 px-3.5 py-2 rounded-[20px] bg-surface-2 cursor-pointer"
        >
          <span className={`w-[30px] h-[18px] rounded-[9px] p-[2px] flex transition ${onlyPending ? "bg-[#7C5CD6] justify-end" : "bg-[#D7D7DC] justify-start"}`}>
            <span className="w-[14px] h-[14px] rounded-full bg-white" />
          </span>
          <span className="text-[12px] font-medium text-text-secondary">Solo pendientes</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-rose-500/10 px-3.5 py-2.5 text-[12px] font-semibold text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-px" /> {error}
        </div>
      )}

      {/* Carriles: Samuel | Miguel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {PEOPLE.map((person) => {
          const all = brandPieces.filter((p) => p.ownerId === person.id);
          const list = visible.filter((p) => p.ownerId === person.id).sort((a, b) => Number(a.extra) - Number(b.extra));
          const done = all.filter(isDone).length;
          const isSam = person.id === SAMUEL_UUID;
          return (
            <div key={person.id} className="rounded-[22px] bg-surface-2 p-3.5 flex flex-col gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-[34px] h-[34px] rounded-full flex items-center justify-center text-[10px] font-bold outline outline-[1.5px] -outline-offset-1 ${
                    isSam ? "bg-[#B9A3EC22] text-[#9B82E0] outline-[#B9A3EC]" : "bg-[#EFEAFB] text-[#7C5CD6] outline-[#7C5CD6]"
                  }`}
                >
                  {isSam ? "SM" : "MB"}
                </div>
                <span className="flex-1 text-[14px] font-bold text-text-primary">{person.name}</span>
                <span className="px-2.5 py-1 rounded-[20px] bg-surface text-[11px] font-semibold text-text-secondary">
                  {done}/{all.length} subidas
                </span>
              </div>

              {loading && all.length === 0 ? (
                <div className="py-8 flex justify-center">
                  <Loader2 className="w-4 h-4 animate-spin text-text-tertiary" />
                </div>
              ) : list.length === 0 ? (
                <p className="text-[12px] text-text-tertiary py-6 text-center">
                  {all.length === 0 ? "Sin piezas registradas este día." : "Todo publicado aquí. 💜"}
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {list.map((p, i) => {
                    const ok = isDone(p);
                    const first = p.urls[0];
                    return (
                      <div
                        key={p.key}
                        className={`rounded-[20px] overflow-hidden flex flex-col border-[1.5px] transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-12px_rgba(124,92,214,0.45)] ${
                          ok ? "bg-[#EAF0FD] border-[#A9BDF5] dark:bg-[#3B5BCC]/15" : "bg-surface border-[#ECECEF] dark:border-white/10"
                        }`}
                      >
                        <div className="relative h-[116px] shrink-0" style={{ background: THUMB_BG[i % THUMB_BG.length] }}>
                          {first ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={first} alt={`${p.label} de ${p.ownerName}`} loading="lazy" className={`absolute inset-0 w-full h-full object-cover object-center ${ok ? "opacity-55" : ""}`} />
                          ) : (
                            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-[#3F2A88]/70">
                              <ImageOff className="w-5 h-5" />
                              <span className="text-[10px] font-semibold">Sin captura</span>
                            </div>
                          )}
                          <span className="absolute left-2.5 top-2.5 flex items-center gap-1 px-2 py-[3px] rounded-xl bg-white/90 text-[10px] font-bold text-[#111113]">
                            {p.category === "historias" ? <Smartphone className="w-[11px] h-[11px]" /> : <LayoutGrid className="w-[11px] h-[11px]" />}
                            {p.category === "historias" ? "Historias" : "Feed"}
                          </span>
                          <span className="absolute right-2.5 top-2.5 px-2 py-[3px] rounded-xl bg-[#111113CC] text-[10px] font-bold text-white">x{p.count}</span>
                          {p.extra && (
                            <span className="absolute left-2.5 bottom-2.5 px-1.5 h-4 rounded bg-black/70 text-white text-[9px] font-bold tracking-wide flex items-center">ADICIONAL</span>
                          )}
                          {first && (
                            <button
                              type="button"
                              onClick={() => setPreview({ piece: p, index: 0 })}
                              aria-label="Ver captura en grande"
                              title="Ver captura en grande"
                              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[34px] h-[34px] rounded-full bg-white/80 text-[#111113] flex items-center justify-center cursor-zoom-in hover:scale-110 transition"
                            >
                              <Maximize2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="p-2.5 flex flex-col gap-2">
                          <div className="text-[13px] font-bold text-text-primary truncate" title={p.label}>
                            {p.label}
                          </div>
                          {ok ? (
                            <button
                              type="button"
                              onClick={() => toggle(p)}
                              disabled={busyKey === p.key}
                              title="Quitar marca de publicada"
                              className="w-full flex items-center gap-1.5 px-2.5 py-[7px] rounded-xl bg-[#EAF0FD] dark:bg-[#3B5BCC]/20 text-[12px] font-bold text-[#3B5BCC] cursor-pointer disabled:opacity-60"
                            >
                              {busyKey === p.key ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                              Publicada
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => toggle(p)}
                              disabled={busyKey === p.key}
                              className="w-full flex items-center justify-center gap-1.5 px-2.5 py-[9px] rounded-xl bg-[#D9CCF7] text-[12px] font-bold text-[#3F2A88] cursor-pointer hover:bg-[#CBB9F3] active:scale-95 transition disabled:opacity-60"
                            >
                              {busyKey === p.key ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-[13px] h-[13px]" />}
                              Marcar publicada
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {preview && (
        <div className="fixed inset-0 z-[110] bg-black/85 flex flex-col items-center justify-center gap-3 p-4" onClick={() => setPreview(null)}>
          <button type="button" aria-label="Cerrar" className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer">
            <X className="w-4 h-4" />
          </button>
          <div className="text-white text-[13px] font-semibold text-center">
            {preview.piece.ownerName} · {preview.piece.label} ×{preview.piece.count} · {BRAND_NAME[preview.piece.brand]}
          </div>
          <div className="flex items-center gap-3 max-w-full">
            {preview.piece.urls.length > 1 && (
              <button type="button" aria-label="Anterior" onClick={(e) => { e.stopPropagation(); step(-1); }} className="w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer shrink-0">
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview.piece.urls[preview.index]} alt="Captura" className="max-h-[82vh] max-w-full rounded-2xl object-contain" onClick={(e) => e.stopPropagation()} />
            {preview.piece.urls.length > 1 && (
              <button type="button" aria-label="Siguiente" onClick={(e) => { e.stopPropagation(); step(1); }} className="w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer shrink-0">
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
