import { createClient } from "@supabase/supabase-js";
import { MAX_QUANTITY, MIN_DESCRIPTION, type ExtraRole, type ExtraStatus } from "./extra-content";
import { isCutoffExempt, CLOSED_DAY_MESSAGE, CLOSED_LATE_MESSAGE, currentWeekBogota, designerDayClosedMessage, isDesignerEditableDay, isEditableDay, prevBusinessDay, todayIsoBogota, validateEvidenceFile } from "./evidence";
import type { Client, DailyCommunityLog, DailyDesignLog, DailyVideoLog, Person, Project, Task } from "./types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
// Acepta tanto el nombre clásico (ANON_KEY) como el nuevo de Supabase (PUBLISHABLE_KEY).
const anon =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  "";

/**
 * Justo después de iniciar sesión, PostgREST a veces rechaza el token recién emitido con
 * PGRST303 "JWT issued at future": los relojes de los servidores de Supabase difieren por
 * un instante. Es transitorio, así que se reintenta la petición unas pocas veces.
 */
const resilientFetch: typeof fetch = async (input, init) => {
  let res = await fetch(input, init);
  for (let attempt = 0; attempt < 3 && res.status === 401; attempt++) {
    const body = await res.clone().text().catch(() => "");
    if (!body.includes("PGRST303") || !body.includes("future")) break;
    await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
    res = await fetch(input, init);
  }
  return res;
};

export const supabase = url && anon ? createClient(url, anon, { global: { fetch: resilientFetch } }) : null;

/**
 * Error de guardado en el servidor. Las funciones saveDaily*Log lo lanzan cuando
 * Supabase rechaza o no confirma la escritura, para que la UI NO muestre "Guardado"
 * cuando los datos solo quedaron en el localStorage del navegador.
 */
export class SaveError extends Error {
  detail?: unknown;
  constructor(message: string, detail?: unknown) {
    super(message);
    this.name = "SaveError";
    this.detail = detail;
  }
}

/**
 * Aviso global y visible de un fallo contra Supabase (lo muestra <DbStatus/> como toast).
 * Se usa en las funciones que devuelven false/null al fallar, para que NINGÚN botón falle en silencio.
 */
export function notifyDbError(action: string, error?: unknown) {
  const reason =
    typeof error === "string"
      ? error
      : error && typeof error === "object" && "message" in error
      ? String((error as { message?: unknown }).message ?? "")
      : "";
  const message = reason ? `${action}: ${reason}` : action;
  console.error("[db-error]", message, error);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("cart:db-error", { detail: { message } }));
  }
}

export function describeDbError(
  error: { message?: string; code?: string; hint?: string | null } | null | undefined
): string {
  if (!error) return "El servidor no confirmó el guardado (0 filas afectadas; revisa las policies RLS).";
  return [error.message, error.code ? `código ${error.code}` : "", error.hint ?? ""]
    .filter(Boolean)
    .join(" · ");
}

export async function getPeople(): Promise<Person[]> {
  if (!supabase) return [];

  try {
    const { data: peopleData, error: peopleError } = await supabase
      .from("people")
      .select("*");

    if (peopleError || !peopleData) {
      console.error("Error fetching people from Supabase:", peopleError);
      return [];
    }

    const { data: tasksData } = await supabase.from("tasks").select("*");

    const tasksByPerson: Record<string, Task[]> = {};
    (tasksData ?? []).forEach((t: any) => {
      if (!tasksByPerson[t.person_id]) tasksByPerson[t.person_id] = [];
      tasksByPerson[t.person_id].push({
        id: t.id,
        title: t.title,
        due: t.due,
        status: t.status,
      });
    });

    const mappedPeople: Person[] = peopleData.map((p: any) => ({
      id: p.id,
      name: p.name,
      initials: p.initials,
      role: p.role,
      age: p.age,
      phase: p.phase,
      personality: p.personality,
      emotionality: p.emotionality,
      potential: {
        score: p.potential_score,
        note: p.potential_note,
      },
      advantages: Array.isArray(p.advantages) ? p.advantages : [],
      discomforts: Array.isArray(p.discomforts) ? p.discomforts : [],
      functions: Array.isArray(p.functions) ? p.functions : [],
      interests: Array.isArray(p.interests) ? p.interests : [],
      tasks: tasksByPerson[p.id] ?? [],
      projects: Array.isArray(p.projects) ? p.projects : (p.projects ? JSON.parse(p.projects) : []),
      reportsTo: p.reports_to ?? undefined,
      isCeo: p.is_ceo ?? false,
      avatarUrl: p.avatar_url ?? undefined,
    }));

    // Cristian (o CEO) siempre debe aparecer de primero
    return mappedPeople.sort((a, b) => {
      const isA = a.isCeo || a.name.toLowerCase().includes("cristian");
      const isB = b.isCeo || b.name.toLowerCase().includes("cristian");
      if (isA && !isB) return -1;
      if (!isA && isB) return 1;
      return 0;
    });
  } catch (err) {
    console.error("Error fetching people from Supabase:", err);
    return [];
  }
}

export async function getPersonById(id: string): Promise<Person | null> {
  const all = await getPeople();
  return all.find((p) => p.id === id) ?? null;
}

export async function getClients(): Promise<Client[]> {
  if (!supabase) return [];

  try {
    const { data, error } = await supabase.from("clients").select("*");
    if (error || !data) {
      console.error("Error fetching clients from Supabase:", error);
      return [];
    }

    return data.map((c: any) => ({
      id: c.id,
      name: c.name,
      initials: c.initials,
      industry: c.industry,
      status: c.status,
    }));
  } catch (err) {
    console.error("Error fetching clients from Supabase:", err);
    return [];
  }
}

