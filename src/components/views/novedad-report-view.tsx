"use client";

// Pantalla del integrante (Samuel, Miguel, Lizz): "Reportar una novedad".
// Asistente de 3 pasos → Tipo y fecha · Justificación · Revisión. Guarda borradores y envía reportes.

import { useEffect, useMemo, useState } from "react";
import { CalendarClock, Check, CheckCircle2, ClipboardList, EyeOff, History, Info, Loader2, Save, Send, ShieldCheck, Timer } from "lucide-react";
import {
  IMPACT_META,
  MAX_REASON,
  REASON_CATEGORIES,
  TEAM,
  TIME_PRESETS,
  TYPE_META,
  TYPE_ORDER,
  computeImpact,
  daysBetween,
  durationLabel,
  eventTitle,
  fmtDateLong,
  fmtTime12,
  fmtTimeRange,
  fmtWeekday,
  hoursBetween,
  fmtHours,
  parseIso,
  monthShort,
  policyWarnings,
  resolveMember,
  validateNovedad,
  type Novedad,
  type NovedadErrors,
  type NovedadInput,
  type NovedadType,
  type PlanTask,
  type TeamMember,
} from "@/lib/novedades-core";
import { BRAND_COLOR, countTasks, defaultSelection, groupTasksByDay, planForDays, taskKey, type DayPlanView } from "@/lib/novedades-plan";
import { createNovedad, editPending, getNovedad, updateDraft } from "@/lib/novedades-db";
import { getCanonicalDesignerId } from "@/lib/supabase";
import { todayIsoBogota } from "@/lib/evidence";
import type { Profile } from "@/lib/types";
import { Avatar, ErrorBanner, StatusBadge, TypeIcon, useNovedades } from "@/components/novedad-shared";

type Props = {
  profile: Profile;
  /** Si viene, se abre ese borrador para seguir editándolo. */
  draftId?: string | null;
  onGoHistory: () => void;
  onDraftConsumed?: () => void;
};

const STEPS = ["Tipo y fecha", "Justificación", "Revisión"];

const card = "bg-surface rounded-2xl border border-[var(--border)] shadow-xs";
const sectionTitle = "text-[15px] font-bold text-text-primary";
const sectionHint = "text-[12px] text-text-tertiary mt-0.5";

