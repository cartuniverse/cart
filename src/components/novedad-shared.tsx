"use client";

// Piezas compartidas del gestor de novedades: insignias, avatar, carga de datos,
// modal de detalle con historial de trazabilidad y modal de registro del admin.

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Ban, CircleHelp, Clock, HeartPulse, Loader2, Sun, X } from "lucide-react";
import {
  IMPACT_META,
  REASON_CATEGORIES,
  STATUS_META,
  TEAM,
  TYPE_META,
  TYPE_ORDER,
  defaultContingency,
  durationLabel,
  eventTitle,
  fmtDateLong,
  fmtRange,
  fmtTimeRange,
  isActiveStatus,
  resolveMember,
  validateNovedad,
  MAX_REASON,
  type ContingencyStep,
  type Novedad,
  type NovedadInput,
  type NovedadType,
  type TeamMember,
} from "@/lib/novedades-core";
import { piecesAtRisk, describePiecesAtRisk, BRAND_COLOR, countTasks, defaultAffectedTasks, groupTasksByDay } from "@/lib/novedades-plan";
import {
  createNovedad,
  deleteDraft,
  listNovedades,
  setNovedadStatus,
  updateCoverage,
  type Actor,
  type NovedadFilter,
} from "@/lib/novedades-db";
import { todayIsoBogota } from "@/lib/evidence";

// ─── Iconos y badges ─────────────────────────────────────────────────────────

export function TypeIcon({ type, className = "w-4 h-4" }: { type: NovedadType; className?: string }) {
  const icon = TYPE_META[type].icon;
  if (icon === "clock") return <Clock className={className} />;
  if (icon === "heart") return <HeartPulse className={className} />;
  if (icon === "sun") return <Sun className={className} />;
  return <CircleHelp className={className} />;
}

export function TypeTile({ type, size = "md" }: { type: NovedadType; size?: "sm" | "md" }) {
  const m = TYPE_META[type];
  const dim = size === "sm" ? "w-8 h-8 rounded-lg" : "w-10 h-10 rounded-xl";
  return (
    <div className={`${dim} shrink-0 flex items-center justify-center border ${m.soft} ${m.text}`}>
      <TypeIcon type={type} className={size === "sm" ? "w-4 h-4" : "w-5 h-5"} />
    </div>
  );
}

export function StatusBadge({ status }: { status: Novedad["status"] }) {
  const m = STATUS_META[status];
  return (
    <span className={`inline-flex items-center h-5 px-2 rounded-full border text-[9.5px] font-bold uppercase tracking-wide ${m.cls}`}>
      {m.label}
    </span>
  );
}

export function ImpactTag({ impact }: { impact: Novedad["impact"] }) {
  const m = IMPACT_META[impact];
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide ${m.cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${m.dot}`} />
      {m.label}
    </span>
  );
}

export function Avatar({ member, size = 36 }: { member: TeamMember; size?: number }) {
  return (
    <div
      className="shrink-0 rounded-full flex items-center justify-center text-white font-bold"
      style={{ width: size, height: size, backgroundColor: member.color, fontSize: Math.max(10, size * 0.34) }}
      aria-hidden
    >
      {member.initials}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div role="alert" className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-4 py-3 text-[12.5px] font-semibold text-rose-700 dark:text-rose-300 flex items-start gap-2">
      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

// ─── Carga de datos ──────────────────────────────────────────────────────────

/** Carga novedades con el filtro dado y se refresca sola cuando otra vista cambia algo. */
export function useNovedades(filter: NovedadFilter, enabled = true) {
  const [items, setItems] = useState<Novedad[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(filter);

  const reload = useCallback(async () => {
    if (!enabled) return;
    try {
      setError(null);
      setItems(await listNovedades(JSON.parse(key)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron cargar las novedades.");
    } finally {
      setLoading(false);
    }
  }, [key, enabled]);

  useEffect(() => {
    reload();
    window.addEventListener("novedades_updated", reload);
    return () => window.removeEventListener("novedades_updated", reload);
  }, [reload]);

  return { items, loading, error, reload };
}

// ─── Modal base ──────────────────────────────────────────────────────────────

export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div
        className={`relative w-full ${wide ? "max-w-2xl" : "max-w-lg"} max-h-[92vh] overflow-y-auto bg-surface rounded-3xl shadow-2xl border border-[var(--border)]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-surface px-6 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <h2 className="text-[16px] font-bold text-text-primary">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="w-8 h-8 rounded-full bg-surface-2 flex items-center justify-center text-text-secondary hover:text-text-primary cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

const fieldCls =
  "w-full h-10 rounded-xl bg-surface-2 border border-[var(--border)] px-3 text-[13px] text-text-primary outline-none focus:border-text-tertiary";
const labelCls = "text-[11px] font-bold uppercase tracking-wide text-text-tertiary mb-1.5 block";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">{label}</div>
      <div className="text-[13px] text-text-primary mt-0.5">{children}</div>
    </div>
  );
}

