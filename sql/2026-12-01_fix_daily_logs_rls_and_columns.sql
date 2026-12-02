-- ============================================================
-- Fix: los "Guardar día" no persistían en Supabase.
-- Ejecutar UNA vez en el SQL Editor. Es idempotente.
-- ============================================================

-- 1) Columnas que pudieron faltar en daily_design_logs (migraciones previas)
ALTER TABLE public.daily_design_logs
  ADD COLUMN IF NOT EXISTS format_cl_post                  INT  NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS notes_cl_post                   TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS format_cl_historia_producto     INT  NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS format_cl_historia_interactiva  INT  NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS notes_cl_historia_producto      TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS notes_cl_historia_interactiva   TEXT NOT NULL DEFAULT '';

-- 2) Índices únicos que usa el upsert (onConflict)
CREATE UNIQUE INDEX IF NOT EXISTS daily_design_logs_date_designer_uk
  ON public.daily_design_logs (date, designer_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_community_logs_date_cm_project
  ON public.daily_community_logs (date, cm_id, project_name);
CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_video_logs_date_creator_project
  ON public.daily_video_logs (date, creator_id, project_name);

-- 3) RLS: si daily_design_logs tiene RLS activo sin policy, TODO insert/update falla.
ALTER TABLE public.daily_design_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Full access daily_design_logs" ON public.daily_design_logs;
CREATE POLICY "Full access daily_design_logs" ON public.daily_design_logs
  FOR ALL USING (true) WITH CHECK (true);
-- NOTA: es el mismo modelo permisivo de las otras tablas. Endurecer después
-- (p.ej. auth.uid()::text = designer_id) cuando los IDs estén unificados.