export async function uploadAvatarToStorage(
  file: File,
  personId: string
): Promise<string | null> {
  if (!supabase) return null;
  try {
    const fileExt = file.name.split(".").pop();
    const fileName = `${personId}-${Date.now()}.${fileExt}`;
    const filePath = `avatars/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(filePath, file, {
        cacheControl: "3600",
        upsert: true,
      });

    if (uploadError) {
      console.error("Error uploading avatar to Supabase Storage:", uploadError.message);
      return null;
    }

    const { data: publicUrlData } = supabase.storage
      .from("avatars")
      .getPublicUrl(filePath);

    return publicUrlData.publicUrl;
  } catch (err) {
    console.error("Error in uploadAvatarToStorage:", err);
    return null;
  }
}

export async function createPersonInDb(
  person: Omit<Person, "tasks">
): Promise<Person | null> {
  if (!supabase) return null;
  try {
    const dbPayload = {
      id: person.id,
      name: person.name,
      initials: person.initials,
      role: person.role,
      age: person.age,
      phase: person.phase,
      personality: person.personality,
      emotionality: person.emotionality,
      potential_score: person.potential.score,
      potential_note: person.potential.note,
      advantages: person.advantages,
      discomforts: person.discomforts,
      functions: person.functions,
      interests: person.interests,
      projects: person.projects ?? [],
      reports_to: person.reportsTo || null,
      is_ceo: person.isCeo || false,
      avatar_url: person.avatarUrl || null,
    };

    const { data, error } = await supabase
      .from("people")
      .insert(dbPayload)
      .select()
      .single();

    if (error) {
      console.error("Error creating person in Supabase:", error.message);
      notifyDbError("No se pudo crear la persona", error.message);
      return null;
    }

    return {
      id: data.id,
      name: data.name,
      initials: data.initials,
      role: data.role,
      age: data.age,
      phase: data.phase,
      personality: data.personality,
      emotionality: data.emotionality,
      potential: {
        score: data.potential_score,
        note: data.potential_note,
      },
      advantages: data.advantages ?? [],
      discomforts: data.discomforts ?? [],
      functions: data.functions ?? [],
      interests: data.interests ?? [],
      projects: Array.isArray(data.projects) ? data.projects : [],
      tasks: [],
      reportsTo: data.reports_to ?? undefined,
      isCeo: data.is_ceo ?? false,
    };
  } catch (err) {
    console.error("Error creating person:", err);
      notifyDbError("No se pudo crear la persona", err);
    return null;
  }
}

export async function updatePersonInDb(
  id: string,
  updates: Partial<Omit<Person, "id" | "tasks">>
): Promise<boolean> {
  if (!supabase) return true;
  try {
    const dbPayload: any = {};
    if (updates.name !== undefined) dbPayload.name = updates.name;
    if (updates.initials !== undefined) dbPayload.initials = updates.initials;
    if (updates.role !== undefined) dbPayload.role = updates.role;
    if (updates.age !== undefined) dbPayload.age = updates.age;
    if (updates.phase !== undefined) dbPayload.phase = updates.phase;
    if (updates.personality !== undefined) dbPayload.personality = updates.personality;
    if (updates.emotionality !== undefined) dbPayload.emotionality = updates.emotionality;
    if (updates.potential !== undefined) {
      dbPayload.potential_score = updates.potential.score;
      dbPayload.potential_note = updates.potential.note;
    }
    if (updates.advantages !== undefined) dbPayload.advantages = updates.advantages;
    if (updates.discomforts !== undefined) dbPayload.discomforts = updates.discomforts;
    if (updates.functions !== undefined) dbPayload.functions = updates.functions;
    if (updates.interests !== undefined) dbPayload.interests = updates.interests;
    if (updates.projects !== undefined) dbPayload.projects = updates.projects;
    if (updates.reportsTo !== undefined) dbPayload.reports_to = updates.reportsTo || null;
    if (updates.isCeo !== undefined) dbPayload.is_ceo = updates.isCeo;
    if (updates.avatarUrl !== undefined) dbPayload.avatar_url = updates.avatarUrl || null;

    const { error } = await supabase
      .from("people")
      .update(dbPayload)
      .eq("id", id);

    if (error) {
      console.error("Error updating person in Supabase:", error.message);
      notifyDbError("No se pudo actualizar la persona", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Error updating person:", err);
      notifyDbError("No se pudo actualizar la persona", err);
    return false;
  }
}

export async function deletePersonFromDb(id: string): Promise<boolean> {
  if (!supabase) return true;
  try {
    const { error } = await supabase.from("people").delete().eq("id", id);
    if (error) {
      console.error("Error deleting person from Supabase:", error.message);
      notifyDbError("No se pudo eliminar la persona", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Error deleting person:", err);
      notifyDbError("No se pudo eliminar la persona", err);
    return false;
  }
}

export async function deleteClientFromDb(id: string): Promise<boolean> {
  if (!supabase) return true;
  try {
    const { error } = await supabase.from("clients").delete().eq("id", id);
    if (error) {
      console.error("Error deleting client from Supabase:", error.message);
      notifyDbError("No se pudo eliminar el cliente", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Error deleting client:", err);
      notifyDbError("No se pudo eliminar el cliente", err);
    return false;
  }
}

export async function getNodePositions(): Promise<Record<string, { x: number; y: number }>> {
  if (!supabase) return {};
  try {
    const { data, error } = await supabase.from("node_positions").select("id, x, y");
    if (error || !data) return {};
    const map: Record<string, { x: number; y: number }> = {};
    data.forEach((row: { id: string; x: number; y: number }) => {
      map[row.id] = { x: row.x, y: row.y };
    });
    return map;
  } catch (err) {
    return {};
  }
}

export async function createTaskInDb(
  personId: string,
  title: string,
  due: string | null,
  status: "pendiente" | "en_progreso" | "revision" | "hecho" = "pendiente",
): Promise<Task | null> {
  if (!supabase) return null;
  try {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const { data, error } = await supabase
      .from("tasks")
      .insert({ id, person_id: personId, title, due, status })
      .select()
      .single();

    if (error) {
      console.error("Error creating task:", error.message);
      notifyDbError("No se pudo crear la tarea", error.message);
      return null;
    }

    return {
      id: data.id,
      title: data.title,
      due: data.due ?? undefined,
      status: data.status,
    };
  } catch (err) {
    console.error("Error creating task:", err);
      notifyDbError("No se pudo crear la tarea", err);
    return null;
  }
}

export async function updateTaskStatusInDb(
  taskId: string,
  status: "pendiente" | "en_progreso" | "revision" | "hecho",
): Promise<boolean> {
  if (!supabase) return true;
  try {
    const { error } = await supabase
      .from("tasks")
      .update({ status })
      .eq("id", taskId);
    if (error) {
      console.error("Error updating task status:", error.message);
      notifyDbError("No se pudo cambiar el estado de la tarea", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Error updating task status:", err);
      notifyDbError("No se pudo cambiar el estado de la tarea", err);
    return false;
  }
}

export async function deleteTaskFromDb(taskId: string): Promise<boolean> {
  if (!supabase) return true;
  try {
    const { error } = await supabase
      .from("tasks")
      .delete()
      .eq("id", taskId);
    if (error) {
      console.error("Error deleting task:", error.message);
      notifyDbError("No se pudo eliminar la tarea", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Error deleting task:", err);
      notifyDbError("No se pudo eliminar la tarea", err);
    return false;
  }
}

export async function saveNodePositionToDb(id: string, x: number, y: number): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from("node_positions").upsert(
      { id, x, y, updated_at: new Date().toISOString() },
      { onConflict: "id" }
    );
  } catch (err) {
    console.error("Error saving node position:", err);
  }
}

const DEFAULT_PROJECTS: Project[] = [
  { id: "proj-orbit", name: "Orbit", description: "Plataforma central y arquitectura base", color: "#6366f1", emoji: "🚀" },
  { id: "proj-mobile", name: "Mobile App", description: "Aplicación móvil iOS y Android", color: "#10b981", emoji: "📱" },
  { id: "proj-branding", name: "Branding", description: "Identidad visual, marca y diseño de productos", color: "#f59e0b", emoji: "🎨" },
  { id: "proj-web", name: "Web Platform", description: "Sitio web y suite de herramientas web", color: "#3b82f6", emoji: "🌐" },
];

export async function getProjects(): Promise<Project[]> {
  if (!supabase) {
    if (typeof window !== "undefined") {
      const cached = localStorage.getItem("cart_projects");
      if (cached) return JSON.parse(cached);
    }
    return DEFAULT_PROJECTS;
  }
  try {
    const { data, error } = await supabase.from("projects").select("*").order("created_at", { ascending: false });
    if (error || !data || data.length === 0) {
      if (typeof window !== "undefined") {
        const cached = localStorage.getItem("cart_projects");
        if (cached) return JSON.parse(cached);
      }
      return DEFAULT_PROJECTS;
    }
    return data.map((d: any) => ({
      id: d.id,
      name: d.name,
      description: d.description || "",
      color: d.color || "#6366f1",
      emoji: d.emoji || "📁",
      createdAt: d.created_at,
    }));
  } catch (err) {
    console.error("Error fetching projects:", err);
    return DEFAULT_PROJECTS;
  }
}

export async function createProjectInDb(project: Omit<Project, "id"> & { id?: string }): Promise<Project | null> {
  const newProj: Project = {
    id: project.id || `proj-${Date.now().toString(36)}`,
    name: project.name,
    description: project.description || "",
    color: project.color || "#6366f1",
    emoji: project.emoji || "📁",
    createdAt: new Date().toISOString(),
  };

  if (!supabase) {
    notifyDbError("No se pudo crear el proyecto", "Supabase no está configurado");
    throw new SaveError("Supabase no está configurado: el proyecto no se guardó.");
  }

  const { data, error } = await supabase
    .from("projects")
    .insert({
      id: newProj.id,
      name: newProj.name,
      description: newProj.description,
      color: newProj.color,
      emoji: newProj.emoji,
    })
    .select()
    .maybeSingle();

  if (error || !data) {
    notifyDbError("No se pudo crear el proyecto", describeDbError(error));
    throw new SaveError(describeDbError(error), error);
  }

  // Solo tras confirmar en la base se refleja en la caché local
  if (typeof window !== "undefined") {
    const cached = localStorage.getItem("cart_projects");
    const list: Project[] = cached ? JSON.parse(cached) : [...DEFAULT_PROJECTS];
    list.unshift(newProj);
    localStorage.setItem("cart_projects", JSON.stringify(list));
  }

  return newProj;
}

export async function deleteProjectFromDb(id: string): Promise<boolean> {
  if (!supabase) {
    notifyDbError("No se pudo eliminar el proyecto", "Supabase no está configurado");
    throw new SaveError("Supabase no está configurado: el proyecto no se eliminó.");
  }

  const { error } = await supabase.from("projects").delete().eq("id", id);
  if (error) {
    notifyDbError("No se pudo eliminar el proyecto", describeDbError(error));
    throw new SaveError(describeDbError(error), error);
  }

  if (typeof window !== "undefined") {
    const cached = localStorage.getItem("cart_projects");
    if (cached) {
      const list: Project[] = JSON.parse(cached);
      localStorage.setItem("cart_projects", JSON.stringify(list.filter((p) => p.id !== id)));
    }
  }
  return true;
}

// -------------------------------------------------------------
// Funciones para el Módulo Creador Audiovisual AI (Diario de hoy)
// -------------------------------------------------------------

export async function getDailyVideoLog(
  date: string,
  projectName = "Casa Luifer",
  creatorId = "andres-m",
  strict = false
): Promise<DailyVideoLog | null> {
  const localKey = `cart_videolog_${date}_${projectName}_${creatorId}`;

  if (!supabase) {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem(localKey);
      if (stored) return JSON.parse(stored);
    }
    return null;
  }

  try {
    const { data, error } = await supabase
      .from("daily_video_logs")
      .select("*")
      .eq("date", date)
      .eq("project_name", projectName)
      .eq("creator_id", creatorId)
      .maybeSingle();

    if (error) {
      console.error("Error fetching daily video log:", error);
      if (strict) throw new SaveError(`No se pudo cargar el día: ${describeDbError(error)}`, error);
    }

    if (data) {
      const log: DailyVideoLog = {
        id: data.id,
        date: data.date,
        creatorId: data.creator_id,
        creatorName: data.creator_name,
        projectName: data.project_name,
        formatDisneySub30: data.format_disney_sub30,
        formatDisneyGala: data.format_disney_gala,
        formatMovimiento: data.format_movimiento,
        formatAvatarYapping: data.format_avatar_yapping,
        notesDisneySub30: data.notes_disney_sub30 || "",
        notesDisneyGala: data.notes_disney_gala || "",
        notesMovimiento: data.notes_movimiento || "",
        notesAvatarYapping: data.notes_avatar_yapping || "",
        updatedAt: data.updated_at,
      };
      if (typeof window !== "undefined") {
        localStorage.setItem(localKey, JSON.stringify(log));
      }
      return log;
    }
  } catch (err) {
    console.error("Error in getDailyVideoLog:", err);
    if (strict) throw err instanceof Error ? err : new SaveError("No se pudo cargar el día.");
  }

  if (typeof window !== "undefined") {
    const stored = localStorage.getItem(localKey);
    if (stored) return JSON.parse(stored);
  }

  return null;
}

export async function saveDailyVideoLog(
  log: Omit<DailyVideoLog, "id" | "updatedAt"> & { id?: string }
): Promise<DailyVideoLog> {
  const finalId = log.id || `vlog-${log.date}-${log.creatorId}-${log.projectName}`;
  const now = new Date().toISOString();

  const finalLog: DailyVideoLog = {
    id: finalId,
    date: log.date,
    creatorId: log.creatorId,
    creatorName: log.creatorName,
    projectName: log.projectName,
    formatDisneySub30: log.formatDisneySub30,
    formatDisneyGala: log.formatDisneyGala,
    formatMovimiento: log.formatMovimiento,
    formatAvatarYapping: log.formatAvatarYapping,
    notesDisneySub30: log.notesDisneySub30 || "",
    notesDisneyGala: log.notesDisneyGala || "",
    notesMovimiento: log.notesMovimiento || "",
    notesAvatarYapping: log.notesAvatarYapping || "",
    updatedAt: now,
  };

  const localKey = `cart_videolog_${log.date}_${log.projectName}_${log.creatorId}`;
  if (typeof window !== "undefined") {
    localStorage.setItem(localKey, JSON.stringify(finalLog));

    // Guardar en índice de logs
    const indexKey = "cart_videolog_index";
    const existingIndex: string[] = JSON.parse(localStorage.getItem(indexKey) || "[]");
    if (!existingIndex.includes(localKey)) {
      existingIndex.push(localKey);
      localStorage.setItem(indexKey, JSON.stringify(existingIndex));
    }
  }

  if (!supabase) {
    throw new SaveError("Supabase no está configurado: el día solo quedó en este navegador.");
  }

  const { data: saved, error: upsertError } = await supabase
    .from("daily_video_logs")
    .upsert(
      {
        id: finalId,
        date: log.date,
        creator_id: log.creatorId,
        creator_name: log.creatorName,
        project_name: log.projectName,
        format_disney_sub30: log.formatDisneySub30,
        format_disney_gala: log.formatDisneyGala,
        format_movimiento: log.formatMovimiento,
        format_avatar_yapping: log.formatAvatarYapping,
        notes_disney_sub30: log.notesDisneySub30 || "",
        notes_disney_gala: log.notesDisneyGala || "",
        notes_movimiento: log.notesMovimiento || "",
        notes_avatar_yapping: log.notesAvatarYapping || "",
        updated_at: now,
      },
      { onConflict: "date,creator_id,project_name" }
    )
    .select()
    .maybeSingle();

  if (upsertError || !saved) {
    console.error("Error upserting daily video log in supabase:", upsertError);
    throw new SaveError(describeDbError(upsertError), upsertError);
  }

  return finalLog;
}

export async function getWeeklyVideoLogs(
  weekDates: string[], // Array de 5 fechas [lunes..viernes] YYYY-MM-DD
  projectName = "Casa Luifer",
  creatorId = "andres-m"
): Promise<Record<string, DailyVideoLog>> {
  const result: Record<string, DailyVideoLog> = {};

  if (!supabase) {
    if (typeof window !== "undefined") {
      weekDates.forEach((d) => {
        const localKey = `cart_videolog_${d}_${projectName}_${creatorId}`;
        const stored = localStorage.getItem(localKey);
        if (stored) {
          result[d] = JSON.parse(stored);
        }
      });
    }
    return result;
  }

  try {
    const { data, error } = await supabase
      .from("daily_video_logs")
      .select("*")
      .in("date", weekDates)
      .eq("project_name", projectName)
      .eq("creator_id", creatorId);

    if (error) {
      console.error("Error fetching weekly logs:", error);
    } else if (data) {
      data.forEach((d: any) => {
        result[d.date] = {
          id: d.id,
          date: d.date,
          creatorId: d.creator_id,
          creatorName: d.creator_name,
          projectName: d.project_name,
          formatDisneySub30: d.format_disney_sub30,
          formatDisneyGala: d.format_disney_gala,
          formatMovimiento: d.format_movimiento,
          formatAvatarYapping: d.format_avatar_yapping,
          notesDisneySub30: d.notes_disney_sub30 || "",
          notesDisneyGala: d.notes_disney_gala || "",
          notesMovimiento: d.notes_movimiento || "",
          notesAvatarYapping: d.notes_avatar_yapping || "",
          updatedAt: d.updated_at,
        };
      });
    }
  } catch (err) {
    console.error("Error in getWeeklyVideoLogs:", err);
  }

  // Rellenar desde localStorage si falló o falta alguno
  if (typeof window !== "undefined") {
    weekDates.forEach((d) => {
      if (!result[d]) {
        const localKey = `cart_videolog_${d}_${projectName}_${creatorId}`;
        const stored = localStorage.getItem(localKey);
        if (stored) {
          result[d] = JSON.parse(stored);
        }
      }
    });
  }

  return result;
}

export async function getAllVideoLogs(
  projectName = "Casa Luifer",
  creatorId = "andres-m"
): Promise<DailyVideoLog[]> {
  const localList: DailyVideoLog[] = [];
  if (typeof window !== "undefined") {
    const indexKey = "cart_videolog_index";
    const keys: string[] = JSON.parse(localStorage.getItem(indexKey) || "[]");
    keys.forEach((k) => {
      const stored = localStorage.getItem(k);
      if (stored) {
        try {
          localList.push(JSON.parse(stored));
        } catch (e) {}
      }
    });
  }

  if (!supabase) return localList;

  try {
    const { data, error } = await supabase
      .from("daily_video_logs")
      .select("*")
      .eq("project_name", projectName)
      .eq("creator_id", creatorId)
      .order("date", { ascending: false });

    if (error) {
      console.error("Error fetching all video logs:", error);
      return localList;
    }

    if (data && data.length > 0) {
      return data.map((d: any) => ({
        id: d.id,
        date: d.date,
        creatorId: d.creator_id,
        creatorName: d.creator_name,
        projectName: d.project_name,
        formatDisneySub30: d.format_disney_sub30,
        formatDisneyGala: d.format_disney_gala,
        formatMovimiento: d.format_movimiento,
        formatAvatarYapping: d.format_avatar_yapping,
        notesDisneySub30: d.notes_disney_sub30 || "",
        notesDisneyGala: d.notes_disney_gala || "",
        notesMovimiento: d.notes_movimiento || "",
        notesAvatarYapping: d.notes_avatar_yapping || "",
        updatedAt: d.updated_at,
      }));
    }
  } catch (err) {
    console.error("Error in getAllVideoLogs:", err);
  }

  return localList;
}

// ==========================================
// REGISTROS DIARIOS DE COMMUNITY MANAGER
// ==========================================

const KNOWN_CM_IDS = ["valentina-c", "lizz", "f52aec50-d3ac-41c5-900d-e82bae796f71"];

function resolveCmIds(cmId: string): string[] {
  const ids = new Set<string>([cmId, ...KNOWN_CM_IDS]);
  return Array.from(ids);
}

export async function getDailyCommunityLog(
  date: string,
  projectName = "Casa Luifer",
  cmId = "lizz",
  strict = false
): Promise<DailyCommunityLog | null> {
  const possibleIds = resolveCmIds(cmId);

  // Intentar cargar de localStorage primero (revisar para cada posible id)
  let fallbackLog: DailyCommunityLog | null = null;
  if (typeof window !== "undefined") {
    for (const id of possibleIds) {
      const localKey = `daily_community_log_${date}_${projectName}_${id}`;
      const stored = localStorage.getItem(localKey);
      if (stored) {
        try {
          fallbackLog = JSON.parse(stored);
          break;
        } catch (e) {}
      }
    }
  }

  if (!supabase) return fallbackLog;

  try {
    const { data, error } = await supabase
      .from("daily_community_logs")
      .select("*")
      .eq("date", date)
      .eq("project_name", projectName)
      .in("cm_id", possibleIds)
      // Si hay filas bajo varios ids antiguos, gana la más reciente (maybeSingle fallaba con 2 filas)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      if (error?.message) {
        console.warn("Notice: daily_community_logs fallback to local storage:", error.message);
      }
      if (strict) throw new SaveError(`No se pudo cargar el día: ${describeDbError(error)}`, error);
      return fallbackLog;
    }

    if (data) {
      const log: DailyCommunityLog = {
        id: data.id,
        date: data.date,
        cmId: data.cm_id,
        cmName: data.cm_name,
        projectName: data.project_name,
        formatHistoriaOrganica: data.format_historia_organica ?? 0,
        formatHistoriaProducto: data.format_historia_producto ?? 0,
        formatHistoriaInteractiva: data.format_historia_interactiva ?? 0,
        formatFeedOrganico: data.format_feed_organico ?? 0,
        formatFeedCreativo: data.format_feed_creativo ?? 0,
        formatVideoTestimonio: data.format_video_testimonio ?? 0,
        formatCarrusel: data.format_carrusel ?? 0,
        formatPost: data.format_post ?? 0,
        formatTiktok: data.format_tiktok ?? 0,
        updatedAt: data.updated_at,
      };

      if (typeof window !== "undefined") {
        localStorage.setItem(`daily_community_log_${date}_${projectName}_${cmId}`, JSON.stringify(log));
        localStorage.setItem(`daily_community_log_${date}_${projectName}_lizz`, JSON.stringify(log));
      }
      return log;
    }
  } catch (err) {
    console.error("Error in getDailyCommunityLog:", err);
    if (strict) throw err instanceof Error ? err : new SaveError("No se pudo cargar el día.");
  }

  return fallbackLog;
}

export async function saveDailyCommunityLog(
  log: Omit<DailyCommunityLog, "id" | "updatedAt"> & { id?: string }
): Promise<DailyCommunityLog> {
  const finalCmId = log.cmId || "lizz";
  const id =
    log.id || `cm_log_${log.date}_${log.projectName}_${finalCmId}`.toLowerCase().replace(/[^a-z0-9_]/g, "_");

  const finalLog: DailyCommunityLog = {
    ...log,
    cmId: finalCmId,
    id,
    updatedAt: new Date().toISOString(),
  };

  const localKey = `daily_community_log_${log.date}_${log.projectName}_${finalCmId}`;

  // Guardar en localStorage inmediatamente
  if (typeof window !== "undefined") {
    localStorage.setItem(localKey, JSON.stringify(finalLog));
    localStorage.setItem(`daily_community_log_${log.date}_${log.projectName}_lizz`, JSON.stringify(finalLog));
    localStorage.setItem(`daily_community_log_${log.date}_${log.projectName}_valentina-c`, JSON.stringify(finalLog));

    // Guardar en un índice de logs para recuperación
    const indexKey = `daily_community_logs_index_${log.projectName}_${finalCmId}`;
    const keys: string[] = JSON.parse(localStorage.getItem(indexKey) || "[]");
    if (!keys.includes(localKey)) {
      keys.push(localKey);
      localStorage.setItem(indexKey, JSON.stringify(keys));
    }
  }

  if (!supabase) {
    throw new SaveError("Supabase no está configurado: el día solo quedó en este navegador.");
  }

  {
    const { data, error } = await supabase
      .from("daily_community_logs")
      .upsert(
        {
          id,
          date: log.date,
          cm_id: finalCmId,
          cm_name: log.cmName,
          project_name: log.projectName,
          format_historia_organica: log.formatHistoriaOrganica,
          format_historia_producto: log.formatHistoriaProducto,
          format_historia_interactiva: log.formatHistoriaInteractiva,
          format_feed_organico: log.formatFeedOrganico,
          format_feed_creativo: log.formatFeedCreativo,
          format_video_testimonio: log.formatVideoTestimonio,
          format_carrusel: log.formatCarrusel,
          format_post: log.formatPost,
          format_tiktok: log.formatTiktok ?? 0,
          updated_at: finalLog.updatedAt,
        },
        { onConflict: "date,cm_id,project_name" }
      )
      .select()
      .maybeSingle();

    if (error || !data) {
      console.error("Error saving daily community log to Supabase:", error);
      throw new SaveError(describeDbError(error), error);
    }

    return {
      id: data.id,
      date: data.date,
      cmId: data.cm_id,
      cmName: data.cm_name,
      projectName: data.project_name,
      formatHistoriaOrganica: data.format_historia_organica ?? 0,
      formatHistoriaProducto: data.format_historia_producto ?? 0,
      formatHistoriaInteractiva: data.format_historia_interactiva ?? 0,
      formatFeedOrganico: data.format_feed_organico ?? 0,
      formatFeedCreativo: data.format_feed_creativo ?? 0,
      formatVideoTestimonio: data.format_video_testimonio ?? 0,
      formatCarrusel: data.format_carrusel ?? 0,
      formatPost: data.format_post ?? 0,
      formatTiktok: data.format_tiktok ?? 0,
      updatedAt: data.updated_at,
    };
  }
}

export async function getWeeklyCommunityLogs(
  weekDates: string[],
  projectName = "Casa Luifer",
  cmId = "lizz",
  /** Si es true y la base falla, lanza en vez de devolver la copia local (para informes). */
  strict = false
): Promise<Record<string, DailyCommunityLog>> {
  const result: Record<string, DailyCommunityLog> = {};
  const possibleIds = resolveCmIds(cmId);

  // Primero poblar desde localStorage
  if (typeof window !== "undefined") {
    weekDates.forEach((d) => {
      for (const id of possibleIds) {
        const localKey = `daily_community_log_${d}_${projectName}_${id}`;
        const stored = localStorage.getItem(localKey);
        if (stored) {
          try {
            result[d] = JSON.parse(stored);
            break;
          } catch (e) {}
        }
      }
    });
  }

  if (!supabase || weekDates.length === 0) return result;

  try {
    const { data, error } = await supabase
      .from("daily_community_logs")
      .select("*")
      .in("date", weekDates)
      .eq("project_name", projectName)
      .in("cm_id", possibleIds);

    if (error) {
      if (error?.message) {
        console.warn("Notice: getWeeklyCommunityLogs fallback to local storage:", error.message);
      }
      if (strict) throw new SaveError(`No se pudo cargar el registro de Lizz: ${describeDbError(error)}`, error);
      return result;
    }

    if (data) {
      // La base manda: si respondió bien, se descarta lo sembrado desde localStorage
      // (evita mostrar números viejos de otro navegador o días borrados).
      for (const k of Object.keys(result)) delete result[k];
      data.forEach((d: any) => {
        const item: DailyCommunityLog = {
          id: d.id,
          date: d.date,
          cmId: d.cm_id,
          cmName: d.cm_name,
          projectName: d.project_name,
          formatHistoriaOrganica: d.format_historia_organica ?? 0,
          formatHistoriaProducto: d.format_historia_producto ?? 0,
          formatHistoriaInteractiva: d.format_historia_interactiva ?? 0,
          formatFeedOrganico: d.format_feed_organico ?? 0,
          formatFeedCreativo: d.format_feed_creativo ?? 0,
          formatVideoTestimonio: d.format_video_testimonio ?? 0,
          formatCarrusel: d.format_carrusel ?? 0,
          formatPost: d.format_post ?? 0,
          formatTiktok: d.format_tiktok ?? 0,
          updatedAt: d.updated_at,
        };
        result[d.date] = item;

        if (typeof window !== "undefined") {
          localStorage.setItem(
            `daily_community_log_${d.date}_${projectName}_${cmId}`,
            JSON.stringify(item)
          );
        }
      });
    }
  } catch (err) {
    console.error("Error in getWeeklyCommunityLogs:", err);
    if (strict) throw err instanceof Error ? err : new SaveError("No se pudo cargar el registro de Lizz.");
  }

  return result;
}

export async function getAllCommunityLogs(
  projectName = "Casa Luifer",
  cmId = "lizz"
): Promise<DailyCommunityLog[]> {
  const localList: DailyCommunityLog[] = [];
  const possibleIds = resolveCmIds(cmId);

  if (typeof window !== "undefined") {
    for (const id of possibleIds) {
      const indexKey = `daily_community_logs_index_${projectName}_${id}`;
      const keys: string[] = JSON.parse(localStorage.getItem(indexKey) || "[]");
      keys.forEach((k) => {
        const stored = localStorage.getItem(k);
        if (stored) {
          try {
            localList.push(JSON.parse(stored));
          } catch (e) {}
        }
      });
    }
  }

  if (!supabase) return localList;

  try {
    const { data, error } = await supabase
      .from("daily_community_logs")
      .select("*")
      .eq("project_name", projectName)
      .in("cm_id", possibleIds)
      .order("date", { ascending: false });

    if (error) {
      console.error("Error fetching all community logs:", error);
      return localList;
    }

    if (data && data.length > 0) {
      return data.map((d: any) => ({
        id: d.id,
        date: d.date,
        cmId: d.cm_id,
        cmName: d.cm_name,
        projectName: d.project_name,
        formatHistoriaOrganica: d.format_historia_organica ?? 0,
        formatHistoriaProducto: d.format_historia_producto ?? 0,
        formatHistoriaInteractiva: d.format_historia_interactiva ?? 0,
        formatFeedOrganico: d.format_feed_organico ?? 0,
        formatFeedCreativo: d.format_feed_creativo ?? 0,
        formatVideoTestimonio: d.format_video_testimonio ?? 0,
        formatCarrusel: d.format_carrusel ?? 0,
        formatPost: d.format_post ?? 0,
        formatTiktok: d.format_tiktok ?? 0,
        updatedAt: d.updated_at,
      }));
    }
  } catch (err) {
    console.error("Error in getAllCommunityLogs:", err);
  }

  return localList;
}

// ==========================================
// REGISTROS DIARIOS DEL DISEÑADOR AI · PLAN CONTINUO
// Alcance: Casa Luifer + Montana (una sola tabla por día/diseñador)
// Tabla Supabase: daily_design_logs
// Clave de conflicto: (date, designer_id)
// ==========================================

export const SAMUEL_UUID = "25e540fa-8e36-4dad-a547-4184c305578d";
export const MIGUEL_UUID = "7ac48bdf-277f-4324-b9e0-934756830dff";

export function resolveDesignerAliases(designerId: string): string[] {
  const lower = (designerId || "").toLowerCase();
  if (lower.includes("samuel") || lower.includes("gaviria") || lower === SAMUEL_UUID) {
    return [SAMUEL_UUID, "samuel-marin", "samuel-gaviria", "samuel", designerId].filter(Boolean);
  }
  if (lower.includes("miguel") || lower.includes("bolivar") || lower === MIGUEL_UUID) {
    return [MIGUEL_UUID, "miguel-bolivar", "miguel", designerId].filter(Boolean);
  }
  return [designerId];
}

export function getCanonicalDesignerId(designerId: string): string {
  const lower = (designerId || "").toLowerCase();
  if (lower.includes("samuel") || lower.includes("gaviria") || lower === SAMUEL_UUID) {
    return SAMUEL_UUID;
  }
  if (lower.includes("miguel") || lower.includes("bolivar") || lower === MIGUEL_UUID) {
    return MIGUEL_UUID;
  }
  return designerId;
}

export async function getDailyDesignLog(
  date: string,
  designerId = "daniela-s",
  // strict: si Supabase falla, lanza en vez de devolver null (evita que la UI
  // muestre ceros y luego se guarden encima de datos reales).
  strict = false
): Promise<DailyDesignLog | null> {
  const aliases = resolveDesignerAliases(designerId);

  // Fallback local: revisar para cualquiera de los alias conocidos
  let fallbackLog: DailyDesignLog | null = null;
  if (typeof window !== "undefined") {
    for (const alias of aliases) {
      const localKey = `cart_designlog_${date}_${alias}`;
      const stored = localStorage.getItem(localKey);
      if (stored) {
        try {
          fallbackLog = JSON.parse(stored);
          break;
        } catch (e) {}
      }
    }
  }

  if (!supabase) return fallbackLog;

  try {
    const { data, error } = await supabase
      .from("daily_design_logs")
      .select("*")
      .eq("date", date)
      .in("designer_id", aliases)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("Error fetching daily design log:", error);
      if (strict) throw new SaveError(`No se pudo cargar el día: ${describeDbError(error)}`, error);
    }

    if (data) {
      const log: DailyDesignLog = {
        id: data.id,
        date: data.date,
        designerId: data.designer_id,
        designerName: data.designer_name,
        formatClHistorias: data.format_cl_historias ?? 0,
        formatClMovimiento: data.format_cl_movimiento ?? 0,
        formatClPost: data.format_cl_post ?? 0,
        formatClHistoriaProducto: data.format_cl_historia_producto ?? 0,
        formatClHistoriaInteractiva: data.format_cl_historia_interactiva ?? 0,
        formatMtHistorias: data.format_mt_historias ?? 0,
        formatMtCarruseles: data.format_mt_carruseles ?? 0,
        notesClHistorias: data.notes_cl_historias || "",
        notesClMovimiento: data.notes_cl_movimiento || "",
        notesClPost: data.notes_cl_post || "",
        notesClHistoriaProducto: data.notes_cl_historia_producto || "",
        notesClHistoriaInteractiva: data.notes_cl_historia_interactiva || "",
        notesMtHistorias: data.notes_mt_historias || "",
        notesMtCarruseles: data.notes_mt_carruseles || "",
        updatedAt: data.updated_at,
      };
      if (typeof window !== "undefined") {
        for (const alias of aliases) {
          localStorage.setItem(`cart_designlog_${date}_${alias}`, JSON.stringify(log));
        }
      }
      return log;
    }
  } catch (err) {
    console.error("Error in getDailyDesignLog:", err);
    if (strict) throw err instanceof Error ? err : new SaveError("No se pudo cargar el día.");
    return fallbackLog;
  }

  // El servidor respondió pero no tiene el día: si este navegador guarda una copia
  // local (un guardado que el servidor rechazó), se sube para que todos la vean.
  if (fallbackLog) {
    try {
      const { id: _id, updatedAt: _u, ...rest } = fallbackLog;
      return await saveDailyDesignLog({ ...rest, designerId: rest.designerId || designerId });
    } catch (e) {
      console.warn("No se pudo sincronizar la copia local del día", date, e);
    }
  }
  return fallbackLog;
}

export async function saveDailyDesignLog(
  log: Omit<DailyDesignLog, "id" | "updatedAt"> & { id?: string }
): Promise<DailyDesignLog> {
  // El diseñador puede guardar días anteriores, pero NUNCA fechas futuras.
  // Solo hoy y antes de las 6:00 p. m. (Bogotá); lo atrasado va por saveLateDesignLog.
  if (isCutoffExempt(log.designerId)) {
    if (log.date > todayIsoBogota()) throw new SaveError("No se pueden registrar días futuros.");
  } else if (!isDesignerEditableDay(log.date)) throw new SaveError(designerDayClosedMessage(log.date));
  const canonicalId = getCanonicalDesignerId(log.designerId);
  const finalId = log.id || `dlog-${log.date}-${canonicalId}`;
  const now = new Date().toISOString();

  const finalLog: DailyDesignLog = {
    id: finalId,
    date: log.date,
    designerId: canonicalId,
    designerName: log.designerName,
    formatClHistorias: log.formatClHistorias,
    formatClMovimiento: log.formatClMovimiento,
    formatClPost: log.formatClPost,
    formatClHistoriaProducto: log.formatClHistoriaProducto,
    formatClHistoriaInteractiva: log.formatClHistoriaInteractiva,
    formatMtHistorias: log.formatMtHistorias,
    formatMtCarruseles: log.formatMtCarruseles,
    notesClHistorias: log.notesClHistorias || "",
    notesClMovimiento: log.notesClMovimiento || "",
    notesClPost: log.notesClPost || "",
    notesClHistoriaProducto: log.notesClHistoriaProducto || "",
    notesClHistoriaInteractiva: log.notesClHistoriaInteractiva || "",
    notesMtHistorias: log.notesMtHistorias || "",
    notesMtCarruseles: log.notesMtCarruseles || "",
    updatedAt: now,
  };

  const aliases = resolveDesignerAliases(log.designerId);
  if (typeof window !== "undefined") {
    for (const alias of aliases) {
      localStorage.setItem(`cart_designlog_${log.date}_${alias}`, JSON.stringify(finalLog));
    }

    const indexKey = "cart_designlog_index";
    const existingIndex: string[] = JSON.parse(localStorage.getItem(indexKey) || "[]");
    const localKey = `cart_designlog_${log.date}_${canonicalId}`;
    if (!existingIndex.includes(localKey)) {
      existingIndex.push(localKey);
      localStorage.setItem(indexKey, JSON.stringify(existingIndex));
    }
  }

  if (!supabase) {
    throw new SaveError("Supabase no está configurado: el día solo quedó en este navegador.");
  }

  const { data: saved, error: upsertError } = await supabase
    .from("daily_design_logs")
    .upsert(
      {
        id: finalId,
        date: log.date,
        designer_id: canonicalId,
        designer_name: log.designerName,
        format_cl_historias: log.formatClHistorias,
        format_cl_movimiento: log.formatClMovimiento,
        format_cl_post: log.formatClPost,
        format_cl_historia_producto: log.formatClHistoriaProducto,
        format_cl_historia_interactiva: log.formatClHistoriaInteractiva,
        format_mt_historias: log.formatMtHistorias,
        format_mt_carruseles: log.formatMtCarruseles,
        notes_cl_historias: log.notesClHistorias || "",
        notes_cl_movimiento: log.notesClMovimiento || "",
        notes_cl_post: log.notesClPost || "",
        notes_cl_historia_producto: log.notesClHistoriaProducto || "",
        notes_cl_historia_interactiva: log.notesClHistoriaInteractiva || "",
        notes_mt_historias: log.notesMtHistorias || "",
        notes_mt_carruseles: log.notesMtCarruseles || "",
        updated_at: now,
      },
      { onConflict: "date,designer_id" }
    )
    .select()
    .maybeSingle();

  // .select() confirma que la fila realmente quedó escrita (una policy RLS puede
  // bloquear en silencio y devolver 0 filas sin error).
  if (upsertError || !saved) {
    console.error("Error upserting daily design log in supabase:", upsertError);
    throw new SaveError(describeDbError(upsertError), upsertError);
  }

  return finalLog;
}

export async function uploadDesignCapture(
  file: File,
  designerId: string,
  date: string,
  formatKey: string
): Promise<string | null> {
  if (!supabase) return null;
  try {
    const canonicalId = getCanonicalDesignerId(designerId);
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const fileName = `${formatKey}-${Date.now()}.${ext}`;
    const filePath = `${canonicalId}/${date}/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from("design-captures")
      .upload(filePath, file, { cacheControl: "3600", upsert: false });

    if (uploadError) {
      console.error("Error uploading design capture:", uploadError.message);
      return null;
    }

    const { data } = supabase.storage
      .from("design-captures")
      .getPublicUrl(filePath);

    return data.publicUrl;
  } catch (err) {
    console.error("Error in uploadDesignCapture:", err);
    return null;
  }
}

