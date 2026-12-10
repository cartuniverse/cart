"use client";

// Admin · Calendario de equipo: vacaciones, permisos, incapacidades y otros eventos
// del equipo completo, en vista Mes / Semana / Lista, con resumen y cobertura.

import { useMemo, useState } from "react";
import { Bell, Briefcase, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Loader2, Plus, Users } from "lucide-react";
import {
  AREAS,
  TEAM,
  TYPE_META,
  TYPE_ORDER,
  addDays,
  coveragePercent,
  dayShort,
  dowOf,
  durationLabel,
  eachDay,
  eventTitle,
  fmtDateLong,
  fmtRange,
  fmtTimeRange,
  isWeekend,
  memberOf,
  showsOnDay,
  mondayOf,
  monthName,
  monthShort,
  overlapDays,
  parseIso,
  sortByStart,
  toIso,
  type Novedad,
} from "@/lib/novedades-core";
import type { Actor } from "@/lib/novedades-db";
import { todayIsoBogota } from "@/lib/evidence";
import type { Profile } from "@/lib/types";
import { AdminRegisterModal, Avatar, ErrorBanner, ImpactTag, NovedadDetailModal, StatusBadge, TypeTile, useNovedades } from "@/components/novedad-shared";

type ViewMode = "mes" | "semana" | "lista";

const card = "bg-surface rounded-2xl border border-[var(--border)] shadow-xs";
const AREA_COLOR: Record<string, string> = {
  Audiovisual: "#6366f1",
  Diseño: "#8b5cf6",
  Community: "#ec4899",
  Dirección: "#10b981",
  Otros: "#64748b",
};

/** Etiqueta corta del tipo para pastillas del calendario. */
function pillLabel(n: Novedad): string {
  if (n.type === "permiso" && n.reasonCategory === "Cita médica") return "Médico";
  if (n.type === "otro" && n.reasonCategory && n.reasonCategory !== "Otro") return n.reasonCategory;
  return TYPE_META[n.type].label;
}

