"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock, ImageOff, Loader2 } from "lucide-react";
import {
  supabase,
  getEvidence,
  getExtraContent,
  getPublishChecks,
  getWeeklyAllDesignLogs,
  getWeeklyCommunityLogs,
  type EvidenceItem,
  type ExtraContentItem,
  type PublishCheck,
} from "@/lib/supabase";
import type { DailyCommunityLog, DailyDesignLog } from "@/lib/types";
import { buildPieces, type Piece } from "@/components/social-publish-inbox";
import { LizzDailyReport } from "@/components/views/lizz-daily-report";

type Proj = "Casa Luifer" | "Montana";
const PROJECTS: Proj[] = ["Casa Luifer", "Montana"];
const COLOR: Record<Proj, string> = { "Casa Luifer": "#B9A3EC", Montana: "#3B82F6" };

/** Formatos del informe, en el orden de la tabla, con su campo en el log y la meta semanal. */
const FORMATS: { label: string; cat: "Historias" | "Feed" | "TikTok"; field: keyof DailyCommunityLog; target: Record<Proj, number> }[] = [
  { label: "Historias video orgánico", cat: "Historias", field: "formatHistoriaOrganica", target: { "Casa Luifer": 7, Montana: 5 } },
  { label: "Historias de producto", cat: "Historias", field: "formatHistoriaProducto", target: { "Casa Luifer": 7, Montana: 5 } },
  { label: "Historias interactivas", cat: "Historias", field: "formatHistoriaInteractiva", target: { "Casa Luifer": 7, Montana: 5 } },
  { label: "Feed orgánico", cat: "Feed", field: "formatFeedOrganico", target: { "Casa Luifer": 12, Montana: 8 } },
  { label: "Feed creativo", cat: "Feed", field: "formatFeedCreativo", target: { "Casa Luifer": 9, Montana: 6 } },
  { label: "Testimonios", cat: "Feed", field: "formatVideoTestimonio", target: { "Casa Luifer": 7, Montana: 5 } },
  { label: "Carruseles", cat: "Feed", field: "formatCarrusel", target: { "Casa Luifer": 4, Montana: 3 } },
  { label: "Posts", cat: "Feed", field: "formatPost", target: { "Casa Luifer": 3, Montana: 2 } },
  { label: "TikTok", cat: "TikTok", field: "formatTiktok", target: { "Casa Luifer": 5, Montana: 5 } },
];
const WEEK_TARGET: Record<Proj, number> = {
  "Casa Luifer": FORMATS.reduce((n, f) => n + f.target["Casa Luifer"], 0),
  Montana: FORMATS.reduce((n, f) => n + f.target.Montana, 0),
};
const DAY_REF = (WEEK_TARGET["Casa Luifer"] + WEEK_TARGET.Montana) / 5;
/** Referencia diaria por marca (meta semanal / 5 días). */
const DAY_REF_BY: Record<Proj, number> = {
  "Casa Luifer": Math.round(WEEK_TARGET["Casa Luifer"] / 5),
  Montana: Math.round(WEEK_TARGET.Montana / 5),
};

type FormatPiece = { key: string; date: string; brand: "CL" | "MT"; title: string; who: string; img?: string; published: boolean };

/** Formato del informe al que corresponde una pieza de diseño, según su categoría y nombre en el plan. */
export function formatFieldOf(p: Piece): keyof DailyCommunityLog {
  const t = p.label.toLowerCase();
  if (/tiktok/.test(t)) return "formatTiktok";
  if (p.category === "historias") {
    if (/interactiva|encuesta|trivia|quiz/.test(t)) return "formatHistoriaInteractiva";
    // La "historia video orgánico" es un repost que hace Lizz: las historias de diseño van a producto
    return "formatHistoriaProducto";
  }
  if (/testimonio|review/.test(t)) return "formatVideoTestimonio";
  if (/carrusel/.test(t)) return "formatCarrusel";
  if (/\bpost\b/.test(t)) return "formatPost";
  if (/creativo|video|disney|yapping|reel/.test(t)) return "formatFeedCreativo";
  return "formatFeedOrganico";
}

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes"];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function mondayOf(d: Date) {
  const m = new Date(d);
  m.setHours(12, 0, 0, 0);
  const day = m.getDay();
  m.setDate(m.getDate() + (day === 0 ? -6 : 1 - day));
  return m;
}
const dayTotal = (l?: DailyCommunityLog) => FORMATS.reduce((n, f) => n + Number(l?.[f.field] ?? 0), 0);