export function NovedadReportView({ profile, draftId, onGoHistory, onDraftConsumed }: Props) {
  const ownerId = profile.role === "disenador_ai" ? getCanonicalDesignerId(profile.id) : profile.id;
  const me = resolveMember(ownerId, profile.role, profile.name);
  const today = todayIsoBogota();

  // ── Estado del formulario ────────────────────────────────────────────────
  const [step, setStep] = useState(1);
  const [type, setType] = useState<NovedadType>("permiso");
  const [allDay, setAllDay] = useState(false);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("13:00");
  const [category, setCategory] = useState<string>(REASON_CATEGORIES.permiso[0]);
  const [reason, setReason] = useState("");
  const [backupId, setBackupId] = useState<string | null>(null);
  const [showOtherBackup, setShowOtherBackup] = useState(false);
  // Ajustes manuales de qué piezas se delegan (clave de pieza → sí/no). Lo no tocado usa la selección por defecto.
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingStatus, setEditingStatus] = useState<"borrador" | "pendiente">("borrador");
  const [errors, setErrors] = useState<NovedadErrors>({});
  const [saving, setSaving] = useState<null | "draft" | "send">(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sent, setSent] = useState<Novedad | null>(null);

  const { items: recent, error: recentError, reload: reloadRecent } = useNovedades({ ownerId, limit: 4 });

  // ── Cargar un borrador existente ─────────────────────────────────────────
  useEffect(() => {
    if (!draftId) return;
    let active = true;
    getNovedad(draftId)
      .then((d) => {
        if (!active || !d || (d.status !== "borrador" && d.status !== "pendiente")) return;
        setEditingId(d.id);
        setEditingStatus(d.status);
        setType(d.type);
        setAllDay(d.allDay);
        setStartDate(d.startDate);
        setEndDate(d.endDate);
        setStartTime(d.startTime ?? "09:00");
        setEndTime(d.endTime ?? "13:00");
        setCategory(d.reasonCategory || REASON_CATEGORIES[d.type][0]);
        setReason(d.reason);
        setBackupId(d.backupId);
        const saved = new Set(d.affectedTasks.map(taskKey));
        const o: Record<string, boolean> = {};
        for (const day of planForDays(me.id, d.startDate, d.allDay ? d.endDate : d.startDate)) {
          for (const t of day.tasks) o[taskKey(t)] = saved.has(taskKey(t));
        }
        setOverrides(o);
        setStep(1);
        setNotice(d.status === "pendiente" ? "Reporte cargado. Al guardar, los cambios quedan registrados en el historial." : "Borrador cargado. Continúa donde lo dejaste.");
      })
      .catch((e) => active && setError(e instanceof Error ? e.message : "No se pudo abrir el borrador."))
      .finally(() => onDraftConsumed?.());
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftId]);

  // ── Derivados ────────────────────────────────────────────────────────────
  const backup = TEAM.find((t) => t.id === backupId) ?? null;
  const teammates = useMemo(() => TEAM.filter((t) => t.id !== me.id), [me.id]);
  const suggested = useMemo(() => {
    const same = teammates.filter((t) => t.area === me.area);
    return (same.length ? same : teammates).slice(0, 1);
  }, [teammates, me.area]);
  const others = teammates.filter((t) => !suggested.some((s) => s.id === t.id));

  // Plan continuo de esos días: qué le toca hacer a la persona y cuáles se delegan al backup
  const planDays = useMemo(() => planForDays(me.id, startDate, allDay ? endDate : startDate), [me.id, startDate, endDate, allDay]);
  const autoSel = useMemo(() => defaultSelection(planDays, { allDay, startTime, endTime }), [planDays, allDay, startTime, endTime]);
  const isDelegated = (t: PlanTask) => overrides[taskKey(t)] ?? autoSel.has(taskKey(t));
  const affectedTasks = planDays.flatMap((d) => d.tasks).filter(isDelegated);
  const affected = countTasks(affectedTasks);

  const input: NovedadInput = {
    type,
    allDay,
    startDate,
    endDate: allDay ? endDate : startDate,
    startTime: allDay ? null : startTime,
    endTime: allDay ? null : endTime,
    reasonCategory: category,
    reason,
    backupId,
    backupName: backup?.short ?? null,
    affectedTasks,
  };
  const impact = computeImpact(input);
  const warnings = policyWarnings(input);
  const hours = hoursBetween(startTime, endTime);
  const allDayAllowed = type === "permiso" || type === "otro";

  const reset = () => {
    setStep(1);
    setType("permiso");
    setAllDay(false);
    setStartDate(today);
    setEndDate(today);
    setStartTime("09:00");
    setEndTime("13:00");
    setCategory(REASON_CATEGORIES.permiso[0]);
    setReason("");
    setBackupId(null);
    setShowOtherBackup(false);
    setOverrides({});
    setEditingId(null);
    setEditingStatus("borrador");
    setErrors({});
    setError(null);
    setNotice(null);
    setSent(null);
  };

  const changeType = (t: NovedadType) => {
    setType(t);
    setCategory(REASON_CATEGORIES[t][0]);
    setErrors({});
    if (t === "incapacidad" || t === "vacaciones") setAllDay(true);
    else if (t === "permiso" && allDay && startDate === endDate) setAllDay(false);
  };

  const changeStart = (v: string) => {
    setStartDate(v);
    if (!allDay || endDate < v) setEndDate(v);
  };

  const applyPreset = (p: (typeof TIME_PRESETS)[number]) => {
    if (p.end === null) {
      setAllDay(true);
      setEndDate(startDate);
    } else {
      setAllDay(false);
      setEndDate(startDate);
      setStartTime(p.start);
      setEndTime(p.end);
    }
  };

  // ── Acciones ─────────────────────────────────────────────────────────────
  const actor = { id: profile.id, name: profile.name, role: profile.role };

  const persist = async (send: boolean) => {
    setError(null);
    setNotice(null);
    setSaving(send ? "send" : "draft");
    try {
      const payload: NovedadInput = { ...input, endDate: input.endDate < input.startDate ? input.startDate : input.endDate };
      let saved: Novedad;
      if (editingId && editingStatus === "pendiente") saved = await editPending(editingId, payload, actor);
      else if (editingId) saved = await updateDraft(editingId, payload, send, actor);
      else saved = await createNovedad(payload, { id: ownerId, name: profile.name, role: profile.role }, send ? "pendiente" : "borrador", actor);
      reloadRecent();
      if (send) setSent(saved);
      else {
        setEditingId(saved.id);
        setNotice("Borrador guardado. Lo encuentras en “Mi historial”.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar. Inténtalo de nuevo.");
    } finally {
      setSaving(null);
    }
  };

  const send = () => {
    const errs = validateNovedad(input);
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      setStep(errs.dates || errs.times ? 1 : 2);
      setError("Revisa los campos marcados antes de enviar.");
      return;
    }
    persist(true);
  };

  const saveDraft = () => {
    if (!startDate) {
      setErrors({ dates: "Indica al menos la fecha de inicio para guardar el borrador." });
      setStep(1);
      return;
    }
    setErrors({});
    persist(false);
  };

  const next = () => {
    const errs = validateNovedad(input);
    if (step === 1) {
      const e1: NovedadErrors = { dates: errs.dates, times: errs.times };
      setErrors(e1);
      if (e1.dates || e1.times) return;
      setError(null);
      setStep(2);
    } else if (step === 2) {
      const e2: NovedadErrors = { reason: errs.reason, reasonCategory: errs.reasonCategory };
      setErrors(e2);
      if (e2.reason || e2.reasonCategory) return;
      setError(null);
      setStep(3);
    }
  };

  // ── Pantalla de éxito ────────────────────────────────────────────────────
  if (sent) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className={`${card} max-w-md w-full p-8 text-center flex flex-col items-center gap-4`}>
          <div className="w-14 h-14 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-[18px] font-bold text-text-primary">Reporte enviado</h2>
            <p className="text-[13px] text-text-secondary mt-1">
              {eventTitle(sent)} · {fmtDateLong(sent.startDate)}
              {sent.endDate !== sent.startDate ? ` → ${fmtDateLong(sent.endDate)}` : ""}
            </p>
          </div>
          <StatusBadge status={sent.status} />
          <p className="text-[12.5px] text-text-tertiary leading-snug">
            El administrador lo revisará. Puedes seguir el estado y toda la trazabilidad en tu historial.
          </p>
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={reset} className="h-10 px-4 rounded-xl text-[12.5px] font-semibold text-text-secondary border border-[var(--border)] hover:bg-surface-2 cursor-pointer">
              Reportar otra
            </button>
            <button type="button" onClick={onGoHistory} className="h-10 px-4 rounded-xl text-[12.5px] font-bold bg-violet-600 text-white hover:bg-violet-700 cursor-pointer">
              Ver mi historial
            </button>
          </div>
        </div>
      </div>
    );
  }

  const meta = TYPE_META[type];
  const busy = saving !== null;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Encabezado */}
      <header className="px-8 py-4 border-b border-[var(--border)] bg-surface/60 backdrop-blur flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-300 flex items-center justify-center shrink-0">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-[18px] font-bold text-text-primary leading-tight">
              {editingId ? (editingStatus === "pendiente" ? "Editando reporte" : "Editando borrador") : "Reportar una novedad"}
            </h1>
            <p className="text-[12px] text-text-tertiary truncate">Agenda y justifica permisos, incapacidades, vacaciones u otras eventualidades.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={reset} disabled={busy} className="h-10 px-4 rounded-xl bg-surface-2 text-[12.5px] font-semibold text-text-secondary hover:text-text-primary border border-[var(--border)] cursor-pointer disabled:opacity-60">
            Cancelar
          </button>
          {!(editingId && editingStatus === "pendiente") && (
            <button type="button" onClick={saveDraft} disabled={busy} className="h-10 px-4 rounded-xl bg-surface-2 text-[12.5px] font-semibold text-text-primary border border-[var(--border)] hover:bg-border/50 cursor-pointer disabled:opacity-60 flex items-center gap-2">
              {saving === "draft" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Guardar borrador
            </button>
          )}
          <button type="button" onClick={send} disabled={busy} className="h-10 px-5 rounded-xl bg-violet-600 text-white text-[12.5px] font-bold hover:bg-violet-700 cursor-pointer disabled:opacity-60 flex items-center gap-2 shadow-sm">
            {saving === "send" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {editingId && editingStatus === "pendiente" ? "Guardar cambios" : "Enviar reporte"}
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6 lg:p-8">
        <div className="max-w-[1180px] mx-auto grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
          {/* ───────── Formulario ───────── */}
          <div className={`${card} p-6 lg:p-7 flex flex-col gap-7`}>
            {/* Stepper */}
            <ol className="flex items-center gap-3">
              {STEPS.map((label, i) => {
                const n = i + 1;
                const done = step > n;
                const active = step === n;
                return (
                  <li key={label} className="flex items-center gap-3 flex-1 last:flex-none">
                    <button
                      type="button"
                      onClick={() => n < step && setStep(n)}
                      className={`flex items-center gap-2 ${n < step ? "cursor-pointer" : "cursor-default"}`}
                      aria-current={active ? "step" : undefined}
                    >
                      <span className={`w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-bold ${active || done ? "bg-violet-600 text-white" : "bg-surface-2 text-text-tertiary border border-[var(--border)]"}`}>
                        {done ? <Check className="w-3.5 h-3.5" /> : n}
                      </span>
                      <span className={`text-[13px] font-semibold ${active ? "text-text-primary" : "text-text-tertiary"}`}>{label}</span>
                    </button>
                    {n < STEPS.length && <span className="flex-1 h-px bg-[var(--border)]" />}
                  </li>
                );
              })}
            </ol>

            {error && <ErrorBanner message={error} />}
            {notice && (
              <div role="status" className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 text-[12.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                {notice}
              </div>
            )}

            {/* ── Paso 1 ── */}
            {step === 1 && (
              <>
                <section>
                  <h2 className={sectionTitle}>¿Qué tipo de novedad quieres reportar?</h2>
                  <p className={sectionHint}>Selecciona el tipo que mejor describa tu situación.</p>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
                    {TYPE_ORDER.map((t) => {
                      const m = TYPE_META[t];
                      const on = type === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => changeType(t)}
                          aria-pressed={on}
                          className={`rounded-2xl border p-4 flex flex-col items-center gap-2 text-center transition cursor-pointer ${on ? `${m.soft} shadow-xs` : "border-[var(--border)] hover:bg-surface-2"}`}
                        >
                          <span className={`w-11 h-11 rounded-xl flex items-center justify-center border ${m.soft} ${m.text}`}>
                            <TypeIcon type={t} className="w-5 h-5" />
                          </span>
                          <span className={`text-[13px] font-bold ${on ? m.text : "text-text-primary"}`}>{m.label}</span>
                          <span className="text-[11px] text-text-tertiary">{m.hint}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section>
                  <h2 className={sectionTitle}>Fecha y horario</h2>
                  <p className={sectionHint}>Indica el rango exacto de tu ausencia. Para permisos cortos marca las horas específicas.</p>

                  {allDayAllowed && (
                    <div className="mt-4 rounded-2xl bg-surface-2/70 border border-[var(--border)] px-4 py-3.5 flex items-center gap-3">
                      <span className={`w-10 h-10 rounded-xl flex items-center justify-center border ${meta.soft} ${meta.text}`}>
                        <TypeIcon type={type} className="w-5 h-5" />
                      </span>
                      <div className="flex-1">
                        <div className="text-[13px] font-bold text-text-primary">¿Es por todo el día?</div>
                        <div className="text-[11.5px] text-text-tertiary">Desactiva este switch si tu permiso es solo por algunas horas.</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={allDay}
                        aria-label="Es por todo el día"
                        onClick={() => {
                          setAllDay((v) => !v);
                          if (allDay) setEndDate(startDate);
                        }}
                        className={`relative w-11 h-6 rounded-full transition cursor-pointer ${allDay ? "bg-violet-600" : "bg-border-strong"}`}
                      >
                        <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${allDay ? "translate-x-5" : ""}`} />
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
                    <DateField label="Fecha desde" value={startDate} onChange={changeStart} sub={fmtWeekday(startDate)} />
                    <DateField
                      label="Fecha hasta"
                      value={allDay ? endDate : startDate}
                      min={startDate}
                      disabled={!allDay}
                      onChange={setEndDate}
                      sub={
                        (allDay ? endDate : startDate) === startDate
                          ? "Mismo día"
                          : `${daysBetween(startDate, endDate)} ${daysBetween(startDate, endDate) === 1 ? "día" : "días"} después`
                      }
                    />
                  </div>
                  {errors.dates && <FieldError text={errors.dates} />}

                  {!allDay && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-4 mt-5 items-end">
                        <TimeField label="Hora desde" value={startTime} onChange={setStartTime} />
                        <div className="text-center">
                          <div className="text-[10.5px] font-bold uppercase tracking-wider text-text-tertiary mb-1.5">Duración</div>
                          <span className="inline-flex items-center gap-1.5 h-11 px-4 rounded-full bg-violet-500/15 text-violet-700 dark:text-violet-300 text-[13px] font-bold">
                            <Timer className="w-3.5 h-3.5" />
                            {hours > 0 ? fmtHours(hours) : "—"}
                          </span>
                        </div>
                        <TimeField label="Hora hasta" value={endTime} onChange={setEndTime} />
                      </div>
                      {errors.times && <FieldError text={errors.times} />}
                    </>
                  )}

                  <div className="flex flex-wrap items-center gap-2 mt-5">
                    <span className="text-[11.5px] text-text-tertiary mr-1">Presets rápidos:</span>
                    {TIME_PRESETS.map((p) => {
                      const on = p.end === null ? allDay : !allDay && startTime === p.start && endTime === p.end;
                      return (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => applyPreset(p)}
                          className={`h-8 px-3.5 rounded-full border text-[12px] font-semibold cursor-pointer transition ${on ? "bg-violet-500/15 border-violet-500/40 text-violet-700 dark:text-violet-300" : "border-[var(--border)] bg-surface-2 text-text-secondary hover:text-text-primary"}`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>

                  {warnings.length > 0 && (
                    <div className="mt-4 rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-2.5 text-[12px] text-amber-800 dark:text-amber-300 flex gap-2">
                      <Info className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{warnings[0]}</span>
                    </div>
                  )}
                </section>
              </>
            )}

            {/* ── Paso 2 ── */}
            {step === 2 && (
              <>
                <section>
                  <h2 className={sectionTitle}>Motivo y justificación</h2>
                  <p className={sectionHint}>Explica brevemente el motivo. Esta información es confidencial.</p>
                  <div className="flex flex-wrap gap-2 mt-4">
                    {REASON_CATEGORIES[type].map((c) => {
                      const on = category === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCategory(c)}
                          aria-pressed={on}
                          className={`h-9 px-4 rounded-full border text-[12.5px] font-semibold cursor-pointer flex items-center gap-1.5 transition ${on ? `${meta.soft} ${meta.text}` : "border-[var(--border)] bg-surface-2 text-text-secondary hover:text-text-primary"}`}
                        >
                          {on && <Check className="w-3.5 h-3.5" />}
                          {c}
                        </button>
                      );
                    })}
                  </div>
                  {errors.reasonCategory && <FieldError text={errors.reasonCategory} />}
                  <div className="relative mt-3">
                    <textarea
                      value={reason}
                      onChange={(e) => setReason(e.target.value.slice(0, MAX_REASON))}
                      rows={6}
                      aria-label="Justificación"
                      aria-invalid={!!errors.reason}
                      placeholder="Cuéntanos qué ocurre, cuándo regresas y cómo dejas tus entregas."
                      className={`w-full rounded-2xl bg-surface-2/50 border px-4 py-3.5 pb-8 text-[13.5px] leading-relaxed text-text-primary outline-none resize-none focus:border-violet-500 ${errors.reason ? "border-rose-500/60" : "border-[var(--border)]"}`}
                    />
                    <span className="absolute right-4 bottom-3 text-[11px] text-text-tertiary tabular-nums">
                      {reason.length} / {MAX_REASON} caracteres
                    </span>
                  </div>
                  {errors.reason && <FieldError text={errors.reason} />}
                </section>

                <DelegationPlan
                  days={planDays}
                  isDelegated={isDelegated}
                  onToggle={(t) => setOverrides((o) => ({ ...o, [taskKey(t)]: !isDelegated(t) }))}
                  onToggleDay={(day, on) =>
                    setOverrides((o) => {
                      const next = { ...o };
                      for (const t of day.tasks) next[taskKey(t)] = on;
                      return next;
                    })
                  }
                  backup={backup}
                  partial={!allDay}
                />

                <section>
                  <h2 className={sectionTitle}>¿Quién cubrirá tus entregas?</h2>
                  <p className={sectionHint}>
                    {affected.total > 0
                      ? `Elige a quién le delegas las ${affected.total} piezas marcadas arriba, o déjalo vacío para que el admin asigne.`
                      : "Selecciona un backup o déjalo vacío para que el admin asigne."}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                    {suggested.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={backupId === t.id}
                        onClick={() => setBackupId(backupId === t.id ? null : t.id)}
                        className={`rounded-2xl border px-4 py-3 flex items-center gap-3 text-left cursor-pointer transition ${backupId === t.id ? "border-violet-500 bg-violet-500/10" : "border-[var(--border)] bg-surface-2/50 hover:bg-surface-2"}`}
                      >
                        <Avatar member={t} size={34} />
                        <span>
                          <span className="block text-[13px] font-bold text-text-primary">{t.short}</span>
                          <span className="block text-[11.5px] text-text-tertiary">{t.roleLabel}</span>
                        </span>
                      </button>
                    ))}
                    <div className={`rounded-2xl border px-4 py-3 flex items-center gap-3 ${backupId && others.some((o) => o.id === backupId) ? "border-violet-500 bg-violet-500/10" : "border-[var(--border)] bg-surface-2/50"}`}>
                      <span className="w-[34px] h-[34px] rounded-full bg-slate-500 text-white flex items-center justify-center text-[16px] font-bold shrink-0">+</span>
                      <div className="flex-1 min-w-0">
                        <div className="text-[13px] font-bold text-text-primary">Otro</div>
                        {showOtherBackup || (backupId && others.some((o) => o.id === backupId)) ? (
                          <select
                            aria-label="Elegir otro backup"
                            value={others.some((o) => o.id === backupId) ? backupId ?? "" : ""}
                            onChange={(e) => setBackupId(e.target.value || null)}
                            className="mt-0.5 w-full h-7 rounded-lg bg-surface border border-[var(--border)] text-[12px] text-text-primary px-2 outline-none"
                          >
                            <option value="">Buscar en equipo…</option>
                            {others.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.short} · {o.roleLabel}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <button type="button" onClick={() => setShowOtherBackup(true)} className="text-[11.5px] text-text-tertiary hover:text-text-primary cursor-pointer">
                            Buscar en equipo
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 rounded-2xl bg-blue-500/10 border border-blue-500/25 px-4 py-3.5 flex gap-3">
                    <span className="w-8 h-8 rounded-full bg-blue-500 text-white flex items-center justify-center shrink-0">
                      <Info className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="text-[13px] font-bold text-blue-700 dark:text-blue-300">Impacto estimado de tu ausencia</div>
                      <p className="text-[12.5px] text-text-secondary leading-snug mt-0.5">
                        {affected.total === 0
                          ? "No marcaste piezas del plan para delegar."
                          : `${affected.total} ${affected.total === 1 ? "pieza" : "piezas"} (${[affected.casaLuifer ? `${affected.casaLuifer} de Casa Luifer` : "", affected.montana ? `${affected.montana} de Montana` : ""].filter(Boolean).join(" · ")}) ${backup ? `pasan a ${backup.short}, que las verá en su plan de esos días.` : "quedan sin cubrir: el admin asignará un backup."}`}
                      </p>
                    </div>
                  </div>
                </section>
              </>
            )}

            {/* ── Paso 3 ── */}
            {step === 3 && (
              <section>
                <h2 className={sectionTitle}>Revisa tu reporte</h2>
                <p className={sectionHint}>Confirma que todo esté correcto. Una vez enviado ya no se puede editar; solo anular.</p>
                <dl className="mt-4 rounded-2xl border border-[var(--border)] divide-y divide-[var(--border)] overflow-hidden">
                  <Row label="Tipo">
                    <span className="inline-flex items-center gap-2">
                      <TypeIcon type={type} className={`w-4 h-4 ${meta.text}`} /> {eventTitle({ type, reasonCategory: category })}
                    </span>
                  </Row>
                  <Row label="Fechas">
                    {fmtDateLong(startDate)}
                    {allDay && endDate !== startDate ? ` → ${fmtDateLong(endDate)}` : ""}
                  </Row>
                  <Row label="Horario">{allDay ? "Todo el día" : fmtTimeRange({ allDay, startTime, endTime })}</Row>
                  <Row label="Duración">{durationLabel(input)}</Row>
                  <Row label="Motivo">{category}</Row>
                  <Row label="Justificación">
                    <span className="whitespace-pre-wrap text-text-secondary">{reason}</span>
                  </Row>
                  <Row label="Backup">{backup ? backup.name : "Lo asigna el admin"}</Row>
                  <Row label="Piezas delegadas">
                    {affectedTasks.length === 0 ? (
                      <span className="text-text-tertiary">Ninguna</span>
                    ) : (
                      <ul className="flex flex-col gap-1.5">
                        {groupTasksByDay(affectedTasks).map((g) => (
                          <li key={g.date} className="text-[12.5px]">
                            <span className="font-bold">{fmtDateLong(g.date)}</span>
                            <span className="text-text-secondary"> · {g.tasks.map((t) => t.title).join(", ")}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Row>
                  <Row label="Impacto estimado">
                    <span className={`font-bold ${IMPACT_META[impact].cls}`}>{IMPACT_META[impact].label}</span>
                  </Row>
                </dl>
                {warnings.length > 0 && (
                  <div className="mt-4 rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-2.5 text-[12px] text-amber-800 dark:text-amber-300 flex gap-2">
                    <Info className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{warnings[0]}</span>
                  </div>
                )}
              </section>
            )}

            {/* Navegación del asistente */}
            <div className="flex items-center justify-between pt-2 border-t border-[var(--border)] -mb-1">
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                disabled={step === 1 || busy}
                className="h-10 px-4 rounded-xl text-[12.5px] font-semibold text-text-secondary hover:bg-surface-2 cursor-pointer disabled:opacity-40 disabled:cursor-default mt-4"
              >
                Atrás
              </button>
              {step < 3 ? (
                <button type="button" onClick={next} className="h-10 px-5 rounded-xl text-[12.5px] font-bold bg-text-primary text-bg hover:opacity-90 cursor-pointer mt-4">
                  Continuar
                </button>
              ) : (
                <button type="button" onClick={send} disabled={busy} className="h-10 px-5 rounded-xl text-[12.5px] font-bold bg-violet-600 text-white hover:bg-violet-700 cursor-pointer disabled:opacity-60 flex items-center gap-2 mt-4">
                  {saving === "send" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {editingId && editingStatus === "pendiente" ? "Guardar cambios" : "Enviar reporte"}
                </button>
              )}
            </div>
          </div>

          {/* ───────── Panel lateral ───────── */}
          <aside className="flex flex-col gap-5">
            <div className={`${card} p-5`}>
              <div className="flex items-center gap-2 text-[14px] font-bold text-text-primary">
                <ClipboardList className="w-4 h-4 text-violet-500" /> Resumen del reporte
              </div>
              <dl className="mt-4 flex flex-col gap-3.5 border-t border-[var(--border)] pt-4">
                <SummaryRow label="Tipo">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-bold text-text-primary">{eventTitle({ type, reasonCategory: category })}</span>
                    <span className={`inline-flex items-center h-5 px-2 rounded-full border text-[9.5px] font-bold uppercase tracking-wide ${IMPACT_META[impact].dot.replace("bg-", "border-")} ${IMPACT_META[impact].cls}`}>
                      {impact}
                    </span>
                  </span>
                </SummaryRow>
                <SummaryRow label="Fecha">
                  <span className="text-[14px] font-bold text-text-primary">
                    {fmtDateLong(startDate)}
                    {allDay && endDate !== startDate ? ` → ${fmtDateLong(endDate)}` : ""}
                  </span>
                </SummaryRow>
                <SummaryRow label="Horario">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-bold text-text-primary">{allDay ? "Todo el día" : fmtTimeRange({ allDay, startTime, endTime }) || "—"}</span>
                    <span className="inline-flex items-center h-5 px-2 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[10px] font-bold">{durationLabel(input)}</span>
                  </span>
                </SummaryRow>
                <SummaryRow label="Backup">
                  <span className="text-[14px] font-bold text-text-primary">{backup ? `${backup.short} · ${backup.roleLabel}` : "Por asignar"}</span>
                </SummaryRow>
                <SummaryRow label="Piezas que delegas">
                  <span className="text-[14px] font-bold text-text-primary">
                    {affected.total === 0 ? "Ninguna" : `${affected.total} ${affected.total === 1 ? "pieza" : "piezas"}`}
                  </span>
                  {affected.total > 0 && (
                    <span className="block text-[11.5px] text-text-tertiary mt-0.5">
                      {[affected.casaLuifer ? `${affected.casaLuifer} Casa Luifer` : "", affected.montana ? `${affected.montana} Montana` : ""].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </SummaryRow>
              </dl>
            </div>

            <div className={`${card} p-5`}>
              <div className="flex items-center gap-2 text-[14px] font-bold text-text-primary">
                <ShieldCheck className="w-4 h-4 text-emerald-500" /> Políticas y proceso
              </div>
              <ul className="mt-4 flex flex-col gap-3.5 border-t border-[var(--border)] pt-4">
                <li className="flex gap-3">
                  <span className="w-7 h-7 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <CalendarClock className="w-3.5 h-3.5" />
                  </span>
                  <p className="text-[12px] text-text-secondary leading-snug">Reporta con mínimo 24 h de anticipación los permisos planificados.</p>
                </li>
                <li className="flex gap-3">
                  <span className="w-7 h-7 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <EyeOff className="w-3.5 h-3.5" />
                  </span>
                  <p className="text-[12px] text-text-secondary leading-snug">Toda la justificación es confidencial y solo visible para el administrador.</p>
                </li>
              </ul>
            </div>

            <div className={`${card} p-5`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[14px] font-bold text-text-primary">
                  <History className="w-4 h-4 text-violet-500" /> Mis últimos reportes
                </div>
                <button type="button" onClick={onGoHistory} className="text-[12px] font-bold text-violet-600 dark:text-violet-300 hover:underline cursor-pointer">
                  Ver todos
                </button>
              </div>
              <div className="mt-3 border-t border-[var(--border)] pt-3 flex flex-col gap-3">
                {recentError && <p className="text-[11.5px] text-rose-600 dark:text-rose-300">{recentError}</p>}
                {!recentError && recent.length === 0 && <p className="text-[12px] text-text-tertiary py-2">Aún no has reportado novedades.</p>}
                {recent.slice(0, 3).map((n) => {
                  const p = parseIso(n.startDate);
                  return (
                    <div key={n.id} className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-surface-2 border border-[var(--border)] flex flex-col items-center justify-center shrink-0 leading-none">
                        <span className="text-[15px] font-bold text-text-primary">{String(p.d).padStart(2, "0")}</span>
                        <span className="text-[9px] font-semibold uppercase text-text-tertiary mt-0.5">{monthShort(p.m - 1)}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-bold text-text-primary truncate">{eventTitle(n)}</div>
                        <div className="text-[11.5px] text-text-tertiary truncate">{n.allDay ? durationLabel(n) : fmtTimeRange(n).replace(/ (AM|PM)/g, "")}</div>
                      </div>
                      <StatusBadge status={n.status} />
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

// ─── Subcomponentes de formulario ────────────────────────────────────────────

function FieldError({ text }: { text: string }) {
  return (
    <p role="alert" className="text-[12px] font-semibold text-rose-600 dark:text-rose-300 mt-2">
      {text}
    </p>
  );
}

function DateField({
  label,
  value,
  onChange,
  sub,
  min,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  sub: string;
  min?: string;
  disabled?: boolean;
}) {
  return (
    <label className={`block ${disabled ? "opacity-60" : ""}`}>
      <span className="text-[10.5px] font-bold uppercase tracking-wider text-text-tertiary mb-1.5 block">{label}</span>
      <span className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-surface-2/50 px-4 py-2.5 focus-within:border-violet-500 transition">
        <CalendarClock className="w-4 h-4 text-violet-500 shrink-0" />
        <span className="flex-1 min-w-0">
          <input
            type="date"
            value={value}
            min={min}
            disabled={disabled}
            onChange={(e) => e.target.value && onChange(e.target.value)}
            className="w-full bg-transparent text-[14px] font-bold text-text-primary outline-none disabled:cursor-not-allowed"
          />
          <span className="block text-[11px] text-text-tertiary -mt-0.5">{sub}</span>
        </span>
      </span>
    </label>
  );
}

function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const suffix = value ? fmtTime12(value).slice(-2) : "";
  return (
    <label className="block">
      <span className="text-[10.5px] font-bold uppercase tracking-wider text-text-tertiary mb-1.5 block">{label}</span>
      <span className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-surface-2/50 px-4 h-14 focus-within:border-violet-500 transition">
        <Timer className="w-4 h-4 text-violet-500 shrink-0" />
        <input
          type="time"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="flex-1 min-w-0 bg-transparent text-[20px] font-bold text-text-primary outline-none tabular-nums [&::-webkit-calendar-picker-indicator]:hidden"
        />
        <span className="h-6 px-2.5 rounded-md bg-violet-500/15 text-violet-700 dark:text-violet-300 text-[11px] font-bold flex items-center">{suffix}</span>
      </span>
    </label>
  );
}

function SummaryRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-0.5">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-3 px-4 py-3 text-[13px]">
      <dt className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary pt-0.5">{label}</dt>
      <dd className="text-text-primary font-medium min-w-0">{children}</dd>
    </div>
  );
}

// ─── Plan de esos días: qué debe hacer la persona y qué delega ───────────────

function DelegationPlan({
  days,
  isDelegated,
  onToggle,
  onToggleDay,
  backup,
  partial,
}: {
  days: DayPlanView[];
  isDelegated: (t: PlanTask) => boolean;
  onToggle: (t: PlanTask) => void;
  onToggleDay: (day: DayPlanView, on: boolean) => void;
  backup: TeamMember | null;
  partial: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? days : days.slice(0, 3);
  const total = days.reduce((n, d) => n + d.tasks.length, 0);

  return (
    <section aria-label="Tu plan en esos días">
      <h2 className={sectionTitle}>Lo que tienes que hacer en esos días</h2>
      <p className={sectionHint}>
        Estas son las piezas de tu plan continuo de los días de tu novedad.{" "}
        {backup ? (
          <>
            Marca las que <strong className="text-text-secondary">no vas a hacer</strong>: se delegan a <strong className="text-text-secondary">{backup.short}</strong>.
          </>
        ) : (
          <>
            Marca las que <strong className="text-text-secondary">no vas a hacer</strong>. Elige un backup abajo para delegárselas.
          </>
        )}
      </p>

      {days.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-[var(--border)] px-4 py-6 text-center text-[12.5px] text-text-tertiary">
          No hay un plan diario configurado para estos días (fines de semana o integrante sin plan). El admin definirá la cobertura.
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-3.5">
          {partial && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-2.5 text-[12px] text-amber-800 dark:text-amber-300">
              Como tu permiso es por horas, marcamos solo la parte del día que cubre tu ausencia. Ajústalo si hace falta.
            </div>
          )}
          {visible.map((d) => {
            const picked = d.tasks.filter(isDelegated).length;
            const brands = (["Casa Luifer", "Montana"] as const)
              .map((brand) => ({ brand, list: d.tasks.filter((t) => t.brand === brand) }))
              .filter((b) => b.list.length > 0);
            return (
              <div key={d.date} className="rounded-2xl border border-[var(--border)] overflow-hidden bg-surface">
                <div className="px-4 py-3 flex items-center gap-3 flex-wrap bg-surface-2/50 border-b border-[var(--border)]" style={d.color ? { boxShadow: `inset 4px 0 0 ${d.color}` } : undefined}>
                  <div className="text-[14px] font-bold text-text-primary">{fmtWeekday(d.date)} {fmtDateLong(d.date).slice(4, 6)} {fmtDateLong(d.date).slice(7, 10)}</div>
                  {d.theme && <span className="h-6 px-2.5 rounded-full bg-surface border border-[var(--border)] text-[11px] font-semibold text-text-secondary flex items-center">Temática · {d.theme}</span>}
                  {d.tag && <span className="h-6 px-2.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold flex items-center">{d.tag}</span>}
                  <span className="ml-auto text-[11.5px] text-text-tertiary tabular-nums">
                    {picked} de {d.tasks.length} {d.tasks.length === 1 ? "pieza" : "piezas"} delegadas
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleDay(d, picked !== d.tasks.length)}
                    className="text-[11.5px] font-bold text-violet-600 dark:text-violet-300 hover:underline cursor-pointer"
                  >
                    {picked === d.tasks.length ? "Quitar todas" : "Delegar todas"}
                  </button>
                </div>
                {d.note && <p className="px-4 pt-3 text-[11.5px] text-text-tertiary">{d.note}</p>}
                <div className={`p-3 grid grid-cols-1 ${brands.length > 1 ? "md:grid-cols-2" : ""} gap-3`}>
                  {brands.map(({ brand, list }) => (
                    <div key={brand}>
                      <div className="flex items-center gap-2 px-1 pb-2 text-[11px] font-bold uppercase tracking-wider text-text-tertiary">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: BRAND_COLOR[brand] }} />
                        {brand}
                        <span className="font-semibold normal-case tracking-normal">· {list.reduce((n, t) => n + t.qty, 0)} {list.reduce((n, t) => n + t.qty, 0) === 1 ? "pieza" : "piezas"}</span>
                      </div>
                      <ul className="flex flex-col gap-1.5">
                        {list.map((t) => {
                          const on = isDelegated(t);
                          return (
                            <li key={taskKey(t)}>
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={on}
                                onClick={() => onToggle(t)}
                                className={`w-full text-left rounded-xl border px-3 py-2.5 flex items-center gap-3 cursor-pointer transition ${on ? "border-violet-500/60 bg-violet-500/10" : "border-[var(--border)] hover:bg-surface-2"}`}
                              >
                                <span className={`w-5 h-5 rounded-md shrink-0 flex items-center justify-center border ${on ? "bg-violet-600 border-violet-600 text-white" : "border-border-strong"}`}>
                                  {on && <Check className="w-3.5 h-3.5" />}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-[13px] font-semibold text-text-primary">
                                    {t.qty > 1 ? `${t.qty} · ` : ""}
                                    {t.title}
                                  </span>
                                  <span className="block text-[11.5px] text-text-tertiary truncate">{t.hint}</span>
                                </span>
                                {on ? (
                                  backup ? (
                                    <span className="flex items-center gap-1.5 shrink-0 text-[11px] font-bold text-violet-700 dark:text-violet-300">
                                      <Avatar member={backup} size={20} /> {backup.short}
                                    </span>
                                  ) : (
                                    <span className="shrink-0 text-[10.5px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-300">Sin asignar</span>
                                  )
                                ) : (
                                  <span className="shrink-0 text-[10.5px] font-semibold text-text-tertiary">Lo haces tú</span>
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          {days.length > 3 && (
            <button type="button" onClick={() => setShowAll((v) => !v)} className="self-center text-[12.5px] font-bold text-violet-600 dark:text-violet-300 hover:underline cursor-pointer">
              {showAll ? "Ver menos días" : `Ver los ${days.length - 3} días restantes (${total} piezas en total)`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