/** Todo el historial de seguimiento del plan continuo de Samuel y Miguel (un registro por persona y día). */
export async function getAllDesignerLogs(): Promise<(DailyDesignLog & { person: "samuel" | "miguel" })[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from("daily_design_logs").select("*").order("date", { ascending: false });
  if (error) {
    console.error("Error fetching all designer logs:", error);
    return [];
  }
  const samuel = resolveDesignerAliases(SAMUEL_UUID);
  const miguel = resolveDesignerAliases(MIGUEL_UUID);
  const byKey = new Map<string, DailyDesignLog & { person: "samuel" | "miguel" }>();
  for (const d of data ?? []) {
    const id = String(d.designer_id ?? "");
    // Registros antiguos guardados con el id por defecto "daniela-s" pero a nombre del diseñador: se cuentan por nombre
    const name = String(d.designer_name ?? "").toLowerCase();
    const person = samuel.includes(id) || name.startsWith("samuel") ? "samuel" : miguel.includes(id) || name.startsWith("miguel") ? "miguel" : null;
    if (!person) continue;
    const log = {
      id: d.id, date: d.date, designerId: d.designer_id, designerName: d.designer_name, person,
      formatClHistorias: d.format_cl_historias ?? 0, formatClMovimiento: d.format_cl_movimiento ?? 0,
      formatClPost: d.format_cl_post ?? 0, formatClHistoriaProducto: d.format_cl_historia_producto ?? 0,
      formatClHistoriaInteractiva: d.format_cl_historia_interactiva ?? 0,
      formatMtHistorias: d.format_mt_historias ?? 0, formatMtCarruseles: d.format_mt_carruseles ?? 0,
      notesClHistorias: d.notes_cl_historias || "", notesClMovimiento: d.notes_cl_movimiento || "",
      notesClPost: d.notes_cl_post || "", notesClHistoriaProducto: d.notes_cl_historia_producto || "",
      notesClHistoriaInteractiva: d.notes_cl_historia_interactiva || "", notesMtHistorias: d.notes_mt_historias || "",
      notesMtCarruseles: d.notes_mt_carruseles || "", updatedAt: d.updated_at,
    } as DailyDesignLog & { person: "samuel" | "miguel" };
    const k = person + "|" + d.date;
    const prev = byKey.get(k);
    if (!prev || (log.updatedAt ?? "") >= (prev.updatedAt ?? "")) byKey.set(k, log);
  }
  return [...byKey.values()];
}