function Ring({ pct, color, text }: { pct: number; color: string; text: string }) {
  const r = 43;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative w-24 h-24 shrink-0">
      <svg viewBox="0 0 96 96" className="w-24 h-24 -rotate-90">
        <circle cx="48" cy="48" r={r} fill="none" stroke="currentColor" strokeWidth="9.6" className="text-white dark:text-white/10" />
        <circle
          cx="48"
          cy="48"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="9.6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, pct / 100))}
          style={{ transition: "stroke-dashoffset 900ms cubic-bezier(.2,.8,.2,1)" }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[20px] font-extrabold" style={{ color: text }}>
        {pct}%
      </span>
    </div>
  );
}

function Pill({ done, target, future }: { done: number; target: number; future: boolean }) {
  const pct = target > 0 ? done / target : 1;
  const [bg, fg, label] =
    pct >= 1
      ? ["bg-[#EAF0FD] dark:bg-[#3B5BCC]/20", "text-[#3B5BCC]", "Cumplido"]
      : pct >= 0.75 || future
        ? ["bg-[#FFF3DC] dark:bg-amber-500/15", "text-[#B45309]", future && pct < 0.75 ? "En curso" : "Cerca"]
        : ["bg-[#FEE2E2] dark:bg-rose-500/15", "text-[#B91C1C]", "Atrasado"];
  return <span className={`px-2.5 py-1 rounded-[20px] text-[11px] font-semibold whitespace-nowrap ${bg} ${fg}`}>{label}</span>;
}

