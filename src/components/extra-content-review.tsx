"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Download, ImageOff, Loader2, Plus, RefreshCw } from "lucide-react";
import { getExtraContent, type ExtraContentItem } from "@/lib/supabase";
import { EXTRA_STATUS_META, ROLE_LABEL, formatDayLabel, toCsv } from "@/lib/extra-content";

type Props = {
  /** Los 5 días (lun-vie) de la semana visible */
  weekDates: string[];
  /** Piezas del plan ORDINARIO por persona (id del diseñador -> total de la semana) para comparar */
  ordinaryByOwner?: Record<string, number>;
};

const statusMeta = (s: string) => EXTRA_STATUS_META[s as keyof typeof EXTRA_STATUS_META] ?? EXTRA_STATUS_META.registrado;

const brandShort = (name: string) => (/luifer/i.test(name) ? "CL" : /montana/i.test(name) ? "MT" : name.slice(0, 2).toUpperCase());

/**
 * Contenido ADICIONAL (extraordinario) visto por el director: solo lectura. Se organiza por persona
 * (ordinario vs adicional) y por día de la semana, con la evidencia visible en cada registro.
 */
export function ExtraContentReview({ weekDates, ordinaryByOwner = {} }: Props) {
  const [items, setItems] = useState<ExtraContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [person, setPerson] = useState<string>("todos");
  const [showCancelled, setShowCancelled] = useState(false);
  const [preview, setPreview] = useState<{ item: ExtraContentItem; index: number } | null>(null);

  const weekKey = weekDates.join(",");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setLoadError(null);
      setItems(await getExtraContent({ dates: weekKey.split(",") }));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "No se pudo cargar el contenido adicional.");
    } finally {
      setLoading(false);
    }
  }, [weekKey]);

  useEffect(() => {
    load();
  }, [load]);

  // ── Resumen por persona (las anuladas no cuentan) ──
  const people = useMemo(() => {
    const map = new Map<string, { id: string; name: string; role: string; pieces: number; records: number }>();
    for (const it of items) {
      if (it.status === "anulado") continue;
      const p = map.get(it.ownerId) ?? { id: it.ownerId, name: it.ownerName, role: ROLE_LABEL[it.role] ?? it.role, pieces: 0, records: 0 };
      p.pieces += it.quantity;
      p.records += 1;
      map.set(it.ownerId, p);
    }
    return [...map.values()];
  }, [items]);

  const visible = useMemo(
    () =>
      items
        .filter((i) => (showCancelled ? true : i.status !== "anulado"))
        .filter((i) => (person === "todos" ? true : i.ownerId === person)),
    [items, person, showCancelled]
  );

  const byDay = useMemo(() => {
    const m: Record<string, ExtraContentItem[]> = {};
    for (const d of weekDates) m[d] = [];
    for (const it of visible) (m[it.date] ??= []).push(it);
    for (const d of Object.keys(m)) m[d].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return m;
  }, [visible, weekDates]);

  const cancelledCount = items.filter((i) => i.status === "anulado").length;
  const totalPieces = people.reduce((n, p) => n + p.pieces, 0);
  const totalRecords = people.reduce((n, p) => n + p.records, 0);

  const exportCsv = () => {
    const rows: (string | number)[][] = [
      ["Fecha", "Persona", "Rol", "Marca", "Formato", "Cantidad", "Motivo / solicitado por", "Estado", "Registrado el", "Anulado por", "Evidencia (enlaces)"],
      ...[...items]
        .sort((a, b) => a.date.localeCompare(b.date) || a.ownerName.localeCompare(b.ownerName))
        .map((i) => [
          i.date,
          i.ownerName,
          ROLE_LABEL[i.role] ?? i.role,
          i.projectName,
          i.formatLabel,
          i.quantity,
          i.description,
          statusMeta(i.status).label,
          new Date(i.createdAt).toLocaleString("es-CO"),
          i.cancelledBy ?? "",
          i.evidenceUrls.join(" | "),
        ]),
    ];
    const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `contenido-adicional_${weekDates[0]}_a_${weekDates[weekDates.length - 1]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const stepPreview = (delta: number) =>
    setPreview((p) => {
      if (!p) return p;
      const n = p.item.evidenceUrls.length;
      return { ...p, index: (p.index + delta + n) % n };
    });

  return (
    <section className="rounded-3xl bg-surface p-6 shadow-sm flex flex-col gap-6">
      {/* Encabezado */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-surface-2 text-text-secondary flex items-center justify-center shrink-0">
            <Plus className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-text-primary leading-tight">Contenido adicional de la semana</h2>
            <p className="text-[12px] text-text-secondary mt-0.5 leading-snug max-w-2xl">
              Trabajo realizado <strong>por fuera del plan ordinario</strong>, organizado por persona y por día. No se suma al cumplimiento del plan.
            </p>
          </div>
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="h-9 px-3 rounded-xl bg-surface-2 text-text-primary text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-border/60 disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} Actualizar
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={items.length === 0}
            className="h-9 px-3 rounded-xl bg-[#111113] text-white dark:bg-white dark:text-[#111113] text-[12px] font-bold flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
            title="Descarga un CSV (Excel) de la semana para talento humano y nómina"
          >
            <Download className="w-3.5 h-3.5" /> Exportar (CSV)
          </button>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-4 py-3 text-[12px] font-semibold text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-px" /> {loadError}
        </div>
      )}

      {/* Cifras de la semana */}
      {people.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          {[
            { v: totalPieces, l: totalPieces === 1 ? "pieza adicional" : "piezas adicionales" },
            { v: totalRecords, l: totalRecords === 1 ? "registro" : "registros" },
            { v: people.length, l: people.length === 1 ? "persona" : "personas" },
          ].map((k) => (
            <div key={k.l} className="rounded-2xl bg-surface-2/60 px-4 py-3">
              <div className="text-[26px] font-bold text-text-primary leading-none tabular-nums">{k.v}</div>
              <div className="text-[11px] font-semibold text-text-tertiary mt-1.5">{k.l}</div>
            </div>
          ))}
        </div>
      )}

      {/* Por persona: ordinario vs adicional con barra */}
      {people.length > 0 && (
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary mb-2">Por persona</div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {people.map((p) => {
              const ordinary = ordinaryByOwner[p.id];
              const total = (ordinary ?? 0) + p.pieces;
              const pctExtra = total > 0 ? Math.round((p.pieces / total) * 100) : 100;
              const active = person === p.id;
              return (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => setPerson(active ? "todos" : p.id)}
                  aria-pressed={active}
                  title={active ? "Quitar filtro" : "Ver solo lo de esta persona"}
                  className={`text-left rounded-2xl p-4 cursor-pointer transition-colors border ${
                    active ? "bg-surface-2 border-text-tertiary" : "bg-surface-2/60 border-transparent hover:bg-surface-2"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="text-[14px] font-bold text-text-primary">{p.name}</div>
                    <div className="text-[10.5px] text-text-tertiary">{p.role}</div>
                  </div>
                  <div className="flex items-end gap-5 mt-3">
                    <div>
                      <div className="text-[22px] font-bold text-text-primary leading-none tabular-nums">{ordinary ?? "—"}</div>
                      <div className="text-[10px] font-semibold text-text-tertiary mt-1">Plan ordinario</div>
                    </div>
                    <div>
                      <div className="text-[22px] font-bold text-text-primary leading-none tabular-nums">+{p.pieces}</div>
                      <div className="text-[10px] font-semibold text-text-tertiary mt-1">Adicional</div>
                    </div>
                  </div>
                  {/* Barra: gris sólido = ordinario, rayada = adicional */}
                  <div className="mt-3 h-2.5 rounded-full overflow-hidden flex bg-surface" aria-hidden>
                    {ordinary !== undefined && ordinary > 0 && <div className="h-full bg-text-tertiary/60" style={{ width: `${100 - pctExtra}%` }} />}
                    <div
                      className="h-full"
                      style={{
                        width: `${ordinary ? pctExtra : 100}%`,
                        backgroundImage: "repeating-linear-gradient(45deg, var(--text-secondary, #6b7280) 0 3px, transparent 3px 6px)",
                      }}
                    />
                  </div>
                  <div className="text-[10px] text-text-tertiary mt-1.5">
                    {p.records} {p.records === 1 ? "registro" : "registros"}
                    {ordinary !== undefined ? ` · ${pctExtra}% de su producción fue adicional` : ""}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Filtros */}
      {(person !== "todos" || cancelledCount > 0) && (
        <div className="flex flex-wrap items-center gap-3">
          {person !== "todos" && (
            <button
              type="button"
              onClick={() => setPerson("todos")}
              className="h-7 px-3 rounded-full bg-surface-2 text-[11px] font-semibold text-text-primary cursor-pointer hover:bg-border/60"
            >
              Filtrando: {people.find((p) => p.id === person)?.name ?? "persona"} ✕
            </button>
          )}
          {cancelledCount > 0 && (
            <label className="flex items-center gap-1.5 text-[11.5px] font-semibold text-text-secondary cursor-pointer select-none">
              <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} />
              Mostrar anulados ({cancelledCount})
            </label>
          )}
        </div>
      )}

      {/* Semana por día */}
      {loading && items.length === 0 ? (
        <div className="py-8 flex justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-text-tertiary" />
        </div>
      ) : items.length === 0 ? (
        <p className="text-[13px] text-text-tertiary text-center py-6">Nadie ha registrado contenido adicional en esta semana.</p>
      ) : (
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary mb-2">Día por día</div>
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-3 items-start">
            {weekDates.map((d) => {
              const list = byDay[d] ?? [];
              const dayPieces = list.filter((i) => i.status !== "anulado").reduce((n, i) => n + i.quantity, 0);
              const [dow, dm] = formatDayLabel(d).split(" ");
              return (
                <div key={d} className="rounded-2xl bg-surface-2/40 p-2.5 flex flex-col gap-2 min-h-[88px]">
                  <div className="flex items-center justify-between px-1">
                    <div className="text-[12px] font-bold text-text-primary">
                      {dow} <span className="text-text-tertiary font-medium">{dm}</span>
                    </div>
                    {dayPieces > 0 && <span className="text-[11px] font-bold text-text-secondary tabular-nums">+{dayPieces}</span>}
                  </div>
                  {list.length === 0 && <div className="text-[11px] text-text-tertiary px-1 py-2">Sin registros</div>}
                  {list.map((it) => {
                    const cancelled = it.status === "anulado";
                    const first = it.evidenceUrls[0];
                    return (
                      <div key={it.id} className={`rounded-xl bg-surface p-2.5 flex flex-col gap-2 ${cancelled ? "opacity-60" : ""}`}>
                        {first ? (
                          <button
                            type="button"
                            onClick={() => setPreview({ item: it, index: 0 })}
                            className="relative w-full h-28 rounded-lg overflow-hidden border border-black/10 dark:border-white/15 cursor-zoom-in bg-surface-2"
                            title="Ver evidencia en grande"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={first} alt={`Evidencia de ${it.formatLabel}`} loading="lazy" className="w-full h-full object-cover" />
                            {it.evidenceUrls.length > 1 && (
                              <span className="absolute bottom-1 right-1 h-5 px-1.5 rounded-md bg-black/70 text-white text-[10px] font-bold flex items-center">
                                +{it.evidenceUrls.length - 1}
                              </span>
                            )}
                          </button>
                        ) : (
                          <div className="w-full h-16 rounded-lg border border-dashed border-[var(--border)] flex items-center justify-center text-text-tertiary">
                            <ImageOff className="w-4 h-4" />
                          </div>
                        )}
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className={`text-[12.5px] font-bold text-text-primary leading-tight ${cancelled ? "line-through" : ""}`}>{it.formatLabel}</div>
                            <div className="text-[11px] text-text-secondary mt-0.5 truncate">{it.ownerName}</div>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="text-[18px] font-bold text-text-primary leading-none tabular-nums">×{it.quantity}</div>
                            <span className="inline-block mt-1 h-4 px-1.5 rounded bg-surface-2 text-text-secondary text-[9.5px] font-bold leading-4" title={it.projectName}>
                              {brandShort(it.projectName)}
                            </span>
                          </div>
                        </div>
                        <p className="text-[11px] text-text-secondary leading-snug break-words line-clamp-3" title={it.description}>
                          {it.description}
                        </p>
                        {cancelled && (
                          <div className="text-[10px] text-text-tertiary">
                            <span className={`inline-flex h-4 px-1.5 rounded border items-center font-bold mr-1 ${statusMeta(it.status).cls}`}>{statusMeta(it.status).label}</span>
                            {it.cancelledBy ? `por ${it.cancelledBy}` : ""}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-[110] bg-black/85 flex flex-col items-center justify-center gap-3 p-4" onClick={() => setPreview(null)}>
          <div className="text-white text-[13px] font-semibold text-center">
            {preview.item.ownerName} · {preview.item.formatLabel} ×{preview.item.quantity} · {preview.item.projectName}
            <div className="text-white/70 text-[11.5px] font-normal mt-0.5">
              {formatDayLabel(preview.item.date)} · imagen {preview.index + 1} de {preview.item.evidenceUrls.length}
            </div>
          </div>
          <div className="flex items-center gap-3 max-w-full">
            {preview.item.evidenceUrls.length > 1 && (
              <button
                type="button"
                aria-label="Anterior"
                onClick={(e) => {
                  e.stopPropagation();
                  stepPreview(-1);
                }}
                className="w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer hover:bg-white/25 shrink-0"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={preview.item.evidenceUrls[preview.index]}
              alt="Evidencia"
              className="max-h-[78vh] max-w-full rounded-2xl object-contain"
              onClick={(e) => e.stopPropagation()}
            />
            {preview.item.evidenceUrls.length > 1 && (
              <button
                type="button"
                aria-label="Siguiente"
                onClick={(e) => {
                  e.stopPropagation();
                  stepPreview(1);
                }}
                className="w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer hover:bg-white/25 shrink-0"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
