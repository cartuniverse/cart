"use client";

/**
 * Admin · Gestor de facturación (SPEC-gestor-facturacion.md).
 * Reemplaza el Excel CUMPLIMIENTO: lee el contador de Lizz (marca × formato × semana),
 * aplica la regla "la fila más baja manda" y registra la decisión del cliente.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
  CircleAlert,
  CircleDot,
  Clapperboard,
  History,
  ImageOff,
  LayoutGrid,
  Loader2,
  Lock,
  Music,
  Receipt,
  Settings2,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  supabase,
  getEvidence,
  getExtraContent,
  getPublishChecks,
  getWeeklyAllDesignLogs,
  getWeeklyCommunityLogs,
} from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { AnimatePresence, motion, type Variants } from "motion/react";
import { createPortal } from "react-dom";
import { buildPieces } from "@/components/social-publish-inbox";
import { formatFieldOf } from "@/components/views/lizz-weekly-report";
import {
  DEFAULT_CONFIG,
  GROUPS,
  HIST_DECISIONS,
  MONTHLY,
  PENDING_MAP_ROWS,
  ROWS,
  blocksOf,
  buildWeeks,
  calcRows,
  fmtRatio,
  getBillingDecisions,
  loadConfig,
  saveBillingDecision,
  saveConfig,
  verdictOf,
  type BillingConfig,
  type BillingDecision,
  type BrandName,
  type CalcRow,
  type GroupName,
  type LiveLogs,
  type LizzField,
} from "@/lib/billing";

const MT = { dot: "#3B82F6", bg: "bg-[#DBEAFE] dark:bg-blue-500/20", fg: "text-[#1D4ED8] dark:text-blue-300" };
const CL = { dot: "#8B5CF6", bg: "bg-[#EDE7FB] dark:bg-violet-500/20", fg: "text-[#5E44B8] dark:text-violet-300" };
const LOW = "!bg-[#FFEDD5] !text-[#C2410C] dark:!bg-orange-500/20 dark:!text-orange-300";
const GROUP_ICON: Record<GroupName, typeof CircleDot> = {
  Historias: CircleDot,
  "Videos y feed": Clapperboard,
  "Carruseles y post": LayoutGrid,
  TikTok: Music,
};
const LIST: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.07 } } };
const ITEM: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 260, damping: 26 } },
};
const EXPAND = {
  initial: { height: 0, opacity: 0 },
  animate: { height: "auto", opacity: 1, transition: { height: { type: "spring", stiffness: 300, damping: 32 }, opacity: { duration: 0.2 } } },
  exit: { height: 0, opacity: 0, transition: { duration: 0.18 } },
} as const;
/** Número que "salta" al cambiar de valor. */
function Pop({ v, className }: { v: React.ReactNode; className?: string }) {
  return (
    <motion.span key={String(v)} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 420, damping: 18 }} className={`inline-block ${className ?? ""}`}>
      {v}
    </motion.span>
  );
}
const GRID = "grid grid-cols-[minmax(0,1fr)_110px_110px_70px_140px_28px] gap-3 items-center";

const LIZZ_FIELDS: { value: LizzField | "none"; label: string }[] = [
  { value: "none", label: "Sin mapear (solo histórico)" },
  { value: "formatHistoriaOrganica", label: "Historias · Video orgánico" },
  { value: "formatHistoriaProducto", label: "Historias · Producto" },
  { value: "formatHistoriaInteractiva", label: "Historias · Interactivas" },
  { value: "formatFeedOrganico", label: "Feed · Video orgánico" },
  { value: "formatFeedCreativo", label: "Feed · Video creativo" },
  { value: "formatVideoTestimonio", label: "Feed · Testimonios" },
  { value: "formatCarrusel", label: "Feed · Carruseles" },
  { value: "formatPost", label: "Feed · Post imagen" },
];

type Evidence = { key: string; brand: BrandName; field: LizzField; img: string };

const timeFmt = (d: Date) => d.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" });
const dateTimeFmt = (s: string) =>
  s ? new Date(s).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "Excel";

