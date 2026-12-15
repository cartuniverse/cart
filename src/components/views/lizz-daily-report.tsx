"use client";

// "Resumen semanal › Por día" — informe diario para dirección (exclusivo de Lizz).
// Presentación pura: los datos (logs de Lizz, piezas de diseño, adicionales y checks de
// publicación) los carga y sincroniza LizzWeeklyReport desde la base.

import { useMemo, useState } from "react";
import { ImageOff } from "lucide-react";
import type { ExtraContentItem, PublishCheck } from "@/lib/supabase";
import type { DailyCommunityLog, DailyDesignLog } from "@/lib/types";
import { buildPieces, extraCategory } from "@/components/social-publish-inbox";

type Proj = "Casa Luifer" | "Montana";
type ColType = "Historias" | "Feed" | "Testimonios" | "TikTok";

const COLUMNS: { type: ColType; perRow: number }[] = [
  { type: "Historias", perRow: 3 },
  { type: "Feed", perRow: 4 },
  { type: "Testimonios", perRow: 1 },
  { type: "TikTok", perRow: 1 },
];
const SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

type Card = { key: string; time: string; sort: string; title: string; brand: "CL" | "MT"; who: string; type: ColType; img?: string };

const timeOf = (isoStr?: string) =>
  isoStr ? new Date(isoStr).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit", hour12: false }) : "—";

/** Quita el prefijo de categoría para la mini tarjeta ("Historia de producto" → "de producto"). */
const shortTitle = (label: string) => label.replace(/^historias?\s+/i, "").trim() || label;

