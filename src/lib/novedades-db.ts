// Gestor de novedades: acceso a Supabase (tabla public.novedades, ver sql/2026-12-10_novedades.sql).
// Toda escritura se confirma con la fila devuelta por el servidor: si Supabase no la devuelve, se lanza SaveError.

import { SaveError, describeDbError, resolveDesignerAliases, supabase } from "./supabase";
import {
  computeImpact,
  type ContingencyStep,
  type Novedad,
  type NovedadImpact,
  type NovedadInput,
  type NovedadStatus,
  type PlanTask,
  type StatusEntry,
} from "./novedades-core";

export type Actor = { id: string; name: string; role: string };

export const MISSING_TABLE_MESSAGE =
  "Falta crear la tabla de novedades en Supabase. Ejecuta el archivo sql/2026-12-10_novedades.sql en el SQL Editor y recarga.";

export const MISSING_COLUMN_MESSAGE =
  "Falta actualizar la tabla de novedades en Supabase. Ejecuta el archivo sql/2026-12-10_novedades_delegacion.sql en el SQL Editor y recarga.";

function friendlyError(error: { message?: string; code?: string; hint?: string | null } | null | undefined): string {
  if (error && /affected_tasks/.test(error.message ?? "")) return MISSING_COLUMN_MESSAGE;
  if (error && (error.code === "PGRST205" || error.code === "42P01" || /novedades/.test(error.message ?? "") && /(schema cache|does not exist)/.test(error.message ?? ""))) {
    return MISSING_TABLE_MESSAGE;
  }
  return describeDbError(error);
}

function toTime(t: unknown): string | null {
  return typeof t === "string" && t ? t.slice(0, 5) : null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRow(d: any): Novedad {
  return {
    id: d.id,
    ownerId: d.owner_id,
    ownerName: d.owner_name,
    ownerRole: d.owner_role ?? "",
    createdBy: d.created_by ?? "",
    type: d.type,
    allDay: !!d.all_day,
    startDate: String(d.start_date).slice(0, 10),
    endDate: String(d.end_date).slice(0, 10),
    startTime: toTime(d.start_time),
    endTime: toTime(d.end_time),
    reasonCategory: d.reason_category ?? "",
    reason: d.reason ?? "",
    backupId: d.backup_id ?? null,
    backupName: d.backup_name ?? null,
    affectedTasks: Array.isArray(d.affected_tasks) ? (d.affected_tasks as PlanTask[]) : [],
    impact: d.impact,
    contingency: Array.isArray(d.contingency) ? (d.contingency as ContingencyStep[]) : [],
    status: d.status,
    statusBy: d.status_by ?? null,
    statusNote: d.status_note ?? null,
    statusHistory: Array.isArray(d.status_history) ? (d.status_history as StatusEntry[]) : [],
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}

/** Avisa a las vistas abiertas (sidebar, listas) que algo cambió. */
function broadcast() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("novedades_updated"));
}

export type NovedadFilter = {
  /** Solo las del integrante (acepta alias de los diseñadores). */
  ownerId?: string;
  /** Solo las que se solapan con [from, to]. */
  from?: string;
  to?: string;
  statuses?: NovedadStatus[];
  /** Solo las que tienen a este integrante como backup (acepta alias de los diseñadores). */
  backupId?: string;
  limit?: number;
};

export async function listNovedades(f: NovedadFilter = {}): Promise<Novedad[]> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  let q = supabase.from("novedades").select("*");
  if (f.ownerId) q = q.in("owner_id", resolveDesignerAliases(f.ownerId));
  if (f.backupId) q = q.in("backup_id", resolveDesignerAliases(f.backupId));
  if (f.from) q = q.gte("end_date", f.from);
  if (f.to) q = q.lte("start_date", f.to);
  if (f.statuses?.length) q = q.in("status", f.statuses);
  q = q.order("start_date", { ascending: false }).order("created_at", { ascending: false });
  if (f.limit) q = q.limit(f.limit);
  // Justo después de crear o reaplicar el SQL, PostgREST recarga su caché de esquema y por un
  // instante responde PGRST205 aunque la tabla exista: se reintenta antes de dar el error.
  let { data, error } = await q;
  for (let attempt = 1; error && error.code === "PGRST205" && attempt <= 3; attempt++) {
    await new Promise((r) => setTimeout(r, 1000 * attempt));
    ({ data, error } = await q);
  }
  if (error) {
    // Se registra el texto (no el objeto): un objeto de error se ve como {} en la consola de Next.
    console.error(`Error listing novedades: ${error.message} (código ${error.code ?? "?"})`);
    throw new SaveError(friendlyError(error), error);
  }
  return (data ?? []).map(mapRow);
}

export async function getNovedad(id: string): Promise<Novedad | null> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  const { data, error } = await supabase.from("novedades").select("*").eq("id", id).maybeSingle();
  if (error) throw new SaveError(friendlyError(error), error);
  return data ? mapRow(data) : null;
}

