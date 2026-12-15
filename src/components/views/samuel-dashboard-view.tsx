"use client";

// Dashboard de INICIO de los Diseñadores AI: Samuel (verde) y Miguel (naranja).
// Los KPIs, "Tu semana" y la racha salen del seguimiento real del plan continuo (daily_design_logs),
// de los checks de publicación de Lizz y de designer_streaks. La nómina y los mensajes están QUEMADOS.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Clapperboard, Send, Sparkles, Trophy } from "lucide-react";
import { MIGUEL_WEEK_PLAN, SAMUEL_WEEK_PLAN } from "@/components/views/designer-daily-view";
import { buildPieces } from "@/components/social-publish-inbox";
import { MIGUEL_UUID, getAllDesignerLogs, getDesignerStreak, getPublishChecks, saveDesignerStreak, type DesignerStreak, type PublishCheck } from "@/lib/supabase";
import { Plant } from "@/components/plant-decor";
import { SAMUEL_UUID } from "@/lib/designer-identity";
import { todayIsoBogota } from "@/lib/evidence";
import type { DailyDesignLog } from "@/lib/types";

type Person = "samuel" | "miguel";
type Log = DailyDesignLog & { person: Person };
type WeekPlan = typeof SAMUEL_WEEK_PLAN;

// ─── Fechas (ISO, sin depender de la zona del navegador) ─────────────────────
const addDays = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const dowOf = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};
const isBusiness = (iso: string) => {
  const w = dowOf(iso);
  return w >= 1 && w <= 5;
};
const mondayOf = (iso: string) => addDays(iso, dowOf(iso) === 0 ? -6 : 1 - dowOf(iso));
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const DAY_LETTERS = ["L", "M", "X", "J", "V"];

function longDate(iso: string) {
  const [, m, d] = iso.split("-").map(Number);
  return `${WEEKDAYS[dowOf(iso)]}, ${d} de ${MONTHS[m - 1]}`;
}

function bogotaHour(): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Bogota", hour: "2-digit", hour12: false }).format(new Date())) % 24;
}

// ─── Plan y avance ───────────────────────────────────────────────────────────
const FIELD: Record<string, keyof DailyDesignLog> = {
  clHistorias: "formatClHistorias",
  clMovimiento: "formatClMovimiento",
  clPost: "formatClPost",
  clHistoriaProducto: "formatClHistoriaProducto",
  clHistoriaInteractiva: "formatClHistoriaInteractiva",
  mtHistorias: "formatMtHistorias",
  mtCarruseles: "formatMtCarruseles",
};

const planItemsOf = (plan: WeekPlan, iso: string) => {
  const p = plan[dowOf(iso)];
  return p ? [...p.cl, ...p.mt] : [];
};
const countOf = (log: Log | undefined, key: string) => Number(log?.[FIELD[key]] ?? 0);
const totalOf = (log: Log | undefined) => Object.keys(FIELD).reduce((n, k) => n + countOf(log, k), 0);

type DayState = { done: number; total: number; complete: boolean };
function dayState(plan: WeekPlan, iso: string, byDate: Map<string, Log>): DayState | null {
  const items = planItemsOf(plan, iso);
  if (items.length === 0) return null;
  const log = byDate.get(iso);
  const done = items.filter((i) => countOf(log, i.key) >= 1).length;
  return { done, total: items.length, complete: done === items.length };
}

// ─── Datos QUEMADOS (pendiente de lógica de negocio) ─────────────────────────
type Payroll = { next: string; cutLabel: string; daysLeft: number; daysDone: number; daysTotal: number; recent: { label: string; amount: string }[] };
type Message = { initials: string; name: string; text: string };

// ─── Temas por persona ───────────────────────────────────────────────────────
type Theme = {
  uuid: string;
  plan: WeekPlan;
  plants: boolean;
  payroll: Payroll;
  messages: Message[];
  kpiAccents: [string, string, string, string];
  kpiCard: [string, string, string, string]; // fondo de cada KPI
  kpiIcon: string;
  kpiChip: string;
  hero: string;
  heroChip: string;
  heroTitle: string;
  heroText: string;
  cta: string;
  todayDot: string;
  streakValue: string;
  streakSub: string;
  dotOk: string;
  dotToday: string;
  dotOff: string;
  streakBest: string;
  softPill: string;
  payBox: string;
  payBar: string;
  payText: string;
  dayFull: string;
  dayRing: string;
  msgTitle: string;
  msgBox: string;
  msgAvatar: string;
};