export function LizzDailyReport({
  days,
  dates,
  selected,
  onSelect,
  todayIso,
  logs,
  dayTotal,
  dayRef,
  designLogs,
  extras,
  checks,
}: {
  days: Date[];
  dates: string[];
  selected: string;
  onSelect: (iso: string) => void;
  todayIso: string;
  logs: Record<Proj, Record<string, DailyCommunityLog>>;
  dayTotal: (l?: DailyCommunityLog) => number;
  dayRef: Record<Proj, number>;
  designLogs: DailyDesignLog[];
  extras: ExtraContentItem[];
  checks: Record<string, PublishCheck>;
}) {
  const [filter, setFilter] = useState<"Todos" | ColType>("Todos");

  // Piezas publicadas del día: las de diseño que Lizz marcó + su contenido adicional de TikTok
  const cards = useMemo<Card[]>(() => {
    const out: Card[] = [];
    for (const p of buildPieces(designLogs, extras)) {
      const ck = checks[p.key];
      if (p.date !== selected || !ck?.published) continue;
      const type: ColType = /testimonio/i.test(p.label) ? "Testimonios" : p.category === "historias" ? "Historias" : "Feed";
      out.push({
        key: p.key,
        time: timeOf(ck.checkedAt),
        sort: ck.checkedAt,
        title: type === "Historias" ? shortTitle(p.label) : p.label,
        brand: p.brand,
        who: p.ownerName.split(" ")[0],
        type,
        img: p.urls[0],
      });
    }
    for (const x of extras) {
      if (x.date !== selected || x.role === "disenador_ai" || extraCategory(x.formatKey, x.formatLabel) !== "tiktok") continue;
      out.push({
        key: `extra|${x.id}`,
        time: timeOf(x.createdAt),
        sort: x.createdAt,
        title: x.formatLabel || "TikTok",
        brand: /montana/i.test(x.projectName) ? "MT" : "CL",
        who: x.ownerName.split(" ")[0],
        type: "TikTok",
        img: x.evidenceUrls[0],
      });
    }
    return out.sort((a, b) => a.sort.localeCompare(b.sort));
  }, [designLogs, extras, checks, selected]);

  const totals = (["Casa Luifer", "Montana"] as Proj[]).map((p) => ({ p, v: dayTotal(logs[p][selected]), ref: dayRef[p] }));
  const future = selected > todayIso;
  const cols = filter === "Todos" ? COLUMNS : COLUMNS.filter((c) => c.type === filter);

  return (
    <div className="flex flex-col gap-[18px]">
      {/* Selector de día */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {dates.map((d, i) => {
          const tot = dayTotal(logs["Casa Luifer"][d]) + dayTotal(logs.Montana[d]);
          const ok = tot >= (dayRef["Casa Luifer"] + dayRef.Montana) * 0.9;
          const on = d === selected;
          const isFuture = d > todayIso;
          return (
            <button
              key={d}
              type="button"
              onClick={() => onSelect(d)}
              className={`flex items-center gap-2.5 px-4 py-3 rounded-[18px] text-left cursor-pointer transition hover:-translate-y-0.5 ${
                on ? "bg-[#111113] dark:bg-white" : "bg-surface"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isFuture ? "bg-[#D4D4D8]" : ok ? "bg-[#10B981]" : "bg-[#F59E0B]"}`} />
              <span className={`flex-1 text-[14px] font-bold ${on ? "text-white dark:text-[#111113]" : "text-text-primary"}`}>
                {SHORT[days[i].getDay()]} {days[i].getDate()}
              </span>
              <span className={`text-[12px] font-semibold tabular-nums ${on ? "text-[#C7D2FE] dark:text-[#4F46E5]" : "text-text-tertiary"}`}>{tot} pzs</span>
            </button>
          );
        })}
      </div>

      {/* Totales del día por marca */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {totals.map(({ p, v, ref }) => {
          const mt = p === "Montana";
          const state = future ? "por publicar" : v >= ref ? "cumplida" : `faltan ${ref - v}`;
          return (
            <div key={p} className={`flex flex-col gap-1.5 p-[22px] rounded-[26px] ${mt ? "bg-[#DBEAFE] dark:bg-blue-500/15" : "bg-[#EFEAFB] dark:bg-[#7C5CD6]/15"}`}>
              <span className={`text-[13px] font-bold ${mt ? "text-[#1D4ED8] dark:text-blue-300" : "text-[#5E44B8] dark:text-[#C4B5FD]"}`}>{p}</span>
              <span className="text-[30px] font-extrabold text-text-primary leading-tight tabular-nums">
                {v} {v === 1 ? "pieza" : "piezas"}
              </span>
              <span className="text-[12px] text-text-secondary">
                Referencia diaria {ref} · {state}
              </span>
            </div>
          );
        })}
      </div>

      {/* Registro del día */}
      <div className="rounded-[24px] bg-surface p-6 flex flex-col gap-3 shadow-[0_4px_20px_rgba(17,17,19,0.04)]">
        <div>
          <h2 className="text-[15px] font-bold text-text-primary">Registro del día</h2>
          <p className="mt-1 text-[12px] text-text-tertiary">Publicaciones marcadas por Lizz</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(["Todos", ...COLUMNS.map((c) => c.type)] as const).map((o) => {
            const n = o === "Todos" ? cards.length : cards.filter((c) => c.type === o).length;
            const on = filter === o;
            return (
              <button
                key={o}
                type="button"
                onClick={() => setFilter(o)}
                className={`flex items-center gap-1.5 px-3 py-[7px] rounded-2xl text-[12px] font-semibold cursor-pointer transition ${
                  on ? "bg-[#111113] text-white dark:bg-white dark:text-[#111113]" : "bg-surface-2 text-text-secondary hover:text-text-primary"
                }`}
              >
                {o} <b className={`text-[11px] font-bold ${on ? "text-[#C7D2FE] dark:text-[#4F46E5]" : "text-text-tertiary"}`}>{n}</b>
              </button>
            );
          })}
        </div>

        {cards.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-text-tertiary">
            {future ? "Este día aún no llega." : "Aún no hay publicaciones marcadas este día."}
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {(["CL", "MT"] as const).map((brand) => (
          <div key={brand} className="min-w-0 rounded-[18px] border border-[var(--border)] p-3 flex flex-col gap-3">
            <div className="flex items-center gap-2 px-1">
              <h3 className="text-[14px] font-extrabold text-text-primary">{brand === "CL" ? "Casa Luifer" : "Montana"}</h3>
              <span className="rounded-lg bg-surface-2 px-[7px] py-px text-[11px] font-bold text-text-secondary">
                {cards.filter((x) => x.brand === brand && cols.some((c) => c.type === x.type)).length}
              </span>
            </div>
          <div className="flex flex-wrap gap-3 items-start">
            {cols.map((c) => {
              const items = cards.filter((x) => x.type === c.type && x.brand === brand);
              const n = filter === "Todos" ? Math.max(1, Math.min(c.perRow, items.length)) : undefined;
              return (
                <div key={c.type} className={`rounded-[18px] bg-surface-2 p-2.5 flex flex-col gap-2.5 ${filter === "Todos" ? "" : "flex-1"}`}>
                  <div className="flex items-center gap-1.5 px-1 py-0.5 text-[13px] font-extrabold text-text-primary">
                    {c.type}
                    <span className="rounded-lg bg-surface px-[7px] py-px text-[11px] font-bold text-text-secondary">{items.length}</span>
                  </div>
                  {items.length === 0 ? (
                    <span className="w-[100px] px-1 pb-1 text-[11px] text-text-tertiary">Sin piezas</span>
                  ) : (
                    <div
                      className={filter === "Todos" ? "grid gap-2" : "flex flex-wrap gap-2"}
                      style={n ? { gridTemplateColumns: `repeat(${n}, 100px)` } : undefined}
                    >
                      {items.map((p) => (
                        <div key={p.key} className="w-[100px] rounded-xl bg-surface p-1.5 flex flex-col gap-1">
                          {p.img ? (
                            <a href={p.img} target="_blank" rel="noreferrer" title="Ver captura">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={p.img} alt={p.title} className="block w-[88px] h-[88px] rounded-lg object-cover" />
                            </a>
                          ) : (
                            <div className="w-[88px] h-[88px] rounded-lg bg-surface-2 flex items-center justify-center text-text-tertiary">
                              <ImageOff className="w-4 h-4" />
                            </div>
                          )}
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-text-tertiary tabular-nums">{p.time}</span>
                            <span
                              className={`px-1.5 py-px rounded-lg text-[10px] font-bold ${
                                p.brand === "CL" ? "bg-[#E2D8F8] text-[#5E44B8]" : "bg-[#BFDBFE] text-[#1E40AF]"
                              }`}
                            >
                              {p.brand}
                            </span>
                          </div>
                          <span className="text-[11px] font-bold text-text-primary truncate" title={p.title}>
                            {p.title}
                          </span>
                          <span className="text-[10px] text-text-tertiary">{p.who}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