/* ─── Contenido atrasado (late_design_logs) ───────────────────────────────── */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lateFromRow = (d: any): DailyDesignLog => ({
  id: d.id,
  date: d.delivered_date,
  lateFrom: d.original_date,
  designerId: d.designer_id,
  designerName: d.designer_name,
  formatClHistorias: d.format_cl_historias ?? 0,
  formatClMovimiento: d.format_cl_movimiento ?? 0,
  formatClPost: d.format_cl_post ?? 0,
  formatClHistoriaProducto: d.format_cl_historia_producto ?? 0,
  formatClHistoriaInteractiva: d.format_cl_historia_interactiva ?? 0,
  formatMtHistorias: d.format_mt_historias ?? 0,
  formatMtCarruseles: d.format_mt_carruseles ?? 0,
  notesClHistorias: d.notes_cl_historias || "",
  notesClMovimiento: d.notes_cl_movimiento || "",
  notesClPost: d.notes_cl_post || "",
  notesClHistoriaProducto: d.notes_cl_historia_producto || "",
  notesClHistoriaInteractiva: d.notes_cl_historia_interactiva || "",
  notesMtHistorias: d.notes_mt_historias || "",
  notesMtCarruseles: d.notes_mt_carruseles || "",
  updatedAt: d.updated_at,
});
const isMissingTableErr = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /late_design_logs/.test(e.message ?? ""));

