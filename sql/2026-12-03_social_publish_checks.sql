-- ============================================================
-- social_publish_checks
-- Check de Lizz (community manager): ¿esta pieza de Samuel/Miguel ya se subió a redes?
-- item_key identifica la pieza:
--   plan|<fecha>|<designer_id>|<formatKey>   (contenido del plan diario)
--   extra|<id de extra_content_logs>          (contenido adicional)
-- Es seguro correrlo varias veces.
-- ============================================================
CREATE TABLE IF NOT EXISTS public.social_publish_checks (
  item_key     TEXT PRIMARY KEY,
  item_type    TEXT NOT NULL CHECK (item_type IN ('plan', 'extra')),
  date         DATE NOT NULL,
  brand        TEXT NOT NULL,
  owner_id     TEXT NOT NULL,
  owner_name   TEXT NOT NULL,
  format_label TEXT NOT NULL DEFAULT '',
  published    BOOLEAN NOT NULL DEFAULT FALSE,
  checked_by   TEXT,
  checked_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS social_publish_checks_date_idx ON public.social_publish_checks (date);

ALTER TABLE public.social_publish_checks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Full access social_publish_checks" ON public.social_publish_checks;
CREATE POLICY "Full access social_publish_checks" ON public.social_publish_checks
  FOR ALL USING (true) WITH CHECK (true);
