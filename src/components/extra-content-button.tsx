"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ImagePlus, Loader2, Minus, Plus, Sparkles, Trash2, X } from "lucide-react";
import { addExtraContent, deleteExtraContent, getExtraContent, type ExtraContentItem } from "@/lib/supabase";
import {
  EXTRA_FORMATS,
  EXTRA_PROJECTS,
  EXTRA_STATUS_META,
  MAX_QUANTITY,
  MIN_DESCRIPTION,
  ROLE_LABEL,
  currentWeekDays,
  formatDayLabel,
  recentDays,
  registrableDays,
  type ExtraRole,
} from "@/lib/extra-content";
import { todayIsoBogota, validateEvidenceFile } from "@/lib/evidence";

type Props = {
  role: ExtraRole;
  ownerId: string;
  ownerName: string;
  /** Clases del botón (por defecto, el estilo compacto del encabezado). */
  className?: string;
};

/**
 * Botón visible "Registrar contenido adicional" + modal con formulario e historial de la semana.
 * El contenido adicional queda en una tabla aparte (auditable) y lo revisa el director.
 */
export function ExtraContentButton({ role, ownerId, ownerName, className }: Props) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"nuevo" | "historial">("nuevo");
  const [items, setItems] = useState<ExtraContentItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  // El diseñador puede cargar días anteriores: su historial abarca los últimos 60 días.
  const weekDays = useMemo(() => (role === "disenador_ai" ? recentDays(60) : currentWeekDays()), [role]);

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      setItems(await getExtraContent({ dates: weekDays, ownerId }));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "No se pudo cargar el historial.");
    }
  }, [weekDays, ownerId]);

  // Contador de la semana para el botón
  useEffect(() => {
    load();
  }, [load]);

  const activeCount = items.filter((i) => i.status !== "anulado").length;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setTab("nuevo");
          setOpen(true);
        }}
        className={className ?? "h-9 px-3.5 rounded-xl bg-surface-2 hover:bg-border/60 text-text-primary border border-[var(--border)] text-[12px] font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer whitespace-nowrap"}
        title="Registrar contenido fuera del plan ordinario de la semana"
      >
        <Sparkles className="w-3.5 h-3.5" />
        <span>Registrar contenido adicional</span>
        {activeCount > 0 && (
          <span className="ml-0.5 min-w-5 h-5 px-1.5 rounded-full bg-text-primary/10 text-[10.5px] flex items-center justify-center">
            {activeCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="extra-modal-title"
        >
          <div
            className="relative w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-surface rounded-3xl shadow-2xl border border-[var(--border)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 bg-surface px-6 pt-5 pb-3 border-b border-[var(--border)]">
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar"
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-surface-2 flex items-center justify-center text-text-secondary hover:text-text-primary cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="flex items-start gap-3 pr-10">
                <div className="w-10 h-10 rounded-2xl bg-surface-2 text-text-secondary flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h2 id="extra-modal-title" className="text-[16px] font-bold text-text-primary leading-tight">
                    Contenido adicional
                  </h2>
                  <p className="text-[12px] text-text-secondary mt-0.5 leading-snug">
                    Piezas que haces <strong>fuera del plan ordinario</strong> de la semana. Quedan registradas con fecha, hora y
                    evidencia, y el director las recibe para talento humano y nómina.
                  </p>
                </div>
              </div>
              <div className="flex gap-1.5 mt-3.5">
                {(
                  [
                    ["nuevo", "Nuevo registro"],
                    ["historial", role === "disenador_ai" ? `Mi historial reciente (${items.length})` : `Mi historial de la semana (${items.length})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`h-8 px-3 rounded-lg text-[12px] font-semibold cursor-pointer transition ${
                      tab === id ? "bg-[#111113] text-white dark:bg-white dark:text-[#111113]" : "bg-surface-2 text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-6">
              {tab === "nuevo" ? (
                <NewExtraForm
                  role={role}
                  ownerId={ownerId}
                  ownerName={ownerName}
                  onCreated={async () => {
                    await load();
                    setTab("historial");
                  }}
                />
              ) : (
                <History
                  items={items}
                  loadError={loadError}
                  ownerName={ownerName}
                  onChanged={load}
                  onPreview={setPreview}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-[110] bg-black/85 flex items-center justify-center p-4" onClick={() => setPreview(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="Evidencia" className="max-h-[88vh] max-w-full rounded-2xl object-contain" />
        </div>
      )}
    </>
  );
}

// ───────────────────────── Formulario ─────────────────────────
function NewExtraForm({
  role,
  ownerId,
  ownerName,
  onCreated,
}: Props & { onCreated: () => void | Promise<void> }) {
  const isDesigner = role === "disenador_ai";
  const today = useMemo(() => todayIsoBogota(), []);
  const days = useMemo(() => registrableDays(), []);
  const formats = EXTRA_FORMATS[role];

  const [date, setDate] = useState(isDesigner ? today : days[days.length - 1] ?? "");
  const [project, setProject] = useState<string>(EXTRA_PROJECTS[0]);
  const [formatKey, setFormatKey] = useState(formats[0].key);
  const [quantity, setQuantity] = useState(1);
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const addFiles = (incoming: File[]) => {
    setError(null);
    const bad = incoming.map(validateEvidenceFile).find(Boolean);
    if (bad) {
      setError(bad);
      return;
    }
    setFiles((prev) => [...prev, ...incoming].slice(0, 6));
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const pasted = Array.from(e.clipboardData.items)
      .filter((i) => i.type.startsWith("image/"))
      .map((i) => i.getAsFile())
      .filter((f): f is File => !!f);
    if (pasted.length) {
      e.preventDefault();
      addFiles(pasted);
    }
  };

  const descOk = description.trim().length >= MIN_DESCRIPTION;
  const canSubmit = !saving && !!date && descOk && files.length > 0;

  const submit = async () => {
    setError(null);
    if (!date) return setError("No hay días disponibles para registrar en esta semana.");
    if (isDesigner && date > today) return setError("No se puede registrar contenido en una fecha futura.");
    if (!descOk) return setError(`Describe el motivo y quién solicitó el contenido (mínimo ${MIN_DESCRIPTION} caracteres).`);
    if (files.length === 0) return setError("Adjunta al menos una imagen de la pieza: es obligatoria.");
    setSaving(true);
    try {
      await addExtraContent({
        date,
        role,
        ownerId,
        ownerName,
        projectName: project,
        formatKey,
        formatLabel: formats.find((f) => f.key === formatKey)?.label ?? formatKey,
        quantity,
        description,
        files,
      });
      setDone(true);
      setDescription("");
      setFiles([]);
      setQuantity(1);
      await onCreated();
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : "No se pudo guardar el registro.");
    } finally {
      setSaving(false);
    }
  };

  const label = "text-[11px] font-bold uppercase tracking-wide text-text-tertiary mb-1.5 block";
  const field =
    "w-full h-10 rounded-xl bg-surface-2 border border-[var(--border)] px-3 text-[13px] text-text-primary outline-none focus:border-text-tertiary";

  return (
    <div className="flex flex-col gap-4" onPaste={handlePaste}>
      {done && (
        <div role="status" className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-[12px] font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> Registrado. El director ya puede verlo.
        </div>
      )}

      <div className="rounded-xl bg-surface-2/60 border border-[var(--border)] px-3.5 py-2.5 text-[12px] text-text-secondary">
        Registrando como <strong className="text-text-primary">{ownerName}</strong> · {ROLE_LABEL[role]}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={label}>Día de producción</label>
          {isDesigner ? (
            <>
              <input
                type="date"
                value={date}
                max={today}
                onChange={(e) => setDate(e.target.value)}
                className={field}
              />
              <p className="text-[10.5px] text-text-tertiary mt-1">Puedes elegir hoy o cualquier día anterior. No se permiten fechas futuras.</p>
            </>
          ) : (
            <>
              <select value={date} onChange={(e) => setDate(e.target.value)} className={field}>
                {days.map((d) => (
                  <option key={d} value={d}>
                    {formatDayLabel(d)}
                  </option>
                ))}
              </select>
              <p className="text-[10.5px] text-text-tertiary mt-1">Solo lunes a viernes de la semana actual, hasta hoy.</p>
            </>
          )}
        </div>
        <div>
          <label className={label}>Marca</label>
          <select value={project} onChange={(e) => setProject(e.target.value)} className={field}>
            {EXTRA_PROJECTS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label}>Formato</label>
          <select value={formatKey} onChange={(e) => setFormatKey(e.target.value)} className={field}>
            {formats.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label}>Cantidad de piezas</label>
          <div className="h-10 rounded-xl bg-surface-2 border border-[var(--border)] flex items-center justify-between px-1.5">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-text-secondary hover:bg-surface cursor-pointer"
              aria-label="Menos"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="text-[16px] font-bold text-text-primary">{quantity}</span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(MAX_QUANTITY, q + 1))}
              className="w-8 h-8 rounded-lg bg-[#111113] text-white dark:bg-white dark:text-[#111113] flex items-center justify-center cursor-pointer"
              aria-label="Más"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div>
        <label className={label}>Motivo y quién lo solicitó</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          placeholder="Ej.: Historia extra de producto solicitada por David para la campaña de quinces del viernes."
          className="w-full rounded-xl bg-surface-2 border border-[var(--border)] px-3 py-2.5 text-[13px] text-text-primary outline-none focus:border-text-tertiary resize-none"
        />
        <div className={`text-[10.5px] mt-1 ${descOk ? "text-text-tertiary" : "text-text-tertiary"}`}>
          {description.trim().length}/{MIN_DESCRIPTION} caracteres mínimos
        </div>
      </div>

      <div>
        <label className={label}>Evidencia (imagen de la pieza) · obligatoria</label>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <div className="flex flex-wrap gap-2">
          {previews.map((src, i) => (
            <div key={src} className="relative w-20 h-20 rounded-xl overflow-hidden border border-[var(--border)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`Evidencia ${i + 1}`} className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => setFiles((prev) => prev.filter((_, idx) => idx !== i))}
                aria-label="Quitar imagen"
                className="absolute top-1 right-1 w-5 h-5 rounded-md bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
          {files.length < 6 && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="w-20 h-20 rounded-xl border border-dashed border-border flex flex-col items-center justify-center gap-1 text-text-tertiary hover:text-text-primary hover:bg-surface-2 cursor-pointer transition"
            >
              <ImagePlus className="w-5 h-5" />
              <span className="text-[10px] font-semibold">Adjuntar</span>
            </button>
          )}
        </div>
        <p className="text-[10.5px] text-text-tertiary mt-1.5">
          Sube o pega (Ctrl+V) únicamente la imagen de la pieza. Hasta 6 imágenes, máx. 10 MB cada una.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-3.5 py-2.5 text-[12px] font-semibold text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
          <span className="break-words">{error}</span>
        </div>
      )}

      <button
        type="button"
        onClick={submit}
        disabled={saving}
        className={`h-11 rounded-xl text-[13px] font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
          canSubmit ? "bg-[#111113] hover:opacity-90 text-white dark:bg-white dark:text-[#111113]" : "bg-surface-2 text-text-tertiary"
        }`}
      >
        {saving ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" /> Guardando...
          </>
        ) : (
          "Registrar contenido adicional"
        )}
      </button>
    </div>
  );
}

// ───────────────────────── Historial propio ─────────────────────────
function History({
  items,
  loadError,
  ownerName,
  onChanged,
  onPreview,
}: {
  items: ExtraContentItem[];
  loadError: string | null;
  ownerName: string;
  onChanged: () => void | Promise<void>;
  onPreview: (url: string) => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<ExtraContentItem | null>(null);

  const confirmDelete = async () => {
    if (!toDelete) return;
    const id = toDelete.id;
    setBusyId(id);
    setError(null);
    try {
      await deleteExtraContent(id);
      setToDelete(null);
      await onChanged();
    } catch (e) {
      setToDelete(null);
      setError(e instanceof Error ? e.message : "No se pudo eliminar el registro.");
    } finally {
      setBusyId(null);
    }
  };

  if (loadError)
    return (
      <div role="alert" className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-3.5 py-2.5 text-[12px] font-semibold text-rose-700 dark:text-rose-300">
        {loadError}
      </div>
    );

  if (items.length === 0)
    return <p className="text-[13px] text-text-tertiary text-center py-8">Aún no registraste contenido adicional esta semana.</p>;

  const total = items.filter((i) => i.status !== "anulado").reduce((n, i) => n + i.quantity, 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="text-[12px] text-text-secondary">
        Esta semana: <strong className="text-text-primary">{total}</strong> piezas adicionales registradas (sin contar anuladas).
      </div>
      {error && (
        <div role="alert" className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-3.5 py-2 text-[12px] font-semibold text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {[...items].reverse().map((it) => {
        const meta = EXTRA_STATUS_META[it.status] ?? EXTRA_STATUS_META.registrado;
        return (
          <div key={it.id} className="rounded-2xl border border-[var(--border)] bg-surface-2/40 p-3.5 flex flex-col gap-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[13px] font-bold text-text-primary">
                  {it.formatLabel} <span className="text-text-tertiary">× {it.quantity}</span>
                </div>
                <div className="text-[11px] text-text-tertiary">
                  {formatDayLabel(it.date)} · {it.projectName} · registrado{" "}
                  {new Date(it.createdAt).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" })}
                </div>
              </div>
              {it.status === "anulado" && (
                <span className={`shrink-0 h-6 px-2.5 rounded-full border text-[10.5px] font-bold flex items-center ${meta.cls}`}>
                  {meta.label}
                </span>
              )}
            </div>
            <p className="text-[12px] text-text-secondary leading-snug break-words">{it.description}</p>
            <div className="flex flex-wrap gap-1.5">
              {it.evidenceUrls.map((u, i) => (
                <button key={u} type="button" onClick={() => onPreview(u)} className="w-12 h-12 rounded-lg overflow-hidden border border-[var(--border)] cursor-zoom-in">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={u} alt={`Evidencia ${i + 1}`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
            <div>
              <button
                type="button"
                onClick={() => setToDelete(it)}
                disabled={busyId === it.id}
                className="h-7 px-2.5 rounded-lg bg-surface text-[11px] font-semibold text-text-secondary hover:text-rose-600 border border-[var(--border)] cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3 h-3" /> {busyId === it.id ? "Eliminando..." : "Eliminar registro"}
              </button>
            </div>
          </div>
        );
      })}
      {toDelete && (
        <div className="fixed inset-0 z-[120] bg-black/60 flex items-center justify-center p-4" onClick={() => (busyId ? null : setToDelete(null))}>
          <div role="alertdialog" aria-modal="true" className="w-full max-w-sm rounded-3xl bg-surface p-6 shadow-xl flex flex-col gap-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/10 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-[15px] font-bold text-text-primary leading-tight">¿Eliminar este contenido adicional?</h3>
                <p className="text-[12.5px] text-text-secondary mt-1 leading-snug">
                  <strong>{toDelete.formatLabel} × {toDelete.quantity}</strong> · {toDelete.projectName} · {formatDayLabel(toDelete.date)}.
                  Se borrará definitivamente de la base de datos y dejará de aparecerle al director. Esta acción no se puede deshacer.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setToDelete(null)} disabled={!!busyId} className="h-9 px-4 rounded-xl bg-surface-2 text-[12.5px] font-semibold text-text-primary cursor-pointer disabled:opacity-60">
                Cancelar
              </button>
              <button type="button" onClick={confirmDelete} disabled={!!busyId} className="h-9 px-4 rounded-xl bg-rose-600 text-white text-[12.5px] font-bold cursor-pointer hover:bg-rose-700 disabled:opacity-60 flex items-center gap-1.5">
                {busyId ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />} Sí, eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