/** Contenido atrasado ENTREGADO en las fechas dadas (date = día de entrega). [] si la tabla aún no existe. */
export async function getLateDesignLogs(deliveredDates: string[], designerId?: string): Promise<DailyDesignLog[]> {
  if (!supabase || deliveredDates.length === 0) return [];
  let q = supabase.from("late_design_logs").select("*").in("delivered_date", deliveredDates);
  if (designerId) q = q.in("designer_id", resolveDesignerAliases(designerId));
  const { data, error } = await q;
  if (error) {
    if (!isMissingTableErr(error)) console.error("Error fetching late design logs:", error);
    return [];
  }
  return (data ?? []).map(lateFromRow);
}

/**
 * Guarda el contenido atrasado del día hábil anterior. Solo se puede hacer HOY antes de las 6:00 p. m.
 * y solo para el día hábil anterior (el lunes recibe lo del viernes).
 */
export async function saveLateDesignLog(
  log: Omit<DailyDesignLog, "id" | "updatedAt" | "lateFrom"> & { lateFrom: string }
): Promise<DailyDesignLog> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  // El contenido atrasado nunca se bloquea: ni por la hora (6 p. m.) ni por el día.
  if (log.date > todayIsoBogota()) throw new SaveError("No se puede registrar contenido atrasado en un día futuro.");
  if (log.lateFrom !== prevBusinessDay(log.date))
    throw new SaveError("Solo se puede entregar como atrasado el contenido del día hábil anterior.");
  const canonicalId = getCanonicalDesignerId(log.designerId);
  const { data, error } = await supabase
    .from("late_design_logs")
    .upsert(
      {
        id: `late-${log.date}-${canonicalId}`,
        delivered_date: log.date,
        original_date: log.lateFrom,
        designer_id: canonicalId,
        designer_name: log.designerName,
        format_cl_historias: log.formatClHistorias,
        format_cl_movimiento: log.formatClMovimiento,
        format_cl_post: log.formatClPost,
        format_cl_historia_producto: log.formatClHistoriaProducto,
        format_cl_historia_interactiva: log.formatClHistoriaInteractiva,
        format_mt_historias: log.formatMtHistorias,
        format_mt_carruseles: log.formatMtCarruseles,
        notes_cl_historias: log.notesClHistorias || "",
        notes_cl_movimiento: log.notesClMovimiento || "",
        notes_cl_post: log.notesClPost || "",
        notes_cl_historia_producto: log.notesClHistoriaProducto || "",
        notes_cl_historia_interactiva: log.notesClHistoriaInteractiva || "",
        notes_mt_historias: log.notesMtHistorias || "",
        notes_mt_carruseles: log.notesMtCarruseles || "",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "delivered_date,designer_id" }
    )
    .select()
    .maybeSingle();
  if (error || !data) {
    if (isMissingTableErr(error)) throw new SaveError("Falta crear la tabla de contenido atrasado (sql/2026-12-15_late_design_logs.sql).");
    throw new SaveError(describeDbError(error), error);
  }
  return lateFromRow(data);
}