export function AdminTeamCalendarView({ profile, readOnly = false }: { profile: Profile; readOnly?: boolean }) {
  const today = todayIsoBogota();
  const actor: Actor = { id: profile.id, name: profile.name || "Administrador", role: profile.role };

  const [mode, setMode] = useState<ViewMode>("mes");
  const [anchor, setAnchor] = useState(today);
  const [area, setArea] = useState("todas");
  const [selected, setSelected] = useState<Novedad | null>(null);
  const [registeringOn, setRegisteringOn] = useState<string | null>(null);

  const a = parseIso(anchor);
  const monthStart = toIso(a.y, a.m, 1);
  const monthEnd = toIso(a.y, a.m + 1, 0);
  const gridStart = mondayOf(monthStart);
  const gridEnd = addDays(mondayOf(monthEnd), 6);
  const weekStart = mondayOf(anchor);
  const weekEnd = addDays(weekStart, 6);

  const rangeFrom = mode === "semana" ? weekStart : gridStart;
  const rangeTo = mode === "semana" ? weekEnd : gridEnd;
  const { items, loading, error, reload } = useNovedades({ from: rangeFrom, to: rangeTo, statuses: ["pendiente", "aprobado"] });
  const { items: upcomingAll } = useNovedades({ from: today, to: addDays(today, 60), statuses: ["pendiente", "aprobado"] });

  const inArea = (n: Novedad) => area === "todas" || memberOf(n).area === area;
  const events = useMemo(() => items.filter(inArea), [items, area]); // eslint-disable-line react-hooks/exhaustive-deps
  const upcoming = useMemo(() => sortByStart(upcomingAll.filter(inArea)), [upcomingAll, area]); // eslint-disable-line react-hooks/exhaustive-deps
  const timed = upcoming.filter((n) => !n.allDay).slice(0, 4);

  const cells = useMemo(() => eachDay(gridStart, gridEnd), [gridStart, gridEnd]);
  const eventsOn = (d: string) => events.filter((n) => showsOnDay(n, d));

  // ── Resumen del mes ─────────────────────────────────────────────────────
  const monthEvents = events.filter((n) => n.startDate <= monthEnd && n.endDate >= monthStart);
  const summary = TYPE_ORDER.map((t) => {
    const list = monthEvents.filter((n) => n.type === t);
    const days = list.reduce((s, n) => s + overlapDays(n, monthStart, monthEnd), 0);
    return { type: t, count: list.length, days: Math.round(days * 10) / 10, people: new Set(list.map((n) => memberOf(n).id)).size };
  });
  const teamSize = area === "todas" ? TEAM.length : Math.max(1, TEAM.filter((m) => m.area === area).length);
  const monthCoverage = coveragePercent(monthEvents, monthStart, monthEnd, teamSize);
  const areaImpact = [...AREAS, "Otros" as const]
    .map((ar) => ({
      area: ar as string,
      days: Math.round(monthEvents.filter((n) => memberOf(n).area === ar).reduce((s, n) => s + overlapDays(n, monthStart, monthEnd), 0) * 10) / 10,
    }))
    .filter((x) => x.days > 0)
    .sort((x, y) => y.days - x.days);
  const maxAreaDays = Math.max(1, ...areaImpact.map((x) => x.days));

  // ── Navegación ──────────────────────────────────────────────────────────
  const move = (dir: number) =>
    setAnchor((cur) => {
      if (mode === "semana") return addDays(cur, dir * 7);
      const p = parseIso(cur);
      return toIso(p.y, p.m + dir, 1);
    });

  const title =
    mode === "semana"
      ? { main: fmtRange(weekStart, weekEnd), sub: String(parseIso(weekStart).y) }
      : { main: monthName(a.m - 1), sub: String(a.y) };

  const pill = (n: Novedad, d: string) => {
    const t = TYPE_META[n.type];
    const m = memberOf(n);
    const first = d === n.startDate || dowOf(d) === 1 || d === gridStart;
    return (
      <button
        key={n.id}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setSelected(n);
        }}
        title={`${m.name} · ${eventTitle(n)} · ${fmtRange(n.startDate, n.endDate)}${n.status === "pendiente" ? " (pendiente)" : ""}`}
        className={`w-full h-[18px] rounded-md border px-1.5 flex items-center gap-1 text-[9.5px] font-semibold truncate cursor-pointer hover:brightness-95 ${t.soft} ${t.text} ${n.status === "pendiente" ? "border-dashed" : ""}`}
      >
        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: t.color }} />
        <span className="truncate">
          {m.short}
          {first && n.type !== "vacaciones" && n.type !== "incapacidad" ? ` · ${pillLabel(n)}` : ""}
          {first && n.allDay && n.startDate !== n.endDate ? ` · ${durationLabel(n)}` : ""}
          {!n.allDay ? ` · ${durationLabel(n)}` : ""}
        </span>
      </button>
    );
  };

  const MAX_PILLS = 3;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <header className="px-8 py-4 border-b border-[var(--border)] bg-surface/60 backdrop-blur flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-[18px] font-bold text-text-primary leading-tight">Calendario de equipo</h1>
            <p className="text-[12px] text-text-tertiary">Vacaciones, permisos e incapacidades del equipo completo.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="h-10 rounded-xl bg-surface border border-[var(--border)] p-1 flex items-center" role="tablist" aria-label="Vista">
            {(["mes", "semana", "lista"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={mode === v}
                onClick={() => setMode(v)}
                className={`h-8 px-3.5 rounded-lg text-[12.5px] font-semibold capitalize cursor-pointer ${mode === v ? "bg-surface-2 text-text-primary shadow-xs" : "text-text-tertiary hover:text-text-primary"}`}
              >
                {v}
              </button>
            ))}
          </div>
          <div className="relative">
            <select value={area} onChange={(e) => setArea(e.target.value)} aria-label="Filtrar por área" className="h-10 appearance-none rounded-xl bg-surface border border-[var(--border)] pl-3.5 pr-9 text-[12.5px] font-semibold text-text-primary outline-none cursor-pointer">
              <option value="todas">Todas las áreas</option>
              {AREAS.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 absolute right-3 top-3 text-text-tertiary pointer-events-none" />
          </div>
          {!readOnly && (
            <button type="button" onClick={() => setRegisteringOn(today)} className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-[12.5px] font-bold hover:bg-emerald-700 cursor-pointer flex items-center gap-2 shadow-sm">
              <Plus className="w-4 h-4" /> Nuevo evento
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6 lg:p-8">
        <div className="max-w-[1320px] mx-auto grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
          {/* ───────── Calendario ───────── */}
          <section className={`${card} overflow-hidden`} aria-label="Calendario">
            <div className="px-6 pt-5 pb-4 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3 flex-wrap">
                <h2 className="text-[26px] font-bold text-text-primary capitalize leading-none">
                  {title.main} <span className="text-text-tertiary font-medium">{title.sub}</span>
                </h2>
                <span className="h-7 px-3 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Hoy · {parseIso(today).d} {monthShort(parseIso(today).m - 1)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => move(-1)} aria-label="Anterior" className="w-9 h-9 rounded-xl bg-surface-2 border border-[var(--border)] flex items-center justify-center text-text-secondary hover:text-text-primary cursor-pointer">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => setAnchor(today)} className="h-9 px-4 rounded-xl bg-surface-2 border border-[var(--border)] text-[12.5px] font-bold text-text-primary cursor-pointer">
                  Hoy
                </button>
                <button type="button" onClick={() => move(1)} aria-label="Siguiente" className="w-9 h-9 rounded-xl bg-surface-2 border border-[var(--border)] flex items-center justify-center text-text-secondary hover:text-text-primary cursor-pointer">
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="px-6 py-2.5 bg-surface-2/50 border-y border-[var(--border)] flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                {TYPE_ORDER.map((t) => (
                  <span key={t} className={`h-6 px-2.5 rounded-full border text-[11px] font-bold flex items-center gap-1.5 ${TYPE_META[t].soft} ${TYPE_META[t].text}`}>
                    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: TYPE_META[t].color }} />
                    {t === "otro" ? "Otro" : TYPE_META[t].label}
                  </span>
                ))}
              </div>
              <span className="text-[11.5px] text-text-tertiary flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" /> {monthEvents.length} eventos este mes
              </span>
            </div>

            {error && (
              <div className="p-4">
                <ErrorBanner message={error} />
              </div>
            )}

            {loading ? (
              <div className="py-24 flex justify-center text-text-tertiary">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
            ) : mode === "mes" ? (
              <div className="p-4">
                <div className="grid grid-cols-7 mb-2">
                  {[1, 2, 3, 4, 5, 6, 0].map((dw) => (
                    <div key={dw} className="text-center text-[10.5px] font-bold uppercase tracking-wider text-text-tertiary py-2">
                      {dayShort(dw)}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {cells.map((d) => {
                    const inMonth = d >= monthStart && d <= monthEnd;
                    const isToday = d === today;
                    const evs = eventsOn(d);
                    const extra = evs.length - MAX_PILLS;
                    return (
                      <div
                        key={d}
                        role="button"
                        tabIndex={0}
                        onClick={() => !readOnly && setRegisteringOn(d)}
                        onKeyDown={(e) => e.key === "Enter" && !readOnly && setRegisteringOn(d)}
                        aria-label={`${fmtDateLong(d)}${evs.length ? `, ${evs.length} eventos` : ""}`}
                        className={`min-h-[112px] rounded-xl border p-1.5 flex flex-col gap-1 transition ${
                          isToday
                            ? "border-emerald-500 bg-emerald-500/10"
                            : inMonth
                            ? "border-[var(--border)] bg-surface hover:border-border-strong"
                            : "border-transparent bg-surface-2/60 opacity-70"
                        } cursor-pointer`}
                      >
                        <div className="flex items-center justify-between px-0.5">
                          {isToday ? (
                            <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-[11.5px] font-bold flex items-center justify-center">{parseIso(d).d}</span>
                          ) : (
                            <span className={`text-[12px] font-bold ${inMonth ? "text-text-primary" : "text-text-tertiary"}`}>{parseIso(d).d}</span>
                          )}
                          {evs.length > 0 && (
                            <span className="flex gap-0.5">
                              {[...new Set(evs.map((n) => n.type))].slice(0, 3).map((t) => (
                                <span key={t} className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: TYPE_META[t].color }} />
                              ))}
                            </span>
                          )}
                        </div>
                        {evs.slice(0, MAX_PILLS).map((n) => pill(n, d))}
                        {extra > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAnchor(d);
                              setMode("semana");
                            }}
                            className="text-[10px] font-bold text-text-tertiary hover:text-text-primary text-left px-1 cursor-pointer"
                          >
                            +{extra} más
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : mode === "semana" ? (
              <div className="p-4 grid grid-cols-1 md:grid-cols-7 gap-2">
                {eachDay(weekStart, weekEnd).map((d) => {
                  const evs = eventsOn(d);
                  const isToday = d === today;
                  return (
                    <div key={d} className={`rounded-xl border p-2 min-h-[220px] flex flex-col gap-1.5 ${isToday ? "border-emerald-500 bg-emerald-500/10" : "border-[var(--border)] bg-surface"} ${isWeekend(d) ? "opacity-60" : ""}`}>
                      <div className="text-center">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">{dayShort(dowOf(d))}</div>
                        <div className={`mx-auto mt-0.5 w-7 h-7 rounded-full flex items-center justify-center text-[13px] font-bold ${isToday ? "bg-emerald-600 text-white" : "text-text-primary"}`}>{parseIso(d).d}</div>
                      </div>
                      {evs.length === 0 && <div className="text-[11px] text-text-tertiary text-center mt-4">{isWeekend(d) ? "—" : "Sin novedades"}</div>}
                      {evs.map((n) => {
                        const t = TYPE_META[n.type];
                        const m = memberOf(n);
                        return (
                          <button key={n.id} type="button" onClick={() => setSelected(n)} className={`rounded-lg border px-2 py-1.5 text-left cursor-pointer hover:brightness-95 ${t.soft} ${n.status === "pendiente" ? "border-dashed" : ""}`}>
                            <span className="block text-[11.5px] font-bold text-text-primary truncate">{m.short}</span>
                            <span className={`block text-[10.5px] font-semibold truncate ${t.text}`}>
                              {pillLabel(n)}
                              {!n.allDay ? ` · ${durationLabel(n)}` : ""}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            ) : (
              <ListMode events={sortByStart(monthEvents)} onSelect={setSelected} />
            )}
          </section>

          {/* ───────── Panel lateral ───────── */}
          <aside className="flex flex-col gap-5">
            <section className={`${card} p-5`} aria-label="Resumen del mes">
              <div className="flex items-center gap-2 text-[14.5px] font-bold text-text-primary">
                <CalendarDays className="w-4 h-4 text-emerald-500" /> Resumen de {monthName(a.m - 1)}
              </div>
              <ul className="mt-4 flex flex-col gap-3.5 border-t border-[var(--border)] pt-4">
                {summary.map((s) => {
                  const t = TYPE_META[s.type];
                  return (
                    <li key={s.type} className="flex items-center gap-3">
                      <TypeTile type={s.type} size="sm" />
                      <div className="flex-1 min-w-0">
                        <div className="text-[13px] font-bold text-text-primary">{t.label === "Otro" ? "Capacitación / otro" : t.label}</div>
                        <div className="text-[11px] text-text-tertiary">{s.count} {s.count === 1 ? "evento" : "eventos"}</div>
                      </div>
                      <span className={`h-7 px-3 rounded-full border text-[11.5px] font-bold flex items-center whitespace-nowrap ${t.soft} ${t.text}`}>
                        {s.days} {s.days === 1 ? "día" : "días"} · {s.people} {s.people === 1 ? "persona" : "personas"}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-text-secondary">Cobertura promedio del mes</span>
                  <span className="text-[15px] font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{monthCoverage}%</span>
                </div>
                <div className="mt-2 h-2 rounded-full bg-surface-2 overflow-hidden" role="progressbar" aria-valuenow={monthCoverage} aria-valuemin={0} aria-valuemax={100} aria-label="Cobertura promedio del mes">
                  <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${monthCoverage}%` }} />
                </div>
              </div>
            </section>

            <section className={card} aria-label="Próximos eventos">
              <div className="px-5 py-4 flex items-center justify-between">
                <div className="flex items-center gap-2 text-[14.5px] font-bold text-text-primary">
                  <Bell className="w-4 h-4 text-amber-500" /> Próximos eventos
                </div>
                <span className="h-6 min-w-6 px-2 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[11px] font-bold flex items-center justify-center">{upcoming.length}</span>
              </div>
              <ul className="border-t border-[var(--border)]">
                {upcoming.length === 0 && <li className="px-5 py-7 text-center text-[12.5px] text-text-tertiary">No hay eventos próximos.</li>}
                {upcoming.slice(0, 5).map((n) => {
                  const m = memberOf(n);
                  const t = TYPE_META[n.type];
                  const start = n.startDate < today ? today : n.startDate;
                  const p = parseIso(start);
                  return (
                    <li key={n.id}>
                      <button type="button" onClick={() => setSelected(n)} className="w-full px-5 py-2.5 flex items-center gap-3 text-left hover:bg-surface-2/60 cursor-pointer">
                        <span className={`w-11 h-11 rounded-xl border flex flex-col items-center justify-center shrink-0 leading-none ${t.soft} ${t.text}`}>
                          <span className="text-[15px] font-bold">{String(p.d).padStart(2, "0")}</span>
                          <span className="text-[9px] font-bold uppercase mt-0.5">{monthShort(p.m - 1)}</span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-bold text-text-primary truncate">{m.short}</span>
                          <span className="block text-[11.5px] text-text-tertiary truncate">
                            {eventTitle(n)} · {n.allDay ? durationLabel(n) : fmtTimeRange(n).replace(/ (AM|PM)/g, "")}
                          </span>
                        </span>
                        {n.status === "pendiente" && <StatusBadge status="pendiente" />}
                      </button>
                    </li>
                  );
                })}
              </ul>

              {timed.length > 0 && (
                <div className="border-t border-[var(--border)] px-5 py-4">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-text-tertiary mb-2.5">Con horario específico</div>
                  <div className="flex flex-col gap-2.5">
                    {timed.map((n) => {
                      const m = memberOf(n);
                      const t = TYPE_META[n.type];
                      return (
                        <button key={n.id} type="button" onClick={() => setSelected(n)} className={`w-full rounded-xl border px-3 py-2.5 flex items-center gap-3 text-left cursor-pointer hover:brightness-95 ${t.soft}`}>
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

            <section className={`${card} p-5`} aria-label="Áreas con más impacto">
              <div className="flex items-center gap-2 text-[14.5px] font-bold text-text-primary">
                <Briefcase className="w-4 h-4 text-emerald-500" /> Áreas con más impacto
              </div>
              <ul className="mt-4 flex flex-col gap-3.5 border-t border-[var(--border)] pt-4">
                {areaImpact.length === 0 && <li className="text-[12.5px] text-text-tertiary">Sin ausencias este mes.</li>}
                {areaImpact.map((x) => (
                  <li key={x.area}>
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="flex items-center gap-2 font-semibold text-text-primary">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: AREA_COLOR[x.area] }} />
                        {x.area}
                      </span>
                      <span className="text-text-tertiary">{x.days} {x.days === 1 ? "día" : "días"}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-surface-2 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${(x.days / maxAreaDays) * 100}%`, backgroundColor: AREA_COLOR[x.area] }} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      </div>

      {selected && <NovedadDetailModal novedad={selected} mode={readOnly ? "viewer" : "admin"} actor={actor} onClose={() => setSelected(null)} onChanged={reload} />}
      {registeringOn && <AdminRegisterModal actor={actor} initialDate={registeringOn} onClose={() => setRegisteringOn(null)} onCreated={reload} />}
    </div>
  );
}

function ListMode({ events, onSelect }: { events: Novedad[]; onSelect: (n: Novedad) => void }) {
  if (events.length === 0) {
    return <div className="py-16 text-center text-[13px] text-text-tertiary">No hay eventos en este mes.</div>;
  }
  return (
    <ul className="divide-y divide-[var(--border)]">
      {events.map((n) => {
        const m = memberOf(n);
        return (
          <li key={n.id}>
            <button type="button" onClick={() => onSelect(n)} className="w-full px-6 py-3.5 flex items-center gap-4 text-left hover:bg-surface-2/60 cursor-pointer">
              <Avatar member={m} size={34} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13.5px] font-bold text-text-primary">{m.name}</span>
                  <StatusBadge status={n.status} />
                </div>
                <div className="text-[12px] text-text-tertiary">
                  {eventTitle(n)} · {fmtRange(n.startDate, n.endDate)} · {durationLabel(n)}
                  {fmtTimeRange(n) ? ` · ${fmtTimeRange(n)}` : ""}
                </div>
              </div>
              <ImpactTag impact={n.impact} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