const THEMES: Record<Person, Theme> = {
  samuel: {
    uuid: SAMUEL_UUID,
    plan: SAMUEL_WEEK_PLAN,
    plants: true,
    payroll: {
      next: "$ 1.450.000",
      cutLabel: "Corte 15 dic",
      daysLeft: 5,
      daysDone: 10,
      daysTotal: 15,
      recent: [
        { label: "Corte 30 nov", amount: "$ 1.450.000" },
        { label: "Corte 15 nov", amount: "$ 1.450.000" },
        { label: "Corte 30 oct", amount: "$ 1.520.000" },
      ],
    },
    messages: [
      { initials: "LZ", name: "Lizz", text: "¡Tu carrusel de quinces fue lo más visto ayer! 🎉" },
      { initials: "DV", name: "David", text: "Gran semana, Samuel. Se nota el detalle 👏" },
    ],
    kpiAccents: ["#059669", "#1BBB93", "#047857", "#18A563"],
    kpiCard: ["bg-surface", "bg-surface", "bg-surface", "bg-surface"],
    kpiIcon: "bg-[#E7F6EE] dark:bg-emerald-500/15",
    kpiChip: "bg-[#EEF8F2] dark:bg-emerald-500/10",
    hero: "bg-[#D4F1E0] dark:bg-emerald-950/50",
    heroChip: "text-[#2F8A5F] dark:text-emerald-300",
    heroTitle: "text-[#1F5C3F] dark:text-emerald-100",
    heroText: "text-[#1F5C3F] dark:text-emerald-100/90",
    cta: "bg-[#2F8A5F] hover:bg-[#1F7A4D] shadow-emerald-900/10 hover:shadow-emerald-700/30",
    todayDot: "bg-[#7AECD0]",
    streakValue: "text-[#127C4B] dark:text-emerald-300",
    streakSub: "text-[#15965A] dark:text-emerald-400",
    dotOk: "bg-[#51E6A0]",
    dotToday: "bg-[#B4F4D6] ring-2 ring-[#51E6A0]/50",
    dotOff: "bg-[#B4F4D6]/70 dark:bg-emerald-900",
    streakBest: "text-[#1FD781]",
    softPill: "bg-[#D1FAE5] dark:bg-emerald-500/15 text-[#047857] dark:text-emerald-300",
    payBox: "bg-[#F1FAF5] dark:bg-emerald-500/10",
    payBar: "bg-[#1F7A4D]",
    payText: "text-[#1F7A4D] dark:text-emerald-300",
    dayFull: "bg-[#D1FAE5] dark:bg-emerald-500/20 text-[#047857] dark:text-emerald-300",
    dayRing: "ring-[#10B981]",
    msgTitle: "text-[#179D7C]",
    msgBox: "bg-surface",
    msgAvatar: "bg-[#7AECD0]/15 ring-[#10B981] text-[#047857] dark:text-emerald-300",
  },
  miguel: {
    uuid: MIGUEL_UUID,
    plan: MIGUEL_WEEK_PLAN,
    plants: false,
    payroll: {
      next: "$ 0",
      cutLabel: "Corte 15 dic",
      daysLeft: 0,
      daysDone: 0,
      daysTotal: 15,
      recent: [
        { label: "Corte 30 nov", amount: "$ 0" },
        { label: "Corte 15 nov", amount: "$ 0" },
        { label: "Corte 30 oct", amount: "$ 0" },
      ],
    },
    messages: [
      { initials: "LZ", name: "Lizz", text: "¡El carrusel de Montana quedó precioso! ✨" },
      { initials: "DV", name: "David", text: "Buen ritmo esta semana, Miguel 👏" },
    ],
    kpiAccents: ["#C2410C", "#B4532A", "#B45309", "#9A3412"],
    kpiCard: ["bg-[#FFEDE0] dark:bg-orange-500/10", "bg-[#FFE4D1] dark:bg-orange-500/10", "bg-[#FFF3E3] dark:bg-amber-500/10", "bg-[#FDE9DC] dark:bg-orange-500/10"],
    kpiIcon: "bg-white dark:bg-surface",
    kpiChip: "bg-white/70 dark:bg-surface/60",
    hero: "bg-[#FFE2CC] dark:bg-orange-950/50",
    heroChip: "text-[#9A3412] dark:text-orange-300",
    heroTitle: "text-[#9A3412] dark:text-orange-100",
    heroText: "text-[#B4532A] dark:text-orange-100/90",
    cta: "bg-[#EA7A3A] hover:bg-[#D9652A] shadow-orange-900/10 hover:shadow-orange-600/30",
    todayDot: "bg-[#FDBA74]",
    streakValue: "text-[#9A3412] dark:text-orange-300",
    streakSub: "text-[#B4532A] dark:text-orange-400",
    dotOk: "bg-[#FB9F6E]",
    dotToday: "bg-[#FBEADF] ring-2 ring-[#FB9F6E]/50",
    dotOff: "bg-[#FBEADF] dark:bg-orange-900",
    streakBest: "text-[#EA7A3A]",
    softPill: "bg-[#FFEDE0] dark:bg-orange-500/15 text-[#C2410C] dark:text-orange-300",
    payBox: "bg-[#FFF6EF] dark:bg-orange-500/10",
    payBar: "bg-[#EA7A3A]",
    payText: "text-[#EA7A3A] dark:text-orange-300",
    dayFull: "bg-[#FFE2CC] dark:bg-orange-500/20 text-[#9A3412] dark:text-orange-300",
    dayRing: "ring-[#EA7A3A]",
    msgTitle: "text-[#B4532A] dark:text-orange-300",
    msgBox: "bg-[#FFF3EA] dark:bg-orange-500/10",
    msgAvatar: "bg-[#3B6FD8]/10 ring-[#EA7A3A] text-[#EA7A3A]",
  },
};

