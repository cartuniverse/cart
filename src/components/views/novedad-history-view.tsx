"use client";

// Pantalla del integrante: "Mi historial" de novedades, con estado y trazabilidad de cada una.

import { useMemo, useState } from "react";
import { History, Loader2, Plus } from "lucide-react";
import {
  TYPE_META,
  durationDays,
  durationShort,
  eventTitle,
  fmtRange,
  fmtTimeRange,
  isActiveStatus,
  monthShort,
  parseIso,
  type Novedad,
  type NovedadStatus,
} from "@/lib/novedades-core";
import { getCanonicalDesignerId } from "@/lib/supabase";
import { todayIsoBogota } from "@/lib/evidence";
import type { Profile } from "@/lib/types";
import { ErrorBanner, ImpactTag, NovedadDetailModal, StatusBadge, TypeTile, useNovedades } from "@/components/novedad-shared";
import { BRAND_COLOR, countTasks, groupTasksByDay } from "@/lib/novedades-plan";
import { deleteDraft } from "@/lib/novedades-db";
import { fmtDateLong } from "@/lib/novedades-core";

type Filter = "todas" | NovedadStatus;

const FILTERS: { id: Filter; label: string }[] = [
  { id: "todas", label: "Todas" },
  { id: "pendiente", label: "Pendientes" },
  { id: "aprobado", label: "Aprobadas" },
  { id: "borrador", label: "Borradores" },
  { id: "rechazado", label: "Rechazadas" },
  { id: "anulado", label: "Anuladas" },
];