export async function getWeeklyAllDesignLogs(
  weekDates: string[],
  opts: { includeLate?: boolean } = {}
): Promise<DailyDesignLog[]> {
  if (opts.includeLate) {
    const [base, late] = await Promise.all([getWeeklyAllDesignLogs(weekDates), getLateDesignLogs(weekDates)]);
    return [...base, ...late];
  }
  if (!supabase || weekDates.length === 0) {
    if (typeof window !== "undefined") {
      const indexKey = "cart_designlog_index";
      const keys: string[] = JSON.parse(localStorage.getItem(indexKey) || "[]");
      const results: DailyDesignLog[] = [];
      keys.forEach((k) => {
        const stored = localStorage.getItem(k);
        if (stored) {
          try {
            const log: DailyDesignLog = JSON.parse(stored);
            if (weekDates.includes(log.date)) results.push(log);
          } catch {}
        }
      });
      return results;
    }
    return [];
  }

  try {
    const { data, error } = await supabase
      .from("daily_design_logs")
      .select("*")
      .in("date", weekDates);

    if (error) {
      console.error("Error fetching all design logs:", error);
      return [];
    }

    return (data ?? []).map((d: any): DailyDesignLog => ({
      id: d.id,
      date: d.date,
      designerId: d.designer_id,
      designerName: d.designer_name,
      formatClHistorias: d.format_cl_historias ?? 0,
      formatClMovimiento: d.format_cl_movimiento ?? 0,
      formatClPost: d.format_cl_post ?? 0,
      formatClHistoriaProducto: d.format_cl_historia_producto ?? 0,
      formatClHistoriaInteractiva: d.format_cl_historia_interactiva ?? 0,
      formatMtHistorias: d.format_mt_historias ?? 0,
      formatMtCarruseles: d.format_mt_carruseles ?? 0,
      notesClHistorias: d.notes_cl_historias || "",
      notesClMovimiento: d.notes_cl_movimiento || "",
      notesClPost: d.notes_cl_post || "",
      notesClHistoriaProducto: d.notes_cl_historia_producto || "",
      notesClHistoriaInteractiva: d.notes_cl_historia_interactiva || "",
      notesMtHistorias: d.notes_mt_historias || "",
      notesMtCarruseles: d.notes_mt_carruseles || "",
      updatedAt: d.updated_at,
    }));
  } catch (err) {
    console.error("Error in getWeeklyAllDesignLogs:", err);
    return [];
  }
}

