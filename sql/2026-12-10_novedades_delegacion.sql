-- Novedades: piezas del plan diario que se delegan al backup. Idempotente.
-- Formato: [{ "date":"YYYY-MM-DD", "brand":"Casa Luifer|Montana", "key", "title", "hint", "qty" }]
ALTER TABLE public.novedades
  ADD COLUMN IF NOT EXISTS affected_tasks JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Recarga el caché de esquema de PostgREST para que la columna se vea de inmediato.
NOTIFY pgrst, 'reload schema';