export function LizzWeeklyReport({ initialDate }: { initialDate: Date; checkerName?: string }) {
  const [monday, setMonday] = useState(() => mondayOf(initialDate));
  const [mode, setMode] = useState<"semana" | "dia">("semana");
  const [logs, setLogs] = useState<Record<Proj, Record<string, DailyCommunityLog>>>({ "Casa Luifer": {}, Montana: {} });
  const [designLogs, setDesignLogs] = useState<DailyDesignLog[]>([]);
  const [extras, setExtras] = useState<ExtraContentItem[]>([]);
  const [checks, setChecks] = useState<Record<string, PublishCheck>>({});
  const [cmEvidence, setCmEvidence] = useState<EvidenceItem[]>([]);
  const [openFormat, setOpenFormat] = useState<keyof DailyCommunityLog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const days = useMemo(
    () =>
      Array.from({ length: 5 }, (_, i) => {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        return d;
      }),
    [monday]
  );
  const dates = useMemo(() => days.map(iso), [days]);
  const todayIso = iso(new Date());
  const weekOpen = dates[4] >= todayIso; // la semana aún no termina

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cl, mt, dl, ex, ck, ev] = await Promise.all([
        getWeeklyCommunityLogs(dates, "Casa Luifer", "lizz", true),
        getWeeklyCommunityLogs(dates, "Montana", "lizz", true),
        getWeeklyAllDesignLogs(dates, { includeLate: true }),
        getExtraContent({ dates }),
        getPublishChecks(dates),
        getEvidence(dates, "valentina-c").catch(() => [] as EvidenceItem[]),
      ]);
      setLogs({ "Casa Luifer": cl, Montana: mt });
      setDesignLogs(dl);
      setExtras(ex.filter((x) => x.status !== "anulado"));
      setChecks(ck);
      setCmEvidence(ev);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar el informe.");
    } finally {
      setLoading(false);
    }
  }, [dates]);

  // Carga + sincronización en vivo (eventos de la app, Supabase Realtime y al volver a la pestaña)
  useEffect(() => {
    load();
    let t: ReturnType<typeof setTimeout> | null = null;
    const h = () => {
      if (t) clearTimeout(t);
      t = setTimeout(load, 400);
    };
    const onVisible = () => document.visibilityState === "visible" && h();
    window.addEventListener("daily_log_updated", h);
    window.addEventListener("publish_checks_updated", h);
    window.addEventListener("extra_content_updated", h);
    document.addEventListener("visibilitychange", onVisible);
    const channel = supabase
      ?.channel(`lizz-report-${dates[0]}-${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "daily_community_logs" }, h)
      .on("postgres_changes", { event: "*", schema: "public", table: "daily_design_logs" }, h)
      .on("postgres_changes", { event: "*", schema: "public", table: "extra_content_logs" }, h)
      .on("postgres_changes", { event: "*", schema: "public", table: "social_publish_checks" }, h)
      .subscribe();
    return () => {
      if (t) clearTimeout(t);
      window.removeEventListener("daily_log_updated", h);
      window.removeEventListener("publish_checks_updated", h);
      window.removeEventListener("extra_content_updated", h);
      document.removeEventListener("visibilitychange", onVisible);
      if (channel) supabase?.removeChannel(channel);
    };
  }, [load, dates]);

  // Día elegido en "Por día": hoy si cae en la semana, si no el lunes
  const [selectedDay, setSelectedDay] = useState(() => iso(new Date()));
  const dayIso = dates.includes(selectedDay) ? selectedDay : dates.includes(todayIso) ? todayIso : dates[0];
  const dayIdx = dates.indexOf(dayIso);

  const fmtTotal = (p: Proj, field: keyof DailyCommunityLog) => dates.reduce((n, d) => n + Number(logs[p][d]?.[field] ?? 0), 0);
  const brandTotal = (p: Proj) => dates.reduce((n, d) => n + dayTotal(logs[p][d]), 0);

  // Piezas gráficas de la semana agrupadas por formato del informe (para abrir una fila de la tabla)
  const piecesByFormat = useMemo(() => {
    const out: Partial<Record<keyof DailyCommunityLog, FormatPiece[]>> = {};
    const push = (field: keyof DailyCommunityLog, p: FormatPiece) => (out[field] ??= []).push(p);
    for (const p of buildPieces(designLogs, extras)) {
      push(formatFieldOf(p), {
        key: p.key,
        date: p.date,
        brand: p.brand,
        title: p.label,
        who: p.ownerName.split(" ")[0],
        img: p.urls[0],
        published: !!checks[p.key]?.published,
      });
    }
    // TikTok: capturas que sube Lizz
    for (const e of cmEvidence) {
      if (e.formatKey !== "tiktok") continue;
      push("formatTiktok", {
        key: `ev|${e.id}`,
        date: e.date,
        brand: /montana/i.test(e.projectName) ? "MT" : "CL",
        title: "TikTok",
        who: "Lizz",
        img: e.url,
        published: true,
      });
    }
    for (const list of Object.values(out)) list?.sort((a, b) => a.date.localeCompare(b.date));
    return out;
  }, [designLogs, extras, checks, cmEvidence]);

  const sameMonth = days[0].getMonth() === days[4].getMonth();
  const title = sameMonth
    ? `Semana del ${days[0].getDate()} al ${days[4].getDate()} de ${MONTHS[days[4].getMonth()]}`
    : `Semana del ${days[0].getDate()} de ${MONTHS[days[0].getMonth()]} al ${days[4].getDate()} de ${MONTHS[days[4].getMonth()]}`;
  const shortWeek = `Semana ${days[0].getDate()}–${days[4].getDate()} ${MONTHS[days[4].getMonth()].slice(0, 3)}`;
  const shiftWeek = (n: number) =>
    setMonday((m) => {
      const d = new Date(m);
      d.setDate(m.getDate() + 7 * n);
      return d;
    });

  const maxDay = Math.max(1, ...dates.flatMap((d) => PROJECTS.map((p) => dayTotal(logs[p][d]))));
  const card = "w-full rounded-[24px] bg-surface p-6 shadow-[0_4px_20px_rgba(17,17,19,0.04)]";

  return (
    <div className="flex flex-col gap-[18px]">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="flex-1 min-w-[260px] text-[26px] font-extrabold text-text-primary">
          {mode === "dia" ? `${DAYS[dayIdx]} ${days[dayIdx].getDate()} de ${MONTHS[days[dayIdx].getMonth()]}` : title}
        </h1>
        {loading && <Loader2 className="w-4 h-4 animate-spin text-text-tertiary" />}
        <div className="flex gap-1 p-1 rounded-[22px] bg-surface">
          {(["semana", "dia"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`px-4 py-2 rounded-[18px] text-[13px] font-semibold cursor-pointer transition ${
                mode === m ? "bg-[#D9CCF7] text-[#3F2A88]" : "text-text-secondary hover:text-text-primary"
              }`}
            >
              {m === "semana" ? "Semana" : "Por día"}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 px-1.5 py-1 rounded-[20px] bg-surface">
          <button type="button" onClick={() => shiftWeek(-1)} aria-label="Semana anterior" className="w-7 h-7 rounded-full flex items-center justify-center text-text-secondary hover:bg-surface-2 cursor-pointer">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-1 text-[12px] font-semibold text-text-primary whitespace-nowrap">{shortWeek}</span>
          <button
            type="button"
            onClick={() => shiftWeek(1)}
            disabled={weekOpen}
            aria-label="Semana siguiente"
            className="w-7 h-7 rounded-full flex items-center justify-center text-text-secondary hover:bg-surface-2 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl bg-[#FEE2E2] dark:bg-rose-500/15 px-4 py-3 text-[12px] font-semibold text-[#B91C1C] dark:text-rose-300">
          {error}
        </div>
      )}

      {mode === "dia" ? (
        <LizzDailyReport
          days={days}
          dates={dates}
          selected={dayIso}
          onSelect={setSelectedDay}
          todayIso={todayIso}
          logs={logs}
          dayTotal={dayTotal}
          dayRef={DAY_REF_BY}
          designLogs={designLogs}
          extras={extras}
          checks={checks}
        />
      ) : (
      <>
      {/* Totales por marca */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {PROJECTS.map((p) => {
          const done = brandTotal(p);
          const target = WEEK_TARGET[p];
          const pct = Math.min(100, Math.round((done / target) * 100));
          const missing = Math.max(0, target - done);
          const mt = p === "Montana";
          return (
            <div
              key={p}
              className={`sd-kpi flex items-center gap-[18px] p-[22px] rounded-[26px] ${mt ? "bg-[#DBEAFE] dark:bg-blue-500/15" : "bg-[#EFEAFB] dark:bg-[#7C5CD6]/15"}`}
            >
              <Ring pct={pct} color={COLOR[p]} text={mt ? "#1D4ED8" : "#5E44B8"} />
              <div className="flex flex-col gap-1 min-w-0">
                <span className={`text-[13px] font-bold ${mt ? "text-[#1D4ED8] dark:text-blue-300" : "text-[#5E44B8] dark:text-[#C4B5FD]"}`}>{p}</span>
                <span className="text-[30px] font-extrabold text-text-primary leading-tight tabular-nums">
                  {done} de {target}
                </span>
                <span className="text-[12px] text-text-secondary">
                  {missing === 0 ? "Meta semanal cumplida 🎉" : `${weekOpen ? "Faltan" : "Faltaron"} ${missing} ${missing === 1 ? "pieza" : "piezas"}`}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Publicación por día */}
      <div className={`${card} flex flex-col gap-[18px]`}>
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-bold text-text-primary">Publicación por día</h2>
          <div className="flex items-center gap-3">
            {PROJECTS.map((p) => (
              <span key={p} className="flex items-center gap-1.5 text-[12px] text-text-secondary">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: COLOR[p] }} />
                {p}
              </span>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {dates.map((d, i) => {
            const vals = PROJECTS.map((p) => dayTotal(logs[p][d]));
            const tot = vals[0] + vals[1];
            const future = d > todayIso;
            const ok = tot >= DAY_REF * 0.9;
            return (
              <div key={d} className={`rounded-[20px] bg-surface-2 p-4 flex flex-col gap-3 ${future ? "opacity-50" : ""}`}>
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-bold text-text-primary">
                    {DAYS[i]} {days[i].getDate()}
                  </span>
                  <span className="text-[12px] font-bold text-text-secondary tabular-nums">{tot} pzs</span>
                </div>
                <div className="h-[130px] flex items-end justify-center gap-2.5">
                  {vals.map((v, k) => (
                    <div key={k} className="flex flex-col items-center justify-end gap-1">
                      <span className="text-[12px] font-extrabold text-text-primary tabular-nums">{v}</span>
                      <div
                        className="w-[34px] rounded-xl transition-all duration-700"
                        style={{ height: `${Math.max(4, (v / maxDay) * 104)}px`, background: COLOR[PROJECTS[k]] }}
                        title={`${PROJECTS[k]}: ${v}`}
                      />
                    </div>
                  ))}
                </div>
                {future ? (
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-text-tertiary">
                    <Clock className="w-[13px] h-[13px]" /> Por publicar
                  </span>
                ) : ok ? (
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#3B5BCC]">
                    <CheckCircle2 className="w-[13px] h-[13px]" /> Meta del día cumplida
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#B45309]">
                    <AlertCircle className="w-[13px] h-[13px]" /> Por debajo de la referencia
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Cumplimiento por formato (semana) o detalle por día */}
      <div className={`${card} flex flex-col gap-2.5`}>
        <h2 className="text-[15px] font-bold text-text-primary">{mode === "semana" ? "Cumplimiento por formato" : "Detalle por día y formato"}</h2>
        <div className="overflow-x-auto">
          {mode === "semana" ? (
            <table className="w-full min-w-[820px] text-left">
              <thead>
                <tr className="bg-surface-2 text-[11px] font-semibold text-text-secondary">
                  <th className="h-9 px-5 font-semibold">Formato</th>
                  <th className="w-[120px] font-semibold">Categoría</th>
                  <th className="w-[200px] font-semibold">Casa Luifer</th>
                  <th className="w-[120px] font-semibold">Estado CL</th>
                  <th className="w-[200px] font-semibold">Montana</th>
                  <th className="w-[120px] font-semibold">Estado MT</th>
                </tr>
              </thead>
              <tbody>
                {FORMATS.map((f) => {
                  const open = openFormat === f.field;
                  const fp = piecesByFormat[f.field] ?? [];
                  return [
                  <tr
                    key={f.label}
                    onClick={() => setOpenFormat(open ? null : f.field)}
                    aria-expanded={open}
                    title="Ver las piezas gráficas de este formato"
                    className={`h-[46px] border-b border-[#ECECEF] dark:border-white/10 cursor-pointer transition ${open ? "bg-surface-2" : "hover:bg-surface-2/50"}`}
                  >
                    <td className="px-5 text-[13px] font-semibold text-text-primary whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <ChevronDown className={`w-3.5 h-3.5 text-text-tertiary transition-transform ${open ? "" : "-rotate-90"}`} />
                        {f.label}
                        <span className="rounded-md bg-surface-2 px-1.5 text-[10.5px] font-bold text-text-tertiary tabular-nums">{fp.length}</span>
                      </span>
                    </td>
                    <td className="text-[13px] text-text-secondary">{f.cat}</td>
                    {PROJECTS.map((p) => {
                      const v = fmtTotal(p, f.field);
                      const t = f.target[p];
                      return [
                        <td key={`${p}-v`}>
                          <div className="flex items-center gap-2">
                            <div className="w-[110px] h-2 rounded bg-surface-2 overflow-hidden">
                              <div className="h-full rounded transition-all duration-700" style={{ width: `${Math.min(100, (v / t) * 100)}%`, background: COLOR[p] }} />
                            </div>
                            <span className="text-[13px] font-bold text-text-primary tabular-nums">
                              {v}/{t}
                            </span>
                          </div>
                        </td>,
                        <td key={`${p}-s`}>
                          <Pill done={v} target={t} future={weekOpen} />
                        </td>,
                      ];
                    })}
                  </tr>,
                  open && (
                    <tr key={`${f.label}-pieces`} className="border-b border-[#ECECEF] dark:border-white/10">
                      <td colSpan={6} className="p-4 bg-surface-2/40">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          {(["CL", "MT"] as const).map((b) => {
                            const list = fp.filter((x) => x.brand === b);
                            return (
                              <div key={b} className="min-w-0 rounded-[18px] border border-[var(--border)] bg-surface p-3 flex flex-col gap-2.5">
                                <div className="flex items-center gap-2 px-1">
                                  <span className="text-[13px] font-extrabold text-text-primary">{b === "CL" ? "Casa Luifer" : "Montana"}</span>
                                  <span className="rounded-lg bg-surface-2 px-[7px] py-px text-[11px] font-bold text-text-secondary">{list.length}</span>
                                </div>
                                {list.length === 0 ? (
                                  <span className="px-1 pb-1 text-[12px] text-text-tertiary">Sin piezas gráficas esta semana.</span>
                                ) : (
                                  <div className="flex flex-wrap gap-2">
                                    {list.map((x) => {
                                      const di = dates.indexOf(x.date);
                                      return (
                                        <div key={x.key} className="w-[100px] rounded-xl bg-surface-2 p-1.5 flex flex-col gap-1">
                                          {x.img ? (
                                            <a href={x.img} target="_blank" rel="noreferrer" title="Ver captura" onClick={(e) => e.stopPropagation()}>
                                              {/* eslint-disable-next-line @next/next/no-img-element */}
                                              <img src={x.img} alt={x.title} className="block w-[88px] h-[88px] rounded-lg object-cover" />
                                            </a>
                                          ) : (
                                            <div className="w-[88px] h-[88px] rounded-lg bg-surface flex items-center justify-center text-text-tertiary">
                                              <ImageOff className="w-4 h-4" />
                                            </div>
                                          )}
                                          <div className="flex items-center justify-between">
                                            <span className="text-[10px] font-bold text-text-tertiary">
                                              {di >= 0 ? `${DAYS[di].slice(0, 3)} ${days[di].getDate()}` : x.date}
                                            </span>
                                            {x.published ? (
                                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" aria-label="Subida a redes" />
                                            ) : (
                                              <Clock className="w-3.5 h-3.5 text-text-tertiary" aria-label="Sin subir" />
                                            )}
                                          </div>
                                          <span className="text-[11px] font-bold text-text-primary truncate" title={x.title}>
                                            {x.title}
                                          </span>
                                          <span className="text-[10px] text-text-tertiary">{x.who}</span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  ),
                  ];
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full min-w-[820px] text-left">
              <thead>
                <tr className="bg-surface-2 text-[11px] font-semibold text-text-secondary">
                  <th className="h-9 px-5 font-semibold">Formato</th>
                  {days.map((d, i) => (
                    <th key={i} className="text-center font-semibold">
                      {DAYS[i].slice(0, 3)} {d.getDate()}
                    </th>
                  ))}
                  <th className="text-center font-semibold">Semana</th>
                </tr>
              </thead>
              <tbody>
                {FORMATS.map((f) => (
                  <tr key={f.label} className="h-[46px] border-b border-[#ECECEF] dark:border-white/10 hover:bg-surface-2/50 transition">
                    <td className="px-5 text-[13px] font-semibold text-text-primary whitespace-nowrap">{f.label}</td>
                    {dates.map((d) => (
                      <td key={d} className="text-center">
                        <div className="inline-flex gap-1.5 text-[12px] font-bold tabular-nums">
                          {PROJECTS.map((p) => {
                            const v = Number(logs[p][d]?.[f.field] ?? 0);
                            return (
                              <span key={p} className={`min-w-6 px-1.5 py-0.5 rounded-md ${v ? "text-white" : "text-text-tertiary bg-surface-2"}`} style={v ? { background: COLOR[p] } : undefined} title={p}>
                                {v}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                    ))}
                    <td className="text-center text-[13px] font-bold text-text-primary tabular-nums">
                      {fmtTotal("Casa Luifer", f.field)} · {fmtTotal("Montana", f.field)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Contenido adicional */}
      <div className="grid grid-cols-1 gap-5 items-start">
        <div className={`${card} flex flex-col gap-3`}>
          <div className="flex flex-col gap-1">
            <h2 className="text-[15px] font-bold text-text-primary">Contenido adicional</h2>
            <span className="text-[12px] text-text-tertiary">No suma a la meta · se reporta aparte</span>
          </div>
          {extras.length === 0 ? (
            <p className="text-[12px] text-text-tertiary py-3">Sin contenido adicional esta semana.</p>
          ) : (
            <div className="flex flex-col gap-2.5 max-h-[320px] overflow-y-auto">
              {extras.map((x) => (
                <div key={x.id} className="flex items-center gap-2.5 p-3 rounded-2xl bg-surface-2">
                  <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <span className="text-[13px] font-bold text-text-primary truncate">
                      {x.formatLabel} · {/montana/i.test(x.projectName) ? "MT" : "CL"}
                    </span>
                    <span className="text-[11px] text-text-tertiary truncate" title={x.description}>
                      {x.ownerName}
                      {x.description ? ` · ${x.description}` : ""}
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-[20px] bg-[#EFEAFB] dark:bg-[#7C5CD6]/20 text-[11px] font-semibold text-[#7C5CD6]">x{x.quantity}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      </>
      )}
    </div>
  );
}