export function NovedadHistoryView({
  profile,
  onNew,
  onEditDraft,
}: {
  profile: Profile;
  onNew: () => void;
  onEditDraft: (id: string) => void;
}) {
  const ownerId = profile.role === "disenador_ai" ? getCanonicalDesignerId(profile.id) : profile.id;
  const { items, loading, error, reload } = useNovedades({ ownerId });
  const delegated = useNovedades({ backupId: ownerId, statuses: ["aprobado", "pendiente"], from: todayIsoBogota() });
  const [filter, setFilter] = useState<Filter>("todas");
  const [selected, setSelected] = useState<Novedad | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const removeRow = async (n: Novedad) => {
    if (!window.confirm(n.status === "pendiente" ? "¿Eliminar este reporte? Se borra por completo y el admin ya no lo verá." : "¿Eliminar este borrador?")) return;
    setRowError(null);
    try {
      await deleteDraft(n.id);
      reload();
    } catch (e) {
      setRowError(e instanceof Error ? e.message : "No se pudo eliminar.");
    }
  };

  const counts = useMemo(() => {
    const c: Record<string, number> = { todas: items.length };
    for (const n of items) c[n.status] = (c[n.status] ?? 0) + 1;
    return c;
  }, [items]);

  const visible = filter === "todas" ? items : items.filter((n) => n.status === filter);
  const approvedDays =
    Math.round(items.filter((n) => n.status === "aprobado").reduce((sum, n) => sum + durationDays(n), 0) * 10) / 10;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <header className="px-8 py-4 border-b border-[var(--border)] bg-surface/60 backdrop-blur flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-300 flex items-center justify-center">
            <History className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-[18px] font-bold text-text-primary leading-tight">Mi historial</h1>
            <p className="text-[12px] text-text-tertiary">Todas tus novedades con su estado y la trazabilidad completa.</p>
          </div>
        </div>
        <button type="button" onClick={onNew} className="h-10 px-5 rounded-xl bg-violet-600 text-white text-[12.5px] font-bold hover:bg-violet-700 cursor-pointer flex items-center gap-2 shadow-sm">
          <Plus className="w-4 h-4" /> Reportar novedad
        </button>
      </header>

      {delegated.items.filter((n) => n.affectedTasks.length > 0).length > 0 && (
        <div className="px-8 pt-5">
          <div className="rounded-2xl border border-violet-500/40 bg-violet-500/10 p-4">
            <div className="text-[13px] font-bold text-violet-700 dark:text-violet-300">Te delegaron piezas por ausencia de un compañero</div>
            <ul className="mt-2.5 flex flex-col gap-2.5">
              {delegated.items.filter((n) => n.affectedTasks.length > 0).map((n) => (
                <li key={n.id} className="rounded-xl bg-surface border border-[var(--border)] px-3.5 py-2.5">
                  <div className="text-[12.5px] font-bold text-text-primary">
                    {n.ownerName} · {countTasks(n.affectedTasks).total} piezas {n.status === "pendiente" && <span className="text-amber-600 dark:text-amber-300">(pendiente de aprobación)</span>}
                  </div>
                  {groupTasksByDay(n.affectedTasks).map((g) => (
                    <div key={g.date} className="text-[12px] text-text-secondary mt-1">
                      <span className="font-bold text-text-primary">{fmtDateLong(g.date)}:</span>{" "}
                      {g.tasks.map((t) => (
                        <span key={`${t.brand}${t.key}`} className="inline-flex items-center gap-1 mr-2">
                          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: BRAND_COLOR[t.brand] }} />
                          {t.title}
                        </span>
                      ))}
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-6 lg:p-8">
        <div className="max-w-[900px] mx-auto flex flex-col gap-5">
          {error && <ErrorBanner message={error} />}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              ["Total", counts.todas ?? 0],
              ["Pendientes", counts.pendiente ?? 0],
              ["Aprobadas", counts.aprobado ?? 0],
              ["Días aprobados", approvedDays],
            ].map(([label, value]) => (
              <div key={label as string} className="bg-surface rounded-2xl border border-[var(--border)] px-4 py-3.5">
                <div className="text-[22px] font-bold text-text-primary leading-none">{value}</div>
                <div className="text-[11.5px] text-text-tertiary mt-1.5">{label}</div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filtrar por estado">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`h-8 px-3.5 rounded-full border text-[12px] font-semibold cursor-pointer transition ${filter === f.id ? "bg-violet-500/15 border-violet-500/40 text-violet-700 dark:text-violet-300" : "border-[var(--border)] bg-surface text-text-secondary hover:text-text-primary"}`}
              >
                {f.label}
                {(counts[f.id] ?? 0) > 0 && <span className="ml-1.5 opacity-70">{counts[f.id]}</span>}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="py-16 flex justify-center text-text-tertiary">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : visible.length === 0 ? (
            <div className="bg-surface rounded-2xl border border-dashed border-[var(--border)] py-14 px-6 text-center">
              <p className="text-[14px] font-semibold text-text-primary">
                {items.length === 0 ? "Aún no has reportado novedades" : "No hay novedades con este estado"}
              </p>
              <p className="text-[12.5px] text-text-tertiary mt-1">
                {items.length === 0 ? "Cuando tengas un permiso, incapacidad o vacaciones, repórtalo aquí." : "Prueba con otro filtro."}
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {rowError && <li role="alert" className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-3.5 py-2.5 text-[12px] font-semibold text-rose-700 dark:text-rose-300">{rowError}</li>}
              {visible.map((n) => {
                const p = parseIso(n.startDate);
                const timeRange = fmtTimeRange(n);
                return (
                  <li key={n.id} className="flex items-stretch gap-2">
                    <button
                      type="button"
                      onClick={() => setSelected(n)}
                      className="flex-1 min-w-0 text-left bg-surface rounded-2xl border border-[var(--border)] p-4 flex items-center gap-4 hover:border-border-strong hover:shadow-xs transition cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-xl bg-surface-2 border border-[var(--border)] flex flex-col items-center justify-center shrink-0 leading-none">
                        <span className="text-[16px] font-bold text-text-primary">{String(p.d).padStart(2, "0")}</span>
                        <span className="text-[9px] font-semibold uppercase text-text-tertiary mt-0.5">{monthShort(p.m - 1)}</span>
                      </div>
                      <TypeTile type={n.type} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[14px] font-bold text-text-primary">{eventTitle(n)}</span>
                          <StatusBadge status={n.status} />
                        </div>
                        <div className="text-[12px] text-text-tertiary mt-0.5">
                          {fmtRange(n.startDate, n.endDate)} · {durationShort(n)}
                          {timeRange ? ` · ${timeRange}` : ""}
                          {n.backupName ? ` · Backup: ${n.backupName}` : ""}
                        </div>
                        {n.status === "rechazado" && n.statusNote && (
                          <div className="text-[12px] text-rose-600 dark:text-rose-300 mt-1">Motivo del rechazo: {n.statusNote}</div>
                        )}
                      </div>
                      <div className="hidden sm:flex flex-col items-end gap-1 shrink-0">
                        {isActiveStatus(n.status) && <ImpactTag impact={n.impact} />}
                        <span className="text-[11px] font-semibold" style={{ color: TYPE_META[n.type].color }}>
                          {TYPE_META[n.type].label}
                        </span>
                      </div>
                    </button>
                    {(n.status === "borrador" || n.status === "pendiente") && (
                      <div className="flex flex-col justify-center gap-1.5 shrink-0">
                        <button type="button" onClick={() => onEditDraft(n.id)} className="h-8 px-3 rounded-lg text-[11.5px] font-bold border border-[var(--border)] text-text-primary hover:bg-surface-2 cursor-pointer">
                          Editar
                        </button>
                        <button type="button" onClick={() => removeRow(n)} className="h-8 px-3 rounded-lg text-[11.5px] font-bold border border-rose-500/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 cursor-pointer">
                          Eliminar
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {selected && (
        <NovedadDetailModal
          novedad={selected}
          mode="owner"
          actor={{ id: profile.id, name: profile.name, role: profile.role }}
          onClose={() => setSelected(null)}
          onChanged={reload}
          onEditDraft={onEditDraft}
        />
      )}
    </div>
  );
}