// ─── Modal de detalle (admin y dueño) ────────────────────────────────────────

type DetailProps = {
  novedad: Novedad;
  /** viewer: solo lectura (sin justificación ni acciones). */
  mode: "admin" | "owner" | "viewer";
  actor: Actor;
  onClose: () => void;
  /** Se llama tras cualquier cambio para que la vista recargue. */
  onChanged: () => void;
  /** Solo dueño: abrir el borrador en el formulario. */
  onEditDraft?: (id: string) => void;
};

export function NovedadDetailModal({ novedad: initial, mode, actor, onClose, onChanged, onEditDraft }: DetailProps) {
  const [n, setN] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | "rechazado" | "anulado">(null);
  const [note, setNote] = useState("");
  const member = resolveMember(n.ownerId, n.ownerRole, n.ownerName);
  const isAdmin = mode === "admin";
  const terminal = n.status === "rechazado" || n.status === "anulado";

  const run = async (fn: () => Promise<Novedad | void>, closeAfter = false) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fn();
      if (res) setN(res);
      onChanged();
      if (closeAfter) onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo completar la acción.");
    } finally {
      setBusy(false);
      setConfirm(null);
      setNote("");
    }
  };

  const toggleStep = (i: number) => {
    const steps: ContingencyStep[] = n.contingency.map((s, idx) => (idx === i ? { ...s, done: !s.done } : s));
    run(() => updateCoverage(n.id, { contingency: steps }));
  };

  const assignBackup = (id: string) => {
    const m = TEAM.find((t) => t.id === id) ?? null;
    run(() => updateCoverage(n.id, { backupId: m?.id ?? null, backupName: m?.short ?? null }));
  };

  const startPlan = () =>
    run(() => updateCoverage(n.id, { contingency: defaultContingency({ backupName: n.backupName, impact: n.impact, type: n.type }) }));

  const pieces = describePiecesAtRisk(piecesAtRisk(member.id, n));
  const timeRange = fmtTimeRange(n);

  return (
    <Modal title="Detalle de la novedad" onClose={onClose} wide>
      <div className="flex flex-col gap-5">
        <div className="flex items-start gap-3">
          <TypeTile type={n.type} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-bold text-text-primary">{eventTitle(n)}</h3>
              <StatusBadge status={n.status} />
            </div>
            <div className="text-[12px] text-text-secondary mt-0.5">
              {fmtRange(n.startDate, n.endDate)} · {durationLabel(n)}
              {timeRange ? ` · ${timeRange}` : ""}
            </div>
          </div>
          <ImpactTag impact={n.impact} />
        </div>

        {error && (
          <div role="alert" className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-3.5 py-2.5 text-[12px] font-semibold text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5 rounded-2xl bg-surface-2/50 border border-[var(--border)] p-4">
          <Field label="Integrante">
            <div className="flex items-center gap-2">
              <Avatar member={member} size={24} />
              <span>{n.ownerName}</span>
              <span className="text-text-tertiary text-[11px]">· {member.roleLabel}</span>
            </div>
          </Field>
          <Field label="Tipo">{TYPE_META[n.type].label}</Field>
          <Field label="Desde">{fmtDateLong(n.startDate)}</Field>
          <Field label="Hasta">{fmtDateLong(n.endDate)}</Field>
          <Field label="Motivo">{n.reasonCategory || "—"}</Field>
          <Field label="Reportado por">{n.createdBy || n.ownerName}</Field>
          {mode !== "viewer" && (
            <div className="sm:col-span-2">
              <Field label="Justificación (confidencial)">
                <p className="whitespace-pre-wrap leading-relaxed text-text-secondary">{n.reason || "—"}</p>
              </Field>
            </div>
          )}
          <div className="sm:col-span-2">
            <Field label="Qué se afecta">{n.affectedTasks.length > 0 ? `${countTasks(n.affectedTasks).total} piezas del plan diario` : pieces}</Field>
          </div>
          {n.affectedTasks.length > 0 && (
            <div className="sm:col-span-2">
              <Field label={n.backupName ? `Piezas delegadas a ${n.backupName}` : "Piezas por cubrir (sin backup)"}>
                <ul className="flex flex-col gap-2 mt-1">
                  {groupTasksByDay(n.affectedTasks).map((g) => (
                    <li key={g.date} className="rounded-xl border border-[var(--border)] bg-surface px-3 py-2">
                      <div className="text-[12px] font-bold text-text-primary">{fmtDateLong(g.date)}</div>
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {g.tasks.map((t) => (
                          <span key={`${t.brand}${t.key}`} className="inline-flex items-center gap-1.5 h-6 px-2 rounded-full bg-surface-2 text-[11px] font-semibold text-text-secondary">
                            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: BRAND_COLOR[t.brand] }} />
                            {t.title} · {t.brand === "Casa Luifer" ? "CL" : "MT"}
                          </span>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </Field>
            </div>
          )}
        </div>

        {/* Backup */}
        <div>
          <div className={labelCls}>Backup</div>
          {isAdmin && !terminal ? (
            <select value={n.backupId ?? ""} onChange={(e) => assignBackup(e.target.value)} disabled={busy} className={fieldCls}>
              <option value="">Sin backup asignado</option>
              {TEAM.filter((t) => t.id !== member.id).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.roleLabel}
                </option>
              ))}
            </select>
          ) : (
            <div className="text-[13px] text-text-primary">{n.backupName ?? <span className="text-text-tertiary">Sin backup asignado</span>}</div>
          )}
        </div>

        {/* Plan de contingencia */}
        {(isAdmin || n.contingency.length > 0) && isActiveStatus(n.status) && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <div className={labelCls + " !mb-0"}>Plan de contingencia</div>
              {isAdmin && n.contingency.length === 0 && (
                <button type="button" onClick={startPlan} disabled={busy} className="text-[11.5px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer disabled:opacity-60">
                  Generar plan sugerido
                </button>
              )}
            </div>
            {n.contingency.length === 0 ? (
              <p className="text-[12px] text-text-tertiary">Aún no hay un plan definido.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {n.contingency.map((s, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      disabled={!isAdmin || busy}
                      onClick={() => toggleStep(i)}
                      className="w-full flex items-start gap-3 text-left rounded-xl border border-[var(--border)] px-3 py-2.5 enabled:hover:bg-surface-2 enabled:cursor-pointer"
                    >
                      <span className={`mt-0.5 w-5 h-5 rounded-full shrink-0 flex items-center justify-center text-[11px] font-bold ${s.done ? "bg-emerald-500 text-white" : "bg-surface-2 text-text-tertiary border border-[var(--border)]"}`}>
                        {s.done ? "✓" : i + 1}
                      </span>
                      <span>
                        <span className="block text-[12.5px] font-semibold text-text-primary">{s.label}</span>
                        <span className="block text-[11.5px] text-text-tertiary">{s.detail}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Trazabilidad */}
        <div>
          <div className={labelCls}>Historial de trazabilidad</div>
          <ol className="relative flex flex-col gap-3 pl-5 border-l border-[var(--border)] ml-1.5">
            {n.statusHistory.length === 0 && <li className="text-[12px] text-text-tertiary">Sin movimientos registrados.</li>}
            {n.statusHistory.map((h, i) => (
              <li key={i} className="relative">
                <span className="absolute -left-[26px] top-1 w-2.5 h-2.5 rounded-full bg-text-tertiary border-2 border-surface" />
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={h.status} />
                  <span className="text-[12px] text-text-primary font-semibold">{h.by}</span>
                  <span className="text-[11px] text-text-tertiary">
                    {new Date(h.at).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" })}
                  </span>
                </div>
                {h.note && <p className="text-[12px] text-text-secondary mt-1 whitespace-pre-wrap">“{h.note}”</p>}
              </li>
            ))}
          </ol>
        </div>

        {/* Acciones */}
        {confirm ? (
          <div className="rounded-2xl border border-[var(--border)] bg-surface-2/50 p-4 flex flex-col gap-3">
            <div className="text-[13px] font-bold text-text-primary">
              {confirm === "rechazado" ? "Rechazar esta novedad" : "Anular esta novedad"}
            </div>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={300}
              placeholder={confirm === "rechazado" ? "Explica el motivo del rechazo (visible para el integrante)" : "Motivo de la anulación (queda en el historial)"}
              className="w-full rounded-xl bg-surface border border-[var(--border)] px-3 py-2 text-[13px] text-text-primary outline-none focus:border-text-tertiary resize-none"
            />
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setConfirm(null)} disabled={busy} className="h-9 px-4 rounded-xl text-[12.5px] font-semibold text-text-secondary hover:bg-surface-2 cursor-pointer">
                Volver
              </button>
              <button
                type="button"
                disabled={busy || (confirm === "rechazado" && note.trim().length < 5)}
                onClick={() => run(() => setNovedadStatus(n.id, confirm, actor, note))}
                className="h-9 px-4 rounded-xl text-[12.5px] font-bold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer flex items-center gap-2"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirmar {confirm === "rechazado" ? "rechazo" : "anulación"}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2 justify-end">
            {mode === "owner" && (n.status === "borrador" || n.status === "pendiente") && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(n.status === "pendiente" ? "¿Eliminar este reporte? Se borra por completo y el admin ya no lo verá." : "¿Eliminar este borrador?")) run(() => deleteDraft(n.id), true);
                  }}
                  className="h-10 px-4 rounded-xl text-[12.5px] font-semibold text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                >
                  {n.status === "pendiente" ? "Eliminar" : "Eliminar borrador"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onEditDraft?.(n.id);
                    onClose();
                  }}
                  className="h-10 px-4 rounded-xl text-[12.5px] font-bold bg-violet-600 text-white hover:bg-violet-700 cursor-pointer"
                >
                  {n.status === "pendiente" ? "Editar reporte" : "Continuar editando"}
                </button>
              </>
            )}
            {((mode === "owner" && n.status === "pendiente") || (isAdmin && isActiveStatus(n.status))) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirm("anulado")}
                className="h-10 px-4 rounded-xl text-[12.5px] font-semibold text-text-secondary border border-[var(--border)] hover:bg-surface-2 cursor-pointer flex items-center gap-1.5"
              >
                <Ban className="w-3.5 h-3.5" /> Anular
              </button>
            )}
            {isAdmin && n.status === "pendiente" && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirm("rechazado")}
                  className="h-10 px-4 rounded-xl text-[12.5px] font-bold text-rose-600 border border-rose-500/40 hover:bg-rose-500/10 cursor-pointer"
                >
                  Rechazar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => setNovedadStatus(n.id, "aprobado", actor))}
                  className="h-10 px-5 rounded-xl text-[12.5px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer flex items-center gap-2"
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Aprobar
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

// ─── Modal: el admin registra una novedad en nombre de alguien ───────────────

export function AdminRegisterModal({
  actor,
  initialDate,
  onClose,
  onCreated,
}: {
  actor: Actor;
  initialDate?: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const today = todayIsoBogota();
  const [personId, setPersonId] = useState(TEAM[0].id);
  const [type, setType] = useState<NovedadType>("permiso");
  const [allDay, setAllDay] = useState(true);
  const [startDate, setStartDate] = useState(initialDate ?? today);
  const [endDate, setEndDate] = useState(initialDate ?? today);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("13:00");
  const [category, setCategory] = useState(REASON_CATEGORIES.permiso[0]);
  const [reason, setReason] = useState("");
  const [backupId, setBackupId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const person = useMemo(() => TEAM.find((t) => t.id === personId) ?? TEAM[0], [personId]);

  const changeType = (t: NovedadType) => {
    setType(t);
    setCategory(REASON_CATEGORIES[t][0]);
    if (t !== "permiso") setAllDay(true);
  };

  const submit = async () => {
    const backup = TEAM.find((t) => t.id === backupId) ?? null;
    const input: NovedadInput = {
      type,
      allDay,
      startDate,
      endDate: allDay ? endDate : startDate,
      startTime: allDay ? null : startTime,
      endTime: allDay ? null : endTime,
      reasonCategory: category,
      reason,
      backupId: backup?.id ?? null,
      backupName: backup?.short ?? null,
      affectedTasks: [],
    };
    input.affectedTasks = defaultAffectedTasks(person.id, input);
    const errs = validateNovedad(input);
    const first = Object.values(errs)[0];
    if (first) return setError(first);
    setBusy(true);
    setError(null);
    try {
      await createNovedad(input, { id: person.id, name: person.name, role: person.role }, "aprobado", actor, `Registrado por ${actor.name}`);
      onCreated();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo registrar la novedad.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Registrar eventualidad" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-[12px] text-text-secondary leading-snug">
          Queda registrada como <strong className="text-text-primary">aprobada</strong> a nombre del integrante, con tu nombre en el historial.
        </p>
        {error && (
          <div role="alert" className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-3.5 py-2.5 text-[12px] font-semibold text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
        <div>
          <label className={labelCls}>Integrante</label>
          <select value={personId} onChange={(e) => setPersonId(e.target.value)} className={fieldCls}>
            {TEAM.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} · {t.roleLabel}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>Tipo</label>
          <div className="grid grid-cols-4 gap-2">
            {TYPE_ORDER.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => changeType(t)}
                className={`h-10 rounded-xl border text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                  type === t ? `${TYPE_META[t].soft} ${TYPE_META[t].text}` : "border-[var(--border)] text-text-secondary hover:bg-surface-2"
                }`}
              >
                <TypeIcon type={t} className="w-3.5 h-3.5" />
                {TYPE_META[t].label}
              </button>
            ))}
          </div>
        </div>
        {type === "permiso" && (
          <label className="flex items-center gap-2 text-[12.5px] text-text-primary cursor-pointer">
            <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="w-4 h-4" />
            Es por todo el día
          </label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Desde</label>
            <input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); if (endDate < e.target.value || !allDay) setEndDate(e.target.value); }} className={fieldCls} />
          </div>
          <div>
            <label className={labelCls}>Hasta</label>
            <input type="date" value={allDay ? endDate : startDate} min={startDate} disabled={!allDay} onChange={(e) => setEndDate(e.target.value)} className={`${fieldCls} disabled:opacity-60`} />
          </div>
          {!allDay && (
            <>
              <div>
                <label className={labelCls}>Hora desde</label>
                <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={fieldCls} />
              </div>
              <div>
                <label className={labelCls}>Hora hasta</label>
                <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={fieldCls} />
              </div>
            </>
          )}
        </div>
        <div>
          <label className={labelCls}>Motivo</label>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {REASON_CATEGORIES[type].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className={`h-7 px-3 rounded-full border text-[11.5px] font-semibold cursor-pointer ${
                  category === c ? `${TYPE_META[type].soft} ${TYPE_META[type].text}` : "border-[var(--border)] text-text-secondary hover:bg-surface-2"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, MAX_REASON))}
            rows={3}
            placeholder="Describe brevemente la situación"
            className="w-full rounded-xl bg-surface-2 border border-[var(--border)] px-3 py-2 text-[13px] text-text-primary outline-none focus:border-text-tertiary resize-none"
          />
        </div>
        <div>
          <label className={labelCls}>Backup (opcional)</label>
          <select value={backupId} onChange={(e) => setBackupId(e.target.value)} className={fieldCls}>
            <option value="">Sin backup</option>
            {TEAM.filter((t) => t.id !== person.id).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} · {t.roleLabel}
              </option>
            ))}
          </select>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} disabled={busy} className="h-10 px-4 rounded-xl text-[12.5px] font-semibold text-text-secondary hover:bg-surface-2 cursor-pointer">
            Cancelar
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="h-10 px-5 rounded-xl text-[12.5px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer flex items-center gap-2"
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Registrar
          </button>
        </div>
      </div>
    </Modal>
  );
}
