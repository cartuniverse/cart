-- ============================================================
-- designer_streaks
-- Racha de días hábiles seguidos con el plan diario completo (dashboard de Samuel).
--   current_streak     : racha vigente
--   best_streak        : mejor racha histórica (nunca baja)
--   last_complete_date : último día hábil completo que cuenta para la racha
-- La app recalcula la racha desde daily_design_logs y la guarda aquí.
-- Es seguro correrlo varias veces.
-- ============================================================
CREATE TABLE IF NOT EXISTS public.designer_streaks (
  designer_id        TEXT PRIMARY KEY,
  designer_name      TEXT NOT NULL DEFAULT '',
  current_streak     INTEGER NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  best_streak        INTEGER NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
  last_complete_date DATE,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.designer_streaks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Full access designer_streaks" ON public.designer_streaks;
CREATE POLICY "Full access designer_streaks" ON public.designer_streaks
  FOR ALL USING (true) WITH CHECK (true);

NOTIFY pgrst, 'reload schema';