export function AdminBillingView({ profile, readOnly = false }: { profile: Profile; readOnly?: boolean }) {
  const weeks = useMemo(() => buildWeeks(), []);
  const liveWeeks = useMemo(() => weeks.filter((w) => !w.historical), [weeks]);
  const todayIso = useMemo(() => new Date().toLocaleDateString("en-CA"), []);

  const [cfg, setCfg] = useState<BillingConfig>(DEFAULT_CONFIG);
  useEffect(() => setCfg(loadConfig()), []);
  const updateCfg = (patch: Partial<BillingConfig>) =>
    setCfg((c) => {
      const n = { ...c, ...patch };
      saveConfig(n);
      return n;
    });

  const [live, setLive] = useState<LiveLogs>({});
  const [decisions, setDecisions] = useState<BillingDecision[]>([]);
  const [localMode, setLocalMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncedAt, setSyncedAt] = useState<Date | null>(null);

  // Contador de Lizz para las semanas en vivo + historial de decisiones
  const load = useCallback(async () => {
    setError(null);
    try {
      const [logs, dec] = await Promise.all([
        Promise.all(
          liveWeeks.map(async (w) => {
            // Desde la regla de las 6 p. m., lo atrasado se entrega y publica el mismo día: contador y capturas van por fecha.
            const [cl, mt] = await Promise.all([
              getWeeklyCommunityLogs(w.dates, "Casa Luifer", "lizz", true),
              getWeeklyCommunityLogs(w.dates, "Montana", "lizz", true),
            ]);
            return [w.id, { "Casa Luifer": cl, Montana: mt }] as const;
          })
        ),
        getBillingDecisions(),
      ]);
      setLive(Object.fromEntries(logs) as LiveLogs);
      setDecisions(dec.items);
      setLocalMode(dec.local);
      setSyncedAt(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar el conteo de Lizz.");
    } finally {
      setLoading(false);
    }
  }, [liveWeeks]);

  useEffect(() => {
    load();
    let t: ReturnType<typeof setTimeout> | null = null;
    const h = () => {
      if (t) clearTimeout(t);
      t = setTimeout(load, 400);
    };
    const onVisible = () => document.visibilityState === "visible" && h();
    window.addEventListener("daily_log_updated", h);
    document.addEventListener("visibilitychange", onVisible);
    const channel = supabase
      ?.channel(`billing-${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "daily_community_logs" }, h)
      .on("postgres_changes", { event: "*", schema: "public", table: "billing_decisions" }, h)
      .subscribe();
    return () => {
      if (t) clearTimeout(t);
      window.removeEventListener("daily_log_updated", h);
      document.removeEventListener("visibilitychange", onVisible);
      if (channel) supabase?.removeChannel(channel);
    };
  }, [load]);

  /* ---------------- Reglas ---------------- */
  const rows = useMemo(() => calcRows(weeks, live, cfg), [weeks, live, cfg]);
  const blocks = useMemo(() => blocksOf(rows, cfg), [rows, cfg]);
  const blockNames = Object.keys(blocks);
  const verdicts = useMemo(
    () => Object.fromEntries(Object.entries(blocks).map(([b, rs]) => [b, verdictOf(rs)])),
    [blocks]
  );
  const lowIds = new Set(Object.values(verdicts).map((v) => v.low?.id).filter(Boolean) as string[]);

  const allDecisions = useMemo(() => [...HIST_DECISIONS, ...decisions], [decisions]);
  /** Semanas facturadas para un alcance ("conjunta" factura todos los bloques). */
  const billedFor = useCallback(
    (scope: string) =>
      new Set(
        allDecisions
          .filter((d) => d.decision === "facturar" && (d.scope === "conjunta" || d.scope === scope))
          .map((d) => d.weekId)
      ),
    [allDecisions]
  );

  const joint = cfg.billingMode === "conjunta";
  const [tab, setTab] = useState<string>("Montana");
  const activeTab = blockNames.includes(tab) ? tab : blockNames[0];
  // Alcance de la franja y del botón: conjunta = mínimo entre bloques; por marca = bloque de la pestaña
  const scope = joint ? "conjunta" : activeTab;
  const scopeFact = joint ? Math.min(...Object.values(verdicts).map((v) => v.fact)) : verdicts[activeTab]?.fact ?? 0;
  const scopeBilled = billedFor(scope);
  const weekState = (i: number) => (scopeBilled.has(weeks[i].id) ? "f" : i < scopeFact ? "r" : "b");
  const nextBillable = weeks.findIndex((w, i) => i < scopeFact && !scopeBilled.has(w.id));

  /* ---------------- Semana seleccionada y evidencia ---------------- */
  const [selWeek, setSelWeek] = useState(2); // 4 – 10 oct
  const [openGroup, setOpenGroup] = useState<GroupName | null>("Historias");
  const [openSub, setOpenSub] = useState<string | null>(null);
  const sel = weeks[selWeek];
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [evLoading, setEvLoading] = useState(false);

  useEffect(() => {
    if (!sel) {
      setEvidence([]);
      return;
    }
    let alive = true;
    setEvLoading(true);
    (async () => {
      try {
        // Evidencia = piezas entregadas en la semana (incluye el contenido atrasado, que cuenta el día que se entrega).
        const inWeek = new Set(sel.evDates);
        const [dl, ex, ck, ev] = await Promise.all([
          getWeeklyAllDesignLogs(sel.evDates, { includeLate: true }),
          getExtraContent({ dates: sel.evDates }).catch(() => []),
          getPublishChecks(sel.evDates),
          getEvidence(sel.evDates, "valentina-c").catch(() => []),
        ]);
        const out: Evidence[] = [];
        // Piezas del plan marcadas como publicadas (los extras no suman ni son evidencia de facturación)
        for (const p of buildPieces(dl, ex)) {
          const c = ck[p.key];
          if (p.type !== "plan" || !c?.published || !p.urls[0] || !inWeek.has(p.date)) continue;
          out.push({ key: p.key, brand: p.brand === "MT" ? "Montana" : "Casa Luifer", field: formatFieldOf(p), img: p.urls[0] });
        }
        for (const e of ev) {
          if (e.formatKey !== "tiktok" || !e.url || !inWeek.has(e.date)) continue;
          out.push({ key: `ev|${e.id}`, brand: /montana/i.test(e.projectName) ? "Montana" : "Casa Luifer", field: "formatTiktok", img: e.url });
        }
        if (alive) setEvidence(out);
      } catch {
        if (alive) setEvidence([]);
      } finally {
        if (alive) setEvLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [sel]);

  const fieldOfRow = (r: CalcRow): LizzField | null =>
    r.field ?? (cfg.mapping[r.id] && cfg.mapping[r.id] !== "none" ? (cfg.mapping[r.id] as LizzField) : null);
  const evidenceOf = (r: CalcRow | undefined) => {
    if (!r) return [];
    const f = fieldOfRow(r);
    return f ? evidence.filter((e) => e.brand === r.brand && e.field === f) : [];
  };

  /* ---------------- Registrar decisión ---------------- */
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 2800);
  };
  const decide = async (decision: "facturar" | "no_facturar") => {
    if (nextBillable < 0 && decision === "facturar") return flash("No hay semanas listas para facturar.");
    const wk = weeks[nextBillable >= 0 ? nextBillable : Math.min(scopeFact, weeks.length - 1)];
    if (decision === "facturar" && scopeBilled.has(wk.id)) return flash("Esa semana ya está facturada.");
    setBusy(true);
    try {
      const d = await saveBillingDecision(
        { weekId: wk.id, scope, decision, decidedBy: profile.name || profile.email || "Administrador" },
        localMode
      );
      setDecisions((xs) => [...xs, d]);
      flash(decision === "facturar" ? `Semana ${wk.label} registrada como facturada` : `Registrado: no facturar aún (${wk.label})`);
    } catch (e) {
      flash(e instanceof Error ? e.message : "No se pudo registrar la decisión.");
      load();
    } finally {
      setBusy(false);
    }
  };

  const [showCfg, setShowCfg] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center text-text-tertiary gap-2">
        <Loader2 className="w-5 h-5 animate-spin" /> Cargando conteo de Lizz…
      </div>
    );
  }

  /* ---------------- Formatos de la semana ---------------- */
  const visibleRows = rows.filter((r) => r.group !== null);
  const brandRows = (brand: BrandName) => visibleRows.filter((r) => r.brand === brand);
  const minOf = (rs: CalcRow[]) => rs.filter((r) => r.ratio !== null).reduce<CalcRow | null>((m, r) => (!m || (r.ratio ?? 0) < (m.ratio ?? 0) ? r : m), null);
  let totMT = 0;
  let totCL = 0;
  const curIdx = weeks.findIndex((w) => w.dates.includes(todayIso));
  const cur = curIdx >= 0 ? weeks[curIdx] : null;
  const dayNum = cur ? cur.dates.indexOf(todayIso) + 1 : 0;
  const lastClosed = [...weeks].reverse().find((w) => w.historical || w.dates[4] < todayIso);
  const alerts = rows.flatMap((r) => r.alerts.map((a) => `${r.name} (${r.brand}): ${a}`));
  const avatar = rows.find((r) => r.avatar)!;

  const v = verdicts[activeTab];
  const billedCount = billedFor(joint ? "conjunta" : activeTab).size;
  const rawPend = v.fact - billedCount;
  const pend = Math.max(0, rawPend);
  const can = pend > 0 && (joint ? nextBillable >= 0 : true);
  const tiles = blocks[activeTab].filter((r) => r.counted).sort((a, b) => (a.ratio ?? 0) - (b.ratio ?? 0));
  const maxRatio = Math.max(1, ...tiles.map((r) => r.ratio ?? 0));

  return (
    <div className="flex-1 min-w-0 overflow-y-auto">
      {/* Header */}
      <motion.header initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="bg-surface border-b border-border px-7 py-5 flex items-center gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 grid place-items-center">
          <Receipt className="w-4 h-4" />
        </div>
        <div className="flex-1">
          <h1 className="text-[19px] font-bold text-text-primary flex items-center gap-2">
            Gestor de facturación
            {lastClosed && (
              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 rounded-[10px] px-2 py-0.5">
                Corte {lastClosed.label}
              </span>
            )}
          </h1>
          <p className="text-[13px] text-text-tertiary mt-0.5">
            Sincronizado con el conteo de Lizz{syncedAt ? ` · hoy ${timeFmt(syncedAt)}` : ""}
          </p>
        </div>
        {cur && (
          <motion.button
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              setSelWeek(curIdx);
              setOpenGroup("Historias");
            }}
            title="Ver la semana actual en Formatos de la semana"
            className={`flex items-center gap-2.5 px-3.5 py-2 rounded-xl border border-[#93C5FD] dark:border-blue-500/40 ${MT.bg} ${MT.fg} hover:shadow-md transition-shadow cursor-pointer`}
          >
            <span className="relative flex w-2.5 h-2.5">
              <span className="absolute inline-flex h-full w-full rounded-full bg-[#3B82F6] opacity-60 animate-ping" />
              <span className="relative inline-flex w-2.5 h-2.5 rounded-full bg-[#3B82F6]" />
            </span>
            <span className="text-left leading-tight">
              <span className="block text-[10px] font-bold uppercase tracking-wider opacity-70">Semana actual · S{cur.num}</span>
              <span className="block text-[13px] font-extrabold">{cur.label}</span>
            </span>
            <span className="flex gap-0.5 ml-1" title={`Día ${dayNum} de 5`}>
              {cur.dates.map((d, i) => (
                <motion.i
                  key={d}
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ delay: 0.3 + i * 0.06 }}
                  className={`block w-1.5 h-4 rounded-full origin-bottom ${i < dayNum ? "bg-[#3B82F6]" : "bg-[#3B82F6]/25"}`}
                />
              ))}
            </span>
          </motion.button>
        )}
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-surface-2 border border-border text-[13px] font-semibold text-text-primary">
          <Calendar className="w-4 h-4" /> 14 sep – {weeks[weeks.length - 1].label.split("– ")[1]}
        </div>
        {!readOnly && <button
          onClick={() => setShowCfg((s) => !s)}
          className={`w-10 h-10 rounded-xl grid place-items-center border border-border transition hover:rotate-45 ${showCfg ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15" : "bg-surface-2 text-text-secondary hover:text-text-primary"}`}
          title="Decisiones abiertas"
        >
          <Settings2 className="w-4 h-4" />
        </button>}
      </motion.header>

      <motion.div variants={LIST} initial="hidden" animate="show" className="px-7 py-5 flex flex-col gap-5">
        {error && (
          <div className="rounded-2xl bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 px-4 py-3 text-[13px] font-semibold flex items-center gap-2">
            <XCircle className="w-4 h-4" /> {error}
            <button onClick={load} className="ml-auto underline">Reintentar</button>
          </div>
        )}
        {localMode && !readOnly && (
          <div className="rounded-2xl bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 px-4 py-3 text-[12.5px] font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            La tabla de decisiones aún no existe en la base de datos: las facturas se guardan solo en este navegador. Ejecuta sql/2026-12-15_billing_decisions.sql.
          </div>
        )}

        {/* Decisiones abiertas (spec 6) */}
        {showCfg && !readOnly && (
          <motion.section variants={ITEM} className="hover:shadow-md transition-shadow duration-300 bg-surface rounded-3xl p-6 shadow-xs grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="flex flex-col gap-3">
              <h2 className="text-[15px] font-extrabold text-text-primary">Decisiones abiertas</h2>
              <CfgToggle
                label="Avatares atelier página web"
                hint="¿Cuenta para el veredicto de Casa Luifer?"
                options={[["false", "No cuenta"], ["true", "Cuenta"]]}
                value={String(cfg.includeAvatares)}
                onChange={(x) => updateCfg({ includeAvatares: x === "true" })}
              />
              <CfgToggle
                label="TikTok"
                hint="¿Bloque propio o suma a cada marca?"
                options={[["propio", "Bloque propio"], ["suma", "Suma a cada marca"]]}
                value={cfg.tiktokMode}
                onChange={(x) => updateCfg({ tiktokMode: x as BillingConfig["tiktokMode"] })}
              />
              <CfgToggle
                label="Facturación"
                hint="Una semana para todas las marcas o por marca"
                options={[["conjunta", "Conjunta"], ["marca", "Por marca"]]}
                value={cfg.billingMode}
                onChange={(x) => updateCfg({ billingMode: x as BillingConfig["billingMode"] })}
              />
            </div>
            <div className="flex flex-col gap-3">
              <h2 className="text-[15px] font-extrabold text-text-primary">Filas por confirmar ⚠️</h2>
              <p className="text-[12px] text-text-tertiary -mt-2">Sin formato en el conteo de Lizz. Mientras no se mapeen, solo cuentan sus valores históricos.</p>
              {PENDING_MAP_ROWS.map((id) => {
                const r = ROWS.find((x) => x.id === id)!;
                return (
                  <label key={id} className="flex items-center justify-between gap-3 text-[12.5px] font-semibold text-text-secondary">
                    <span>
                      {r.name} <span className="text-text-tertiary font-normal">· {r.brand}</span>
                    </span>
                    <select
                      value={cfg.mapping[id] ?? "none"}
                      onChange={(e) => updateCfg({ mapping: { ...cfg.mapping, [id]: e.target.value as LizzField | "none" } })}
                      className="bg-surface-2 border border-border rounded-lg px-2 py-1.5 text-[12px] text-text-primary"
                    >
                      {LIZZ_FIELDS.map((f) => (
                        <option key={f.value} value={f.value}>{f.label}</option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </div>
          </motion.section>
        )}

        {/* Franja de semanas */}
        <motion.section variants={ITEM} className="hover:shadow-md transition-shadow duration-300 bg-surface rounded-3xl px-5 py-4 shadow-xs flex items-center gap-2 overflow-x-auto">
          <span className="text-[13px] font-bold text-text-primary w-20 shrink-0">
            Semanas{!joint && <span className="block text-[10px] text-text-tertiary font-semibold">{activeTab}</span>}
          </span>
          {weeks.map((w, i) => {
            const st = weekState(i);
            const Icon = st === "f" ? CheckCircle2 : st === "r" ? Sparkles : Lock;
            const inCourse = !w.historical && w.dates[4] >= todayIso;
            return (
              <motion.button
                key={w.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 + i * 0.03 }}
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => setSelWeek(i)}
                title={`${st === "f" ? "Facturada" : st === "r" ? "Lista para cobrar" : "Bloqueada"}${inCourse ? " · en curso" : ""}`}
                className={`flex-1 min-w-[92px] flex items-center justify-center gap-1.5 px-1.5 py-2.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-shadow hover:shadow-md cursor-pointer ${
                  inCourse
                    ? "bg-amber-100 text-amber-800 outline outline-[1.5px] outline-amber-400 dark:bg-amber-500/20 dark:text-amber-300"
                    : st === "f"
                    ? "bg-emerald-600 text-white"
                    : st === "r"
                    ? `${MT.bg} ${MT.fg} outline outline-[1.5px] outline-[#3B82F6]`
                    : "bg-surface-2 text-text-tertiary"
                } ${i === selWeek ? "ring-2 ring-offset-1 ring-text-primary/30" : ""}`}
              >
                <Icon className="w-[13px] h-[13px]" />
                {w.label}
                {inCourse && <span className="text-[9px] font-bold opacity-80">· en curso</span>}
              </motion.button>
            );
          })}
        </motion.section>

        {/* Formatos de la semana */}
        <motion.section variants={ITEM} className="hover:shadow-md transition-shadow duration-300 bg-surface rounded-3xl p-6 shadow-xs">
          <div className="flex justify-between items-center mb-2.5 gap-3">
            <div>
              <h2 className="text-base font-extrabold text-text-primary">Formatos de la semana</h2>
              <div className="text-[12px] text-text-tertiary mt-0.5">
                Lo que Lizz marcó como publicado · toca una fila para ver el detalle
                {!sel.historical && sel.dates[4] >= todayIso && <span className="ml-1 font-bold text-amber-600">· semana en curso, los números pueden cambiar</span>}
              </div>
            </div>
            <label className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-bold ${MT.bg} ${MT.fg}`}>
              <Calendar className="w-4 h-4" />
              <select value={selWeek} onChange={(e) => setSelWeek(+e.target.value)} className="bg-transparent outline-none cursor-pointer">
                {weeks.map((w, i) => (
                  <option key={w.id} value={i}>Semana {w.label}</option>
                ))}
              </select>
            </label>
          </div>

          <div className={`${GRID} px-4 py-2 text-[11px] font-bold text-text-tertiary`}>
            <span>Tipo de contenido</span>
            <span><i className="inline-block w-2 h-2 rounded-full mr-1.5" style={{ background: MT.dot }} />Montana</span>
            <span><i className="inline-block w-2 h-2 rounded-full mr-1.5" style={{ background: CL.dot }} />Casa Luifer</span>
            <span>Total</span>
            <span>Semanas completas</span>
            <span />
          </div>

          {GROUPS.map((g) => {
            const mt = brandRows("Montana").filter((r) => r.group === g);
            const cl = brandRows("Casa Luifer").filter((r) => r.group === g);
            const qm = mt.reduce((a, r) => a + r.w[selWeek], 0);
            const qc = cl.reduce((a, r) => a + r.w[selWeek], 0);
            totMT += qm;
            totCL += qc;
            const lm = minOf(mt);
            const lc = minOf(cl);
            const isOpen = openGroup === g;
            const Icon = GROUP_ICON[g];
            const names = g === "TikTok" ? ["TikTok"] : [...new Set([...mt, ...cl].map((r) => r.name))];
            return (
              <motion.div layout="position" key={g} className={`rounded-2xl mt-2.5 overflow-hidden transition-colors ${isOpen ? "bg-emerald-50/40 dark:bg-emerald-500/5" : "bg-surface-2"}`}>
                <div
                  className={`${GRID} px-4 py-3.5 cursor-pointer group/row hover:bg-black/[0.025] dark:hover:bg-white/[0.03] transition-colors`}
                  onClick={() => {
                    setOpenGroup(isOpen ? null : g);
                    setOpenSub(null);
                  }}
                >
                  <span className="flex items-center gap-2.5 text-[14px] font-bold text-text-primary">
                    <span className="w-[34px] h-[34px] rounded-[10px] bg-surface text-emerald-700 dark:text-emerald-300 grid place-items-center transition-transform group-hover/row:scale-110 group-hover/row:-rotate-6"><Icon className="w-4 h-4" /></span>
                    {g}
                  </span>
                  <span><Pop v={qm} className={`rounded-[10px] px-2.5 py-1 text-[14px] font-extrabold ${MT.bg} ${MT.fg}`} /></span>
                  <span><Pop v={qc} className={`rounded-[10px] px-2.5 py-1 text-[14px] font-extrabold ${CL.bg} ${CL.fg}`} /></span>
                  <Pop v={qm + qc} className="text-[18px] font-extrabold text-text-primary" />
                  <span className="flex gap-1.5">
                    <Ratio r={lm} cls={`${MT.bg} ${MT.fg}`} low={!!lm && lowIds.has(lm.id)} />
                    <Ratio r={lc} cls={`${CL.bg} ${CL.fg}`} low={!!lc && lowIds.has(lc.id)} />
                  </span>
                  <Chevron open={isOpen} />
                </div>

                <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div {...EXPAND} className="overflow-hidden"><div className="px-4 pb-3 flex flex-col gap-1.5">
                    {names.map((n) => {
                      const a = g === "TikTok" ? mt[0] : mt.find((r) => r.name === n);
                      const b = g === "TikTok" ? cl[0] : cl.find((r) => r.name === n);
                      const selected = openSub === n;
                      const tot = (a?.w[selWeek] ?? 0) + (b?.w[selWeek] ?? 0);
                      return (
                        <div key={n} className={`bg-surface rounded-xl overflow-hidden transition-all hover:shadow-sm ${selected ? "outline outline-1 outline-emerald-400 bg-emerald-50/60 dark:bg-emerald-500/10" : ""}`}>
                          <div className={`${GRID} px-3 py-2.5 cursor-pointer hover:bg-emerald-50/50 dark:hover:bg-emerald-500/5 transition-colors`} onClick={() => setOpenSub(selected ? null : n)}>
                            <span className="pl-11 text-[13px] font-semibold text-text-secondary">
                              {n}
                              {[a, b].some((r) => r && r.alerts.length) && <AlertTriangle className="inline w-3.5 h-3.5 ml-1 text-amber-500" />}
                              {[a, b].some((r) => r && r.field === null && (cfg.mapping[r.id] ?? "none") === "none") && (
                                <span className="ml-1.5 text-[10px] font-bold text-amber-600" title="Formato por confirmar: solo cuenta el histórico">⚠️ por confirmar</span>
                              )}
                            </span>
                            <Qty r={a} i={selWeek} />
                            <Qty r={b} i={selWeek} />
                            <span className="text-[13px] font-extrabold text-text-primary">{tot}</span>
                            <span className="flex gap-1.5">
                              {a && <Ratio r={a} cls={`${MT.bg} ${MT.fg}`} low={lowIds.has(a.id)} />}
                              {b && <Ratio r={b} cls={`${CL.bg} ${CL.fg}`} low={lowIds.has(b.id)} />}
                            </span>
                            <Chevron open={selected} small />
                          </div>
                          <AnimatePresence initial={false}>
                          {selected && (
                            <motion.div {...EXPAND} className="overflow-hidden"><div className="px-4 pb-4 pl-[60px]">
                              <h4 className="text-[12px] font-bold text-emerald-700 dark:text-emerald-300 mb-2.5">{tot} piezas publicadas</h4>
                              <div className="grid grid-cols-2 gap-3.5">
                                {([["Montana", a, MT], ["Casa Luifer", b, CL]] as const).map(([brand, r, c]) => (
                                  <div key={brand} className="bg-surface rounded-[14px] p-3 border transition-shadow hover:shadow-md" style={{ borderColor: c.dot + "33" }}>
                                    <div className="text-[12px] font-bold flex items-center gap-1.5 mb-2.5 text-text-primary">
                                      <i className="inline-block w-2 h-2 rounded-full" style={{ background: c.dot }} />
                                      {brand}
                                      <em className="not-italic bg-surface-2 rounded-lg px-1.5 text-[11px] text-text-secondary">{r?.w[selWeek] ?? 0}</em>
                                    </div>
                                    <EvidenceBox
                                      imgs={evidenceOf(r ?? undefined)}
                                      count={r?.w[selWeek] ?? 0}
                                      loading={evLoading}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div></motion.div>
                          )}
                          </AnimatePresence>
                        </div>
                      );
                    })}
                  </div></motion.div>
                )}
                </AnimatePresence>
              </motion.div>
            );
          })}

          <div className={`${GRID} px-4 py-3 mt-1.5 text-[13px] font-extrabold text-text-primary`}>
            <span>Total de la semana</span>
            <span><span className={`inline-block rounded-[10px] px-2.5 py-1 text-[14px] ${MT.bg} ${MT.fg}`}>{totMT}</span></span>
            <span><span className={`inline-block rounded-[10px] px-2.5 py-1 text-[14px] ${CL.bg} ${CL.fg}`}>{totCL}</span></span>
            <Pop v={totMT + totCL} className="text-[18px] text-emerald-700 dark:text-emerald-300" />
            <span className="flex gap-1.5">
              <span className={`rounded-lg px-2 py-0.5 text-[12px] ${MT.bg} ${MT.fg}`}>{verdicts.Montana.fact} sem.</span>
              <span className={`rounded-lg px-2 py-0.5 text-[12px] ${CL.bg} ${CL.fg}`}>{verdicts["Casa Luifer"].fact} sem.</span>
            </span>
            <span />
          </div>
        </motion.section>

        {/* ¿Qué está frenando el cobro? */}
        <motion.section variants={ITEM} className="hover:shadow-md transition-shadow duration-300 bg-surface rounded-3xl p-6 shadow-xs">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-base font-extrabold text-text-primary">¿Qué está frenando el cobro?</h2>
            <div className="flex bg-surface-2 rounded-xl p-1 gap-1">
              {blockNames.map((b) => (
                <button
                  key={b}
                  onClick={() => setTab(b)}
                  className={`relative px-3.5 py-1.5 rounded-[9px] text-[12px] font-semibold transition-colors ${b === activeTab ? "text-text-primary" : "text-text-secondary hover:text-text-primary"}`}
                >
                  {b === activeTab && <motion.span layoutId="billing-tab" className="absolute inset-0 rounded-[9px] bg-surface shadow-xs" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
                  <span className="relative">{b}</span>
                </button>
              ))}
            </div>
          </div>

          <motion.div key={activeTab + cfg.includeAvatares} variants={LIST} initial="hidden" animate="show" className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(130px,1fr))]">
            {tiles.map((r) => {
              const isLow = r.id === v.low?.id;
              const f = Math.max(0, v.next * r.meta - r.total);
              const pct = Math.min(100, ((r.ratio ?? 0) / maxRatio) * 100);
              return (
                <motion.div variants={ITEM} whileHover={{ y: -4, scale: 1.02 }} key={r.id} title={`${r.total} entregados · meta ${r.meta}/sem`} className={`cursor-default rounded-2xl p-3.5 flex flex-col gap-2 hover:shadow-lg transition-shadow ${isLow ? "ring-2 ring-orange-300/60 animate-[pulse_2.5s_ease-in-out_3]" : ""} ${isLow ? "bg-orange-50 dark:bg-orange-500/10 outline outline-1 outline-orange-300" : (r.ratio ?? 0) < 1 ? "bg-red-50 dark:bg-red-500/10" : "bg-surface-2"}`}>
                  <b className={`text-[12px] ${isLow ? "text-orange-700 dark:text-orange-300" : "text-text-secondary"}`}>
                    {r.name}
                  </b>
                  <span className={`text-[22px] font-extrabold ${isLow ? "text-orange-700 dark:text-orange-300" : "text-emerald-700 dark:text-emerald-300"}`}>{fmtRatio(r.ratio)}</span>
                  <span className="h-1.5 bg-surface rounded-sm overflow-hidden">
                    <motion.i initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8, ease: "easeOut", delay: 0.2 }} className={`block h-full rounded-sm ${isLow ? "bg-orange-400" : "bg-emerald-400"}`} />
                  </span>
                  <small className={`text-[10px] font-bold ${isLow ? "text-orange-700 dark:text-orange-300" : "text-text-tertiary"}`}>
                    {f ? `Falta ${f} para sem. ${v.next}` : "Cubierto"}
                  </small>
                </motion.div>
              );
            })}
          </motion.div>

          {/* Alertas */}
          {(alerts.length > 0 || (activeTab === "Casa Luifer" && !cfg.includeAvatares) || rawPend < 0) && (
            <div className="mt-4 flex flex-col gap-1.5">
              {alerts.map((a) => (
                <div key={a} className="text-[12px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" /> {a}
                </div>
              ))}
              {activeTab === "Casa Luifer" && !cfg.includeAvatares && (
                <div className="text-[12px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Avatares atelier página web excluida del veredicto ({fmtRatio(avatar.ratio)}). Si contara, Casa Luifer quedaría en {Math.floor(Math.min(avatar.ratio ?? 0, v.low?.ratio ?? 0))} semanas facturables.
                </div>
              )}
              {rawPend < 0 && (
                <div className="text-[12px] font-semibold text-red-600 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" /> Hay {billedCount} semanas cobradas pero solo {v.fact} facturables en {activeTab}: se cobró de más.
                </div>
              )}
            </div>
          )}

          {/* Resumen administrativo */}
          <div className={`mt-4 rounded-[18px] p-5 flex flex-wrap items-center gap-4 ${can ? "bg-emerald-50 dark:bg-emerald-500/10 outline outline-1 outline-emerald-200" : "bg-orange-50 dark:bg-orange-500/10 outline outline-1 outline-orange-300"}`}>
            <div className={`w-[52px] h-[52px] rounded-full grid place-items-center text-white shrink-0 ${can ? "bg-emerald-600" : "bg-orange-600"}`}>
              {can ? <CheckCircle2 className="w-6 h-6" /> : <CircleAlert className="w-6 h-6" />}
            </div>
            <div className="flex-1 min-w-[240px]">
              <h3 className={`text-base font-extrabold ${can ? "text-emerald-800 dark:text-emerald-200" : "text-orange-800 dark:text-orange-200"}`}>
                {can
                  ? `Sí se puede facturar ${pend} semana${pend > 1 ? "s" : ""} de ${activeTab}`
                  : `No se puede facturar todavía: falta ${v.faltantes[0] ? `${v.faltantes[0].f} de ${v.faltantes[0].row.name.toLowerCase()}` : "cubrir la siguiente semana"}`}
              </h3>
              <p className={`text-[12px] mt-1 ${can ? "text-emerald-700 dark:text-emerald-300" : "text-orange-700 dark:text-orange-300"}`}>
                Todos los entregables cubren al menos {v.fact} semana{v.fact === 1 ? "" : "s"} y ya se cobraron {billedCount}.
                {v.low && ` La fila que manda es ${v.low.name} (${fmtRatio(v.low.ratio)}).`}
                {v.faltantes.length > 0 && ` Para la semana ${v.next} falta: ${v.faltantes.map((x) => `${x.f} ${x.row.name.toLowerCase()}`).join(" y ")}.`}
                {joint && can && nextBillable >= 0 && ` En conjunto, la siguiente semana lista es ${weeks[nextBillable].label}.`}
                {joint && pend > 0 && nextBillable < 0 && " En conjunto manda el bloque más bajo: no hay semanas listas."}
              </p>
            </div>
            <div className="flex gap-2">
              <Stat n={v.fact} label="Facturables" />
              <Stat n={billedCount} label="Cobradas" muted />
              <Stat n={pend} label="Por cobrar" hl />
            </div>
          </div>

          {/* Registrar decisión */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {readOnly ? <span className="text-[12px] font-semibold text-text-tertiary">Solo lectura · el administrador registra la decisión del cliente</span> : <>
            <span className="text-[12px] font-semibold text-text-tertiary mr-1">
              Decisión del cliente{nextBillable >= 0 ? ` · semana ${weeks[nextBillable].label}` : ""}:
            </span>
            <button
              disabled={!can || busy || nextBillable < 0}
              onClick={() => decide("facturar")}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-emerald-600/25 active:scale-95 transition-all text-white rounded-xl px-4 py-2.5 text-[13px] font-bold disabled:bg-gray-300 dark:disabled:bg-gray-700 disabled:cursor-not-allowed"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Receipt className="w-4 h-4" />}
              Cliente aprobó → facturar semana
            </button>
            <button
              disabled={busy || nextBillable < 0}
              onClick={() => decide("no_facturar")}
              className="flex items-center gap-1.5 bg-surface-2 hover:bg-border hover:-translate-y-0.5 active:scale-95 transition-all text-text-secondary rounded-xl px-4 py-2.5 text-[13px] font-bold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              No facturar aún
            </button>
            </>}
            <button onClick={() => setShowHistory((s) => !s)} className="ml-auto flex items-center gap-1.5 text-[12px] font-semibold text-text-secondary hover:text-text-primary">
              <History className="w-4 h-4" /> Historial ({allDecisions.length})
            </button>
          </div>

          {showHistory && (
            <div className="mt-3 rounded-2xl bg-surface-2 p-3 flex flex-col gap-1">
              {[...allDecisions].reverse().map((d) => {
                const wk = weeks.find((w) => w.id === d.weekId);
                return (
                  <div key={d.id} className="flex items-center gap-3 text-[12px] px-2 py-1.5">
                    <span className={`font-bold ${d.decision === "facturar" ? "text-emerald-700 dark:text-emerald-300" : "text-text-secondary"}`}>
                      {d.decision === "facturar" ? "Facturada" : "No facturar aún"}
                    </span>
                    <span className="text-text-primary font-semibold">{wk?.label ?? d.weekId}</span>
                    <span className="text-text-tertiary">{d.scope === "conjunta" ? "Conjunta" : d.scope}</span>
                    <span className="ml-auto text-text-tertiary">
                      {d.decidedBy} · {dateTimeFmt(d.decidedAt)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </motion.section>

        {/* Metas mensuales (fuera del cálculo semanal) */}
        <motion.section variants={ITEM} className="hover:shadow-md transition-shadow duration-300 bg-surface rounded-3xl p-6 shadow-xs">
          <h2 className="text-base font-extrabold text-text-primary">Metas mensuales</h2>
          <div className="text-[12px] text-text-tertiary mt-0.5 mb-3">Se evalúan aparte (entregado del mes ÷ meta del mes). No entran al cálculo semanal.</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {MONTHLY.map((m) => (
              <div key={m.name} className="rounded-2xl bg-surface-2 p-4 flex items-center gap-4">
                <div className="flex-1">
                  <b className="text-[13px] text-text-primary">{m.name}</b>
                  <div className="text-[11px] text-text-tertiary mt-0.5">{m.detail}</div>
                </div>
                <span className={`text-[18px] font-extrabold ${m.done >= m.meta ? "text-emerald-700 dark:text-emerald-300" : "text-orange-600"}`}>
                  {m.done}<small className="text-[12px] text-text-tertiary font-semibold"> / {m.meta}</small>
                </span>
              </div>
            ))}
          </div>
        </motion.section>
      </motion.div>

      <AnimatePresence>
      {toast && (
        <motion.div initial={{ opacity: 0, y: 20, x: "-50%" }} animate={{ opacity: 1, y: 0, x: "-50%" }} exit={{ opacity: 0, y: 20, x: "-50%" }} className="fixed bottom-6 left-1/2  bg-text-primary text-surface px-4 py-3 rounded-xl text-[13px] font-semibold shadow-lg z-50">{toast}</motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}

/* ---------------- Piezas pequeñas ---------------- */

function Ratio({ r, cls, low }: { r: CalcRow | null; cls: string; low: boolean }) {
  if (!r) return null;
  return <span className={`rounded-lg px-2 py-0.5 text-[12px] font-extrabold ${cls} ${low ? LOW : ""}`}>{fmtRatio(r.ratio)}</span>;
}

function Qty({ r, i }: { r?: CalcRow; i: number }) {
  if (!r) return <span className="text-[13px] font-extrabold text-text-tertiary">—</span>;
  const q = r.w[i];
  return (
    <span className="text-[13px] font-extrabold text-text-primary">
      {q}
      <small className="text-[11px] text-text-tertiary font-normal ml-0.5">/ {r.meta}</small>
      {q >= r.meta && <span className="text-emerald-700 dark:text-emerald-300 ml-1">✓</span>}
    </span>
  );
}

function Chevron({ open, small }: { open: boolean; small?: boolean }) {
  return (
    <span className={`${small ? "w-6 h-6" : "w-7 h-7"} rounded-full bg-surface grid place-items-center text-text-secondary transition-transform ${open ? "rotate-180" : ""}`}>
      <ChevronDown className="w-4 h-4" />
    </span>
  );
}

function EvidenceBox({ imgs, count, loading }: { imgs: Evidence[]; count: number; loading: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  if (loading) {
    return (
      <div className="text-[12px] text-text-tertiary p-3.5 text-center bg-surface-2 rounded-[10px] flex items-center justify-center gap-1.5">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Cargando evidencia…
      </div>
    );
  }
  if (!imgs.length) {
    return (
      <div className="text-[12px] text-text-tertiary p-3.5 text-center bg-surface-2 rounded-[10px] flex items-center justify-center gap-1.5">
        <ImageOff className="w-3.5 h-3.5" />
        {count ? `${count} en el contador de Lizz, sin piezas marcadas como publicadas en su bandeja` : "Sin piezas esta semana"}
      </div>
    );
  }
  return (
    <div className="flex gap-1.5 flex-wrap">
      {imgs.map((e, idx) => (
        <motion.button type="button" onClick={() => setOpen(idx)} title="Ver imagen" initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: idx * 0.04 }} key={e.key} className="group/img relative hover:z-10 cursor-zoom-in">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={e.img} alt="" className="w-[58px] h-[58px] rounded-[10px] object-cover transition duration-200 group-hover/img:scale-[1.6] group-hover/img:shadow-xl group-hover/img:z-10 relative" loading="lazy" />
        </motion.button>
      ))}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open !== null && <Lightbox imgs={imgs} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}

/** Visor de evidencia dentro de la misma vista (no abre pestañas). Flechas ← → y Esc. */
function Lightbox({ imgs, index, onIndex, onClose }: { imgs: Evidence[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const n = imgs.length;
  const go = useCallback((d: number) => onIndex((index + d + n) % n), [index, n, onIndex]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [go, onClose]);
  const cur = imgs[index];
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-8"
    >
      <button onClick={onClose} className="absolute top-5 right-5 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white grid place-items-center transition" title="Cerrar (Esc)">
        <X className="w-5 h-5" />
      </button>
      {n > 1 && (
        <>
          <button onClick={(e) => { e.stopPropagation(); go(-1); }} className="absolute left-5 w-11 h-11 rounded-full bg-white/10 hover:bg-white/25 hover:scale-110 text-white grid place-items-center transition" title="Anterior">
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button onClick={(e) => { e.stopPropagation(); go(1); }} className="absolute right-5 w-11 h-11 rounded-full bg-white/10 hover:bg-white/25 hover:scale-110 text-white grid place-items-center transition" title="Siguiente">
            <ChevronRight className="w-6 h-6" />
          </button>
        </>
      )}
      <motion.div key={cur.key} initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 28 }} onClick={(e) => e.stopPropagation()} className="flex flex-col items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cur.img} alt="" className="max-w-[85vw] max-h-[80vh] rounded-2xl object-contain shadow-2xl" />
        <span className="text-white/80 text-[13px] font-semibold">
          {cur.brand} · {index + 1} de {n}
        </span>
      </motion.div>
    </motion.div>
  );
}

function Stat({ n, label, hl, muted }: { n: number; label: string; hl?: boolean; muted?: boolean }) {
  return (
    <motion.div whileHover={{ y: -3 }} className={`w-[84px] rounded-xl px-2.5 py-2 text-center cursor-default hover:shadow-md transition-shadow ${hl ? "bg-emerald-600 text-white" : "bg-surface"}`}>
      <Pop v={n} className={`block text-[20px] font-extrabold ${muted ? "text-text-secondary" : hl ? "" : "text-text-primary"}`} />
      <small className={`text-[10px] font-semibold ${hl ? "text-emerald-100" : "text-text-secondary"}`}>{label}</small>
    </motion.div>
  );
}

function CfgToggle({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  options: [string, string][];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <div className="text-[12.5px] font-bold text-text-primary">{label}</div>
        <div className="text-[11px] text-text-tertiary">{hint}</div>
      </div>
      <div className="flex bg-surface-2 rounded-xl p-1 gap-1 shrink-0">
        {options.map(([v, l]) => (
          <button
            key={v}
            onClick={() => onChange(v)}
            className={`px-3 py-1.5 rounded-[9px] text-[11.5px] font-semibold ${v === value ? "bg-surface text-text-primary shadow-xs" : "text-text-secondary"}`}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}

export default AdminBillingView;
