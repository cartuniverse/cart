// ¿Este perfil es Samuel? (el dashboard de inicio es solo para él)
export const SAMUEL_UUID = "25e540fa-8e36-4dad-a547-4184c305578d";

export function isSamuelProfile(p?: { id?: string | null; name?: string | null; email?: string | null } | null): boolean {
  if (!p) return false;
  if (p.id === SAMUEL_UUID) return true;
  const s = `${p.email ?? ""} ${p.name ?? ""}`.toLowerCase();
  return s.includes("samuel");
}

// ¿Este perfil es Miguel? (tiene su propio dashboard de inicio, en naranja)
export const MIGUEL_ID = "7ac48bdf-277f-4324-b9e0-934756830dff";

export function isMiguelProfile(p?: { id?: string | null; name?: string | null; email?: string | null } | null): boolean {
  if (!p) return false;
  if (p.id === MIGUEL_ID) return true;
  const s = `${p.email ?? ""} ${p.name ?? ""}`.toLowerCase();
  return s.includes("miguel") || s.includes("bolivar");
}
