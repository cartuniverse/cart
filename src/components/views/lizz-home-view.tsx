"use client";

// INICIO de Lizz (Community Manager).
// Persistente: piezas que Samuel y Miguel le dejan (daily_design_logs), lo que ella marca como
// publicado (social_publish_checks) y su racha (designer_streaks).
// QUEMADO por ahora: nómina y mensajes del equipo.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { buildPieces } from "@/components/social-publish-inbox";
import { getAllDesignerLogs, getDesignerStreak, getExtraContent, getPublishChecks, saveDesignerStreak, type DesignerStreak, type ExtraContentItem, type PublishCheck } from "@/lib/supabase";
import { todayIsoBogota } from "@/lib/evidence";
import type { DailyDesignLog } from "@/lib/types";

const addDays = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const dowOf = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};
const isBusiness = (iso: string) => dowOf(iso) >= 1 && dowOf(iso) <= 5;
const mondayOf = (iso: string) => addDays(iso, dowOf(iso) === 0 ? -6 : 1 - dowOf(iso));
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const DAY_LETTERS = ["L", "M", "X", "J", "V"];
const HISTORY_DAYS = 90; // ventana para calcular la racha

const longDate = (iso: string) => {
  const [, m, d] = iso.split("-").map(Number);
  return `${WEEKDAYS[dowOf(iso)]}, ${d} de ${MONTHS[m - 1]}`;
};
const bogotaHour = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Bogota", hour: "2-digit", hour12: false }).format(new Date())) % 24;

// ─── QUEMADO ─────────────────────────────────────────────────────────────────
const PAYROLL = {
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
};
const MESSAGES = [
  { initials: "SM", name: "Samuel", text: "¡Gracias por subir el carrusel tan rápido! 🙌", ring: "#F472B6" },
  { initials: "MB", name: "Miguel", text: "Ya te dejé los testimonios de hoy, Lizz 💜", ring: "#6366F1" },
];

type DayStat = { total: number; published: number };

