"use client";

// Admin · Planificación preventiva: anticipa vacaciones, permisos e incapacidades,
// mide la cobertura del equipo y permite revisar (aprobar / rechazar) cada reporte.

import { useMemo, useState } from "react";
import {
  Bell,
  BookOpen,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Timer,
  Users,
  X,
  Zap,
} from "lucide-react";
import {
  AREAS,
  IMPACT_META,
  TEAM,
  TYPE_META,
  addDays,
  coveragePercent,
  dayFraction,
  dayShort,
  defaultContingency,
  dowOf,
  durationLabel,
  eachDay,
  eventTitle,
  fmtRange,
  fmtTimeRange,
  isWeekend,
  memberOf,
  showsOnDay,
  monthName,
  mondayOf,
  parseIso,
  sortByStart,
  type Novedad,
  type TeamMember,
} from "@/lib/novedades-core";
import { describePiecesAtRisk, piecesAtRisk } from "@/lib/novedades-plan";
import { updateCoverage, type Actor } from "@/lib/novedades-db";
import { todayIsoBogota } from "@/lib/evidence";
import type { Profile } from "@/lib/types";
import {
  AdminRegisterModal,
  Avatar,
  ErrorBanner,
  ImpactTag,
  Modal,
  NovedadDetailModal,
  StatusBadge,
  TypeTile,
  useNovedades,
} from "@/components/novedad-shared";

const card = "bg-surface rounded-2xl border border-[var(--border)] shadow-xs";

/** Número de semana ISO (jueves de la semana define el año). */
function isoWeek(iso: string): number {
  const { y, m, d } = parseIso(iso);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dow = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dow);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.ceil(((date.getTime() - yearStart) / 86400000 + 1) / 7);
}

function relativeDay(iso: string, today: string): string {
  if (iso === today) return "Hoy";
  if (iso === addDays(today, 1)) return "Mañana";
  const { d } = parseIso(iso);
  return `${dayShort(dowOf(iso))} ${String(d).padStart(2, "0")}`;
}

function cellLabel(n: Novedad): string {
  if (n.type === "permiso") return n.reasonCategory === "Cita médica" ? "Médico" : "Permiso";
  if (n.type === "otro") return n.reasonCategory && n.reasonCategory !== "Otro" ? n.reasonCategory : "Otro";
  return TYPE_META[n.type].label;
}