export async function getMonthlyDesignLogs(
  year: number,
  month: number, // 1-12
  designerId = "daniela-s"
): Promise<Record<string, DailyDesignLog>> {
  const result: Record<string, DailyDesignLog> = {};
  const monthStr = String(month).padStart(2, "0");
  const startIso = `${year}-${monthStr}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const endIso = `${year}-${monthStr}-${String(lastDay).padStart(2, "0")}`;
  const aliases = resolveDesignerAliases(designerId);

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("daily_design_logs")
        .select("*")
        .gte("date", startIso)
        .lte("date", endIso)
        .in("designer_id", aliases);

      if (error) {
        console.error("Error fetching monthly design logs:", error);
      } else if (data) {
        data.forEach((d: any) => {
          result[d.date] = {
            id: d.id,
            date: d.date,
            designerId: d.designer_id,
            designerName: d.designer_name,
            formatClHistorias: d.format_cl_historias ?? 0,
            formatClMovimiento: d.format_cl_movimiento ?? 0,
            formatClPost: d.format_cl_post ?? 0,
            formatClHistoriaProducto: d.format_cl_historia_producto ?? 0,
            formatClHistoriaInteractiva: d.format_cl_historia_interactiva ?? 0,
            formatMtHistorias: d.format_mt_historias ?? 0,
            formatMtCarruseles: d.format_mt_carruseles ?? 0,
            notesClHistorias: d.notes_cl_historias || "",
            notesClMovimiento: d.notes_cl_movimiento || "",
            notesClPost: d.notes_cl_post || "",
            notesClHistoriaProducto: d.notes_cl_historia_producto || "",
            notesClHistoriaInteractiva: d.notes_cl_historia_interactiva || "",
            notesMtHistorias: d.notes_mt_historias || "",
            notesMtCarruseles: d.notes_mt_carruseles || "",
            updatedAt: d.updated_at,
          };
        });
      }
    } catch (err) {
      console.error("Error in getMonthlyDesignLogs:", err);
    }
  }

  // Fallback con localStorage
  if (typeof window !== "undefined") {
    for (let day = 1; day <= lastDay; day++) {
      const dateIso = `${year}-${monthStr}-${String(day).padStart(2, "0")}`;
      if (!result[dateIso]) {
        for (const alias of aliases) {
          const localKey = `cart_designlog_${dateIso}_${alias}`;
          const stored = localStorage.getItem(localKey);
          if (stored) {
            try {
              result[dateIso] = JSON.parse(stored);
              break;
            } catch {}
          }
        }
      }
    }
  }

  return result;
}

export async function getWeeklyDesignLogs(
  weekDates: string[], // L..V (YYYY-MM-DD)
  designerId = "daniela-s"
): Promise<Record<string, DailyDesignLog>> {
  const result: Record<string, DailyDesignLog> = {};
  const aliases = resolveDesignerAliases(designerId);

  if (!supabase) {
    if (typeof window !== "undefined") {
      weekDates.forEach((d) => {
        for (const alias of aliases) {
          const localKey = `cart_designlog_${d}_${alias}`;
          const stored = localStorage.getItem(localKey);
          if (stored) {
            result[d] = JSON.parse(stored);
            break;
          }
        }
      });
    }
    return result;
  }

  try {
    const { data, error } = await supabase
      .from("daily_design_logs")
      .select("*")
      .in("date", weekDates)
      .in("designer_id", aliases);

    if (error) {
      console.error("Error fetching weekly design logs:", error);
    } else if (data) {
      data.forEach((d: any) => {
        result[d.date] = {
          id: d.id,
          date: d.date,
          designerId: d.designer_id,
          designerName: d.designer_name,
          formatClHistorias: d.format_cl_historias ?? 0,
          formatClMovimiento: d.format_cl_movimiento ?? 0,
          formatClPost: d.format_cl_post ?? 0,
          formatClHistoriaProducto: d.format_cl_historia_producto ?? 0,
          formatClHistoriaInteractiva: d.format_cl_historia_interactiva ?? 0,
          formatMtHistorias: d.format_mt_historias ?? 0,
          formatMtCarruseles: d.format_mt_carruseles ?? 0,
          notesClHistorias: d.notes_cl_historias || "",
          notesClMovimiento: d.notes_cl_movimiento || "",
          notesClPost: d.notes_cl_post || "",
          notesClHistoriaProducto: d.notes_cl_historia_producto || "",
          notesClHistoriaInteractiva: d.notes_cl_historia_interactiva || "",
          notesMtHistorias: d.notes_mt_historias || "",
          notesMtCarruseles: d.notes_mt_carruseles || "",
          updatedAt: d.updated_at,
        };
      });
    }
  } catch (err) {
    console.error("Error in getWeeklyDesignLogs:", err);
  }

  if (typeof window !== "undefined") {
    weekDates.forEach((d) => {
      if (!result[d]) {
        for (const alias of aliases) {
          const localKey = `cart_designlog_${d}_${alias}`;
          const stored = localStorage.getItem(localKey);
          if (stored) {
            result[d] = JSON.parse(stored);
            break;
          }
        }
      }
    });
  }

  return result;
}



// ==========================================
// SINCRONIZACIÓN DE BORRADORES LOCALES PENDIENTES
// ==========================================
// Antes de que el guardado fuera estricto, muchos "Guardar día" solo quedaron en el
// localStorage del navegador. Esta rutina los sube a Supabase, con una regla segura:
// solo se sube un borrador si el servidor NO tiene esa fila, o si el borrador es MÁS
// NUEVO (updatedAt) que la fila del servidor. Nunca pisa datos más recientes.

export type SyncSummary = {
  synced: number;
  skipped: number;
  failed: number;
  /** Cuántos de los registros recuperados son de la semana actual (lun-vie) */
  syncedThisWeek: number;
  /** Proyectos que solo existían en este navegador y se subieron a la base */
  projectsSynced: number;
  errors: string[];
};

type LocalLogKind = "design" | "video" | "community";

function isNewer(localIso?: string, serverIso?: string | null): boolean {
  if (!serverIso) return true;
  if (!localIso) return false;
  return new Date(localIso).getTime() > new Date(serverIso).getTime();
}

function hasContent(log: Record<string, unknown>): boolean {
  return Object.entries(log).some(
    ([k, v]) =>
      (k.startsWith("format") && typeof v === "number" && v > 0) ||
      (k.startsWith("notes") && typeof v === "string" && v.trim() !== "")
  );
}

export async function syncPendingLocalLogs(): Promise<SyncSummary> {
  const summary: SyncSummary = { synced: 0, skipped: 0, failed: 0, syncedThisWeek: 0, projectsSynced: 0, errors: [] };
  const week = currentWeekBogota();
  if (!supabase || typeof window === "undefined") return summary;
  const sb = supabase;

  // 1) Reunir borradores locales, deduplicados por su clave única en el servidor
  const found = new Map<string, { kind: LocalLogKind; log: any }>();
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key) continue;
    let kind: LocalLogKind | null = null;
    if (key.startsWith("cart_designlog_") && key !== "cart_designlog_index") kind = "design";
    else if (key.startsWith("cart_videolog_") && key !== "cart_videolog_index") kind = "video";
    else if (key.startsWith("daily_community_log_") && !key.startsWith("daily_community_logs_index_")) kind = "community";
    if (!kind) continue;

    try {
      const log = JSON.parse(localStorage.getItem(key) || "null");
      if (!log || typeof log !== "object" || Array.isArray(log) || !log.date) continue;
      const dedupe =
        kind === "design"
          ? `d|${log.date}|${getCanonicalDesignerId(log.designerId)}`
          : kind === "video"
          ? `v|${log.date}|${log.creatorId}|${log.projectName}`
          : `c|${log.date}|${log.cmId}|${log.projectName}`;
      const prev = found.get(dedupe);
      if (!prev || isNewer(log.updatedAt, prev.log.updatedAt)) found.set(dedupe, { kind, log });
    } catch {
      // borrador corrupto: se ignora
    }
  }

  // 2) Comparar con el servidor y subir solo lo que corresponda
  for (const { kind, log } of found.values()) {
    try {
      let serverUpdatedAt: string | null = null;
      let queryError: unknown = null;

      if (kind === "design") {
        const { data, error } = await sb
          .from("daily_design_logs").select("updated_at")
          .eq("date", log.date).in("designer_id", resolveDesignerAliases(log.designerId)).limit(1);
        queryError = error; serverUpdatedAt = data?.[0]?.updated_at ?? null;
      } else if (kind === "video") {
        const { data, error } = await sb
          .from("daily_video_logs").select("updated_at")
          .eq("date", log.date).eq("creator_id", log.creatorId).eq("project_name", log.projectName).limit(1);
        queryError = error; serverUpdatedAt = data?.[0]?.updated_at ?? null;
      } else {
        const { data, error } = await sb
          .from("daily_community_logs").select("updated_at")
          .eq("date", log.date).eq("cm_id", log.cmId).eq("project_name", log.projectName).limit(1);
        queryError = error; serverUpdatedAt = data?.[0]?.updated_at ?? null;
      }

      // Si no se puede verificar el servidor, no se arriesga a pisar nada
      if (queryError) {
        summary.failed++;
        summary.errors.push(describeDbError(queryError as { message?: string; code?: string }));
        continue;
      }

      // Un borrador vacío sin fila en servidor no aporta nada
      const needsUpload = isNewer(log.updatedAt, serverUpdatedAt) && (serverUpdatedAt !== null || hasContent(log));
      if (!needsUpload) { summary.skipped++; continue; }

      if (kind === "design") await saveDailyDesignLog(log);
      else if (kind === "video") await saveDailyVideoLog(log);
      else await saveDailyCommunityLog(log);
      summary.synced++;
      if (log.date >= week.monday && log.date <= week.friday) summary.syncedThisWeek++;
    } catch (err) {
      console.error("syncPendingLocalLogs: no se pudo subir un borrador:", err);
      summary.failed++;
      summary.errors.push(err instanceof Error ? err.message : "Error desconocido");
    }
  }

  // Proyectos creados antes de que existiera la tabla: viven solo en localStorage
  try {
    const cached = localStorage.getItem("cart_projects");
    if (cached) {
      const local: Project[] = JSON.parse(cached);
      const defaultIds = new Set(DEFAULT_PROJECTS.map((p) => p.id));
      const custom = local.filter((p) => !defaultIds.has(p.id));
      if (custom.length > 0) {
        const { data: remote, error: remoteError } = await sb.from("projects").select("id");
        if (!remoteError) {
          const remoteIds = new Set((remote ?? []).map((r: { id: string }) => r.id));
          for (const p of custom.filter((c) => !remoteIds.has(c.id))) {
            const { error } = await sb.from("projects").insert({
              id: p.id, name: p.name, description: p.description, color: p.color, emoji: p.emoji,
            });
            if (error) { summary.failed++; summary.errors.push(describeDbError(error)); }
            else summary.projectsSynced++;
          }
        }
      }
    }
  } catch (err) {
    console.error("syncPendingLocalLogs: proyectos locales:", err);
  }

  if (summary.synced > 0) window.dispatchEvent(new Event("daily_log_updated"));
  return summary;
}

/**
 * Respaldo de emergencia: todo lo que este navegador tiene guardado localmente
 * (borradores de registros diarios y proyectos), como texto JSON descargable.
 */
export function exportLocalDrafts(): string {
  const out: Record<string, unknown> = {};
  if (typeof window === "undefined") return "{}";
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key) continue;
    if (
      key.startsWith("cart_designlog_") ||
      key.startsWith("cart_videolog_") ||
      key.startsWith("daily_community_log_") ||
      key === "cart_projects"
    ) {
      try { out[key] = JSON.parse(localStorage.getItem(key) || "null"); } catch { out[key] = localStorage.getItem(key); }
    }
  }
  return JSON.stringify({ exportedAt: new Date().toISOString(), data: out }, null, 2);
}

// ==========================================
// EVIDENCIA (CAPTURAS) — requisito 4.4
// ==========================================
// Tabla: daily_evidence (ver sql/2026-12-02_daily_evidence.sql). La regla "mismo día"
// se valida aquí (cliente) y de forma definitiva en un trigger de la base de datos.

export type EvidenceItem = {
  id: string;
  date: string;
  ownerId: string;
  projectName: string;
  formatKey: string;
  url: string;
  createdAt: string;
};

function mapEvidence(d: any): EvidenceItem {
  return {
    id: d.id,
    date: typeof d.date === "string" ? d.date.slice(0, 10) : d.date,
    ownerId: d.owner_id,
    projectName: d.project_name ?? "",
    formatKey: d.format_key,
    url: d.url,
    createdAt: d.created_at,
  };
}

export async function getEvidence(
  dates: string[],
  ownerId: string,
  projectName?: string
): Promise<EvidenceItem[]> {
  if (!supabase || dates.length === 0) return [];
  let q = supabase
    .from("daily_evidence")
    .select("*")
    .in("date", dates)
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: true });
  if (projectName) q = q.eq("project_name", projectName);
  const { data, error } = await q;
  if (error) {
    console.error("Error fetching evidence:", error);
    throw new SaveError(`No se pudo cargar la evidencia: ${describeDbError(error)}`, error);
  }
  return (data ?? []).map(mapEvidence);
}

export async function addEvidence(
  file: File,
  p: { date: string; ownerId: string; projectName: string; formatKey: string; role?: string }
): Promise<EvidenceItem> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  if (!isEditableDay(p.date)) throw new SaveError(CLOSED_DAY_MESSAGE);
  const fileError = validateEvidenceFile(file);
  if (fileError) throw new SaveError(fileError);

  const tag = `${p.projectName.replace(/\s+/g, "")}_${p.formatKey}_${Math.random().toString(36).slice(2, 7)}`;
  const url = await uploadDesignCapture(file, p.ownerId, p.date, tag);
  if (!url) throw new SaveError("No se pudo subir la imagen al almacenamiento. Intenta de nuevo.");

  const { data, error } = await supabase
    .from("daily_evidence")
    .insert({
      date: p.date,
      role: p.role ?? "community_manager",
      owner_id: p.ownerId,
      project_name: p.projectName,
      format_key: p.formatKey,
      url,
    })
    .select()
    .single();
  if (error || !data) {
    console.error("Error saving evidence row:", error);
    throw new SaveError(describeDbError(error), error);
  }
  return mapEvidence(data);
}

export async function deleteEvidence(item: EvidenceItem): Promise<void> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  if (!isEditableDay(item.date)) throw new SaveError(CLOSED_DAY_MESSAGE);
  const { data, error } = await supabase.from("daily_evidence").delete().eq("id", item.id).select();
  if (error || !data || data.length === 0) {
    throw new SaveError(describeDbError(error), error);
  }
}

// ==========================================
// CONTENIDO ADICIONAL (EXTRAORDINARIO)
// ==========================================
// Tabla: extra_content_logs (ver sql/2026-12-02_extra_content.sql). Las reglas de auditoría
// (inmutabilidad, historial de estados, sin borrado, ventana lun-vie) las aplica un trigger.

export type ExtraContentItem = {
  id: string;
  date: string;
  role: ExtraRole;
  ownerId: string;
  ownerName: string;
  projectName: string;
  formatKey: string;
  formatLabel: string;
  quantity: number;
  description: string;
  evidenceUrls: string[];
  status: ExtraStatus;
  cancelledBy: string | null;
  cancelledAt: string | null;
  statusHistory: { status: ExtraStatus; by: string; at: string }[];
  createdAt: string;
};

function mapExtra(d: any): ExtraContentItem {
  return {
    id: d.id,
    date: typeof d.date === "string" ? d.date.slice(0, 10) : d.date,
    role: d.role,
    ownerId: d.owner_id,
    ownerName: d.owner_name,
    projectName: d.project_name,
    formatKey: d.format_key,
    formatLabel: d.format_label,
    quantity: d.quantity,
    description: d.description,
    evidenceUrls: d.evidence_urls ?? [],
    // Tolera estados del esquema anterior: solo "anulado"/"rechazado" cuentan como anulados
    status: d.status === "anulado" || d.status === "rechazado" ? "anulado" : "registrado",
    cancelledBy: d.cancelled_by ?? d.reviewed_by ?? null,
    cancelledAt: d.cancelled_at ?? d.reviewed_at ?? null,
    statusHistory: Array.isArray(d.status_history) ? d.status_history : [],
    createdAt: d.created_at,
  };
}

export async function getExtraContent(opts: { dates: string[]; ownerId?: string }): Promise<ExtraContentItem[]> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  if (opts.dates.length === 0) return [];
  let q = supabase
    .from("extra_content_logs")
    .select("*")
    .in("date", opts.dates)
    .order("date", { ascending: true })
    .order("created_at", { ascending: true });
  if (opts.ownerId) q = q.eq("owner_id", opts.ownerId);
  const { data, error } = await q;
  if (error) {
    console.error("Error fetching extra content:", error);
    throw new SaveError(`No se pudo cargar el contenido adicional: ${describeDbError(error)}`, error);
  }
  return (data ?? []).map(mapExtra);
}

export async function addExtraContent(input: {
  date: string;
  role: ExtraRole;
  ownerId: string;
  ownerName: string;
  projectName: string;
  formatKey: string;
  formatLabel: string;
  quantity: number;
  description: string;
  files: File[];
}): Promise<ExtraContentItem> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  // Diseñador AI: puede cargar días anteriores (no futuros). Community Manager: solo semana actual.
  if (input.role === "disenador_ai") {
    if (!isDesignerEditableDay(input.date)) throw new SaveError(designerDayClosedMessage(input.date));
  } else if (!isEditableDay(input.date)) throw new SaveError(CLOSED_DAY_MESSAGE);
  if (input.files.length === 0) throw new SaveError("Adjunta al menos una imagen de evidencia.");
  if (input.description.trim().length < MIN_DESCRIPTION)
    throw new SaveError(`Describe el motivo y quién lo solicitó (mínimo ${MIN_DESCRIPTION} caracteres).`);
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > MAX_QUANTITY)
    throw new SaveError(`La cantidad debe estar entre 1 y ${MAX_QUANTITY}.`);
  for (const f of input.files) {
    const fileError = validateEvidenceFile(f);
    if (fileError) throw new SaveError(fileError);
  }

  // 1) Subir las imágenes; si alguna falla NO se crea el registro (evita registros sin evidencia)
  const urls: string[] = [];
  for (const f of input.files) {
    const tag = `extra_${input.projectName.replace(/\s+/g, "")}_${input.formatKey}_${Math.random().toString(36).slice(2, 7)}`;
    const url = await uploadDesignCapture(f, input.ownerId, input.date, tag);
    if (!url) throw new SaveError("No se pudo subir una de las imágenes. Intenta de nuevo; no se creó el registro.");
    urls.push(url);
  }

  // 2) Insertar (el trigger valida ventana de fechas, evidencia y motivo, y sella el historial)
  const { data, error } = await supabase
    .from("extra_content_logs")
    .insert({
      date: input.date,
      role: input.role,
      owner_id: input.ownerId,
      owner_name: input.ownerName,
      project_name: input.projectName,
      format_key: input.formatKey,
      format_label: input.formatLabel,
      quantity: input.quantity,
      description: input.description.trim(),
      evidence_urls: urls,
    })
    .select()
    .single();
  if (error || !data) {
    console.error("Error saving extra content:", error);
    throw new SaveError(describeDbError(error), error);
  }
  return mapExtra(data);
}

/** Elimina de verdad (DELETE) un registro de contenido adicional. Verifica que la fila realmente se borró. */
export async function deleteExtraContent(id: string): Promise<void> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  const { data, error } = await supabase.from("extra_content_logs").delete().eq("id", id).select("id");
  if (error) {
    console.error("Error deleting extra content:", error.message, error.code, error.details, error.hint);
    throw new SaveError(describeDbError(error), error);
  }
  if (!data || data.length === 0) {
    throw new SaveError("El registro no se eliminó (ya no existe o no tienes permiso). Actualiza e intenta de nuevo.");
  }
}

// ==========================================
// CHECK "SUBIDO A REDES" (Lizz) — tabla social_publish_checks
// ==========================================
export type PublishCheck = {
  itemKey: string;
  itemType: "plan" | "extra";
  date: string;
  brand: string;
  ownerId: string;
  ownerName: string;
  formatLabel: string;
  published: boolean;
  checkedBy: string | null;
  checkedAt: string;
};

export const planItemKey = (date: string, designerId: string, formatKey: string) => `plan|${date}|${designerId}|${formatKey}`;
export const extraItemKey = (id: string) => `extra|${id}`;

/** Checks de las fechas dadas, indexados por item_key. Lanza si la base falla (para no mostrar "sin subir" por error). */
export async function getPublishChecks(dates: string[]): Promise<Record<string, PublishCheck>> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  const out: Record<string, PublishCheck> = {};
  if (dates.length === 0) return out;
  const { data, error } = await supabase.from("social_publish_checks").select("*").in("date", dates);
  if (error) {
    console.error("Error fetching publish checks:", error.message, error.code);
    throw new SaveError(`No se pudo cargar el estado de publicación: ${describeDbError(error)}`, error);
  }
  for (const d of data ?? []) {
    out[d.item_key] = {
      itemKey: d.item_key,
      itemType: d.item_type,
      date: d.date,
      brand: d.brand,
      ownerId: d.owner_id,
      ownerName: d.owner_name,
      formatLabel: d.format_label ?? "",
      published: !!d.published,
      checkedBy: d.checked_by ?? null,
      checkedAt: d.checked_at,
    };
  }
  return out;
}

export async function setPublishCheck(input: Omit<PublishCheck, "checkedAt">): Promise<PublishCheck> {
  if (!supabase) throw new SaveError("Supabase no está configurado.");
  const { data, error } = await supabase
    .from("social_publish_checks")
    .upsert(
      {
        item_key: input.itemKey,
        item_type: input.itemType,
        date: input.date,
        brand: input.brand,
        owner_id: input.ownerId,
        owner_name: input.ownerName,
        format_label: input.formatLabel,
        published: input.published,
        checked_by: input.checkedBy,
        checked_at: new Date().toISOString(),
      },
      { onConflict: "item_key" }
    )
    .select()
    .maybeSingle();
  if (error || !data) {
    console.error("Error saving publish check:", error?.message, error?.code);
    throw new SaveError(describeDbError(error), error);
  }
  return {
    itemKey: data.item_key,
    itemType: data.item_type,
    date: data.date,
    brand: data.brand,
    ownerId: data.owner_id,
    ownerName: data.owner_name,
    formatLabel: data.format_label ?? "",
    published: !!data.published,
    checkedBy: data.checked_by ?? null,
    checkedAt: data.checked_at,
  };
}

// ─── Racha de días del diseñador (tabla designer_streaks) ────────────────────
export type DesignerStreak = { current: number; best: number; lastCompleteDate: string | null };

/** Racha guardada. Devuelve null si la tabla aún no existe (el dashboard sigue funcionando con el cálculo local). */
export async function getDesignerStreak(designerId: string): Promise<DesignerStreak | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("designer_streaks").select("*").eq("designer_id", designerId).maybeSingle();
  if (error || !data) return null;
  return { current: data.current_streak ?? 0, best: data.best_streak ?? 0, lastCompleteDate: data.last_complete_date ?? null };
}

export async function saveDesignerStreak(designerId: string, designerName: string, s: DesignerStreak): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("designer_streaks").upsert(
    { designer_id: designerId, designer_name: designerName, current_streak: s.current, best_streak: s.best, last_complete_date: s.lastCompleteDate, updated_at: new Date().toISOString() },
    { onConflict: "designer_id" },
  );
  if (error) console.warn("designer_streaks:", error.message);
  return !error;
}