function rowFromInput(input: NovedadInput) {
  const impact: NovedadImpact = computeImpact(input);
  return {
    type: input.type,
    all_day: input.allDay,
    start_date: input.startDate,
    end_date: input.endDate,
    start_time: input.allDay ? null : input.startTime,
    end_time: input.allDay ? null : input.endTime,
    reason_category: input.reasonCategory,
    reason: input.reason.trim(),
    backup_id: input.backupId,
    backup_name: input.backupName,
    affected_tasks: input.affectedTasks,
    impact,
  };
}

/**
 * Crea un reporte nuevo. El integrante lo crea como borrador o pendiente;
 * el admin puede registrarlo ya aprobado en nombre de otra persona.
 */
export async function createNovedad(
  input: NovedadInput,
  owner: { id: string; name: string; role: string },
  status: "borrador" | "pendiente" | "aprobado",
  actor: Actor,
  note?: string
): Promise<Novedad> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  const { data, error } = await supabase
    .from("novedades")
    .insert({
      ...rowFromInput(input),
      owner_id: owner.id,
      owner_name: owner.name,
      owner_role: owner.role,
      created_by: actor.name,
      status,
      status_note: note ?? null,
    })
    .select()
    .single();
  if (error || !data) {
    console.error("Error creating novedad:", error);
    throw new SaveError(friendlyError(error), error);
  }
  broadcast();
  return mapRow(data);
}

/** Actualiza un borrador y, opcionalmente, lo envía (pasa a pendiente). */
export async function updateDraft(id: string, input: NovedadInput, send: boolean, actor: Actor): Promise<Novedad> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  const patch: Record<string, unknown> = { ...rowFromInput(input) };
  if (send) {
    patch.status = "pendiente";
    patch.status_by = actor.name;
    patch.status_note = null;
  }
  const { data, error } = await supabase.from("novedades").update(patch).eq("id", id).select();
  if (error || !data || data.length === 0) {
    console.error("Error updating draft:", error);
    throw new SaveError(friendlyError(error), error);
  }
  broadcast();
  return mapRow(data[0]);
}

/** El solicitante edita un reporte pendiente. La base sella la edición en el historial. */
export async function editPending(id: string, input: NovedadInput, actor: Actor): Promise<Novedad> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  const { data, error } = await supabase
    .from("novedades")
    .update({ ...rowFromInput(input), status_by: actor.name })
    .eq("id", id)
    .select();
  if (error || !data || data.length === 0) {
    console.error("Error editing pending novedad:", error);
    throw new SaveError(friendlyError(error), error);
  }
  broadcast();
  return mapRow(data[0]);
}

/** Cambia el estado (aprobar, rechazar, anular). La trazabilidad la sella el trigger de la base de datos. */
export async function setNovedadStatus(id: string, status: NovedadStatus, actor: Actor, note?: string): Promise<Novedad> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  const { data, error } = await supabase
    .from("novedades")
    .update({ status, status_by: actor.name, status_note: note?.trim() || null })
    .eq("id", id)
    .select();
  if (error || !data || data.length === 0) {
    console.error("Error changing novedad status:", error);
    throw new SaveError(friendlyError(error), error);
  }
  broadcast();
  return mapRow(data[0]);
}

/** El admin asigna o cambia el backup y/o actualiza el plan de contingencia. */
export async function updateCoverage(
  id: string,
  patch: { backupId?: string | null; backupName?: string | null; impact?: NovedadImpact; contingency?: ContingencyStep[]; affectedTasks?: PlanTask[] }
): Promise<Novedad> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  const row: Record<string, unknown> = {};
  if ("backupId" in patch) row.backup_id = patch.backupId;
  if ("backupName" in patch) row.backup_name = patch.backupName;
  if (patch.impact) row.impact = patch.impact;
  if (patch.contingency) row.contingency = patch.contingency;
  if (patch.affectedTasks) row.affected_tasks = patch.affectedTasks;
  const { data, error } = await supabase.from("novedades").update(row).eq("id", id).select();
  if (error || !data || data.length === 0) {
    console.error("Error updating coverage:", error);
    throw new SaveError(friendlyError(error), error);
  }
  broadcast();
  return mapRow(data[0]);
}

/** Elimina un borrador (los reportes enviados no se borran: se anulan). */
export async function deleteDraft(id: string): Promise<void> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  const { data, error } = await supabase.from("novedades").delete().eq("id", id).select("id");
  if (error || !data || data.length === 0) {
    console.error("Error deleting draft:", error);
    throw new SaveError(friendlyError(error), error);
  }
  broadcast();
}

/** Cantidad de reportes pendientes de revisión (badge del admin). */
export async function countPending(): Promise<number> {
  if (!supabase) return 0;
  const { count, error } = await supabase.from("novedades").select("id", { count: "exact", head: true }).eq("status", "pendiente");
  if (error) return 0;
  return count ?? 0;
}
