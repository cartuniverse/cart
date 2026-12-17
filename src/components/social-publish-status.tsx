"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Loader2, RefreshCw } from "lucide-react";
import { getExtraContent, getPublishChecks, getWeeklyAllDesignLogs, type ExtraContentItem, type PublishCheck } from "@/lib/supabase";
import type { DailyDesignLog } from "@/lib/types";
import { buildPieces } from "@/components/social-publish-inbox";
import { formatDayLabel } from "@/lib/extra-content";

/** Solo lectura (director / admin): cuánto del contenido de diseño ya subió Lizz a redes. */
export function SocialPublishStatus({ weekDates }: { weekDates: string[] }) {
  const [logs, setLogs] = useState<DailyDesignLog[]>([]);
  const [extras, setExtras] = useState<ExtraContentItem[]>([]);
  const [checks, setChecks] = useState<Record<string, PublishCheck>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const weekKey = weekDates.join(",");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const dates = weekKey.split(",");
      const [l, e, c] = await Promise.all([getWeeklyAllDesignLogs(dates, { includeLate: true }), getExtraContent({ dates }), getPublishChecks(dates)]);
      setLogs(l);
      setExtras(e);
      setChecks(c);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el estado de publicación.");
    } finally {
      setLoading(false);
    }
  }, [weekKey]);

  useEffect(() => {
    load();
    const h = () => load();
    const onVisible = () => document.visibilityState === "visible" && load();
    window.addEventListener("publish_checks_updated", h);
    window.addEventListener("daily_log_updated", h);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("publish_checks_updated", h);
      window.removeEventListener("daily_log_updated", h);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const pieces = useMemo(() => buildPieces(logs, extras), [logs, extras]);
  const rows = weekDates.map((d) => {
    const list = pieces.filter((p) => p.date === d);
    const done = list.filter((p) => checks[p.key]?.published).length;
    return { d, total: list.length, done };
  });
  const total = rows.reduce((n, r) => n + r.total, 0);
  const done = rows.reduce((n, r) => n + r.done, 0);

  return (
    <section className="rounded-3xl bg-surface p-6 shadow-sm flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-bold text-text-primary leading-tight">Publicado en redes (Lizz)</h2>
          <p className="text-[12px] text-text-secondary mt-0.5">Piezas de Samuel y Miguel (plan + adicional) que Lizz ya marcó como subidas.</p>
        </div>
        <button type="button" onClick={load} disabled={loading} className="h-9 px-3 rounded-xl bg-surface-2 text-[12px] font-semibold text-text-primary flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} Actualizar
        </button>
      </div>
      {error && (
        <div role="alert" className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-4 py-3 text-[12px] font-semibold text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-px" /> {error}
        </div>
      )}
      <div className="text-[13px] text-text-secondary">
        <strong className="text-text-primary text-[20px] tabular-nums">{done}</strong> / {total} piezas subidas esta semana
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
        {rows.map((r) => {
          const complete = r.total > 0 && r.done === r.total;
          return (
            <div key={r.d} className="rounded-2xl bg-surface-2/60 p-3">
              <div className="text-[11.5px] font-bold text-text-primary">{formatDayLabel(r.d)}</div>
              <div className="flex items-center gap-1.5 mt-1.5">
                {complete && <Check className="w-4 h-4 text-emerald-500" />}
                <span className="text-[15px] font-bold text-text-primary tabular-nums">
                  {r.done}/{r.total}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-surface mt-2 overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${r.total ? (r.done / r.total) * 100 : 0}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