export function LizzHomeView({ name = "Lizz", streakId, onGoToInbox }: { name?: string; streakId: string; onGoToInbox?: () => void }) {
  const [logs, setLogs] = useState<DailyDesignLog[]>([]);
  const [extras, setExtras] = useState<ExtraContentItem[]>([]);
  const [checks, setChecks] = useState<Record<string, PublishCheck>>({});
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<DesignerStreak | null>(null);
  const tried = useRef("");

  const today = todayIsoBogota();
  const from = addDays(today, -HISTORY_DAYS);

  const load = useCallback(async () => {
    try {
      const all = (await getAllDesignerLogs()).filter((l) => l.date >= from && l.date <= today);
      setLogs(all);
      const dates: string[] = [];
      for (let d = from; d <= today; d = addDays(d, 1)) dates.push(d);
      const [c, x] = await Promise.all([getPublishChecks(dates), getExtraContent({ dates }).catch(() => [] as ExtraContentItem[])]);
      setChecks(c);
      setExtras(x);
      setSaved(await getDesignerStreak(streakId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron cargar tus datos.");
    } finally {
      setLoaded(true);
    }
  }, [from, today, streakId]);

  useEffect(() => {
    load();
    window.addEventListener("daily_log_updated", load);
    window.addEventListener("publish_checks_updated", load);
    return () => {
      window.removeEventListener("daily_log_updated", load);
      window.removeEventListener("publish_checks_updated", load);
    };
  }, [load]);

  const stats = useMemo(() => {
    // Piezas por día: cuántas dejaron Samuel y Miguel y cuántas marcó Lizz como publicadas
    const byDay = new Map<string, DayStat>();
    for (const p of buildPieces(logs, extras)) {
      const s = byDay.get(p.date) ?? { total: 0, published: 0 };
      s.total += p.count;
      if (checks[p.key]?.published) s.published += p.count;
      byDay.set(p.date, s);
    }
    const stat = (d: string): DayStat => byDay.get(d) ?? { total: 0, published: 0 };
    const complete = (d: string) => stat(d).total > 0 && stat(d).published >= stat(d).total;

    // Racha: días hábiles con piezas, todas publicadas. Hoy solo suma si ya está completo.
    const days: string[] = [];
    for (let d = from; d <= today; d = addDays(d, 1)) if (isBusiness(d) && stat(d).total > 0 && (d < today || complete(d))) days.push(d);
    let best = 0;
    let run = 0;
    for (const d of days) {
      run = complete(d) ? run + 1 : 0;
      best = Math.max(best, run);
    }
    let streak = 0;
    for (let i = days.length - 1; i >= 0 && complete(days[i]); i--) streak++;
    const lastComplete = [...days].reverse().find(complete) ?? null;
    const lastSeven: { d: string; ok: boolean; isToday: boolean }[] = [];
    for (let d = today; lastSeven.length < 7 && d >= from; d = addDays(d, -1)) if (isBusiness(d)) lastSeven.unshift({ d, ok: complete(d), isToday: d === today });

    const weekStart = mondayOf(today);
    const week = [0, 1, 2, 3, 4].map((i) => {
      const d = addDays(weekStart, i);
      return { d, letter: DAY_LETTERS[i], ...stat(d), isToday: d === today, future: d > today };
    });

    let prev = addDays(today, -1);
    while (!isBusiness(prev)) prev = addDays(prev, -1);

    return { today: stat(today), prev: stat(prev), prevComplete: complete(prev), streak, best, lastComplete, lastSeven, week };
  }, [logs, extras, checks, from, today]);

  // Racha persistente (la mejor nunca baja)
  const bestStreak = Math.max(stats.best, saved?.best ?? 0);
  useEffect(() => {
    if (!loaded || error) return;
    const next: DesignerStreak = { current: stats.streak, best: bestStreak, lastCompleteDate: stats.lastComplete };
    const same = saved && saved.current === next.current && saved.best === next.best && saved.lastCompleteDate === next.lastCompleteDate;
    const sig = JSON.stringify(next);
    if (same || tried.current === sig) return;
    tried.current = sig;
    saveDesignerStreak(streakId, name, next).then((ok) => ok && setSaved(next));
  }, [loaded, error, stats.streak, stats.lastComplete, bestStreak, saved, streakId, name]);

  const hour = bogotaHour();
  const greeting = hour < 12 ? "¡Buenos días" : hour < 19 ? "¡Buenas tardes" : "¡Buenas noches";
  const pending = Math.max(0, stats.today.total - stats.today.published);
  const heroText = `Qué alegría verte. Samuel y Miguel ya te dejaron ${stats.today.total} ${stats.today.total === 1 ? "pieza" : "piezas"} hoy${
    stats.prev.total > 0 ? (stats.prevComplete ? " y ayer cerraste el día con todo publicado" : ` y de ayer quedaron ${stats.prev.total - stats.prev.published} por publicar`) : ""
  }. Hoy va a ser un gran día. 💛`;
  const payPct = Math.round((PAYROLL.daysDone / PAYROLL.daysTotal) * 100);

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
          <section className="sd-in relative overflow-hidden rounded-[24px] @md:rounded-[32px] bg-gradient-to-r from-[#EDE4FF] to-[#DCEBFF] dark:from-violet-950/60 dark:to-blue-950/60 flex flex-col @4xl:flex-row @4xl:min-h-[300px]">
            <div className="flex-1 flex flex-col justify-center gap-3 @md:gap-3.5 px-5 py-6 @md:px-8 @md:py-9 @4xl:px-10">
              <span className="w-fit inline-flex items-center gap-1.5 rounded-full bg-white/80 dark:bg-surface px-3 py-1.5 text-[12px] font-semibold text-[#5B4B9A] dark:text-violet-300">
                ☀️ {longDate(today)}
              </span>
              <h1 className="text-[26px] @sm:text-[32px] @2xl:text-[38px] @4xl:text-[44px] leading-tight font-extrabold tracking-tight text-[#4C1D95] dark:text-violet-100">
                {greeting}, {name.split(" ")[0]}!
              </h1>
              <p className="max-w-[520px] text-[14px] @md:text-[15px] leading-relaxed text-[#5B4B9A] dark:text-violet-200/90">{loaded ? heroText : "Cargando tu día…"}</p>
              <div className="flex flex-wrap items-center gap-3 pt-1.5">
                <button type="button" onClick={onGoToInbox} className="group inline-flex items-center gap-2 rounded-3xl bg-[#6D28D9] px-[22px] py-[13px] text-[14px] font-bold text-white shadow-md shadow-violet-900/10 transition-all duration-300 hover:-translate-y-1 hover:scale-[1.04] hover:bg-[#5B21B6] hover:shadow-xl hover:shadow-violet-600/30 active:translate-y-0 active:scale-95 cursor-pointer">
                  Ir a mi bandeja <ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1.5" />
                </button>
                <span className="inline-flex items-center gap-2 rounded-3xl bg-white/80 dark:bg-surface px-4 py-[11px] text-[13px] font-semibold text-[#4C1D95] dark:text-violet-200">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#F472B6]" />
                  {pending === 0 ? "Todo al día ✨" : `${pending} ${pending === 1 ? "pieza espera" : "piezas esperan"} por ti`}
                </span>
              </div>
            </div>

            <div className="@4xl:w-[340px] shrink-0 px-5 pb-5 @md:px-8 @md:pb-8 @4xl:p-0 @4xl:pr-8 flex items-center">
              <div className="w-full rounded-[24px] @md:rounded-[28px] bg-white dark:bg-surface p-5 @md:p-7 flex flex-col items-center gap-2 text-center">
                <div className="text-[40px] leading-none">💜</div>
                <div className="text-[40px] leading-none font-extrabold text-[#4C1D95] dark:text-violet-200">
                  {loaded ? stats.streak : "–"} {stats.streak === 1 ? "día" : "días"}
                </div>
                <div className="text-[13px] text-[#5B4B9A] dark:text-violet-300">seguidos publicando a tiempo</div>
                <div className="flex flex-wrap justify-center gap-1.5 pt-2" aria-label="Últimos días hábiles">
                  {stats.lastSeven.map((s, i) => (
                    <span key={s.d} title={`${s.d}${s.ok ? " · todo publicado" : ""}`} className={`w-3.5 h-3.5 rounded-full ${s.ok ? (i % 2 ? "bg-[#93C5FD]" : "bg-[#A78BFA]") : s.isToday ? "bg-[#E0E7FF] ring-2 ring-[#A78BFA]/50" : "bg-[#E0E7FF] dark:bg-violet-900"}`} />
                  ))}
                </div>
                <div className="text-[12px] font-bold text-[#7C3AED] dark:text-violet-300">
                  {stats.streak > 0 && stats.streak >= bestStreak ? "¡Tu mejor racha!" : `Tu mejor racha: ${bestStreak} ${bestStreak === 1 ? "día" : "días"}`}
                </div>
              </div>
            </div>
          </section>

          {/* ── Nómina (quemada) + semana y mensajes ── */}
          <section className="flex flex-col @5xl:flex-row gap-4 @md:gap-5">
            <div className="sd-in flex-1 min-w-0 rounded-3xl bg-surface p-5 @md:p-7 shadow-sm flex flex-col gap-4 @md:gap-[18px]" style={{ animationDelay: "200ms" }}>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-[15px] font-bold text-text-primary">Mi nómina</h2>
                  <p className="text-[12px] text-text-tertiary">Tu próximo pago se acerca 🙌</p>
                </div>
                <span className="shrink-0 whitespace-nowrap rounded-full bg-[#E0ECFF] dark:bg-blue-500/15 px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] dark:text-blue-300">{PAYROLL.cutLabel}</span>
              </div>
              <div className="flex flex-col @sm:flex-row @sm:items-center gap-4 @md:gap-5 rounded-[22px] bg-[#E0ECFF] dark:bg-blue-500/10 p-4 @md:p-[22px]">
                <div className="flex-1 flex flex-col gap-2.5">
                  <div className="text-[26px] @md:text-[30px] font-extrabold text-[#1E3A8A] dark:text-blue-100">{PAYROLL.next}</div>
                  <div className="h-3 rounded-md bg-white dark:bg-surface">
                    <div className="h-3 rounded-md bg-[#3B82F6]" style={{ width: `${payPct}%` }} />
                  </div>
                  <div className="text-[12px] font-medium text-[#1D4ED8] dark:text-blue-300">
                    Faltan {PAYROLL.daysLeft} días para tu pago · vas {PAYROLL.daysDone} de {PAYROLL.daysTotal} días
                  </div>
                </div>
                <div className="w-20 h-20 @md:w-24 @md:h-24 shrink-0 self-center rounded-full bg-white dark:bg-surface flex flex-col items-center justify-center">
                  <div className="text-[32px] leading-none font-extrabold text-[#1D4ED8] dark:text-blue-300">{PAYROLL.daysLeft}</div>
                  <div className="text-[12px] text-[#1D4ED8] dark:text-blue-300">días</div>
                </div>
              </div>
              <div className="text-[13px] font-bold text-text-secondary">Pagos recientes</div>
              {PAYROLL.recent.map((r) => (
                <div key={r.label} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="w-[38px] h-[38px] rounded-full bg-[#DFF7EC] dark:bg-emerald-500/15 text-[#047857] dark:text-emerald-300 flex items-center justify-center">
                    <Check className="w-4 h-4" />
                  </span>
                  <span className="flex-1 min-w-[110px] text-[14px] font-semibold text-text-primary">{r.label}</span>
                  <span className="text-[14px] font-bold text-text-primary">{r.amount}</span>
                  <span className="rounded-full bg-[#DFF7EC] dark:bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-[#047857] dark:text-emerald-300">Pagado</span>
                </div>
              ))}
            </div>

            <div className="@5xl:w-[420px] min-w-0 shrink-0 flex flex-col gap-4 @md:gap-5">
              <div className="sd-in rounded-3xl bg-surface p-4 @md:p-6 shadow-sm flex flex-col gap-3.5" style={{ animationDelay: "300ms" }}>
                <div>
                  <h2 className="text-[15px] font-bold text-text-primary">Tu semana</h2>
                  <p className="text-[12px] text-text-tertiary">Piezas publicadas de las que te dejaron</p>
                </div>
                <div className="flex gap-1.5 @md:gap-2">
                  {stats.week.map((w) => {
                    const full = w.total > 0 && w.published >= w.total;
                    const cls = w.isToday
                      ? "bg-[#EEF0FF] dark:bg-indigo-500/15 text-[#6366F1] dark:text-indigo-300 ring-2 ring-[#6366F1]"
                      : full
                      ? "bg-[#DFF7EC] dark:bg-emerald-500/20 text-[#047857] dark:text-emerald-300"
                      : !w.future && w.total > 0
                      ? "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300"
                      : "bg-surface-2 text-text-tertiary";
                    return (
                      <button type="button" key={w.d} title={w.d} onClick={onGoToInbox} className={`flex-1 min-w-0 h-14 @md:h-16 rounded-2xl @md:rounded-[18px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all duration-200 hover:-translate-y-1 hover:shadow-md active:scale-95 ${cls}`}>
                        <span className="text-[12px] font-bold">{w.letter}</span>
                        {w.future || w.total === 0 ? <span className="w-1.5 h-1.5 rounded-full bg-[#D7D7DC]" /> : <span className="text-[13px] font-bold tabular-nums">{w.published}/{w.total}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sd-in flex-1 rounded-3xl bg-[#EDE4FF] dark:bg-violet-500/10 p-4 @md:p-6 flex flex-col gap-3" style={{ animationDelay: "400ms" }}>
                <div className="flex items-center gap-2">
                  <span className="text-[18px]">💌</span>
                  <h2 className="text-[15px] font-bold text-[#5B21B6] dark:text-violet-300">Mensajes del equipo</h2>
                </div>
                {MESSAGES.map((m) => (
                  <div key={m.name} className="flex items-center gap-2.5 rounded-[18px] bg-white/80 dark:bg-surface p-3">
                    <span className="w-9 h-9 shrink-0 rounded-full ring-[1.5px] flex items-center justify-center text-[10px] font-bold" style={{ color: m.ring, backgroundColor: `${m.ring}22`, ["--tw-ring-color" as string]: m.ring }}>
                      {m.initials}
                    </span>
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