export function AdminPlanningView({ profile, readOnly = false }: { profile: Profile; readOnly?: boolean }) {
  const today = todayIsoBogota();
  const actor: Actor = { id: profile.id, name: profile.name || "Administrador", role: profile.role };

  const [weekStart, setWeekStart] = useState(() => mondayOf(today));
  const [area, setArea] = useState<string>("todas");
  const [query, setQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [selected, setSelected] = useState<Novedad | null>(null);
  const [registering, setRegistering] = useState(false);
  const [showProtocol, setShowProtocol] = useState(false);
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const weekEnd = addDays(weekStart, 6);
  const weekDays = useMemo(() => eachDay(weekStart, weekEnd), [weekStart, weekEnd]);

  const from = [addDays(today, -7), weekStart].sort()[0];
  const to = [addDays(today, 30), weekEnd].sort().reverse()[0];
  const { items, loading, error, reload } = useNovedades({ from, to, statuses: ["pendiente", "aprobado"] });

  const inArea = (n: Novedad) => area === "todas" || memberOf(n).area === area;
  const visible = useMemo(() => items.filter(inArea), [items, area]); // eslint-disable-line react-hooks/exhaustive-deps
  const team = useMemo(() => {
    const extra = new Map<string, TeamMember>();
    for (const n of items) {
      const m = memberOf(n);
      if (!TEAM.some((t) => t.id === m.id)) extra.set(m.id, m);
    }
    return [...TEAM, ...extra.values()]
      .filter((m) => area === "todas" || m.area === area)
      .filter((m) => !query.trim() || m.name.toLowerCase().includes(query.trim().toLowerCase()));
  }, [items, area, query]);

  // ── KPIs ────────────────────────────────────────────────────────────────
  const next7End = addDays(today, 6);
  const upcoming7 = visible.filter((n) => n.startDate <= next7End && n.endDate >= today);
  const prev7 = visible.filter((n) => n.startDate <= addDays(today, -1) && n.endDate >= addDays(today, -7));
  const delta = upcoming7.length - prev7.length;

  const needsAction = visible.filter(
    (n) => n.endDate >= today && (n.status === "pendiente" || (n.impact === "alto" && !n.backupId && !(n.contingency.length > 0 && n.contingency.every((s) => s.done))))
  );
  const coverage = coveragePercent(visible, today, next7End, Math.max(1, team.length || TEAM.length));
  const withPlan = visible.filter((n) => n.endDate >= today && (n.backupId || n.contingency.length > 0));
  const plansDone = withPlan.filter((n) => n.contingency.length > 0 && n.contingency.every((s) => s.done)).length;

  // ── Listas ──────────────────────────────────────────────────────────────
  const pending = sortByStart(visible.filter((n) => n.status === "pendiente" && n.endDate >= addDays(today, -30)));
  const upcoming = sortByStart(visible.filter((n) => n.endDate >= today && n.startDate <= addDays(today, 30)));
  const timed = upcoming.filter((n) => !n.allDay).slice(0, 4);

  const priority = useMemo(() => {
    const cand = upcoming.filter((n) => n.status !== "rechazado");
    const unfinished = (n: Novedad) => !(n.contingency.length > 0 && n.contingency.every((s) => s.done));
    return (
      [...cand]
        .filter(unfinished)
        .sort((a, b) => IMPACT_META[b.impact].rank - IMPACT_META[a.impact].rank || a.startDate.localeCompare(b.startDate))[0] ?? null
    );
  }, [upcoming]);

  const eventsFor = (m: TeamMember, day: string) =>
    visible.filter((n) => memberOf(n).id === m.id && showsOnDay(n, day));

  const shiftWeek = (dir: number) => setWeekStart((w) => addDays(w, dir * 7));

  const toggleStep = async (n: Novedad, i: number) => {
    const steps = (n.contingency.length ? n.contingency : defaultContingency(n)).map((s, idx) => (idx === i ? { ...s, done: !s.done } : s));
    try {
      setActionError(null);
      await updateCoverage(n.id, { contingency: steps });
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "No se pudo actualizar el plan.");
    }
  };

  const wk = isoWeek(weekStart);
  const monthLabel = `${monthName(parseIso(addDays(weekStart, 3)).m - 1)} ${parseIso(addDays(weekStart, 3)).y}`;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Encabezado */}
      <header className="px-8 py-4 border-b border-[var(--border)] bg-surface/60 backdrop-blur flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-[18px] font-bold text-text-primary leading-tight">Planificación preventiva</h1>
              <span className="h-6 px-2.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-bold flex items-center capitalize">
                Semana {wk} · {monthLabel}
              </span>
            </div>
            <p className="text-[12px] text-text-tertiary">Anticipa eventualidades, protege la continuidad operativa.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="h-10 rounded-xl bg-surface border border-[var(--border)] flex items-center">
            <button type="button" onClick={() => shiftWeek(-1)} aria-label="Semana anterior" className="w-9 h-10 flex items-center justify-center text-text-secondary hover:text-text-primary cursor-pointer">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => setWeekStart(mondayOf(today))} className="px-2 text-[12.5px] font-semibold text-text-primary cursor-pointer flex items-center gap-1.5" title="Volver a esta semana">
              <CalendarDays className="w-4 h-4 text-text-tertiary" /> {fmtRange(weekStart, weekEnd)}
            </button>
            <button type="button" onClick={() => shiftWeek(1)} aria-label="Semana siguiente" className="w-9 h-10 flex items-center justify-center text-text-secondary hover:text-text-primary cursor-pointer">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="relative">
            <select value={area} onChange={(e) => setArea(e.target.value)} aria-label="Filtrar por área" className="h-10 appearance-none rounded-xl bg-surface border border-[var(--border)] pl-3.5 pr-9 text-[12.5px] font-semibold text-text-primary outline-none cursor-pointer">
              <option value="todas">Todas las áreas</option>
              {AREAS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 absolute right-3 top-3 text-text-tertiary pointer-events-none" />
          </div>
          {showSearch ? (
            <div className="h-10 rounded-xl bg-surface border border-[var(--border)] flex items-center px-3 gap-2">
              <Search className="w-4 h-4 text-text-tertiary" />
              <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar persona" aria-label="Buscar persona" className="bg-transparent outline-none text-[12.5px] text-text-primary w-32" />
              <button type="button" aria-label="Cerrar búsqueda" onClick={() => { setQuery(""); setShowSearch(false); }} className="text-text-tertiary hover:text-text-primary cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setShowSearch(true)} aria-label="Buscar persona" className="w-10 h-10 rounded-xl bg-surface border border-[var(--border)] flex items-center justify-center text-text-secondary hover:text-text-primary cursor-pointer">
              <Search className="w-4 h-4" />
            </button>
          )}
          {!readOnly && (
            <button type="button" onClick={() => setRegistering(true)} className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-[12.5px] font-bold hover:bg-emerald-700 cursor-pointer flex items-center gap-2 shadow-sm">
              <Plus className="w-4 h-4" /> Registrar eventualidad
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6 lg:p-8">
        <div className="max-w-[1320px] mx-auto flex flex-col gap-6">
          {error && <ErrorBanner message={error} />}
          {actionError && <ErrorBanner message={actionError} />}

          {/* Banner */}
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-5 py-4 flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[14.5px] font-bold text-emerald-800 dark:text-emerald-200">Gestión preventiva de eventualidades</div>
              <p className="text-[12.5px] text-text-secondary leading-snug">
                Anticipa vacaciones, permisos, ausencias e incapacidades. Identifica impacto y activa estrategias de contingencia antes de que afecten la operación.
              </p>
            </div>
            <button type="button" onClick={() => setShowProtocol(true)} className="h-9 px-4 rounded-xl bg-surface border border-emerald-500/40 text-[12.5px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 cursor-pointer flex items-center gap-2 shrink-0">
              <BookOpen className="w-4 h-4" /> Protocolo
            </button>
          </div>

          {/* KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Kpi tone="amber" icon={<CalendarDays className="w-5 h-5" />} chip={`${delta >= 0 ? "+" : ""}${delta} vs semana pasada`} value={String(upcoming7.length)} label="Eventualidades próximas (7 días)" />
            <Kpi tone="red" icon={<Bell className="w-5 h-5" />} chip={needsAction.length ? "Requieren acción" : "Todo al día"} value={String(needsAction.length)} label="Pendientes o impacto alto sin cubrir" />
            <Kpi tone="green" icon={<Users className="w-5 h-5" />} chip="Próx. 7 días hábiles" value={`${coverage}%`} label="Cobertura actual del equipo" />
            <Kpi tone="blue" icon={<ClipboardList className="w-5 h-5" />} chip={`${plansDone} completos`} value={String(withPlan.length)} label="Planes de contingencia activos" />
          </div>

          {/* Pendientes de revisión */}
          {pending.length > 0 && (
            <section className={`${card} p-5`} aria-label="Pendientes de revisión">
              <div className="flex items-center gap-2 text-[14px] font-bold text-text-primary">
                <Bell className="w-4 h-4 text-amber-500" /> Por revisar
                <span className="h-5 min-w-5 px-1.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10.5px] flex items-center justify-center">{pending.length}</span>
              </div>
              <ul className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                {pending.slice(0, 6).map((n) => {
                  const m = memberOf(n);
                  return (
                    <li key={n.id}>
                      <button type="button" onClick={() => setSelected(n)} className="w-full text-left rounded-xl border border-[var(--border)] px-3.5 py-2.5 flex items-center gap-3 hover:bg-surface-2 cursor-pointer">
                        <Avatar member={m} size={32} />
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-bold text-text-primary truncate">{m.short} · {eventTitle(n)}</div>
                          <div className="text-[11.5px] text-text-tertiary truncate">{fmtRange(n.startDate, n.endDate)} · {durationLabel(n)}</div>
                        </div>
                        <span className="text-[11.5px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">{readOnly ? "Ver →" : "Revisar →"}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
            {/* Disponibilidad semanal */}
            <section className={`${card} overflow-hidden`} aria-label="Disponibilidad del equipo">
              <div className="px-5 py-4 flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <div className="flex items-center gap-2 text-[15px] font-bold text-text-primary">
                    <CalendarDays className="w-4 h-4 text-text-tertiary" /> Disponibilidad del equipo
                  </div>
                  <div className="text-[11.5px] text-text-tertiary mt-0.5">Vista semanal · {fmtRange(weekStart, weekEnd)}</div>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-text-secondary">
                  {[
                    ["#10b981", "Disponible"],
                    [TYPE_META.permiso.color, "Permiso"],
                    [TYPE_META.vacaciones.color, "Vacaciones"],
                    [TYPE_META.incapacidad.color, "Incapacidad"],
                  ].map(([c, l]) => (
                    <span key={l} className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c }} />
                      {l}
                    </span>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <div className="min-w-[720px]">
                  <div className="grid grid-cols-[210px_repeat(7,minmax(0,1fr))] border-y border-[var(--border)] bg-surface-2/40">
                    <div />
                    {weekDays.map((d) => {
                      const isToday = d === today;
                      return (
                        <div key={d} className="py-2.5 text-center">
                          <div className={`text-[10px] font-bold uppercase tracking-wider ${isToday ? "text-emerald-600 dark:text-emerald-400" : "text-text-tertiary"}`}>{dayShort(dowOf(d))}</div>
                          <div className={`mx-auto mt-1 w-7 h-7 rounded-full flex items-center justify-center text-[13px] font-bold ${isToday ? "bg-emerald-600 text-white" : "text-text-primary"}`}>
                            {String(parseIso(d).d).padStart(2, "0")}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {loading ? (
                    <div className="py-12 flex justify-center text-text-tertiary"><Loader2 className="w-5 h-5 animate-spin" /></div>
                  ) : team.length === 0 ? (
                    <div className="py-10 text-center text-[13px] text-text-tertiary">No hay integrantes que coincidan.</div>
                  ) : (
                    team.map((m) => (
                      <div key={m.id} className="grid grid-cols-[210px_repeat(7,minmax(0,1fr))] items-center border-b border-[var(--border)] last:border-b-0 min-h-[56px]">
                        <div className="px-5 py-2.5 flex items-center gap-3 min-w-0">
                          <Avatar member={m} size={32} />
                          <div className="min-w-0">
                            <div className="text-[13px] font-bold text-text-primary truncate">{m.short}</div>
                            <div className="text-[11px] text-text-tertiary truncate">{m.roleLabel}</div>
                          </div>
                        </div>
                        {weekDays.map((d) => {
                          const evs = eventsFor(m, d);
                          const ev = evs[0];
                          if (!ev) {
                            return (
                              <div key={d} className="px-1.5">
                                <div className={`h-2 rounded-full ${isWeekend(d) ? "bg-surface-2" : "bg-emerald-400/50"}`} aria-label={isWeekend(d) ? "Fin de semana" : "Disponible"} />
                              </div>
                            );
                          }
                          const t = TYPE_META[ev.type];
                          const partial = dayFraction(ev) < 1;
                          return (
                            <div key={d} className="px-1">
                              <button
                                type="button"
                                onClick={() => setSelected(ev)}
                                title={`${m.name} · ${eventTitle(ev)} · ${fmtRange(ev.startDate, ev.endDate)}${evs.length > 1 ? ` (+${evs.length - 1} más)` : ""}`}
                                className={`w-full h-7 rounded-full border text-[10px] font-bold truncate px-1.5 cursor-pointer hover:brightness-95 ${t.soft} ${t.text} ${ev.status === "pendiente" ? "border-dashed" : ""}`}
                              >
                                {cellLabel(ev)}
                                {partial ? " ½" : ""}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ))
                  )}
                </div>
              </div>
              <div className="px-5 py-3 text-[11.5px] text-text-tertiary border-t border-[var(--border)] flex items-center justify-between gap-3 flex-wrap">
                <span>
                  {team.length} personas · {new Set(visible.filter((n) => weekDays.some((d) => d >= n.startDate && d <= n.endDate)).map((n) => memberOf(n).id)).size} con eventualidad esta semana · {coveragePercent(visible, weekStart, weekEnd, Math.max(1, team.length || TEAM.length))}% cobertura
                </span>
                <span className="text-text-tertiary">Borde punteado = pendiente de aprobación</span>
              </div>
            </section>

            {/* Columna derecha */}
            <div className="flex flex-col gap-6">
              <section className={card} aria-label="Próximas eventualidades">
                <div className="px-5 py-4 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[14.5px] font-bold text-text-primary">
                    <Bell className="w-4 h-4 text-amber-500" /> Próximas eventualidades
                  </div>
                  <span className="h-6 min-w-6 px-2 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[11px] font-bold flex items-center justify-center">{upcoming.length}</span>
                </div>
                <ul className="border-t border-[var(--border)]">
                  {upcoming.length === 0 && <li className="px-5 py-8 text-center text-[12.5px] text-text-tertiary">No hay eventualidades en los próximos 30 días.</li>}
                  {(showAllUpcoming ? upcoming : upcoming.slice(0, 5)).map((n) => {
                    const m = memberOf(n);
                    const start = n.startDate < today ? today : n.startDate;
                    return (
                      <li key={n.id}>
                        <button type="button" onClick={() => setSelected(n)} className="w-full px-5 py-3 flex items-start gap-3 text-left hover:bg-surface-2/60 cursor-pointer">
                          <TypeTile type={n.type} />
                          <div className="min-w-0 flex-1">
                            <div className="text-[13.5px] font-bold text-text-primary">{m.short}</div>
                            <div className="text-[12px] text-text-secondary">{eventTitle(n)} · {durationLabel(n)}</div>
                            <div className="mt-0.5 flex items-center gap-2">
                              <ImpactTag impact={n.impact} />
                              {n.status === "pendiente" && <StatusBadge status="pendiente" />}
                            </div>
                          </div>
                          <span className="text-[11.5px] font-semibold text-text-tertiary shrink-0">
                            {n.endDate !== start ? `${relativeDay(start, today)}–${relativeDay(n.endDate, today)}` : relativeDay(start, today)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {upcoming.length > 5 && (
                  <button type="button" onClick={() => setShowAllUpcoming((v) => !v)} className="w-full py-3 border-t border-[var(--border)] text-[12.5px] font-bold text-emerald-600 dark:text-emerald-400 hover:bg-surface-2/60 cursor-pointer">
                    {showAllUpcoming ? "Ver menos" : `Ver todas (${upcoming.length}) →`}
                  </button>
                )}

                {timed.length > 0 && (
                  <div className="border-t border-[var(--border)] px-5 py-4">
                    <div className="text-[10px] font-bold uppercase tracking-widest text-text-tertiary mb-2.5">Con horario específico</div>
                    <div className="flex flex-col gap-2.5">
                      {timed.map((n) => {
                        const m = memberOf(n);
                        const t = TYPE_META[n.type];
                        return (
                          <button key={n.id} type="button" onClick={() => setSelected(n)} className={`w-full rounded-xl border px-3 py-2.5 flex items-center gap-3 text-left cursor-pointer hover:brightness-95 ${t.soft}`}>
                            <span className="w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0" style={{ backgroundColor: t.color }}>
                              <Timer className="w-4 h-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-[13px] font-bold text-text-primary">{m.short}</span>
                              <span className={`block text-[11.5px] font-semibold truncate ${t.text}`}>{eventTitle(n)} · {fmtTimeRange(n)}</span>
                            </span>
                            <span className="h-5 px-2 rounded-full bg-surface/70 text-[10px] font-bold text-text-secondary flex items-center">{durationLabel(n)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>

              {/* Acción sugerida */}
              {priority && (
                <SuggestedAction n={priority} onOpen={() => setSelected(priority)} onToggle={(i) => toggleStep(priority, i)} readOnly={readOnly} />
              )}
            </div>
          </div>
        </div>
      </div>

      {selected && <NovedadDetailModal novedad={selected} mode={readOnly ? "viewer" : "admin"} actor={actor} onClose={() => setSelected(null)} onChanged={reload} />}
      {registering && <AdminRegisterModal actor={actor} onClose={() => setRegistering(false)} onCreated={reload} />}
      {showProtocol && <ProtocolModal onClose={() => setShowProtocol(false)} />}
    </div>
  );
}

// ─── Subcomponentes ──────────────────────────────────────────────────────────

const TONES = {
  amber: { tile: "bg-amber-500/15 text-amber-600 dark:text-amber-300", chip: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  red: { tile: "bg-red-500/15 text-red-600 dark:text-red-300", chip: "bg-red-500/15 text-red-700 dark:text-red-300" },
  green: { tile: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300", chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  blue: { tile: "bg-blue-500/15 text-blue-600 dark:text-blue-300", chip: "bg-blue-500/15 text-blue-700 dark:text-blue-300" },
} as const;

function Kpi({ tone, icon, chip, value, label }: { tone: keyof typeof TONES; icon: React.ReactNode; chip: string; value: string; label: string }) {
  const t = TONES[tone];
  return (
    <div className={`${card} p-5`}>
      <div className="flex items-center justify-between">
        <span className={`w-11 h-11 rounded-xl flex items-center justify-center ${t.tile}`}>{icon}</span>
        <span className={`h-6 px-2.5 rounded-full text-[10.5px] font-bold flex items-center ${t.chip}`}>{chip}</span>
      </div>
      <div className="text-[34px] font-bold text-text-primary leading-none mt-4 tabular-nums">{value}</div>
      <div className="text-[12.5px] text-text-tertiary mt-2">{label}</div>
    </div>
  );
}

function SuggestedAction({ n, onOpen, onToggle, readOnly = false }: { n: Novedad; onOpen: () => void; onToggle: (i: number) => void; readOnly?: boolean }) {
  const m = memberOf(n);
  const steps = n.contingency.length ? n.contingency : defaultContingency(n);
  const urgent = n.impact === "alto";
  const pieces = describePiecesAtRisk(piecesAtRisk(m.id, n));
  return (
    <section className={card} aria-label="Acción sugerida">
      <div className="px-5 py-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[14.5px] font-bold text-text-primary min-w-0">
          <ShieldCheck className="w-4 h-4 text-blue-500 shrink-0" />
          <span className="truncate">Acción sugerida · {m.short}</span>
        </div>
        {urgent && <span className="h-6 px-2.5 rounded-full bg-red-500/15 text-red-700 dark:text-red-300 text-[10px] font-bold flex items-center tracking-wide">URGENTE</span>}
      </div>
      <div className="px-5 pb-5 flex flex-col gap-4">
        <div className="rounded-xl bg-red-500/10 border border-red-500/25 px-4 py-3 flex items-start gap-3">
          <span className="w-9 h-9 rounded-lg bg-red-500 text-white flex items-center justify-center shrink-0">
            <Zap className="w-4 h-4" />
          </span>
          <div>
            <div className="text-[11.5px] font-bold text-red-700 dark:text-red-300">Impacto en operación</div>
            <div className="text-[12.5px] font-semibold text-text-primary leading-snug">{pieces}</div>
            <div className="text-[11.5px] text-text-tertiary mt-0.5">{eventTitle(n)} · {fmtRange(n.startDate, n.endDate)}</div>
          </div>
        </div>
        <div>
          <div className="text-[10px] font-bold uppercase tracking-widest text-text-tertiary mb-2.5">Estrategia de contingencia</div>
          <ul className="flex flex-col gap-2.5">
            {steps.map((s, i) => (
              <li key={i}>
                <button
                  type="button"
                  disabled={n.contingency.length === 0 || readOnly}
                  onClick={() => onToggle(i)}
                  title={n.contingency.length === 0 ? "Genera el plan desde el detalle para poder marcar pasos" : s.done ? "Marcar como pendiente" : "Marcar como hecho"}
                  className="w-full flex items-start gap-3 text-left enabled:cursor-pointer"
                >
                  <span className={`mt-0.5 w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-[11px] font-bold ${s.done ? "bg-emerald-500 text-white" : "bg-surface-2 text-text-tertiary border border-[var(--border)]"}`}>
                    {s.done ? "✓" : i + 1}
                  </span>
                  <span>
                    <span className="block text-[13px] font-semibold text-text-primary">{s.label}</span>
                    <span className="block text-[11.5px] text-text-tertiary">{s.detail}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <button type="button" onClick={onOpen} className="h-10 rounded-xl bg-emerald-600 text-white text-[12.5px] font-bold hover:bg-emerald-700 cursor-pointer">
          {readOnly ? "Ver detalle" : n.status === "pendiente" ? "Revisar y gestionar" : "Abrir detalle y plan"}
        </button>
      </div>
    </section>
  );
}

function ProtocolModal({ onClose }: { onClose: () => void }) {
  const steps = [
    ["Reporte", "El integrante reporta su novedad con tipo, fechas, horario y justificación. Lo ideal: 24 h de anticipación en permisos planificados."],
    ["Revisión", "El administrador aprueba o rechaza. Todo cambio queda sellado con quién, cuándo y una nota."],
    ["Cobertura", "Se asigna un backup y se evalúa el impacto sobre las entregas del plan diario."],
    ["Contingencia", "Si el impacto es alto: reasignar, posponer entregas no críticas o activar apoyo externo."],
    ["Trazabilidad", "Los reportes enviados no se editan ni se borran: se anulan, y el historial completo se conserva."],
  ];
  return (
    <Modal title="Protocolo de eventualidades" onClose={onClose}>
      <ol className="flex flex-col gap-4">
        {steps.map(([title, text], i) => (
          <li key={title} className="flex gap-3">
            <span className="w-7 h-7 rounded-full bg-emerald-600 text-white text-[12px] font-bold flex items-center justify-center shrink-0">{i + 1}</span>
            <div>
              <div className="text-[13.5px] font-bold text-text-primary">{title}</div>
              <p className="text-[12.5px] text-text-secondary leading-snug">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </Modal>
  );
}