// ─── Vista ───────────────────────────────────────────────────────────────────
export function DesignerDashboardView({ person, name, onGoToPlan }: { person: Person; name: string; onGoToPlan?: (date?: string) => void }) {
  const T = THEMES[person];
  const plan_ = T.plan;
  const [logs, setLogs] = useState<Log[]>([]);
  const [checks, setChecks] = useState<Record<string, PublishCheck>>({});
  const [loaded, setLoaded] = useState(false);
  const [savedStreak, setSavedStreak] = useState<DesignerStreak | null>(null);
  const streakTried = useRef<string>("");
  const [error, setError] = useState<string | null>(null);

  const today = todayIsoBogota();
  const monthStart = today.slice(0, 8) + "01";
  const [yy, mm] = today.split("-").map(Number);
  const monthName = MONTHS[mm - 1];
  const monthEnd = new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);

  const load = useCallback(async () => {
    try {
      const all = (await getAllDesignerLogs()).filter((l) => l.person === person);
      setLogs(all);
      const dates: string[] = [];
      for (let d = monthStart; d <= today; d = addDays(d, 1)) dates.push(d);
      setChecks(await getPublishChecks(dates));
      setSavedStreak(await getDesignerStreak(T.uuid));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron cargar tus datos.");
    } finally {
      setLoaded(true);
    }
  }, [monthStart, today, person, T.uuid]);

  useEffect(() => {
    load();
    window.addEventListener("daily_log_updated", load);
    return () => window.removeEventListener("daily_log_updated", load);
  }, [load]);

  const byDate = useMemo(() => new Map(logs.map((l) => [l.date, l])), [logs]);

  const stats = useMemo(() => {
    const planItems = (d: string) => planItemsOf(plan_, d);
    const monthLogs = logs.filter((l) => l.date >= monthStart && l.date <= today);
    const monthPieces = monthLogs.reduce((n, l) => n + totalOf(l), 0);
    let monthPlan = 0;
    for (let d = monthStart; d <= monthEnd; d = addDays(d, 1)) monthPlan += planItems(d).length;

    const creativeOn = (l: Log) =>
      planItems(l.date)
        .filter((i) => /^creativo/i.test(i.title))
        .reduce((n, i) => n + countOf(l, i.key), 0);
    const weekStart = mondayOf(today);
    const creativosMes = monthLogs.reduce((n, l) => n + creativeOn(l), 0);
    const creativosSemana = logs.filter((l) => l.date >= weekStart && l.date <= addDays(weekStart, 4)).reduce((n, l) => n + creativeOn(l), 0);

    const pieces = buildPieces(monthLogs, []);
    const publishedCount = pieces.filter((p) => checks[p.key]?.published).reduce((n, p) => n + p.count, 0);
    const piecesCount = pieces.reduce((n, p) => n + p.count, 0);
    const publishedPct = piecesCount > 0 ? Math.round((publishedCount / piecesCount) * 100) : 0;
    const publishedWeek = buildPieces(logs.filter((l) => l.date >= weekStart && l.date <= addDays(weekStart, 4)), [])
      .filter((p) => checks[p.key]?.published)
      .reduce((n, p) => n + p.count, 0);

    const firstLog = logs.length ? logs.map((l) => l.date).sort()[0] : today;
    const businessDays: string[] = [];
    for (let d = firstLog; d <= today; d = addDays(d, 1)) if (isBusiness(d)) businessDays.push(d);
    const completeOf = (d: string) => dayState(plan_, d, byDate)?.complete ?? false;
    const evaluated = businessDays.filter((d) => d < today || completeOf(d));
    let best = 0;
    let run = 0;
    for (const d of evaluated) {
      run = completeOf(d) ? run + 1 : 0;
      best = Math.max(best, run);
    }
    let streak = 0;
    for (let i = evaluated.length - 1; i >= 0; i--) {
      if (completeOf(evaluated[i])) streak++;
      else break;
    }
    const lastComplete = [...evaluated].reverse().find(completeOf) ?? null;
    const lastSeven = businessDays.slice(-7).map((d) => ({ d, ok: completeOf(d), isToday: d === today }));

    const weeks: boolean[] = [];
    for (let w = mondayOf(firstLog); w <= today; w = addDays(w, 7)) {
      const isCurrent = w === weekStart;
      const full = [0, 1, 2, 3, 4].every((i) => completeOf(addDays(w, i)));
      if (full || !isCurrent) weeks.push(full);
    }
    const weeksFull = weeks.filter(Boolean).length;
    let weekStreak = 0;
    for (let i = weeks.length - 1; i >= 0; i--) {
      if (weeks[i]) weekStreak++;
      else break;
    }

    const week = [0, 1, 2, 3, 4].map((i) => {
      const d = addDays(weekStart, i);
      return { d, letter: DAY_LETTERS[i], state: dayState(plan_, d, byDate), isToday: d === today, future: d > today };
    });

    let prev = addDays(today, -1);
    while (!isBusiness(prev)) prev = addDays(prev, -1);
    const prevState = dayState(plan_, prev, byDate);

    return { monthPieces, monthPlan, creativosMes, creativosSemana, publishedCount, publishedPct, publishedWeek, streak, best, lastComplete, lastSeven, weeksFull, weekStreak, week, prevState };
  }, [logs, checks, byDate, today, monthStart, monthEnd, plan_]);

  // Racha: la mejor histórica nunca baja (se guarda en designer_streaks)
  const bestStreak = Math.max(stats.best, savedStreak?.best ?? 0);
  useEffect(() => {
    if (!loaded || error) return;
    const next: DesignerStreak = { current: stats.streak, best: bestStreak, lastCompleteDate: stats.lastComplete };
    const same = savedStreak && savedStreak.current === next.current && savedStreak.best === next.best && savedStreak.lastCompleteDate === next.lastCompleteDate;
    const sig = JSON.stringify(next);
    if (same || streakTried.current === sig) return;
    streakTried.current = sig;
    saveDesignerStreak(T.uuid, name, next).then((ok) => ok && setSavedStreak(next));
  }, [loaded, error, stats.streak, stats.lastComplete, bestStreak, savedStreak, name, T.uuid]);

  const planDay = isBusiness(today) ? today : (() => { let d = today; while (!isBusiness(d)) d = addDays(d, 1); return d; })();
  const plan = plan_[dowOf(planDay)];
  const todayLabel = isBusiness(today) ? "Hoy" : WEEKDAYS[dowOf(planDay)];

  const hour = bogotaHour();
  const greeting = hour < 12 ? "¡Buenos días" : hour < 19 ? "¡Buenas tardes" : "¡Buenas noches";
  const yesterday = stats.prevState
    ? stats.prevState.complete
      ? "Ayer cerraste tu día completo"
      : stats.prevState.done > 0
      ? `Ayer te quedaron ${stats.prevState.total - stats.prevState.done} piezas por registrar`
      : "Ayer no registraste piezas"
    : "";
  const heroText = `${yesterday ? yesterday + " y " : ""}Lizz ya publicó ${stats.publishedWeek} ${stats.publishedWeek === 1 ? "pieza" : "piezas"} tuyas esta semana. ${
    isBusiness(today) ? `Hoy toca ${plan?.clTheme}` : `El ${WEEKDAYS[dowOf(planDay)].toLowerCase()} toca ${plan?.clTheme}`
  }: un día para lucirte. ${person === "miguel" ? "🧡" : "💛"}`;

  let kpiIdx = 0;
  const kpi = (icon: React.ReactNode, value: number | string, label: string, chip: string) => {
    const i = kpiIdx++;
    const accent = T.kpiAccents[i];
    return (
      <div key={label} style={{ animationDelay: `${140 + i * 90}ms` }} className={`sd-in sd-kpi min-w-0 rounded-3xl ${T.kpiCard[i]} p-4 @md:p-[22px] flex flex-col gap-3 @md:gap-3.5 shadow-sm`}>
        <div className={`sd-kpi-icon w-10 h-10 rounded-full ${T.kpiIcon} flex items-center justify-center`} style={{ color: accent }}>
          {icon}
        </div>
        <div className="flex flex-col gap-1">
          <div className="text-[28px] leading-none font-bold text-text-primary tabular-nums">{loaded ? value : "–"}</div>
          <div className="text-[13px] font-medium text-text-secondary">{label}</div>
        </div>
        <span className={`w-fit rounded-full ${T.kpiChip} px-2.5 py-1 text-[11px] font-semibold`} style={{ color: accent }}>
          {chip}
        </span>
      </div>
    );
  };

  const pay = T.payroll;
  const payPct = pay.daysTotal > 0 ? Math.round((pay.daysDone / pay.daysTotal) * 100) : 0;

  return (
    <div className="flex-1 min-w-0 overflow-y-auto bg-bg">
      <div className="@container max-w-[1760px] mx-auto p-4 sm:p-6 lg:p-9">
      <div className="flex flex-col gap-4 @md:gap-6">
        {error && (
          <div role="alert" className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-4 py-2.5 text-[12.5px] font-semibold text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* ── Bienvenida ── */}
        <section style={{ animationDelay: "0ms" }} className={`sd-in relative overflow-hidden rounded-[24px] @md:rounded-[32px] ${T.hero} flex flex-col @4xl:flex-row @4xl:min-h-[300px]`}>
          {T.plants && (
            <div className="hidden @min-[1100px]:block absolute right-[340px] top-0 bottom-0 w-[220px] pointer-events-none" aria-hidden>
              <Plant w={98} rotate={-22} className="left-[10px] top-[175px]" />
              <Plant w={119} rotate={14} flip className="left-[110px] top-[140px]" />
              <Plant w={140} rotate={-8} className="left-[50px] top-[110px]" />
            </div>
          )}

          <div className="relative z-10 flex-1 flex flex-col justify-center gap-3 @md:gap-3.5 px-5 py-6 @md:px-8 @md:py-9 @4xl:px-10">
            <span className={`w-fit inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-surface px-3 py-1.5 text-[12px] font-semibold ${T.heroChip}`}>
              ☀️ {longDate(today)}
            </span>
            <h1 className={`text-[26px] @sm:text-[32px] @2xl:text-[38px] @4xl:text-[44px] leading-tight font-extrabold tracking-tight ${T.heroTitle}`}>
              {greeting}, {name.split(" ")[0]}!
            </h1>
            <p className={`max-w-[520px] @4xl:max-w-[440px] text-[14px] @md:text-[15px] leading-relaxed ${T.heroText}`}>{heroText}</p>
            <div className="flex flex-wrap items-center gap-3 pt-1.5">
              <button type="button" onClick={() => onGoToPlan?.()} className={`group inline-flex items-center gap-2 rounded-3xl px-[22px] py-[13px] text-[14px] font-bold text-white shadow-md transition-all duration-300 hover:-translate-y-1 hover:scale-[1.04] hover:shadow-xl active:translate-y-0 active:scale-95 cursor-pointer ${T.cta}`}>
                Empezar mi día <ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1.5" />
              </button>
              {plan && (
                <span className={`inline-flex items-center gap-2 rounded-3xl bg-white dark:bg-surface px-4 py-[11px] text-[13px] font-semibold ${T.heroTitle}`}>
                  <span className={`w-2.5 h-2.5 rounded-full ${T.todayDot}`} />
                  {todayLabel}: {plan.clTheme}
                  {plan.isCreativo ? ` · Día creativo ${plan.creativoTag?.replace("Creativo ", "")}` : ""}
                </span>
              )}
            </div>
          </div>

          <div className="relative z-10 @4xl:w-[340px] shrink-0 px-5 pb-5 @md:px-8 @md:pb-8 @4xl:p-0 @4xl:pr-8 flex items-center">
            <div className="w-full rounded-[24px] @md:rounded-[28px] bg-white dark:bg-surface p-5 @md:p-7 flex flex-col items-center gap-2 text-center">
              <div className="text-[40px] leading-none">🔥</div>
              <div className={`text-[40px] leading-none font-extrabold ${T.streakValue}`}>
                {loaded ? stats.streak : "–"} {stats.streak === 1 ? "día" : "días"}
              </div>
              <div className={`text-[13px] ${T.streakSub}`}>seguidos cumpliendo tu plan</div>
              <div className="flex flex-wrap justify-center gap-1.5 pt-2" aria-label="Últimos días hábiles">
                {stats.lastSeven.map((s) => (
                  <span key={s.d} title={`${s.d}${s.ok ? " · completo" : ""}`} className={`w-3.5 h-3.5 rounded-full ${s.ok ? T.dotOk : s.isToday ? T.dotToday : T.dotOff}`} />
                ))}
              </div>
              <div className={`text-[12px] font-bold ${T.streakBest}`}>
                {stats.streak > 0 && stats.streak >= bestStreak ? "¡Tu mejor racha!" : `Tu mejor racha: ${bestStreak} ${bestStreak === 1 ? "día" : "días"}`}
              </div>
            </div>
          </div>
        </section>

        {/* ── KPIs del seguimiento ── */}
        <section className="grid grid-cols-1 @sm:grid-cols-2 @4xl:grid-cols-4 gap-3 @md:gap-5">
          {kpi(<Sparkles className="w-[18px] h-[18px]" />, stats.monthPieces, `Piezas en ${monthName}`, `de ${stats.monthPlan} este mes`)}
          {kpi(<Clapperboard className="w-[18px] h-[18px]" />, stats.creativosMes, "Creativos en video", `${stats.creativosSemana} esta semana`)}
          {kpi(<Send className="w-[18px] h-[18px]" />, stats.publishedCount, "Publicadas por Lizz", `${stats.publishedPct}% de tus piezas`)}
          {kpi(<Trophy className="w-[18px] h-[18px]" />, stats.weeksFull, "Semanas al 100%", `${stats.weekStreak} ${stats.weekStreak === 1 ? "seguida" : "seguidas"}`)}
        </section>

        {/* ── Nómina (estática) + semana y mensajes ── */}
        <section className="flex flex-col @5xl:flex-row gap-4 @md:gap-5">
          <div style={{ animationDelay: "520ms" }} className="sd-in flex-1 min-w-0 rounded-3xl bg-surface p-5 @md:p-7 shadow-sm flex flex-col gap-4 @md:gap-[18px]">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[15px] font-bold text-text-primary">Mi nómina</h2>
                <p className="text-[12px] text-text-tertiary">Tu próximo pago se acerca 🙌</p>
              </div>
              <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${T.softPill}`}>{pay.cutLabel}</span>
            </div>
            <div className={`flex flex-col @sm:flex-row @sm:items-center gap-4 @md:gap-5 rounded-[22px] ${T.payBox} p-4 @md:p-[22px]`}>
              <div className="flex-1 flex flex-col gap-2.5">
                <div className="text-[26px] @md:text-[30px] font-extrabold text-text-primary">{pay.next}</div>
                <div className="h-3 rounded-md bg-white dark:bg-surface">
                  <div className={`h-3 rounded-md ${T.payBar}`} style={{ width: `${payPct}%` }} />
                </div>
                <div className={`text-[12px] font-medium ${T.payText}`}>
                  Faltan {pay.daysLeft} días para tu pago · vas {pay.daysDone} de {pay.daysTotal} días
                </div>
              </div>
              <div className="w-20 h-20 @md:w-24 @md:h-24 shrink-0 self-center rounded-full bg-white dark:bg-surface flex flex-col items-center justify-center">
                <div className="text-[32px] leading-none font-extrabold text-text-primary">{pay.daysLeft}</div>
                <div className={`text-[12px] ${T.payText}`}>días</div>
              </div>
            </div>
            <div className="text-[13px] font-bold text-text-secondary">Pagos recientes</div>
            {pay.recent.map((r) => (
              <div key={r.label} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className={`w-[38px] h-[38px] rounded-full flex items-center justify-center ${T.softPill}`}>
                  <Check className="w-4 h-4" />
                </span>
                <span className="flex-1 min-w-[110px] text-[14px] font-semibold text-text-primary">{r.label}</span>
                <span className="text-[14px] font-bold text-text-primary">{r.amount}</span>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${T.softPill}`}>Pagado</span>
              </div>
            ))}
          </div>

          <div className="@5xl:w-[420px] min-w-0 shrink-0 flex flex-col gap-4 @md:gap-5">
            <div style={{ animationDelay: "620ms" }} className="sd-in rounded-3xl bg-surface p-4 @md:p-6 shadow-sm flex flex-col gap-3.5">
              <div>
                <h2 className="text-[15px] font-bold text-text-primary">Tu semana</h2>
                <p className="text-[12px] text-text-tertiary">
                  {stats.week.filter((w) => w.state?.complete).length === 5 ? "¡Semana perfecta! ✨" : "Vas muy bien, sigue así ✨"}
                </p>
              </div>
              <div className="flex gap-1.5 @md:gap-2">
                {stats.week.map((w) => {
                  const st = w.state;
                  const full = st?.complete;
                  const started = (st?.done ?? 0) > 0;
                  const cls = full
                    ? T.dayFull
                    : started || (!w.future && !w.isToday)
                    ? "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    : "bg-surface-2 text-text-tertiary";
                  return (
                    <button type="button" key={w.d} title={`Ir al ${w.d}`} onClick={() => onGoToPlan?.(w.d)} className={`flex-1 min-w-0 h-14 @md:h-16 rounded-2xl @md:rounded-[18px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all duration-200 hover:-translate-y-1 hover:shadow-md hover:brightness-110 active:scale-95 ${cls} ${w.isToday ? `ring-2 ${T.dayRing}` : ""}`}>
                      <span className="text-[12px] font-bold">{w.letter}</span>
                      {w.future && !started ? <span className="w-1.5 h-1.5 rounded-full bg-[#D7D7DC]" /> : <span className="text-[13px] font-bold tabular-nums">{st ? `${st.done}/${st.total}` : "—"}</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ animationDelay: "720ms" }} className={`sd-in relative flex-1 overflow-hidden rounded-3xl ${T.msgBox} p-4 @md:p-6 ${T.plants ? "pb-14" : ""} shadow-sm flex flex-col gap-3`}>
              {T.plants && (
                <>
                  <Plant w={84} rotate={-16} flip className="right-[-34px] bottom-[-90px]" />
                  <Plant w={105} rotate={10} className="right-[40px] bottom-[-120px]" />
                </>
              )}
              <div className="relative z-10 flex items-center gap-2">
                <span className="text-[18px]">💌</span>
                <h2 className={`text-[15px] font-bold ${T.msgTitle}`}>Mensajes del equipo</h2>
              </div>
              {T.messages.map((m) => (
                <div key={m.name} className={`relative z-10 flex items-center gap-2.5 rounded-[18px] ${T.plants ? "bg-surface-2" : "bg-white dark:bg-surface"} p-3`}>
                  <span className={`w-9 h-9 shrink-0 rounded-full ring-[1.5px] flex items-center justify-center text-[10px] font-bold ${T.msgAvatar}`}>{m.initials}</span>
                  <div className="min-w-0">
                    <div className="text-[12px] font-bold text-text-primary">{m.name}</div>
                    <div className="text-[12px] text-text-secondary">{m.text}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
      </div>
    </div>
  );
}

export function SamuelDashboardView({ name = "Samuel", onGoToPlan }: { name?: string; onGoToPlan?: (date?: string) => void }) {
  return <DesignerDashboardView person="samuel" name={name} onGoToPlan={onGoToPlan} />;
}

export function MiguelDashboardView({ name = "Miguel", onGoToPlan }: { name?: string; onGoToPlan?: (date?: string) => void }) {
  return <DesignerDashboardView person="miguel" name={name} onGoToPlan={onGoToPlan} />;
}
